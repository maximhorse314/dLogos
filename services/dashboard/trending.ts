import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { oneRow, runBundle } from "@/db/bundle";
import type { RankedNomination } from "@/services/discovery";
import { rankedJson, toRankedNomination } from "@/services/discovery/rankings";
import type { NominationActivity } from "@/lib/nomination/activityTypes";
import { pledgeOfferSharedColumn, pledgeOffersColumn, toPledgeOffersByPair, type PledgeOfferInput } from "@/services/pledges/beneficiaryReads";
import { tickerColumn, toTickers } from "./parts";

/**
 * THE SITE'S TRENDING NOMINATIONS WITH THEIR TICKERS (content tier, the same for every viewer), ONE
 * statement: `listHottestNominations`' ranking (most signatures in the last `recentDays`, then most
 * overall, at most 20 per show), by the ranking core's own builder, as a CTE (`trend`), and each row's
 * ticker lines and pledge offer (its Vote's step), for the dashboard's suggestions top-up.
 */
export async function getTrendingWithActivity(
  db: Db,
  { limit, recentDays }: { limit: number; recentDays: number },
): Promise<{ nominations: RankedNomination[]; tickers: Record<string, NominationActivity[]>; offers: Record<string, PledgeOfferInput> }> {
  const trend = db.$with("trend").as(
    db.select({ rows: rankedJson.nominations(db, { sort: "hot", recentDays, limit, maxPerPodcast: 20 }).as("rows") }).from(oneRow),
  );
  const pairs = sql`select (e->>'podcastId')::uuid, (e->>'personId')::uuid from ${trend} t cross join json_array_elements(t.rows) e`;
  const row: Record<string, unknown> = await runBundle(
    db,
    {
      nominations: sql`(select t.rows from ${trend} t)`.as("nominations"),
      tickers: tickerColumn(db, "tickers", pairs),
      offers: pledgeOffersColumn(db, pairs).as("offers"),
      offerShared: pledgeOfferSharedColumn(db).as("offerShared"),
    },
    [trend],
  );
  const nominations = ((row.nominations as Parameters<typeof toRankedNomination>[0][] | null) ?? []).map(toRankedNomination);
  return {
    nominations,
    tickers: toTickers(row.tickers as unknown[], nominations.map((n) => ({ podcastId: n.podcast.id, nomineeProfileId: n.nominee.id }))),
    offers: toPledgeOffersByPair(row.offerShared, row.offers),
  };
}
