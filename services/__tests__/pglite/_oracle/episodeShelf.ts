// FROZEN ORACLE (2026-10-21, base c5fd003dc): a profile's saved episodes and episode shelf before their
// builders (`savedEpisodesQuery`, `profileRatingsQuery`, `profileCommentsQuery`), kept only so
// episodeShelf.pglite.ts proves the refactored reads return the same bytes. Never import it from app code.
import { and, desc, eq } from "drizzle-orm";
import { episodeComments, episodeRatings, episodeSaves, episodes, podcasts } from "@/db/schema";
import type { Db } from "@/db/client";
import type { ProfileEpisodeActivity, SaveKind, WatchlistItem } from "@/services/episodes/types";

/**
 * The core of a profile's saved-episode lists: its saves of one `kind`, newest first, each with
 * its episode and podcast (null when the episode has none).
 */
export async function listSavedEpisodes(db: Db, { profileId, kind, limit }: { profileId: string; kind: SaveKind; limit: number }): Promise<WatchlistItem[]> {
  const rows = await db
    .select({
      createdAt: episodeSaves.createdAt,
      id: episodes.id,
      slug: episodes.slug,
      title: episodes.title,
      imageUrl: episodes.imageUrl,
      podcastSlug: podcasts.slug,
      podcastName: podcasts.name,
      podcastImage: podcasts.imageUrl,
    })
    .from(episodeSaves)
    .innerJoin(episodes, eq(episodes.id, episodeSaves.episodeId))
    .leftJoin(podcasts, eq(podcasts.id, episodes.podcastId))
    .where(and(eq(episodeSaves.profileId, profileId), eq(episodeSaves.kind, kind)))
    .orderBy(desc(episodeSaves.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    created_at: r.createdAt,
    episode: {
      id: r.id,
      slug: r.slug,
      title: r.title,
      image_url: r.imageUrl,
      podcast: r.podcastSlug ? { slug: r.podcastSlug, name: r.podcastName ?? "", image_url: r.podcastImage ?? null } : null,
    },
  }));
}

/**
 * A PROFILE'S PUBLIC EPISODE ACTIVITY (the fan view's shelf): the episodes they hearted, their
 * ratings and their comments, `limit` of each, newest first. Ratings and comments are listed only
 * on an episode whose podcast has a page (a slug). The watchlist is private and not here
 * (`listWatchlist`).
 */
export async function getProfileEpisodeActivity(db: Db, { profileId, limit }: { profileId: string; limit: number }): Promise<ProfileEpisodeActivity> {
  const [favorites, ratings, notes] = await Promise.all([
    listSavedEpisodes(db, { profileId, kind: "favorite", limit }),
    db
      .select({
        stars: episodeRatings.stars,
        review: episodeRatings.review,
        createdAt: episodeRatings.createdAt,
        id: episodes.id,
        slug: episodes.slug,
        title: episodes.title,
        podcastSlug: podcasts.slug,
        podcastName: podcasts.name,
      })
      .from(episodeRatings)
      .innerJoin(episodes, eq(episodes.id, episodeRatings.episodeId))
      .innerJoin(podcasts, eq(podcasts.id, episodes.podcastId))
      .where(eq(episodeRatings.profileId, profileId))
      .orderBy(desc(episodeRatings.createdAt))
      .limit(limit),
    db
      .select({
        content: episodeComments.content,
        timestampMs: episodeComments.timestampMs,
        createdAt: episodeComments.createdAt,
        id: episodes.id,
        slug: episodes.slug,
        title: episodes.title,
        imageUrl: episodes.imageUrl,
        podcastSlug: podcasts.slug,
        podcastName: podcasts.name,
        podcastImage: podcasts.imageUrl,
      })
      .from(episodeComments)
      .innerJoin(episodes, eq(episodes.id, episodeComments.episodeId))
      .innerJoin(podcasts, eq(podcasts.id, episodes.podcastId))
      .where(eq(episodeComments.profileId, profileId))
      .orderBy(desc(episodeComments.createdAt))
      .limit(limit),
  ]);
  return {
    favorites,
    ratings: ratings.map((r) => ({
      stars: Number(r.stars),
      review: r.review,
      created_at: r.createdAt,
      episode: { id: r.id, slug: r.slug, title: r.title, podcast: { slug: r.podcastSlug, name: r.podcastName } },
    })),
    notes: notes.map((n) => ({
      content: n.content,
      timestamp_ms: n.timestampMs,
      created_at: n.createdAt,
      episode: {
        id: n.id,
        slug: n.slug,
        title: n.title,
        image_url: n.imageUrl,
        podcast: { slug: n.podcastSlug, name: n.podcastName, image_url: n.podcastImage },
      },
    })),
  };
}
