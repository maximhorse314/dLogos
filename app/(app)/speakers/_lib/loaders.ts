import { cache } from "react";
import { cacheLife } from "next/cache";
import { SPEAKERS_INDEX_LIMITS as LIMITS } from "@/lib/browse/pageLimits";
import type { BrowseSpeaker } from "@/lib/browse/types";
import type { ExploreNomination } from "@/lib/explore/types";
import type { SiteTotals } from "@/services/discovery";
import { rankedSpeakers, siteTotals } from "@/app/_shared/lib/discovery";
import { nominationCard, rankingsWithMoney, speakerCard } from "@/app/_shared/lib/browseCards";
import { createDeployRead } from "@/app/_shared/lib/deployRead";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";

/**
 * /SPEAKERS' READS, built at deploy (`cacheLife("deploy")`, docs/playbooks/caching.md §4). Each is
 * `cache()`d around a `"use cache"` body; the cards' counts are live holes (`live.tsx`).
 *
 * - `loadTotals`: the hero's counters.
 * - `loadSpeakers`: the all-time most requested (the grid, its categories, the domain shelves).
 * - `loadTrending`: the most votes this week.
 * - `loadHottest`: "Where they're wanted", the nominations with the most votes this month.
 * - `loadCloser`: the closer's pairs.
 *
 * A nomination list and its money are one statement (`rankingsWithMoney`).
 */

const read = createDeployRead("speakers");
const LOG = { page: "speakers" };
const ZERO_TOTALS: SiteTotals = { podcasts: 0, speakers: 0, nominations: 0, votes: 0, profiles: 0 };

async function totalsCached(): Promise<SiteTotals | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("totals", siteTotals, LOG);
}

export const loadTotals = cache(() => read("totals", () => totalsCached(), ZERO_TOTALS));

async function speakersCached(): Promise<BrowseSpeaker[] | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("speakers", async () => (await rankedSpeakers({ sort: "votes", limit: LIMITS.gridPool })).map(speakerCard), LOG);
}

export const loadSpeakers = cache(() => read("speakers", () => speakersCached(), [] as BrowseSpeaker[]));

async function trendingCached(): Promise<BrowseSpeaker[] | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("trending", async () => (await rankedSpeakers({ sort: "week", limit: LIMITS.trending })).map(speakerCard), LOG);
}

export const loadTrending = cache(() => read("trending", () => trendingCached(), [] as BrowseSpeaker[]));

async function nominationsCached(limit: number, windowDays: number | null): Promise<ExploreNomination[] | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("nominations", () => readNominations(limit, windowDays), { ...LOG, limit, windowDays });
}

async function readNominations(limit: number, windowDays: number | null): Promise<ExploreNomination[]> {
  const {
    ranked: { rows },
    money,
  } = await rankingsWithMoney({ rows: { limit, windowDays } });
  return rows.map((n) => nominationCard(n, money));
}

export const loadHottest = cache(() => read("hottest", () => nominationsCached(LIMITS.hottest, 30), [] as ExploreNomination[]));
export const loadCloser = cache(() => read("closer", () => nominationsCached(LIMITS.closer, null), [] as ExploreNomination[]));
