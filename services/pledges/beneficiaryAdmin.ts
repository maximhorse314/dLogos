import { and, asc, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { z } from "zod";
import { nominationBeneficiaries as nb, nominationPledgeClosures as closures, podcasts, profiles, verifiedOrganizations as orgs } from "@/db/schema";
import type { Db } from "@/db/client";
import { getBeneficiaryFreezeOverride } from "@/services/appConfig/beneficiaryFreeze";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { showPledgeEnabled } from "@/lib/pledging/pledgeSwitch";
import { BENEFICIARY_CHOSEN_BY_VALUES, MAX_NOMINATION_BENEFICIARIES, type BeneficiaryChosenBy, type VerifiedOrganization } from "@/interfaces/pledge";
import type { EnrichableOrganization } from "@/lib/pledging/enrichOrganization";
import { countBeneficiaryFreezes } from "./public";
import { pledgeRefusal } from "./refusal";
import { nowIso, pgErrorCode, snakeRow, UNIQUE_VIOLATION } from "./rows";

/**
 * WHO SETS A NOMINATION'S BENEFICIARY (D4/D9): the Admin Hub's Causes (`app/_shared/admin/
 * pledgeHubActions.ts`, dLogos admins only; the gate is the caller's). `set_by_role` carries the
 * podcaster case from day one, so the fan-facing card claims "chosen by the show" only when true.
 *
 * WRITES ARE REFUSED BY THE DATABASE while a pledge for the nomination is LIVE, and forever once one
 * was EVER CHARGED (D9's freeze trigger, `public.pledge_freezes_beneficiary`): `PLD02` is a 409 with
 * its own code, never a 500. `PLD01` is the organization no longer eligible (the race the set-time
 * check cannot see). NOT GATED by the pledge kill-switches: configuring a recipient has to happen
 * BEFORE pledging is unpaused, so a gate would make the pause block its own exit.
 */

const UpsertSchema = z.object({
  podcast_id: z.string().uuid("A podcast id is required"),
  /** Null (or absent) is the show-level default every nomination on the show falls back to. */
  nominee_profile_id: z.string().uuid().nullish(),
  organization_id: z.string().uuid("A verified organization is required"),
  /** The slot, 1..MAX: one row per slot; 1 is the primary. */
  position: z.number().int().min(1).max(MAX_NOMINATION_BENEFICIARIES).default(1),
  chosen_by: z.enum(BENEFICIARY_CHOSEN_BY_VALUES as [BeneficiaryChosenBy, ...BeneficiaryChosenBy[]]).nullish(),
});

const DeleteSchema = z.object({ id: z.string().uuid("An assignment id is required") });

const BENEFICIARY_ORG_REFUSAL = "PLD01";
const BENEFICIARY_FROZEN_REFUSAL = "PLD02";

const nominationKey = (podcastId: string, nomineeProfileId: string | null) => `${podcastId}:${nomineeProfileId ?? "general"}`;
const nominee = (nomineeProfileId: string | null): SQL => (nomineeProfileId === null ? isNull(nb.nomineeProfileId) : eq(nb.nomineeProfileId, nomineeProfileId));

export interface BeneficiaryScope {
  podcastId?: string | null;
  nomineeProfileId?: string | null;
}

/**
 * The assignments in scope (a podcast's rows, or one nomination's), each with whether its
 * organization is still eligible, whether pledges freeze it (and how many), and whether pledging is
 * closed for its nomination; plus the show's pledging switch. A failed freeze count reports every row
 * frozen (it only hides an edit button; the trigger is the authority); a failed closure read reports
 * "not closed" (it only decides whether a re-open button is offered).
 */
export async function listBeneficiaryAssignments(db: Db, scope: BeneficiaryScope): Promise<Record<string, unknown>> {
  const podcastId = scope.podcastId?.trim() || null;
  const nomineeProfileId = scope.nomineeProfileId?.trim() || null;

  const rows = await db
    .select({ row: nb, org: { id: orgs.id, name: orgs.name, ein: orgs.ein, is_active: orgs.isActive, is_501c3_verified: orgs.is501C3Verified } })
    .from(nb)
    .leftJoin(orgs, eq(orgs.id, nb.organizationId))
    .where(podcastId ? and(eq(nb.podcastId, podcastId), nomineeProfileId ? eq(nb.nomineeProfileId, nomineeProfileId) : undefined) : undefined)
    .orderBy(desc(nb.createdAt), asc(nb.position));

  const freeze = await getBeneficiaryFreezeOverride(db);
  const scanPodcastIds = Array.from(new Set<string>([...rows.map((r) => r.row.podcastId), ...(podcastId ? [podcastId] : [])]));

  const freezingByNomination = new Map<string, number>();
  let freezeCountsUnavailable = false;
  if (scanPodcastIds.length > 0) {
    try {
      // Keyed per organization by the trigger's own key; a pledge with no recipient is `none`
      // and counts against every row on its nomination (the trigger's rule).
      for (const row of await countBeneficiaryFreezes(db, scanPodcastIds)) {
        freezingByNomination.set(`${row.podcast_id}:${row.nominee_key}:${row.organization_id ?? "none"}`, row.freezing_pledge_count);
      }
    } catch (countsError) {
      console.error("Beneficiary freeze counts unavailable; reporting every row frozen:", countsError);
      freezeCountsUnavailable = true;
    }
  }
  const freezingCount = (key: string, organizationId: string) => (freezingByNomination.get(`${key}:${organizationId}`) ?? 0) + (freezingByNomination.get(`${key}:none`) ?? 0);
  const isFrozen = (key: string, organizationId: string) => !freeze.overrideActive && (freezeCountsUnavailable || freezingCount(key, organizationId) > 0);
  const isNominationFrozen = (key: string) =>
    !freeze.overrideActive && (freezeCountsUnavailable || Array.from(freezingByNomination.entries()).some(([k, n]) => k.startsWith(`${key}:`) && n > 0));

  const closedNominationKeys = new Set<string>();
  const closedPodcastIds = new Set<string>();
  let closureReadFailed = false;
  if (scanPodcastIds.length > 0) {
    try {
      const closed = await db.select({ podcastId: closures.podcastId, nomineeProfileId: closures.nomineeProfileId }).from(closures).where(and(inArray(closures.podcastId, scanPodcastIds), isNull(closures.reopenedAt)));
      for (const row of closed) {
        if (row.nomineeProfileId === null) closedPodcastIds.add(row.podcastId);
        else closedNominationKeys.add(nominationKey(row.podcastId, row.nomineeProfileId));
      }
    } catch (closureError) {
      console.error("Nomination closures could not be read for the beneficiary list:", closureError);
      closureReadFailed = true;
    }
  }

  let pledgeEnabled: boolean | null = null;
  if (podcastId) {
    try {
      const [[show], gating] = await Promise.all([db.select({ pageConfig: podcasts.pageConfig }).from(podcasts).where(eq(podcasts.id, podcastId)).limit(1), getPledgeGating(db)]);
      // A show with no switch of its own follows `pledge_enabled_by_default`.
      pledgeEnabled = showPledgeEnabled(show?.pageConfig, gating.enabledByDefault);
    } catch (podcastError) {
      console.error("Podcast pledge switch could not be read for the beneficiary list:", podcastError);
    }
  }
  const isPledgingClosed = (podcast: string, nomineeId: string | null) => closedPodcastIds.has(podcast) || closedNominationKeys.has(nominationKey(podcast, nomineeId));

  const assignments = rows.map(({ row, org }) => {
    const key = nominationKey(row.podcastId, row.nomineeProfileId ?? null);
    return {
      ...snakeRow(nb, row),
      verified_organizations: org?.id ? org : null,
      organization_eligible: Boolean(org?.is_active && org?.is_501c3_verified),
      freeze_active: isFrozen(key, row.organizationId),
      committed_pledge_count: freezeCountsUnavailable ? null : freezingCount(key, row.organizationId),
      pledging_closed: isPledgingClosed(row.podcastId, row.nomineeProfileId ?? null),
    };
  });

  return {
    assignments,
    freeze_override_active: freeze.overrideActive,
    environment: freeze.environment,
    freeze_active: podcastId && nomineeProfileId ? isNominationFrozen(nominationKey(podcastId, nomineeProfileId)) : null,
    freeze_report_degraded: freezeCountsUnavailable,
    pledging_closed: podcastId && nomineeProfileId ? isPledgingClosed(podcastId, nomineeProfileId) : null,
    closure_report_degraded: closureReadFailed,
    pledge_enabled: pledgeEnabled,
  };
}

/** Remove one cause. A cause pledges name is refused by the freeze trigger (`beneficiary_frozen`). */
export async function removeBeneficiary(db: Db, raw: unknown): Promise<{ removed: string }> {
  const removal = DeleteSchema.safeParse(raw);
  if (!removal.success) throw pledgeRefusal("invalid_input");
  let removed: { id: string }[];
  try {
    removed = await db.delete(nb).where(eq(nb.id, removal.data.id)).returning({ id: nb.id });
  } catch (error) {
    if (pgErrorCode(error) === BENEFICIARY_FROZEN_REFUSAL) throw pledgeRefusal("beneficiary_frozen");
    throw error;
  }
  if (removed.length === 0) throw pledgeRefusal("beneficiary_not_found");
  return { removed: removal.data.id };
}

/**
 * Fill a slot, or change a filled slot (one row per slot; the organization may sit in only one).
 * The eligibility rule is checked at SET time as well as at resolve time, so the error lands on the
 * admin who caused it, not on a fan's refused pledge. The name and EIN are snapshotted now: they are
 * what the consent will state. Read-then-write, because the uniqueness rule is a functional index.
 * Answers the organization too: the caller's effects fill its picture and mission from every.org
 * (`enrichVerifiedOrganization`, after the response).
 */
export async function assignBeneficiary(
  db: Db,
  input: { body: unknown; adminProfileId: string | null },
): Promise<{ assignment: Record<string, unknown>; created: boolean; organization: EnrichableOrganization }> {
  const validation = UpsertSchema.safeParse(input.body);
  if (!validation.success) {
    throw pledgeRefusal("invalid_input", { issues: validation.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`) });
  }
  const { podcast_id: podcastId, organization_id: organizationId, position } = validation.data;
  const chosenBy = validation.data.chosen_by ?? null;
  const nomineeProfileId = validation.data.nominee_profile_id ?? null;

  const [organization] = await db
    .select()
    .from(orgs)
    .where(and(eq(orgs.id, organizationId), eq(orgs.isActive, true), eq(orgs.is501C3Verified, true)))
    .limit(1);
  if (!organization) throw pledgeRefusal("organization_not_eligible");
  const enrichable = snakeRow(orgs, organization) as unknown as EnrichableOrganization;

  const values = {
    podcastId,
    nomineeProfileId,
    organizationId: organization.id,
    organizationNameSnapshot: organization.name,
    organizationEinSnapshot: organization.ein ?? null,
    setBy: input.adminProfileId,
    setByRole: "admin",
    position,
    chosenBy,
    updatedAt: nowIso(),
  };

  const [current] = await db.select({ id: nb.id }).from(nb).where(and(eq(nb.podcastId, podcastId), eq(nb.position, position), nominee(nomineeProfileId))).limit(1);
  if (current) {
    try {
      const [updated] = await db.update(nb).set(values).where(eq(nb.id, current.id)).returning();
      return { assignment: snakeRow(nb, updated), created: false, organization: enrichable };
    } catch (error) {
      const code = pgErrorCode(error);
      if (code === BENEFICIARY_FROZEN_REFUSAL) throw pledgeRefusal("beneficiary_slot_frozen");
      // Verified a moment ago and not now: the database caught the race the pre-check cannot.
      if (code === BENEFICIARY_ORG_REFUSAL) throw pledgeRefusal("organization_not_eligible");
      if (code === UNIQUE_VIOLATION) throw pledgeRefusal("beneficiary_conflict");
      throw error;
    }
  }
  try {
    const [inserted] = await db.insert(nb).values({ ...values, createdAt: nowIso() }).returning();
    return { assignment: snakeRow(nb, inserted), created: true, organization: enrichable };
  } catch (error) {
    const code = pgErrorCode(error);
    if (code === BENEFICIARY_ORG_REFUSAL) throw pledgeRefusal("organization_not_eligible");
    // Two admins can pass the read together; the unique index lets one win.
    if (code === UNIQUE_VIOLATION) throw pledgeRefusal("beneficiary_conflict");
    throw error;
  }
}

/** Every verified organization (active or not), largest raised first: the Causes picker. */
export async function listAdminOrganizations(db: Db): Promise<VerifiedOrganization[]> {
  const rows = await db.select().from(orgs).orderBy(desc(orgs.totalRaisedCents));
  return rows.map((r) => snakeRow(orgs, r) as unknown as VerifiedOrganization);
}

/** The admin's own profile id for `set_by` (best effort: the column is nullable). */
export async function adminProfileIdOf(db: Db, supabaseUserId: string | null | undefined): Promise<string | null> {
  if (!supabaseUserId) return null;
  const [row] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.supabaseUserId, supabaseUserId)).limit(1);
  return row?.id ?? null;
}
