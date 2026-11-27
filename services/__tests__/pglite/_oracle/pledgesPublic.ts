// FROZEN ORACLE (2026-10-20, base 27a535fe0): the pre-refactor implementation, kept only so the parity test
// (nominationLiveParity.pglite.ts) proves the refactored reads return the same bytes. Never import it from app code.
// Updated on merging develop (ce7ade4fe): BLD-2578 (#2563) stamps a signer's boost/pledge with its own time
// (`lastAt`, rows' `boosted_at` / `pledged_at`), the intended new behaviour; nothing else changed.
import { and, asc, desc, eq, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";
import { alias, type PgColumn } from "drizzle-orm/pg-core";
import { podcastPledges as pp, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import type { PledgeStats } from "@/interfaces/pledge";
import type { PledgeLeaderboardRow } from "@/lib/pledging/leaderboard";
import { iso } from "@/services/discovery/rows";
import { AppError, logEvent } from "@/lib/errors";
import type { NominationSubject, SignerMoney, SignerMoneyFlags } from "@/services/nominations/types";
import type { FrozenPledgeReads } from "./types";
import { getBoostedProfileIds } from "./boosts";
import { countsPublicly, freezesBeneficiary, isNominationPledgeEnabled, onLeaderboard } from "@/services/pledges/predicates";

/**
 * THE PUBLIC PLEDGE READS, on Drizzle. Each is the SQL function named on it, row for row (the
 * parity tests run both). Totals count money (`countsPublicly`: private and curable-declined
 * included); anything that NAMES a backer reads `onLeaderboard` (public, live or charged). Rows keep
 * the functions' snake_case shape so their mappers are unchanged; timestamps are ISO.
 */

const num = (value: unknown) => Number(value ?? 0);

/** The pledge's nominee, by profile id (a person's identity; the X handle is display only). */
function nomineeScope(nomineeProfileId: string | null | undefined): SQL | undefined {
  return nomineeProfileId ? eq(pp.nomineeProfileId, nomineeProfileId) : undefined;
}

/** "First Last", else the username, else a name the backer typed that is not an email, else "A backer". */
const backerName = (person: { firstName: PgColumn; lastName: PgColumn; username: PgColumn }, typed: SQL | PgColumn) =>
  sql<string>`coalesce(
    nullif(trim(concat_ws(' ', ${person.firstName}, ${person.lastName})), ''),
    nullif(trim(${person.username}), ''),
    case when ${typed} is not null and position('@' in ${typed}) = 0 then nullif(trim(${typed}), '') end,
    'A backer')`;

/**
 * `get_nomination_pledge_leaderboard`: one row per named backer (a pledge with no backer is its own
 * row), ranked by total, then first pledge, then key; `is_founder` marks the earliest countable
 * pledge; `named_backer_total` the board's full size before the limit.
 */
export async function getPledgeLeaderboard(
  db: Db,
  { podcastId, nomineeProfileId, limit = 10 }: { podcastId: string; nomineeProfileId: string; limit?: number },
): Promise<PledgeLeaderboardRow[]> {
  const scope = and(eq(pp.podcastId, podcastId), eq(pp.nomineeProfileId, nomineeProfileId));
  const backerKey = sql`coalesce(${pp.backerId}::text, 'pledge:' || ${pp.id}::text)`;
  const board = db
    .select({
      backerId: sql<string | null>`${pp.backerId}`.as("board_backer_id"),
      backerKey: sql<string>`${backerKey}`.as("board_backer_key"),
      totalCents: sql<string>`sum(${pp.totalAmountCents})::bigint`.as("board_total_cents"),
      earliestAt: sql<string>`min(${pp.createdAt})`.as("board_earliest_at"),
      snapshotName: sql<string | null>`(array_agg(${pp.customerName} order by ${pp.createdAt} asc))[1]`.as("board_snapshot_name"),
    })
    .from(pp)
    .where(and(scope, onLeaderboard()))
    .groupBy(pp.backerId, backerKey)
    .as("board");
  const firstCounted = sql`(select min(${pp.createdAt}) from ${pp} where ${and(scope, countsPublicly())})`;
  const order = [desc(board.totalCents), asc(board.earliestAt), asc(board.backerKey)];
  const rows = await db
    .select({
      rank: sql<number>`(row_number() over (order by ${board.totalCents} desc, ${board.earliestAt} asc, ${board.backerKey} asc))::int`,
      backerId: board.backerId,
      displayName: backerName(profiles, sql`${board.snapshotName}`),
      avatarUrl: profiles.imageUrl,
      totalCents: board.totalCents,
      earliestAt: board.earliestAt,
      isFounder: sql<boolean>`(${board.earliestAt} = ${firstCounted})`,
      namedTotal: sql<string>`count(*) over ()`,
    })
    .from(board)
    .leftJoin(profiles, eq(profiles.id, board.backerId))
    .orderBy(...order)
    .limit(Math.min(Math.max(limit ?? 10, 1), 100));
  return rows.map((r) => ({
    rank: num(r.rank),
    backer_id: r.backerId,
    display_name: r.displayName,
    avatar_url: r.avatarUrl,
    total_amount_cents: num(r.totalCents),
    first_pledged_at: iso(r.earliestAt) ?? "",
    is_founder: r.isFounder === true,
    named_backer_total: num(r.namedTotal),
  }));
}

export interface NominationPagePledging {
  pledge_enabled: boolean;
  podcast_id: string | null;
  nominee_profile_id: string | null;
  board: PledgeLeaderboardRow[];
}

/**
 * `get_nomination_page_pledging`: the slug-addressed front door to the leaderboard, gated on the
 * nomination's pledging switch (`nomination_pledge_enabled`). Off, or an unknown nominee: no board.
 */
export async function getNominationPagePledging(
  db: Db,
  { podcastSlug, nomineeSlug, limit = 10 }: { podcastSlug: string; nomineeSlug: string; limit?: number },
): Promise<NominationPagePledging> {
  // The two slugs in one round trip (each lookup is its own query).
  const [[podcast], [nominee]] = await Promise.all([
    db.select({ id: podcasts.id }).from(podcasts).where(eq(podcasts.slug, podcastSlug)).limit(1),
    db.select({ id: profiles.id }).from(profiles).where(eq(profiles.slug, nomineeSlug)).limit(1),
  ]);
  if (!podcast) return { pledge_enabled: false, podcast_id: null, nominee_profile_id: null, board: [] };
  const nomineeProfileId = nominee?.id ?? null;
  const enabled = await isNominationPledgeEnabled(db, { podcastId: podcast.id, nomineeProfileId });
  if (!enabled || !nomineeProfileId) return { pledge_enabled: enabled, podcast_id: podcast.id, nominee_profile_id: nomineeProfileId, board: [] };
  return {
    pledge_enabled: true,
    podcast_id: podcast.id,
    nominee_profile_id: nomineeProfileId,
    board: await getPledgeLeaderboard(db, { podcastId: podcast.id, nomineeProfileId, limit }),
  };
}

/**
 * `get_public_podcast_pledge_stats`: a nomination's countable money (private backers included,
 * counted, never named). By the nominee's profile id, else the whole show.
 */
export async function getPublicPledgeTotals(
  db: Db,
  { podcastId, nomineeProfileId }: { podcastId: string; nomineeProfileId?: string | null },
): Promise<PledgeStats> {
  const [row] = await db
    .select({
      total: sql<string>`coalesce(sum(${pp.totalAmountCents}), 0)::bigint`,
      count: sql<string>`count(*)::bigint`,
      backers: sql<string>`count(distinct ${pp.backerId})::bigint`,
      privateBackers: sql<string>`(count(distinct ${pp.backerId}) filter (where ${pp.isPublic} is false))::bigint`,
    })
    .from(pp)
    .where(and(eq(pp.podcastId, podcastId), countsPublicly(), nomineeScope(nomineeProfileId)));
  return {
    total_amount_cents: num(row?.total),
    pledge_count: num(row?.count),
    unique_backers: num(row?.backers),
    private_backer_count: num(row?.privateBackers),
  };
}

/**
 * A nomination's public pledge totals by its nominee's profile id (S9). No nominee is
 * `invalid_input`, never the whole show (a show-wide total would credit one guest with every backer).
 */
export async function getPublicPledgeStats(db: Db, { podcastId, nomineeProfileId }: { podcastId: string; nomineeProfileId?: string | null }): Promise<PledgeStats> {
  const nominee = nomineeProfileId?.trim() || null;
  if (!podcastId || !nominee) throw new AppError("invalid_input");
  return getPublicPledgeTotals(db, { podcastId, nomineeProfileId: nominee });
}

/**
 * `get_podcast_pledge_stats` (the product API's snapshot): confirmed pledges on a show, optionally
 * for one nominee (by profile id). Status `confirmed` only, as the function reads it.
 */
export async function getConfirmedPledgeTotal(
  db: Db,
  { podcastId, nomineeProfileId }: { podcastId: string; nomineeProfileId?: string | null },
): Promise<{ total_amount_cents: number; pledge_count: number; unique_backers: number }> {
  const [row] = await db
    .select({
      total: sql<string>`coalesce(sum(${pp.totalAmountCents}), 0)::bigint`,
      count: sql<string>`count(*)::bigint`,
      backers: sql<string>`count(distinct ${pp.backerId})::bigint`,
    })
    .from(pp)
    .where(and(eq(pp.podcastId, podcastId), eq(pp.status, "confirmed"), nomineeProfileId ? eq(pp.nomineeProfileId, nomineeProfileId) : undefined));
  return { total_amount_cents: num(row?.total), pledge_count: num(row?.count), unique_backers: num(row?.backers) };
}

export interface NominationPledgeTotalsRow {
  podcast_id: string;
  nominee_profile_id: string | null;
  nominee_slug: string | null;
  total_amount_cents: number;
  backer_count: number;
}

/**
 * `get_nomination_pledge_totals`: a grid's per-nomination totals in one read, by shows and/or
 * nominees (an empty list is "any"; both empty answers nothing).
 */
export async function listNominationPledgeTotals(
  db: Db,
  { podcastIds = [], nomineeProfileIds = [] }: { podcastIds?: string[]; nomineeProfileIds?: string[] },
): Promise<NominationPledgeTotalsRow[]> {
  if (podcastIds.length === 0 && nomineeProfileIds.length === 0) return [];
  const nominee = alias(profiles, "nom");
  const rows = await db
    .select({
      podcastId: pp.podcastId,
      nomineeProfileId: pp.nomineeProfileId,
      nomineeSlug: sql<string | null>`max(${nominee.slug})`,
      total: sql<string>`coalesce(sum(${pp.totalAmountCents}), 0)::bigint`,
      backers: sql<string>`count(distinct ${pp.backerId})::bigint`,
    })
    .from(pp)
    .leftJoin(nominee, eq(nominee.id, pp.nomineeProfileId))
    .where(
      and(
        countsPublicly(),
        podcastIds.length > 0 ? inArray(pp.podcastId, podcastIds) : undefined,
        nomineeProfileIds.length > 0 ? inArray(pp.nomineeProfileId, nomineeProfileIds) : undefined,
      ),
    )
    .groupBy(pp.podcastId, pp.nomineeProfileId);
  return rows.map((r) => ({
    podcast_id: r.podcastId,
    nominee_profile_id: r.nomineeProfileId,
    nominee_slug: r.nomineeSlug,
    total_amount_cents: num(r.total),
    backer_count: num(r.backers),
  }));
}

/** `get_public_nomination_pledge_totals_by_cause`: what each cause on a nomination has been pledged. */
export async function getPledgeTotalsByCause(
  db: Db,
  { podcastId, nomineeProfileId }: { podcastId: string; nomineeProfileId: string },
): Promise<{ organization_id: string; total_amount_cents: number; unique_backers: number }[]> {
  const rows = await db
    .select({
      organizationId: pp.recipientOrganizationId,
      total: sql<string>`coalesce(sum(${pp.totalAmountCents}), 0)::bigint`,
      backers: sql<string>`count(distinct ${pp.backerId})::bigint`,
    })
    .from(pp)
    .where(and(eq(pp.podcastId, podcastId), eq(pp.nomineeProfileId, nomineeProfileId), isNotNull(pp.recipientOrganizationId), countsPublicly()))
    .groupBy(pp.recipientOrganizationId);
  return rows.map((r) => ({ organization_id: r.organizationId as string, total_amount_cents: num(r.total), unique_backers: num(r.backers) }));
}

export interface PublicPledgeActivityRow {
  pledge_id: string;
  backer_id: string | null;
  display_name: string;
  avatar_url: string | null;
  total_amount_cents: number;
  created_at: string | null;
  podcast_id: string;
  podcast_name: string | null;
  podcast_slug: string | null;
  nominee_profile_id: string | null;
  nominee_name: string | null;
  nominee_slug: string | null;
  nominee_x_handle: string | null;
}

/**
 * `get_public_pledge_activity`: what may be published of pledges, newest first (public, live or
 * charged only), across the site, one show, or one nomination (by the nominee's profile id).
 * Limit 1–50 (default 10).
 */
export async function listPublicPledgeActivity(
  db: Db,
  { limit = 10, podcastId, nomineeProfileId }: { limit?: number | null; podcastId?: string | null; nomineeProfileId?: string | null } = {},
): Promise<PublicPledgeActivityRow[]> {
  const backer = alias(profiles, "backer");
  const nominee = alias(profiles, "nom");
  const rows = await db
    .select({
      pledgeId: pp.id,
      backerId: pp.backerId,
      displayName: backerName(backer, pp.customerName),
      avatarUrl: backer.imageUrl,
      total: pp.totalAmountCents,
      createdAt: pp.createdAt,
      podcastId: pp.podcastId,
      podcastName: podcasts.name,
      podcastSlug: podcasts.slug,
      nomineeProfileId: pp.nomineeProfileId,
      nomineeName: sql<string | null>`coalesce(nullif(trim(concat_ws(' ', ${nominee.firstName}, ${nominee.lastName})), ''), nullif(trim(${nominee.username}), ''), ${nominee.xHandle})`,
      nomineeSlug: nominee.slug,
      nomineeXHandle: nominee.xHandle,
    })
    .from(pp)
    .leftJoin(backer, eq(backer.id, pp.backerId))
    .leftJoin(nominee, eq(nominee.id, pp.nomineeProfileId))
    .leftJoin(podcasts, eq(podcasts.id, pp.podcastId))
    .where(and(onLeaderboard(), podcastId ? eq(pp.podcastId, podcastId) : undefined, nomineeScope(nomineeProfileId)))
    .orderBy(desc(pp.createdAt))
    .limit(Math.min(Math.max(limit ?? 10, 1), 50));
  return rows.map((r) => ({
    pledge_id: r.pledgeId,
    backer_id: r.backerId,
    display_name: r.displayName,
    avatar_url: r.avatarUrl,
    total_amount_cents: num(r.total),
    created_at: iso(r.createdAt),
    podcast_id: r.podcastId,
    podcast_name: r.podcastName,
    podcast_slug: r.podcastSlug,
    nominee_profile_id: r.nomineeProfileId,
    nominee_name: r.nomineeName,
    nominee_slug: r.nomineeSlug,
    nominee_x_handle: r.nomineeXHandle,
  }));
}

/**
 * `get_nomination_pledged_profile_ids`: which of these signers pledged BY NAME on the pair, with
 * their summed cents and their latest pledge's time. Nothing when the nomination takes no pledges
 * or no ids are given.
 */
export async function getPledgedProfileIds(
  db: Db,
  { podcastId, nomineeProfileId, profileIds }: { podcastId: string; nomineeProfileId: string; profileIds: string[] },
): Promise<Map<string, SignerMoney>> {
  if (profileIds.length === 0) return new Map();
  if (!(await isNominationPledgeEnabled(db, { podcastId, nomineeProfileId }))) return new Map();
  const rows = await db
    .select({ profileId: pp.backerId, cents: sql<string>`sum(${pp.totalAmountCents})::bigint`, lastAt: sql<string | null>`max(${pp.createdAt})` })
    .from(pp)
    .where(and(eq(pp.podcastId, podcastId), eq(pp.nomineeProfileId, nomineeProfileId), inArray(pp.backerId, profileIds), onLeaderboard()))
    .groupBy(pp.backerId);
  return new Map(rows.map((r) => [r.profileId as string, { cents: num(r.cents), lastAt: iso(r.lastAt) }]));
}

/**
 * `nomination_beneficiary_freeze_counts_by_org`: per show, nominee key (`general` for the show
 * level) and organization, how many pledges pin that cause (`pledge_freezes_beneficiary`).
 */
export async function countBeneficiaryFreezes(
  db: Db,
  podcastIds: string[],
): Promise<{ podcast_id: string; nominee_key: string; organization_id: string | null; freezing_pledge_count: number }[]> {
  if (podcastIds.length === 0) return [];
  const nomineeKey = sql<string>`coalesce(${pp.nomineeProfileId}::text, 'general')`;
  const rows = await db
    .select({ podcastId: pp.podcastId, nomineeKey, organizationId: pp.recipientOrganizationId, count: sql<string>`count(*)` })
    .from(pp)
    .where(and(inArray(pp.podcastId, podcastIds), freezesBeneficiary()))
    .groupBy(pp.podcastId, nomineeKey, pp.recipientOrganizationId);
  return rows.map((r) => ({ podcast_id: r.podcastId, nominee_key: r.nomineeKey, organization_id: r.organizationId, freezing_pledge_count: num(r.count) }));
}

/**
 * Which of these signers boosted or pledged by name on the pair (the supporter rows' money flags),
 * with their summed cents and latest time. Best-effort: a failed read leaves its flags off and is logged.
 */
export async function getSignerMoneyFlags(
  db: Db,
  { podcastId, nomineeProfileId, signerIds, read = { boosted: true, pledged: true } }: NominationSubject & { signerIds: string[]; read?: { boosted: boolean; pledged: boolean } },
): Promise<SignerMoneyFlags> {
  const subject = { podcastId, nomineeProfileId, profileIds: signerIds };
  const [boosted, pledged] = await Promise.allSettled([
    read.boosted ? getBoostedProfileIds(db, subject) : Promise.resolve(new Map<string, SignerMoney>()),
    read.pledged ? getPledgedProfileIds(db, subject) : Promise.resolve(new Map<string, SignerMoney>()),
  ]);
  const settled = (label: string, result: PromiseSettledResult<Map<string, SignerMoney>>) => {
    if (result.status === "fulfilled") return result.value;
    logEvent("warn", `[pledges] ${label} signer flags failed`, { podcastId, error: result.reason });
    return new Map<string, SignerMoney>();
  };
  return { boosted: settled("boosted", boosted), pledged: settled("pledged", pledged) };
}

/** The money reads the nomination page's bundles take (`services/nominations` `FrozenPledgeReads`), on Drizzle. */
export function nominationPageMoneyReads(db: Db): FrozenPledgeReads {
  return {
    pledgeStats: (subject) => getPublicPledgeStats(db, subject),
    signerFlags: (subject, signerIds, read) => getSignerMoneyFlags(db, { ...subject, signerIds, read }),
  };
}
