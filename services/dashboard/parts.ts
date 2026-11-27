import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { jsonRows } from "@/db/bundle";
import { activityRowOrder, bucketTicker, DEFAULT_PER_NOMINATION, tickerLookup, tickerQuery, toActivityPage } from "@/services/discovery";
import { unique } from "@/services/discovery/rows";
import { nominationFavoritesQuery } from "@/services/favorites";
import { nominationActivityKey, type NominationActivity, type NominationActivityRequest } from "@/lib/nomination/activityTypes";
import { HOME_FAVORITES } from "./types";

/**
 * The parts the dashboard's bundles share: the fan's favourites as a CTE (`favs`, the favourites
 * service's own builder) and a set of cards' tickers as one column (the ticker rule of
 * `listNominationActivity`, over a set the statement selects).
 */

/** The fan's newest favourites (`nominationFavoritesQuery`), a CTE every viewer bundle reads its keys from. */
export const favoritesCte = (db: Db, profileId: string) => db.$with("favs").as(nominationFavoritesQuery(db, { profileId, limit: HOME_FAVORITES }));

export type FavoritesCte = ReturnType<typeof favoritesCte>;

/** The favourites' `(podcast_id, nominee_profile_id)` rows, for a builder's pairs filter. */
export const favoritePairsSql = (fav: FavoritesCte): SQL => sql`select ${fav.podcast_id}, ${fav.nominee_profile_id} from ${fav}`;

/**
 * THE TICKERS of a set of cards, as one column (`key`): each card's own newest votes, topics and questions
 * (`tickerQuery`, the rule of `listNominationActivity`) for the pairs the statement selects. `pairs` is a
 * subquery of `(podcast_id, nominee_profile_id)` rows. Map with `toTickers`.
 */
export function tickerColumn(db: Db, key: string, pairs: SQL): SQL.Aliased {
  return jsonRows(tickerQuery(db, pairs, DEFAULT_PER_NOMINATION), activityRowOrder).as(key);
}

/** The cards' tickers from `tickerColumn`'s rows, each card's lines by `nominationActivityKey` (the requests' keys only). */
export function toTickers(raws: readonly unknown[] | null | undefined, requests: readonly NominationActivityRequest[]): Record<string, NominationActivity[]> {
  const keys = unique(requests.map(nominationActivityKey));
  if (keys.length === 0) return {};
  const { rows } = toActivityPage(raws ?? [], { limit: 0, exact: true });
  return Object.fromEntries(bucketTicker(rows, keys, tickerLookup(requests, new Map()), DEFAULT_PER_NOMINATION));
}
