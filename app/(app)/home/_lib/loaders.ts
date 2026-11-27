import { cache } from "react";
import { cacheLife } from "next/cache";
import { listSiteActivity, type ActivityRow } from "@/services/discovery";
import { toGlobalActivity } from "@/lib/activity/rows";
import { getHomeBoard, getHomeSuggestions, type HomeBoardBundle, type HomeSuggestionsBundle } from "@/services/dashboard";
import { callService } from "@/lib/services/callService";
import { createDegrade } from "@/app/_shared/lib/loaderUtils";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { trendingDeck, type TrendingDeck } from "@/app/_shared/lib/trending";
import { inWave2 } from "@/app/_shared/lib/waves";
import type { GlobalActivityInput } from "../_components/dashboard/lib/fanDataLogic";

/**
 * THE DASHBOARD'S READS (docs/routes/home.md, "The bundle map"): one per region and tier, each
 * `cache()`d on primitives so every region that needs it awaits the same promise, started by
 * `startHomeReads` (`firstWave.ts`): the board in wave 1, the rest once it has settled (`inWave2`).
 *
 *   board        viewer tier, the verified viewer: account, favourites, the fan's activity, votes,
 *                facts, money, boosts, watchlist, the favourites' tickers  (`getHomeBoard`)
 *   suggestions  viewer tier: the favourite shows' nominations and their tickers  (`getHomeSuggestions`)
 *   updates      content tier, site-wide: the newest activity  (`listSiteActivity`)
 *   trending     content tier, site-wide: the trending deck and its tickers  (`trendingDeck`)
 *
 * Every read degrades to its empty shape (logged); a region renders what it has.
 */

const degrade = createDegrade("dashboard");

export const EMPTY_BOARD: HomeBoardBundle = {
  account: null,
  favorites: [],
  activity: { rows: [], total: 0 },
  votes: null,
  facts: [],
  pledgeTotals: [],
  boostRows: [],
  boosts: [],
  watchlist: [],
  tickers: {},
  pledges: null,
};
const EMPTY_SUGGESTIONS: HomeSuggestionsBundle = { personalized: [], tickers: {}, offers: {} };
const EMPTY_TRENDING: TrendingDeck = { deck: [], tickers: {}, offers: {} };

/** The trending top-up: the 25 hottest nominations of the last 30 days. */
export const TRENDING = { limit: 25, days: 30 } as const;

/**
 * The board bundle for the verified viewer (`profileId`, `email` and `backer` from the identity cookie
 * only; `backer`: the Supabase user its deep sign-in verified, when the page shows pledges, else null).
 */
export const loadBoardBundle = cache(
  (profileId: string, email: string | null, backer: string | null): Promise<HomeBoardBundle> =>
    degrade("board", callService(getHomeBoard, { profileId, email, backer }).then(({ data }) => data), EMPTY_BOARD),
);

/** The suggestions bundle for the verified viewer. */
export const loadSuggestionsBundle = cache(
  (profileId: string): Promise<HomeSuggestionsBundle> =>
    degrade("suggestions", inWave2(() => callService(getHomeSuggestions, { profileId })).then(({ data }) => data), EMPTY_SUGGESTIONS),
);

/** A site activity row as the updates panel reads it: the action, its actor's name and the nomination's ids. */
export function toUpdateInput(row: ActivityRow): GlobalActivityInput {
  const activity = toGlobalActivity(row);
  return {
    id: activity.id,
    type: activity.type as GlobalActivityInput["type"],
    actor: { name: activity.actor.name },
    podcast_id: row.podcast?.id ?? null,
    nominee_profile_id: row.nominee?.id ?? null,
    created_at: activity.created_at,
  };
}

/** The site's newest activity (`listSiteActivity`; nothing on a hidden nomination, in SQL), content tier. */
async function updatesCached(): Promise<GlobalActivityInput[] | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("updates", async () => (await callService(listSiteActivity, { limit: 100 })).data.rows.map(toUpdateInput), { page: "dashboard" });
}

export const loadUpdates = cache(
  (): Promise<GlobalActivityInput[]> =>
    degrade(
      "updates",
      inWave2(updatesCached).then((rows) => {
        if (rows === null) throw new Error("[dashboard] updates failed");
        return rows;
      }),
      [] as GlobalActivityInput[],
    ),
);

/** The trending deck (site-wide, cached instance-wide), started in wave 2 for every fan; the band uses it only when short. */
export const loadTrending = cache((): Promise<TrendingDeck> => degrade("trending", inWave2(() => trendingDeck(TRENDING.limit, TRENDING.days)), EMPTY_TRENDING));
