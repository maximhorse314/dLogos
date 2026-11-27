import { cacheLife } from "next/cache";
import { callService } from "@/lib/services/callService";
import { listHottestNominations, type RankedNomination } from "@/services/discovery";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { getTrendingWithActivity } from "@/services/dashboard/trending";
import type { NominationActivity } from "@/lib/nomination/activityTypes";
import type { PledgeOfferInput } from "@/services/pledges";
import { toDeckNomination, type HottestNomination } from "./deckNomination";

/**
 * Trending nominations across every show (`services/discovery` `listHottestNominations`), content
 * tier: one answer per (`limit`, `days`) for five minutes, shared by every viewer (the ranking
 * aggregates the whole signatures table). A failed read is held seconds inside the cache
 * (`nullOnFailure`) and throws outside it. A hidden nomination is in no ranking (SQL). Used by the
 * dashboard's deck, the onboarding deck and the ⌘K empty state.
 */
export async function trendingNominations(limit: number, days: number): Promise<HottestNomination[]> {
  const rows = await trendingCached(limit, days);
  if (!rows) throw new Error("[trending] read failed");
  return rows;
}

async function trendingCached(limit: number, days: number): Promise<HottestNomination[] | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "trending",
    async () => (await callService(listHottestNominations, { recentDays: days, limit })).data.map(toDeckNomination),
    { page: "trending", limit, days },
  );
}

/** The trending deck with each card's ticker lines (by `nominationActivityKey`). */
export interface TrendingDeck {
  deck: HottestNomination[];
  tickers: Record<string, NominationActivity[]>;
  /** Each card's pledge offer's facts by `${podcastId}:${nomineeProfileId}` (its Vote's step), from the same statement. */
  offers: Record<string, PledgeOfferInput>;
}

/**
 * Trending nominations with their tickers (`services/dashboard` `getTrendingWithActivity`), content
 * tier, one answer per (`limit`, `days`) for every viewer: the dashboard's suggestions top-up. A
 * failed read is held seconds inside the cache and throws outside it.
 */
/** `getTrendingWithActivity`'s answer as the deck the cards render. */
export const toTrendingDeck = (data: { nominations: RankedNomination[]; tickers: Record<string, NominationActivity[]>; offers: Record<string, PledgeOfferInput> }): TrendingDeck => ({
  deck: data.nominations.map(toDeckNomination),
  tickers: data.tickers,
  offers: data.offers,
});

export async function trendingDeck(limit: number, days: number): Promise<TrendingDeck> {
  const value = await trendingDeckCached(limit, days);
  if (!value) throw new Error("[trending] deck read failed");
  return value;
}

async function trendingDeckCached(limit: number, days: number): Promise<TrendingDeck | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "trending-deck",
    async () => {
      const { data } = await callService(getTrendingWithActivity, { limit, recentDays: days });
      return toTrendingDeck(data);
    },
    { page: "trending", limit, days },
  );
}
