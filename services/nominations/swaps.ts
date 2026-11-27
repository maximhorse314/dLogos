import { sql, type SQL, type WithSubquery } from "drizzle-orm";
import type { Db } from "@/db/client";
import { jsonOne, jsonRows, pageOf, rowOf, runBundle, type ListPage } from "@/db/bundle";
import type { PledgeStats } from "@/interfaces/pledge";
import type { PledgeLeaderboardRow } from "@/lib/pledging/leaderboard";
import { boostBoardColumns, toNominationPageBoosting, type BoostBoardRaw, type NominationPageBoosting } from "@/services/boosts/reads";
import { catalystsQuery, toCatalystRow } from "@/services/catalysts/list";
import type { CatalystsPage } from "@/services/catalysts/types";
import { toVoicesPage, voicesPageColumns, type VoicesPage, type VoicesRaw } from "@/services/media/embedded";
import { nominationVideosQuery } from "@/services/media/videos";
import {
  pledgeLeaderboardQuery,
  publicPledgeActivityQuery,
  publicPledgeTotalsQuery,
  toNominationPagePledging,
  type NominationPagePledging,
  type PublicPledgeActivityRow,
} from "@/services/pledges/public";
import { topicRowsJson, topicTabCountsQuery, toTopicTabCounts, type TopicFilter, type TopicsWithStatsQuery, type TopicTabCounts, type TopicWithStatsRow } from "@/services/topics/reads";
import { pairGateQuery, toPairGate, type PairGateRaw } from "./gate";
import { supporterPagesBundle, supporterPagesOf, supportersCount, type SupporterPageRequest } from "./sections";
import { nominationUpdatesQuery } from "./updates";
import type { JsonRow, MoneyFlagGates, NominationIds, NominationUpdate, NominationUpdatesPage, PairGate } from "./types";

/**
 * THE NOMINATION PAGE'S SWAP READS: what a section's Server Action reads for a new tab, sort or page,
 * by the ids the page bound it to. Each is ONE statement: the list (its owning service's builder, the
 * same one the page's first paint read) beside the pair's gate (`pairGateQuery`), so the action
 * re-decides "is there such a nomination, is it hidden, which money switches are on" without a round
 * trip of its own and without re-reading the page's bundles. `gate: null` is a pair with no
 * nomination: the action renders nothing.
 */
export interface Gated<T> {
  gate: PairGate | null;
  data: T;
}

type RawRow = { row: unknown; total: number };

/** These columns and the gate, one statement. */
async function gated<T extends Record<string, SQL>>(db: Db, ids: NominationIds, columns: T, ctes: WithSubquery[] = []) {
  const row = await runBundle(db, { gate: jsonOne<PairGateRaw>(pairGateQuery(db, ids)), ...columns }, ctes);
  return { gate: toPairGate(row.gate as PairGateRaw | null), row: row as Record<keyof T, unknown> };
}

const rowsOf = (builder: Parameters<typeof jsonRows>[0]) => jsonRows<RawRow>(builder, sql`s.n`);

/** Key Catalysts, the first `limit` (page N·size) and the total (`catalystsQuery`). */
export async function readCatalystsSwap(db: Db, { ids, limit }: { ids: NominationIds; limit: number }): Promise<Gated<CatalystsPage>> {
  const { gate, row } = await gated(db, ids, { list: rowsOf(catalystsQuery(db, { ...ids, limit })) });
  const { rows, total } = pageOf(row.list as RawRow[], (raw) => toCatalystRow(raw as Parameters<typeof toCatalystRow>[0]));
  return { gate, data: { catalysts: rows, total } };
}

/** Updates, the newest `limit` and the total (`nominationUpdatesQuery`). */
export async function readUpdatesSwap(db: Db, { ids, limit }: { ids: NominationIds; limit: number }): Promise<Gated<NominationUpdatesPage>> {
  const { gate, row } = await gated(db, ids, { list: rowsOf(nominationUpdatesQuery(db, { pair: ids, limit })) });
  const { rows, total } = pageOf(row.list as RawRow[], (raw) => raw.row as NominationUpdate);
  return { gate, data: { updates: rows, total } };
}

/** Shape's tab / count / sort: the pair's topics page and its tab counts (`services/topics` builders). */
export async function readShapeSwap(
  db: Db,
  { ids, rows, counts }: { ids: NominationIds; rows: TopicsWithStatsQuery; counts: TopicFilter },
): Promise<Gated<{ rows: TopicWithStatsRow[]; counts: TopicTabCounts }>> {
  const { gate, row } = await gated(db, ids, { rows: topicRowsJson(db, rows), counts: jsonOne(topicTabCountsQuery(db, counts)) });
  return {
    gate,
    data: { rows: (row.rows as { row: TopicWithStatsRow }[]).map(rowOf<TopicWithStatsRow>), counts: toTopicTabCounts(row.counts as Record<string, unknown> | null) },
  };
}

/** What People Are Saying: the first `shown` rows, media first (and the links alone for "Others"), `services/media` builders. */
export async function readVoicesSwap(db: Db, { ids, shown, linkList }: { ids: NominationIds; shown: number; linkList: boolean }): Promise<Gated<VoicesPage>> {
  const columns = voicesPageColumns(db, { surface: "nomination", ...ids, shown, linkList });
  if (!columns) throw new Error("[swaps] a nomination with both ids always scopes a voices list");
  const { gate, row } = await gated(db, ids, columns as Record<string, SQL>);
  return { gate, data: toVoicesPage(row.merged as VoicesRaw[], (row.links as VoicesRaw[] | undefined) ?? null) };
}

const NO_MONEY: MoneyFlagGates = { boosted: false, pledged: false };

/** A bundle row's supporter pages, with the money flags kept only where the gate's switch is on (they are read over every signer). */
function gatedPages(row: Record<string, unknown>, count: number, money: MoneyFlagGates) {
  return supporterPagesOf({ ...row, boosted: money.boosted ? row.boosted : null, pledged: money.pledged ? row.pledged : null }, count);
}

/** A Supporters tab; null: the default one (Featured when there is anything featured, else All). */
export type SupportersSwapTab = "all" | "featured" | "comments" | "boosting" | "pledging" | "media" | null;

export interface SupportersSwapQuery {
  ids: NominationIds;
  tab: SupportersSwapTab;
  /** How many rows the tab shows (its page N). */
  shown: number;
  /** Is the pledge board on the page at all (the bound `pledgeReady`)? Only then is it read. */
  pledges: boolean;
  limits: { first: number; videos: number; boosts: number; pledgeBoard: number };
}

export interface SupportersSwap {
  /** All and Featured: a list tab's rows up to `shown` (or, for a tab that is not a list, their first
   *  page, should the tab fall back to the default); empty when not read. Totals always. */
  all: ListPage<JsonRow>;
  featured: ListPage<JsonRow>;
  /** Comments' rows, for its tab. */
  comments: ListPage<JsonRow> | null;
  videos: JsonRow[];
  boosting: NominationPageBoosting | null;
  pledging: NominationPagePledging | null;
  pledgeStats: PledgeStats | null;
}

const FEATURED = { featuredOnly: true };

/**
 * The Supporters section for one tab and page: the active list's rows up to `shown` (with their
 * signers' money flags, kept only where the gate's switch is on), All's and Featured's totals (the
 * tab bar), the featured videos, and only the active tab's other source (the boost board, or the
 * pledge board with the pledge totals). The default tab (null) reads both lists, since which one it is
 * depends on Featured's total; a tab that is not a list reads both first pages, should it fall back.
 */
export async function readSupportersSwap(db: Db, q: SupportersSwapQuery): Promise<Gated<SupportersSwap>> {
  const { ids, tab, limits } = q;
  const shown = Math.max(limits.first, q.shown);
  const lists: Partial<Record<"all" | "featured" | "comments", SupporterPageRequest>> =
    tab === "all" ? { all: { limit: shown } }
    : tab === "featured" ? { featured: { filter: FEATURED, limit: shown } }
    : tab === "comments" ? { comments: { filter: { withComment: true }, limit: shown } }
    : tab === null ? { all: { limit: shown }, featured: { filter: FEATURED, limit: shown } }
    : { all: { limit: limits.first }, featured: { filter: FEATURED, limit: limits.first } };
  const names = Object.keys(lists) as ("all" | "featured" | "comments")[];
  const supporters = supporterPagesBundle(db, ids, names.map((n) => lists[n]!), { boosted: true, pledged: true });
  const pledging = tab === "pledging" && q.pledges;
  const columns: Record<string, SQL> = {
    ...supporters.columns,
    ...(lists.all ? {} : { all_total: supportersCount(ids) }),
    ...(lists.featured ? {} : { featured_total: supportersCount(ids, FEATURED) }),
    videos: rowsOf(nominationVideosQuery(db, { pair: ids, limit: limits.videos })),
    ...(tab === "boosting" ? boostBoardColumns(db, { ...ids, limit: limits.boosts }) : {}),
    ...(pledging ? { pledge_board: rowsOf(pledgeLeaderboardQuery(db, { ...ids, limit: limits.pledgeBoard })), pledge_stats: sql`(${publicPledgeTotalsQuery(db, ids)})` } : {}),
  };
  const { gate, row } = await gated(db, ids, columns, supporters.ctes);
  const money = gate?.moneyFlagGates ?? NO_MONEY;
  const read = gatedPages(row, names.length, money);
  const page = (name: "all" | "featured" | "comments") => (lists[name] ? read[names.indexOf(name)] : null);
  return {
    gate,
    data: {
      all: page("all") ?? { rows: [], total: Number(row.all_total ?? 0) },
      featured: page("featured") ?? { rows: [], total: Number(row.featured_total ?? 0) },
      comments: page("comments"),
      videos: (row.videos as RawRow[]).map(rowOf<JsonRow>),
      boosting: tab === "boosting" ? toNominationPageBoosting({ ...ids, enabled: money.boosted }, row as unknown as BoostBoardRaw) : null,
      pledging: pledging ? toNominationPagePledging({ ...ids, enabled: money.pledged }, (row.pledge_board as RawRow[]).map(rowOf<PledgeLeaderboardRow>)) : null,
      pledgeStats: pledging ? (row.pledge_stats as PledgeStats) : null,
    },
  };
}

/** The vote card's supporters list (any order): All's first page with its total, the boost board, and the pledge board where the page shows pledging. */
export async function readVoteCardSwap(
  db: Db,
  q: { ids: NominationIds; pledges: boolean; limits: { first: number; boosts: number; pledgeBoard: number } },
): Promise<Gated<{ all: ListPage<JsonRow>; boosting: NominationPageBoosting; pledging: NominationPagePledging | null }>> {
  const { ids, limits } = q;
  const supporters = supporterPagesBundle(db, ids, [{ limit: limits.first }], { boosted: true, pledged: true });
  const columns: Record<string, SQL> = {
    ...supporters.columns,
    ...boostBoardColumns(db, { ...ids, limit: limits.boosts }),
    ...(q.pledges ? { pledge_board: rowsOf(pledgeLeaderboardQuery(db, { ...ids, limit: limits.pledgeBoard })) } : {}),
  };
  const { gate, row } = await gated(db, ids, columns, supporters.ctes);
  const money = gate?.moneyFlagGates ?? NO_MONEY;
  const [all] = gatedPages(row, 1, money);
  return {
    gate,
    data: {
      all,
      boosting: toNominationPageBoosting({ ...ids, enabled: money.boosted }, row as unknown as BoostBoardRaw),
      pledging: q.pledges ? toNominationPagePledging({ ...ids, enabled: money.pledged }, (row.pledge_board as RawRow[]).map(rowOf<PledgeLeaderboardRow>)) : null,
    },
  };
}

/** "View all activity"'s nomination rows: the boost board's list and the publishable pledge activity. */
export async function readActivitySwap(
  db: Db,
  q: { ids: NominationIds; limits: { boosts: number; pledges: number } },
): Promise<Gated<{ boosting: NominationPageBoosting; pledges: PublicPledgeActivityRow[] }>> {
  const { ids, limits } = q;
  const { gate, row } = await gated(db, ids, {
    ...boostBoardColumns(db, { ...ids, limit: limits.boosts }),
    pledge_activity: rowsOf(publicPledgeActivityQuery(db, { ...ids, limit: limits.pledges })),
  });
  const money = gate?.moneyFlagGates ?? NO_MONEY;
  return {
    gate,
    data: {
      boosting: toNominationPageBoosting({ ...ids, enabled: money.boosted }, row as unknown as BoostBoardRaw),
      // As on the page: pledge lines only while the nomination takes pledges (decided here, never by a bound value).
      pledges: money.pledged ? (row.pledge_activity as RawRow[]).map(rowOf<PublicPledgeActivityRow>) : [],
    },
  };
}
