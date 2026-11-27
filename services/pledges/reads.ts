import { and, eq, isNotNull } from "drizzle-orm";
import { podcastPledges, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import type { PledgeContract, VerifiedOrganization } from "@/interfaces/pledge";
import { backerPledgeRef, listActiveOrganizations, listBackerPledgeContracts, readBackerPledgeDetail, type PledgeDetail } from "./contract";

/** The backer's own reads, on Drizzle. Every read is scoped by the caller's verified profile id; a failed read throws. */

export type { PledgeDetail };

export interface BackerProfile {
  /** The fan's profile, verified from their Supabase access token (`guard` `fanToken`). */
  profileId: string;
}

export async function listBackerPledges(db: Db, { profileId }: BackerProfile): Promise<PledgeContract[]> {
  return listBackerPledgeContracts(db, profileId);
}

/** One of the backer's pledges with its transactions and timeline; someone else's is `pledge_not_found`. */
export async function getBackerPledgeDetail(db: Db, { profileId, pledgeId }: BackerProfile & { pledgeId: string }): Promise<PledgeDetail> {
  return readBackerPledgeDetail(db, profileId, pledgeId);
}

/**
 * The pledge a backer's dashboard opens on, with its ledger and timeline: `selected` when it is theirs,
 * else their newest (the list's first row). One wave (`backerPledgeRef`); `pledge_not_found` for a
 * backer with no pledge.
 */
export async function getSelectedBackerPledgeDetail(db: Db, { profileId, selected }: BackerProfile & { selected: string | null }): Promise<PledgeDetail> {
  return readBackerPledgeDetail(db, profileId, backerPledgeRef(profileId, selected, true));
}

/** The public directory of active verified organizations (beneficiary logos). */
export async function listVerifiedOrganizations(db: Db): Promise<VerifiedOrganization[]> {
  return listActiveOrganizations(db);
}

/**
 * Nominee profile id → slug for every nominee the backer pledged to (the pledge contract carries no
 * slug), keyed by the backer, so it is read beside their pledge list rather than after it.
 */
export async function listBackerNomineeSlugs(db: Db, { profileId }: BackerProfile): Promise<Record<string, string>> {
  const rows = await db
    .selectDistinct({ id: profiles.id, slug: profiles.slug })
    .from(podcastPledges)
    .innerJoin(profiles, eq(profiles.id, podcastPledges.nomineeProfileId))
    .where(and(eq(podcastPledges.backerId, profileId), isNotNull(profiles.slug)));
  const out: Record<string, string> = {};
  for (const row of rows) if (row.slug) out[row.id] = row.slug;
  return out;
}

export interface PledgesDashboard {
  pledges: PledgeContract[];
  organizations: VerifiedOrganization[];
  /** Nominee profile id → slug, for the links (the pledge contract carries no slug). */
  nomineeSlugs: Record<string, string>;
  /**
   * The pledge the dashboard opens on, with its ledger and timeline: `selected` when it is the
   * backer's, else their newest (the list's first row); null for a backer with no pledge, or when
   * this read failed (the dashboard then reads it on its own).
   */
  selected: PledgeDetail | null;
}

/**
 * The backer's dashboard in one wave: their pledges, the beneficiaries' directory (logos), the
 * nominees' slugs and the selected pledge's detail, each statement keyed by what the call already has
 * (the backer, the deep-linked id). A failed directory, slug or detail read costs the logos, the links
 * or the detail's first paint only.
 */
export async function getPledgesDashboard(db: Db, input: BackerProfile & { selected?: string | null }): Promise<PledgesDashboard> {
  const [pledges, organizations, nomineeSlugs, selected] = await Promise.all([
    listBackerPledges(db, input),
    listVerifiedOrganizations(db).catch(() => []),
    listBackerNomineeSlugs(db, input).catch(() => ({})),
    getSelectedBackerPledgeDetail(db, { profileId: input.profileId, selected: input.selected ?? null }).catch(() => null),
  ]);
  return { pledges, organizations, nomineeSlugs, selected };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Whether `pledgeId` is the backer's own confirmed pledge on the pair: the fact a step needs
 * before it says "your pledge is recorded" (an id in a URL proves nothing on its own).
 */
export async function hasConfirmedBackerPledge(
  db: Db,
  subject: { profileId: string; pledgeId: string; podcastId: string; nomineeProfileId: string },
): Promise<boolean> {
  if (!UUID.test(subject.pledgeId)) return false;
  const rows = await db
    .select({ id: podcastPledges.id })
    .from(podcastPledges)
    .where(
      and(
        eq(podcastPledges.id, subject.pledgeId),
        eq(podcastPledges.backerId, subject.profileId),
        eq(podcastPledges.podcastId, subject.podcastId),
        eq(podcastPledges.nomineeProfileId, subject.nomineeProfileId),
        eq(podcastPledges.status, "confirmed"),
      ),
    )
    .limit(1);
  return rows.length > 0;
}
