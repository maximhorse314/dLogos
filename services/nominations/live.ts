import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { jsonOne, jsonRows, rowOf, runBundle, type ListPage } from "@/db/bundle";
import type { PledgeStats } from "@/interfaces/pledge";
import type { PledgeLeaderboardRow } from "@/lib/pledging/leaderboard";
import { boostBoardColumns, toNominationPageBoosting, type BoostBoardRaw, type NominationPageBoosting } from "@/services/boosts/reads";
import {
  pledgeLeaderboardQuery,
  pledgeTotalsByCauseQuery,
  publicPledgeActivityQuery,
  publicPledgeTotalsQuery,
  toNominationPagePledging,
  type CausePledgeTotalRow,
  type NominationPagePledging,
  type PublicPledgeActivityRow,
} from "@/services/pledges/public";
import { signatureCountQuery } from "./counts";
import { pairGateQuery, toPairGate, type PairGateRaw } from "./gate";
import { supporterPagesBundle, supporterPagesOf, type SupporterPageRequest } from "./sections";
import { nominationKeys, type NominationRef } from "./pairKeys";
import type { JsonRow, NominationIds } from "./types";

export interface NominationPageLiveQuery {
  /** The pair as the page names it (slugs) or ids; resolved, with its money switches as they are now, in the statement. */
  pair: NominationRef;
  /** The supporter lists the holes render (first pages), each with its total; the signers' money flags over all of them. */
  supporters: SupporterPageRequest[];
  limits: { boosts: number; pledgeBoard: number; pledgeActivity: number };
}

export interface NominationPageLive {
  /** Every signature, public or not (`signatureCountQuery`). */
  signature_count: number;
  /** The pair's ids (resolved in the statement when it was named by slugs). */
  ids: NominationIds;
  /** The public pledge totals (`publicPledgeTotalsQuery`); the page shows them only where it shows pledging. */
  pledge_stats: PledgeStats;
  /** The requested supporter pages, in order, rows with their money flags. */
  supporters: ListPage<JsonRow>[];
  /** The boost board (no viewer figures); all zero while the show has boosting off. */
  boosting: NominationPageBoosting;
  /** The pledge leaderboard (empty while the nomination takes no pledges). */
  pledging: NominationPagePledging;
  /** What each cause has been pledged. */
  pledge_totals_by_cause: CausePledgeTotalRow[];
  /** Publishable pledges, newest first, while the nomination takes pledges; else empty. */
  pledge_activity: PublicPledgeActivityRow[];
}

type RawRow = { row: unknown };
const NONE = sql<RawRow[]>`'[]'::json`;

/**
 * THE LIVE BUNDLE (live tier), ONE statement: everything the nomination page's live holes render that
 * changes with each vote, boost or pledge: the signature count, the pledge totals, the supporter lists
 * with their signers' money flags (CTEs), the boost board, the pledge leaderboard, the per-cause totals
 * and the publishable pledge activity. Named by the page's slugs (or ids): the ids and the money
 * switches as they are now (`pairGateQuery`) are resolved in the same statement, so it starts beside
 * the page's core read; a board or flag a switch has off comes back empty. Whether the page shows
 * pledging at all (`pledgeReady`) is the page's call. Null when the pair has no nomination. The
 * activity feed is not here: it is its own read.
 */
export async function getNominationPageLive(db: Db, query: NominationPageLiveQuery): Promise<NominationPageLive | null> {
  const keys = nominationKeys(query.pair);
  const { limits } = query;
  const supporters = supporterPagesBundle(db, keys, query.supporters, { boosted: true, pledged: true });
  const columns: Record<string, SQL> = {
    gate: jsonOne<PairGateRaw>(pairGateQuery(db, keys)),
    signature_count: sql<number>`(${signatureCountQuery(db, keys)})`,
    pledge_stats: sql<PledgeStats>`(${publicPledgeTotalsQuery(db, keys)})`,
    ...boostBoardColumns(db, { ...keys, limit: limits.boosts }),
    pledge_board: jsonRows<RawRow>(pledgeLeaderboardQuery(db, { ...keys, limit: limits.pledgeBoard }), sql`s.n`),
    pledge_causes: jsonRows<RawRow>(pledgeTotalsByCauseQuery(db, keys), sql`s.n`),
    pledge_activity: jsonRows<RawRow>(publicPledgeActivityQuery(db, { ...keys, limit: limits.pledgeActivity }), sql`s.n`),
    ...supporters.columns,
  };
  const row = (await runBundle(db, columns, supporters.ctes)) as Record<string, unknown>;
  const gate = toPairGate(row.gate as PairGateRaw | null);
  if (!gate) return null;
  const { ids, moneyFlagGates: live } = gate;
  if (!live.boosted) delete row.boosted;
  if (!live.pledged) delete row.pledged;
  const rowsOf = <T>(raws: unknown) => (raws as RawRow[]).map(rowOf<T>);
  return {
    ids,
    signature_count: Number(row.signature_count ?? 0),
    pledge_stats: row.pledge_stats as PledgeStats,
    supporters: supporterPagesOf(row, query.supporters.length),
    boosting: toNominationPageBoosting({ ...ids, enabled: live.boosted }, live.boosted ? (row as unknown as BoostBoardRaw) : null),
    pledging: toNominationPagePledging({ ...ids, enabled: live.pledged }, live.pledged ? rowsOf<PledgeLeaderboardRow>(row.pledge_board) : []),
    pledge_totals_by_cause: rowsOf<CausePledgeTotalRow>(row.pledge_causes),
    pledge_activity: live.pledged ? rowsOf<PublicPledgeActivityRow>(row.pledge_activity) : [],
  };
}
