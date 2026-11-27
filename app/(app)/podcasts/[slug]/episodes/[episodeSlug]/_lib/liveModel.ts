import { connection } from "next/server";
import type { EpisodeHeroModel } from "@/app/_shared/sections/episode/model";
import { loadEpisodeLive, loadEpisodeViewer, type EpisodeViewer } from "./loaders";
import { startViewerReads } from "./firstWave";
import type { EpisodePageModel } from "./pageModel";

/**
 * THE LIVE AND VIEWER READS — what only the request knows, keyed by the route's slugs, so both
 * started in the request's first wave (`firstWave.ts`). A live read is called inside its own hole (a
 * `<Suspense>` with a skeleton of its final size, docs/playbooks/page.md §5) and calls `connection()`
 * before it awaits: a saved-page render would abort it (docs/playbooks/caching.md §1). A viewer read
 * answers for `model.viewer`, which only the page's viewer holes set (`viewerHoles.tsx`); any other
 * render has none. A hole awaits only its own tier: the live holes the counts, the viewer holes the
 * viewer's statement. None of it is cached.
 */

const SIGNED_OUT: EpisodeViewer["state"] = { favorite: false, watchlist: false, myRating: null, me: null };

/** The live and viewer reads for a page model. */
export function liveData(model: EpisodePageModel) {
  const { slug, episodeSlug } = model.route;
  const counts = async () => {
    await connection();
    return loadEpisodeLive(slug, episodeSlug);
  };
  /** The viewer's statement (null signed out, or when it failed: the holes keep their default). */
  const viewer = async (): Promise<EpisodeViewer | null> => {
    const profileId = model.viewer?.profileId;
    if (!profileId) return null;
    startViewerReads(slug, episodeSlug, profileId);
    return loadEpisodeViewer(slug, episodeSlug, profileId);
  };
  return {
    /** The stats strip's saves and notes. */
    stats: async () => {
      const { favorites, watchlist, notes } = await counts();
      return { favorites, watchlist, notes };
    },
    /** The rating chip and the stats strip's rating. */
    rating: async () => (await counts()).rating,
    /** The viewer's saves (nav star, hero), rating (the rail form) and avatar (the composer). */
    viewer: async () => (await viewer())?.state ?? SIGNED_OUT,
    /** Which of the show's latest episodes (the carousel's cards) the viewer has favorited: the hearts. */
    favorites: async () => (await viewer())?.favoriteEpisodeIds ?? [],
    /** The signed-in thread: as of now, with the comments the viewer has liked; null when the read failed. */
    discussion: async () => {
      const read = await viewer();
      return read && { comments: read.comments, liked: read.likedCommentIds, me: read.state.me };
    },
  };
}

/** The hero's model: the page's cached reads, with the counts and the rating live (each its own
 *  hole inside the hero; the saves are a viewer slot). `?t=` and `?play=1` are read by the player. */
export function heroModel(model: EpisodePageModel): EpisodeHeroModel {
  const live = liveData(model);
  return {
    podcast: model.podcast,
    episode: model.episode,
    data: {
      stats: live.stats,
      ratings: live.rating,
      campaignGuest: model.data.campaignGuest,
      breakdown: model.data.breakdown,
      comments: model.data.comments,
    },
    dateLabel: model.dateLabel,
    durationLabel: model.durationLabel,
    momentSeconds: null,
  };
}
