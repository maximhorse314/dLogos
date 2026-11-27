// FROZEN ORACLE (2026-10-20, base be5e36aca): the pre-refactor beneficiary reads (7 statements by slugs), kept only so the parity
// test (pledgeBeneficiary.pglite.ts) proves the one-statement read returns the same bytes. Never import it from app code.
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { appConfigs, nominationBeneficiaries as nb, podcasts, profiles, verifiedOrganizations as vo } from "@/db/schema";
import type { Db } from "@/db/client";
import type { ResolvedBeneficiary, VerifiedOrganization } from "@/interfaces/pledge";
import { deriveChosenBy } from "@/lib/pledging/beneficiary";
import { isAppError } from "@/lib/errors";
import { pledgeRequestErrors } from "@/lib/pledging/errors";
import { PLEDGE_DEFAULT_ORGANIZATION_KEY, resolvePledgeDefaultOrganizationId } from "@/services/appConfig/pledgeDefaultBeneficiary";
import { sqlNamedColumns } from "@/services/nominations/pageShared";
import { isNominationPledgeEnabled } from "@/services/pledges/predicates";

/**
 * WHO A NOMINATION'S PLEDGES GO TO, on Drizzle: ONE implementation of the tier rules for both entry
 * points (by ids for the pledge write and the beneficiary read; by slugs for the pages). It replaces
 * the plpgsql copy `get_nomination_page_beneficiary` the slug path used to call (pledging tech debt
 * "beneficiary resolution exists twice").
 *
 * Tiers, first that has rows wins: the nomination's own assignments (1-3, by position), else the
 * show's default set (null nominee), else the configured global default
 * (`app_configs.pledge_default_organization_id`). Every organization must be active and
 * 501(c)(3)-verified at read time (S21); an ineligible one is dropped, and a tier whose every
 * organization is ineligible refuses (it never falls through: the assignment stands).
 */

/** An organization row with `to_jsonb(row)`'s snake_case keys, as `VerifiedOrganization` is typed. */
const ORG_COLUMNS = sqlNamedColumns(vo);

const eligible = and(eq(vo.isActive, true), eq(vo.is501C3Verified, true));

async function assignments(db: Db, podcastId: string, nomineeProfileId: string | null) {
  return db
    .select({
      id: nb.id,
      nomineeProfileId: nb.nomineeProfileId,
      organizationId: nb.organizationId,
      organizationNameSnapshot: nb.organizationNameSnapshot,
      organizationEinSnapshot: nb.organizationEinSnapshot,
      setByRole: nb.setByRole,
      position: nb.position,
      chosenBy: nb.chosenBy,
    })
    .from(nb)
    .where(and(eq(nb.podcastId, podcastId), nomineeProfileId === null ? isNull(nb.nomineeProfileId) : eq(nb.nomineeProfileId, nomineeProfileId)))
    .orderBy(asc(nb.position));
}

async function eligibleOrganizations(db: Db, ids: string[]): Promise<Map<string, VerifiedOrganization>> {
  if (ids.length === 0) return new Map();
  const rows = await db.select(ORG_COLUMNS).from(vo).where(and(inArray(vo.id, ids), eligible));
  return new Map(rows.map((row) => [String(row.id), row as unknown as VerifiedOrganization]));
}

/** The global default organization, eligible, or null. A failed config read is "no default" (it can only narrow the chain). */
async function globalDefaultOrganization(db: Db): Promise<VerifiedOrganization | null> {
  let organizationId: string | null = null;
  try {
    const rows = await db.select({ key: appConfigs.key, value: appConfigs.value }).from(appConfigs).where(eq(appConfigs.key, PLEDGE_DEFAULT_ORGANIZATION_KEY));
    organizationId = resolvePledgeDefaultOrganizationId(rows);
  } catch {
    organizationId = null;
  }
  if (!organizationId) return null;
  return (await eligibleOrganizations(db, [organizationId])).get(organizationId) ?? null;
}

/**
 * The nomination's beneficiaries, primary first. Throws `pledgeRequestErrors.noBeneficiary` when no
 * tier yields an eligible organization.
 */
export async function resolveBeneficiaries(db: Db, podcastId: string, nomineeProfileId: string | null): Promise<ResolvedBeneficiary[]> {
  const own = nomineeProfileId === null ? [] : await assignments(db, podcastId, nomineeProfileId);
  const rows = own.length > 0 ? own : await assignments(db, podcastId, null);

  if (rows.length === 0) {
    const organization = await globalDefaultOrganization(db);
    if (!organization) {
      throw pledgeRequestErrors.noBeneficiary(
        `No beneficiary assignment for podcast ${podcastId} / nominee ${nomineeProfileId ?? "general"}, and no eligible global default is configured`,
      );
    }
    return [
      {
        assignment_id: null,
        set_by_role: "admin",
        position: 1,
        chosen_by: "dlogos",
        is_podcast_default: false,
        source: "global_default",
        organization,
        organization_name_snapshot: organization.name,
        organization_ein_snapshot: organization.ein ?? null,
      },
    ];
  }

  const organizations = await eligibleOrganizations(db, rows.map((row) => row.organizationId));
  const resolved: ResolvedBeneficiary[] = [];
  for (const row of rows) {
    const organization = organizations.get(row.organizationId);
    if (!organization) continue;
    resolved.push({
      assignment_id: row.id,
      source: (row.nomineeProfileId ?? null) === nomineeProfileId ? "nomination" : "podcast_default",
      set_by_role: row.setByRole === "podcaster" ? "podcaster" : "admin",
      position: row.position ?? 1,
      chosen_by: deriveChosenBy({ chosen_by: row.chosenBy, set_by_role: row.setByRole }),
      is_podcast_default: row.nomineeProfileId === null,
      organization,
      organization_name_snapshot: row.organizationNameSnapshot ?? organization.name,
      organization_ein_snapshot: row.organizationEinSnapshot ?? organization.ein ?? null,
    });
  }
  if (resolved.length === 0) {
    throw pledgeRequestErrors.noBeneficiary(
      `Every beneficiary assignment for podcast ${podcastId} / nominee ${nomineeProfileId ?? "general"} points at an organization that is not active and 501c3-verified`,
    );
  }
  return resolved;
}

/**
 * By slugs (the nomination page, the nominate flow, the Admin Hub): the same tiers, behind the
 * nomination's pledging switch. `null` (an outcome, not an error) for an unknown show, a nomination
 * that takes no pledges, or no eligible organization. An unknown nominee slug resolves the show's
 * tiers, as the SQL function did.
 */
export async function findBeneficiariesBySlug(
  db: Db,
  { podcastSlug, nomineeSlug }: { podcastSlug: string; nomineeSlug: string },
): Promise<ResolvedBeneficiary[] | null> {
  const [podcast] = await db.select({ id: podcasts.id }).from(podcasts).where(eq(podcasts.slug, podcastSlug)).limit(1);
  if (!podcast) return null;
  const [nominee] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.slug, nomineeSlug)).limit(1);
  const nomineeProfileId = nominee?.id ?? null;
  if (!(await isNominationPledgeEnabled(db, { podcastId: podcast.id, nomineeProfileId }))) return null;
  try {
    return await resolveBeneficiaries(db, podcast.id, nomineeProfileId);
  } catch (error) {
    if (isAppError(error) && error.code === "pledge_no_beneficiary") return null;
    throw error;
  }
}
