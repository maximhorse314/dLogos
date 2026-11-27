import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { jsonRows, runBundle } from "@/db/bundle";
import { recommendedNominationsQuery, toRecommendedNominations } from "@/services/discovery";
import { pledgeOfferSharedColumn, pledgeOffersColumn, toPledgeOffersByPair } from "@/services/pledges/beneficiaryReads";
import { favoritesCte, tickerColumn, toTickers } from "./parts";
import { HOME_SUGGESTION_SHOWS, HOME_SUGGESTIONS, type HomeSuggestionsBundle, type HomeViewer } from "./types";

/**
 * THE SUGGESTIONS BUNDLE (viewer tier; `types.ts`), ONE statement: the verified viewer's personal
 * suggestions, ranked by the recommendation rule in SQL (`recommendedNominationsQuery`, the rule
 * `listRecommendedNominations` runs) over their favourite shows (newest favourite first,
 * `HOME_SUGGESTION_SHOWS` shows), and the ticker lines and pledge offers of those `HOME_SUGGESTIONS` cards only. The
 * favourites are the statement's CTE (`favs`), the shows and the ranking two more (`shows`, `rec`), so the
 * ranking runs once.
 */
export async function getHomeSuggestions(db: Db, { profileId }: Pick<HomeViewer, "profileId">): Promise<HomeSuggestionsBundle> {
  const fav = favoritesCte(db, profileId);
  const shows = db.$with("shows").as(
    db
      .select({ podcastId: sql<string>`${fav.podcast_id}`.as("podcast_id"), ord: sql<number>`min(${fav.n})`.as("ord") })
      .from(fav)
      .groupBy(fav.podcast_id)
      .orderBy(sql`min(${fav.n})`)
      .limit(HOME_SUGGESTION_SHOWS),
  );
  const rec = db.$with("rec").as(recommendedNominationsQuery(db, { shows: sql`select ${shows.podcastId}, ${shows.ord} from ${shows}`, people: [], limit: HOME_SUGGESTIONS }));
  const pairs = sql`select (r.row->>'podcastId')::uuid, (r.row->>'personId')::uuid from ${rec} r`;
  const row: Record<string, unknown> = await runBundle(
    db,
    {
      personalized: jsonRows(sql`${rec}`, sql`s.n`).as("personalized"),
      tickers: tickerColumn(db, "tickers", pairs),
      offers: pledgeOffersColumn(db, pairs).as("offers"),
      offerShared: pledgeOfferSharedColumn(db).as("offerShared"),
    },
    [fav, shows, rec],
  );
  const personalized = toRecommendedNominations(row.personalized as unknown[]);
  return {
    personalized,
    tickers: toTickers(row.tickers as unknown[], personalized.map((n) => ({ podcastId: n.podcast.id, nomineeProfileId: n.nominee.id }))),
    offers: toPledgeOffersByPair(row.offerShared, row.offers),
  };
}
