import { cache } from "react";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { callService } from "@/lib/services/callService";
import { listFanActivity } from "@/services/discovery";
import { toUserActivity } from "@/lib/activity/rows";
import type { FavoritePodcast, SpeakerFavorite } from "@/services/favorites";
import { listWatchlist, type ProfileEpisodeActivity, type ProfileEpisodeComment, type ProfileEpisodeRating } from "@/services/episodes";
import { normalizeEpisodeRows, type FavoriteEpisodeRow } from "@/utils/favoriteItems";
import { getAvatarImageUrl } from "@/utils/utils";
import type { UserActivity } from "@/interfaces/petition";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { degradeTo, timedQuery } from "../timing";

/**
 * THE FAN VIEW'S READS. Each is what the Pages `FanProfileView` reads through its hooks,
 * in-process: a service where the route has one (`profileActivity`, `nominationFavorites`,
 * `episodes`), else the route's own query restricted to the columns the view renders (a v2
 * gap each, see docs/routes/profile.md).
 *
 * Tiers (docs/playbooks/caching.md §2): the person's own activity, favourites and episode
 * activity are public lists, content tier (`"use cache"`, in the saved page). The vote totals are
 * live (`connection()` first) and the owner's watchlist is viewer state, both read per request.
 * Every loader degrades to its empty shape and logs.
 */

/** The fan feed's page size (`listFanActivity`'s default). */
export const ACTIVITY_PAGE_SIZE = 10;
/**
 * The furthest page a `?activity_page=N` link opens. The link reads pages 2..N in one request,
 * so a hand-built URL is clamped here (19 page reads, 200 rows at most). "Show more" itself has
 * no cap: it keeps appending one page until the feed ends.
 */
export const ACTIVITY_LINK_MAX_PAGE = 20;

export interface FanActivityPage {
  rows: UserActivity[];
  total: number;
  /** The read returned a whole page, so another may follow. */
  full: boolean;
  /** The year the read ran in, for the rows' dates (a cached render cannot read the clock). */
  year: number;
}

/**
 * ONE page of the fan's own activity (`page` from 1). The tab's "Load more" reads only the
 * page it appends (`FanActivityPages`), never the pages already on screen. Read by the VIEW,
 * not by node_type: a speaker shown as a fan (`?v=fan`) shows their own votes. An unclaimed
 * profile has no feed (the route's rule). `services/discovery` `listFanActivity`: nothing on a
 * hidden pair (SQL), people carry their slugs.
 */
export const loadFanActivity = cache(
  (profileId: string, registered: boolean, page: number, slug: string): Promise<FanActivityPage> =>
    fanActivityCached(profileId, registered, page, slug)
      .then((value) => value ?? { rows: [], total: 0, full: false, year: 0 })
      .catch(degradeTo<FanActivityPage>("fan activity", { rows: [], total: 0, full: false, year: 0 }, { slug })),
);

async function fanActivityCached(profileId: string, registered: boolean, page: number, slug: string): Promise<FanActivityPage | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("fan activity", () => readFanActivity(profileId, registered, page, slug), { page: "profile", slug });
}

async function readFanActivity(profileId: string, registered: boolean, page: number, slug: string): Promise<FanActivityPage> {
  const year = new Date().getFullYear();
  if (!registered) return { rows: [], total: 0, full: false, year };
  // A failed feed read throws: `nullOnFailure` holds it seconds, never 5 minutes as an empty feed.
  const { data } = await timedQuery(`fan:activity:p${page}`, callService(listFanActivity, { profileId, page, perPage: ACTIVITY_PAGE_SIZE }), { slug });
  return { rows: data.rows.map(toUserActivity), total: data.total, full: data.full, year };
}

export interface FanPodcastFavorite {
  id: string;
  name: string;
  slug: string;
  image_url: string | null;
}

/** A favourite show as the "Podcasts" quadrant draws it. */
export const toFanPodcastFavorite = ({ id, name, slug, image_url }: FavoritePodcast): FanPodcastFavorite => ({ id, name, slug, image_url });

export interface FanSpeakerFavorite {
  id: string;
  speaker: { id: string; slug: string | null; first_name: string | null; last_name: string | null; x_handle: string | null; bio: string | null; image_url: string | null } | null;
}

/** A speaker favourite as the "Speakers" quadrant draws it, each with its speaker. */
export function toFanSpeakerFavorite(favorite: SpeakerFavorite): FanSpeakerFavorite {
  const s = favorite.speaker;
  return {
    id: favorite.id,
    speaker: s?.id
      ? {
          id: s.id,
          slug: s.slug ?? null,
          first_name: s.first_name ?? null,
          last_name: s.last_name ?? null,
          x_handle: s.x_handle ?? null,
          bio: s.bio ?? null,
          image_url: getAvatarImageUrl(s.image_url) || s.image_url || null,
        }
      : null,
  };
}

export interface EpisodeActivity {
  favorites: FavoriteEpisodeRow[];
  ratings: ProfileEpisodeRating[];
  notes: ProfileEpisodeComment[];
}

/** The profile's public episode activity (`services/episodes` `getProfileEpisodeActivity`, in the content statement): its hearted episodes as the shelf draws them. */
export const toEpisodeActivity = (data: ProfileEpisodeActivity): EpisodeActivity => ({
  ...data,
  favorites: normalizeEpisodeRows(data.favorites as unknown as Array<Record<string, unknown>>),
});

/**
 * The owner's watchlist (private — `services/episodes`, the verified
 * viewer's own id). Only ever called when the viewer IS the profile.
 */
export const loadOwnerWatchlist = cache(async (viewerProfileId: string, slug: string): Promise<FavoriteEpisodeRow[]> => {
  await connection();
  try {
    const { data } = await timedQuery("fan:watchlist", callService(listWatchlist, { profileId: viewerProfileId }), { slug });
    return normalizeEpisodeRows(data.items as unknown as Array<Record<string, unknown>>);
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[profile] watchlist failed", { slug, error });
    return [];
  }
});
