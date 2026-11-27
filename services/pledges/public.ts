import { and, asc, desc, eq, inArray, isNotNull, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { alias, type PgColumn } from "drizzle-orm/pg-core";
import { podcastPledges as pp, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { isoText, jsonObject, rowColumns, rowOf, type IdRef } from "@/db/bundle";
import type { PledgeStats } from "@/interfaces/pledge";
import type { PledgeLeaderboardRow } from "@/lib/pledging/leaderboard";
import { iso } from "@/services/discovery/rows";
import { AppError } from "@/lib/errors";
import type { SignerMoney } from "@/services/nominations/types";
import { countsPublicly, freezesBeneficiary, isNominationPledgeEnabled, onLeaderboard } from "./predicates";

/**
 * THE PUBLIC PLEDGE READS, on Drizzle. Each is the SQL function named on it, row for row (the
 * parity tests run both). Totals count money (`countsPublicly`: private and curable-declined
 * included); anything that NAMES a backer reads `onLeaderboard` (public, live or charged). Rows keep
 * the functions' snake_case shape so their mappers are unchanged; timestamps are ISO.
 */

const num = (value: unknown) => Number(value ?? 0);

/** The pledge's nominee, by profile id (a person's identity; the X handle is display only). */
function nomineeScope(nomineeProfileId: IdRef | null | undefined): SQL | undefined {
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
 * THE PLEDGE LEADERBOARD (builder, `db/bundle.ts`), `get_nomination_pledge_leaderboard`: one row per
 * named backer (a pledge with no backer is its own row), ranked by total, then first pledge, then key;
 * `is_founder` marks the earliest countable pledge; `named_backer_total` the board's full size before
 * the limit (1–100, default 10). Rows are `PledgeLeaderboardRow`s.
 */
export function pledgeLeaderboardQuery(db: Db, { podcastId, nomineeProfileId, limit = 10 }: { podcastId: IdRef; nomineeProfileId: IdRef; limit?: number }) {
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
  // The board's page first (sort keys only), then the names, photos and JSON for its rows alone.
  const top = db
    .select({ backerId: board.backerId, backerKey: board.backerKey, totalCents: board.totalCents, earliestAt: board.earliestAt, snapshotName: board.snapshotName })
    .from(board)
    .orderBy(desc(board.totalCents), asc(board.earliestAt), asc(board.backerKey))
    .limit(Math.min(Math.max(limit ?? 10, 1), 100))
    .as("page");
  const firstCounted = sql`(select min(${pp.createdAt}) from ${pp} where ${and(scope, countsPublicly())})`;
  const namedTotal = sql`(select count(distinct ${backerKey}) from ${pp} where ${and(scope, onLeaderboard())})`;
  const order = [desc(top.totalCents), asc(top.earliestAt), asc(top.backerKey)];
  const row = jsonObject({
    rank: sql`(row_number() over (order by ${sql.join(order, sql`, `)}))::int`,
    backer_id: sql`${top.backerId}`,
    display_name: backerName(profiles, sql`${top.snapshotName}`),
    avatar_url: profiles.imageUrl,
    total_amount_cents: sql`${top.totalCents}`,
    first_pledged_at: sql`coalesce(${isoText(sql`${top.earliestAt}`)}, '')`,
    is_founder: sql`coalesce(${top.earliestAt} = ${firstCounted}, false)`,
    named_backer_total: namedTotal,
  });
  return db.select(rowColumns(row, order)).from(top).leftJoin(profiles, eq(profiles.id, top.backerId)).orderBy(...order);
}

/** The pledge leaderboard (`pledgeLeaderboardQuery`): one statement. */
export async function getPledgeLeaderboard(db: Db, query: { podcastId: string; nomineeProfileId: string; limit?: number }): Promise<PledgeLeaderboardRow[]> {
  return (await pledgeLeaderboardQuery(db, query)).map(rowOf<PledgeLeaderboardRow>);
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

/** The page's pledge board from the leaderboard's rows (`pledgeLeaderboardQuery`, mapped); `enabled` is the nomination's pledging switch. */
export function toNominationPagePledging(
  { podcastId, nomineeProfileId, enabled }: { podcastId: string; nomineeProfileId: string; enabled: boolean },
  board: PledgeLeaderboardRow[] | null,
): NominationPagePledging {
  return { pledge_enabled: enabled, podcast_id: podcastId, nominee_profile_id: nomineeProfileId, board: enabled ? (board ?? []) : [] };
}

/**
 * The page's pledge board by ids: `getNominationPagePledging` without the slug lookups and the switch
 * read (`enabled` is the nomination's pledging switch, which the page already holds). One statement,
 * none while pledging is off.
 */
export async function getNominationPledgeBoard(
  db: Db,
  query: { podcastId: string; nomineeProfileId: string; enabled: boolean; limit?: number },
): Promise<NominationPagePledging> {
  return toNominationPagePledging(query, query.enabled ? await getPledgeLeaderboard(db, query) : null);
}

/**
 * THE PUBLIC PLEDGE TOTALS RULE (builder, `db/bundle.ts`): a nomination's countable money as one JSON
 * object in `PledgeStats`' shape (private backers included, counted, never named). By the nominee's
 * profile id, else the whole show. Ids may be columns of an outer query (a bundle's head row).
 */
export function publicPledgeTotalsQuery(db: Db, { podcastId, nomineeProfileId }: { podcastId: IdRef | PgColumn; nomineeProfileId?: IdRef | PgColumn | null }) {
  return db
    .select({
      stats: sql<PledgeStats>`json_build_object(
        'total_amount_cents', coalesce(sum(${pp.totalAmountCents}), 0)::bigint,
        'pledge_count', count(*)::bigint,
        'unique_backers', count(distinct ${pp.backerId})::bigint,
        'private_backer_count', (count(distinct ${pp.backerId}) filter (where ${pp.isPublic} is false))::bigint)`.as("stats"),
    })
    .from(pp)
    .where(and(eq(pp.podcastId, podcastId), countsPublicly(), nomineeProfileId ? eq(pp.nomineeProfileId, nomineeProfileId) : undefined));
}

/** `get_public_podcast_pledge_stats` (`publicPledgeTotalsQuery`): one statement. */
export async function getPublicPledgeTotals(
  db: Db,
  { podcastId, nomineeProfileId }: { podcastId: string; nomineeProfileId?: string | null },
): Promise<PledgeStats> {
  const [row] = await publicPledgeTotalsQuery(db, { podcastId, nomineeProfileId });
  const stats = row?.stats;
  return {
    total_amount_cents: num(stats?.total_amount_cents),
    pledge_count: num(stats?.pledge_count),
    unique_backers: num(stats?.unique_backers),
    private_backer_count: num(stats?.private_backer_count),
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

/** Which nominations a grid's money read covers: shows and/or nominees (an empty list is "any"), or a pairs subquery. */
export interface NominationTotalsScope {
  /** Show ids, or expressions the statement resolves (`IdRef`, a slug's lookup). */
  podcastIds?: readonly IdRef[];
  nomineeProfileIds?: readonly IdRef[];
  /** `(podcast_id, nominee_profile_id)` rows of a subquery the statement reads (a grid's own set). */
  pairs?: SQL;
  /** Show ids a subquery of the statement selects (every show a ranking in the same statement lists), as `podcastIds`. */
  podcastsIn?: SQL;
}

/** Nothing to read: no show, no nominee and no pairs (the runners answer nothing without a query). */
export const coversNothing = ({ podcastIds = [], nomineeProfileIds = [], pairs, podcastsIn }: NominationTotalsScope) =>
  podcastIds.length === 0 && nomineeProfileIds.length === 0 && !pairs && !podcastsIn;

/** `column` is one of `ids` (ids or `IdRef` expressions); undefined for none. */
export function anyOf(column: PgColumn, ids: readonly IdRef[]): SQL | undefined {
  if (ids.length === 0) return undefined;
  if (ids.every((id) => typeof id === "string")) return inArray(column, ids as string[]);
  return or(...ids.map((id) => eq(column, id)));
}

/**
 * THE GRID PLEDGE TOTALS RULE (builder), `get_nomination_pledge_totals`: countable money per
 * (show, nominee), with the nominee's slug, over the scope. Rows map with `toNominationPledgeTotalsRow`.
 */
export function nominationPledgeTotalsQuery(db: Db, scope: NominationTotalsScope) {
  const nominee = alias(profiles, "nom");
  return db
    .select({
      podcastId: sql<string>`${pp.podcastId}`.as("podcastId"),
      nomineeProfileId: sql<string | null>`${pp.nomineeProfileId}`.as("nomineeProfileId"),
      nomineeSlug: sql<string | null>`max(${nominee.slug})`.as("nomineeSlug"),
      total: sql<string>`coalesce(sum(${pp.totalAmountCents}), 0)::bigint`.as("total"),
      backers: sql<string>`count(distinct ${pp.backerId})::bigint`.as("backers"),
    })
    .from(pp)
    .leftJoin(nominee, eq(nominee.id, pp.nomineeProfileId))
    .where(
      and(
        countsPublicly(),
        anyOf(pp.podcastId, scope.podcastIds ?? []),
        scope.podcastsIn ? sql`${pp.podcastId} in (${scope.podcastsIn})` : undefined,
        anyOf(pp.nomineeProfileId, scope.nomineeProfileIds ?? []),
        scope.pairs ? sql`(${pp.podcastId}, ${pp.nomineeProfileId}) in (${scope.pairs})` : undefined,
      ),
    )
    .groupBy(pp.podcastId, pp.nomineeProfileId);
}

/** A `nominationPledgeTotalsQuery` row (awaited, or inside JSON) in the grid's shape. */
export function toNominationPledgeTotalsRow(r: { podcastId: string; nomineeProfileId: string | null; nomineeSlug: string | null; total: unknown; backers: unknown }): NominationPledgeTotalsRow {
  return {
    podcast_id: r.podcastId,
    nominee_profile_id: r.nomineeProfileId,
    nominee_slug: r.nomineeSlug,
    total_amount_cents: num(r.total),
    backer_count: num(r.backers),
  };
}

/**
 * `get_nomination_pledge_totals`: a grid's per-nomination totals in one read, by shows and/or
 * nominees (an empty list is "any"; both empty answers nothing), or a pairs subquery.
 */
export async function listNominationPledgeTotals(db: Db, scope: NominationTotalsScope): Promise<NominationPledgeTotalsRow[]> {
  if (coversNothing(scope)) return [];
  return (await nominationPledgeTotalsQuery(db, scope)).map(toNominationPledgeTotalsRow);
}

export interface CausePledgeTotalRow {
  organization_id: string;
  total_amount_cents: number;
  unique_backers: number;
}

/**
 * PER-CAUSE TOTALS (builder, `db/bundle.ts`), `get_public_nomination_pledge_totals_by_cause`: what each
 * cause on a nomination has been pledged (countable money), by organization id.
 */
export function pledgeTotalsByCauseQuery(db: Db, { podcastId, nomineeProfileId }: { podcastId: IdRef; nomineeProfileId: IdRef }) {
  const row = jsonObject({
    organization_id: pp.recipientOrganizationId,
    total_amount_cents: sql`coalesce(sum(${pp.totalAmountCents}), 0)::bigint`,
    unique_backers: sql`count(distinct ${pp.backerId})::bigint`,
  });
  return db
    .select(rowColumns(row, [asc(pp.recipientOrganizationId)]))
    .from(pp)
    .where(and(eq(pp.podcastId, podcastId), eq(pp.nomineeProfileId, nomineeProfileId), isNotNull(pp.recipientOrganizationId), countsPublicly()))
    .groupBy(pp.recipientOrganizationId)
    .orderBy(asc(pp.recipientOrganizationId));
}

/** What each cause on a nomination has been pledged (`pledgeTotalsByCauseQuery`): one statement. */
export async function getPledgeTotalsByCause(db: Db, query: { podcastId: string; nomineeProfileId: string }): Promise<CausePledgeTotalRow[]> {
  return (await pledgeTotalsByCauseQuery(db, query)).map(rowOf<CausePledgeTotalRow>);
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
 * PUBLISHABLE PLEDGE ACTIVITY (builder, `db/bundle.ts`), `get_public_pledge_activity`: what may be
 * published of pledges, newest first (public, live or charged only), across the site, one show, or
 * one nomination (by the nominee's profile id). Limit 1–50 (default 10).
 */
export function publicPledgeActivityQuery(
  db: Db,
  { limit = 10, podcastId, nomineeProfileId }: { limit?: number | null; podcastId?: IdRef | null; nomineeProfileId?: IdRef | null } = {},
) {
  const backer = alias(profiles, "backer");
  const nominee = alias(profiles, "nom");
  // The page first (newest first; the id only orders a tie, which the function left to the plan),
  // then the names and the JSON for its rows alone.
  const page = db
    .select({ id: pp.id, created_at: pp.createdAt })
    .from(pp)
    .where(and(onLeaderboard(), podcastId ? eq(pp.podcastId, podcastId) : undefined, nomineeScope(nomineeProfileId)))
    .orderBy(desc(pp.createdAt), asc(pp.id))
    .limit(Math.min(Math.max(limit ?? 10, 1), 50))
    .as("page");
  const row = jsonObject({
    pledge_id: pp.id,
    backer_id: pp.backerId,
    display_name: backerName(backer, pp.customerName),
    avatar_url: backer.imageUrl,
    total_amount_cents: pp.totalAmountCents,
    created_at: isoText(pp.createdAt),
    podcast_id: pp.podcastId,
    podcast_name: podcasts.name,
    podcast_slug: podcasts.slug,
    nominee_profile_id: pp.nomineeProfileId,
    nominee_name: sql`coalesce(nullif(trim(concat_ws(' ', ${nominee.firstName}, ${nominee.lastName})), ''), nullif(trim(${nominee.username}), ''), ${nominee.xHandle})`,
    nominee_slug: nominee.slug,
    nominee_x_handle: nominee.xHandle,
  });
  const order = [desc(page.created_at), asc(page.id)];
  return db
    .select(rowColumns(row, order))
    .from(page)
    .innerJoin(pp, eq(pp.id, page.id))
    .leftJoin(backer, eq(backer.id, pp.backerId))
    .leftJoin(nominee, eq(nominee.id, pp.nomineeProfileId))
    .leftJoin(podcasts, eq(podcasts.id, pp.podcastId))
    .orderBy(...order);
}

/** Publishable pledge activity (`publicPledgeActivityQuery`): one statement. */
export async function listPublicPledgeActivity(
  db: Db,
  query: { limit?: number | null; podcastId?: IdRef | null; nomineeProfileId?: IdRef | null } = {},
): Promise<PublicPledgeActivityRow[]> {
  return (await publicPledgeActivityQuery(db, query)).map(rowOf<PublicPledgeActivityRow>);
}

/**
 * THE PLEDGED-SIGNER RULE (builder, `db/bundle.ts`): cents pledged BY NAME (on the leaderboard) per
 * profile on the pair, with the latest pledge row's `created_at` (`last_at`, the money's own time), for
 * these profiles (ids, or a subquery of them). No switch: the caller applies the nomination's pledging switch.
 */
export function pledgedCentsQuery(db: Db, { podcastId, nomineeProfileId, profileIds }: { podcastId: IdRef; nomineeProfileId: IdRef; profileIds: string[] | SQLWrapper }) {
  return db
    .select({ profileId: sql<string>`${pp.backerId}`.as("profile_id"), cents: sql<string>`sum(${pp.totalAmountCents})::bigint`.as("cents"), lastAt: sql<string | null>`max(${pp.createdAt})`.as("last_at") })
    .from(pp)
    .where(and(eq(pp.podcastId, podcastId), eq(pp.nomineeProfileId, nomineeProfileId), inArray(pp.backerId, profileIds), onLeaderboard()))
    .groupBy(pp.backerId);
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
  const rows = await pledgedCentsQuery(db, { podcastId, nomineeProfileId, profileIds });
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
