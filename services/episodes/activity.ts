import { desc, eq, sql } from "drizzle-orm";
import { episodeComments, episodeRatings, episodes, podcasts } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, type IdRef } from "@/db/bundle";
import { listFavoriteEpisodes } from "./saves";
import type { ProfileEpisodeActivity, ProfileEpisodeComment, ProfileEpisodeRating } from "./types";

/**
 * A PROFILE'S PUBLIC EPISODE ACTIVITY (the fan view's shelf): the episodes they hearted, their
 * ratings and their comments, `limit` of each, newest first. Ratings and comments are listed only
 * on an episode whose podcast has a page (a slug). The watchlist is private and not here
 * (`listWatchlist`).
 */
export async function getProfileEpisodeActivity(db: Db, { profileId, limit }: { profileId: string; limit: number }): Promise<ProfileEpisodeActivity> {
  const [favorites, ratings, notes] = await Promise.all([
    listFavoriteEpisodes(db, { profileId, limit }),
    profileRatingsQuery(db, { profileId, limit }),
    profileCommentsQuery(db, { profileId, limit }),
  ]);
  return { favorites, ratings: ratings.map(toProfileEpisodeRating), notes: notes.map(toProfileEpisodeComment) };
}

/**
 * A profile's ratings, newest first (a tie by the rating's id), `limit` of them, on episodes whose
 * podcast has a page (builder, `db/bundle.ts`, two steps: the page, then `n` numbering only its rows
 * for a bundle's `jsonRows`). `profileId` in hand, or an expression the
 * statement resolves (`IdRef`). Map with `toProfileEpisodeRating`.
 */
export function profileRatingsQuery(db: Db, { profileId, limit }: { profileId: IdRef; limit: number }) {
  const page = db
    .select({
      sortAt: sql<string>`${episodeRatings.createdAt}`.as("sort_at"),
      ratingId: sql<string>`${episodeRatings.id}`.as("rating_id"),
      ...jsonFields({
        stars: episodeRatings.stars,
        review: episodeRatings.review,
        createdAt: episodeRatings.createdAt,
        id: episodes.id,
        slug: episodes.slug,
        title: episodes.title,
        podcastSlug: podcasts.slug,
        podcastName: podcasts.name,
      }),
    })
    .from(episodeRatings)
    .innerJoin(episodes, eq(episodes.id, episodeRatings.episodeId))
    .innerJoin(podcasts, eq(podcasts.id, episodes.podcastId))
    .where(eq(episodeRatings.profileId, profileId))
    .orderBy(desc(episodeRatings.createdAt), desc(episodeRatings.id))
    .limit(limit)
    .as("page");
  return db
    .select({
      stars: page.stars,
      review: page.review,
      createdAt: page.createdAt,
      id: page.id,
      slug: page.slug,
      title: page.title,
      podcastSlug: page.podcastSlug,
      podcastName: page.podcastName,
      n: sql<number>`row_number() over (order by ${page.sortAt} desc, ${page.ratingId} desc)`.as("n"),
    })
    .from(page)
    .orderBy(desc(page.sortAt), desc(page.ratingId));
}

/** One `profileRatingsQuery` row (awaited or from a bundle's JSON). */
export function toProfileEpisodeRating(raw: unknown): ProfileEpisodeRating {
  const r = raw as Record<string, string | null>;
  return {
    stars: Number(r.stars),
    review: r.review,
    created_at: r.createdAt as string,
    episode: { id: r.id as string, slug: r.slug as string, title: r.title as string, podcast: { slug: r.podcastSlug as string, name: r.podcastName as string } },
  } as ProfileEpisodeRating;
}

/**
 * A profile's episode comments, newest first (a tie by the comment's id), `limit` of them, on episodes
 * whose podcast has a page (builder, two steps: the page, then `n` numbering only its rows). Map with `toProfileEpisodeComment`.
 */
export function profileCommentsQuery(db: Db, { profileId, limit }: { profileId: IdRef; limit: number }) {
  const page = db
    .select({
      sortAt: sql<string>`${episodeComments.createdAt}`.as("sort_at"),
      commentId: sql<string>`${episodeComments.id}`.as("comment_id"),
      ...jsonFields({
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
      }),
    })
    .from(episodeComments)
    .innerJoin(episodes, eq(episodes.id, episodeComments.episodeId))
    .innerJoin(podcasts, eq(podcasts.id, episodes.podcastId))
    .where(eq(episodeComments.profileId, profileId))
    .orderBy(desc(episodeComments.createdAt), desc(episodeComments.id))
    .limit(limit)
    .as("page");
  return db
    .select({
      content: page.content,
      timestampMs: page.timestampMs,
      createdAt: page.createdAt,
      id: page.id,
      slug: page.slug,
      title: page.title,
      imageUrl: page.imageUrl,
      podcastSlug: page.podcastSlug,
      podcastName: page.podcastName,
      podcastImage: page.podcastImage,
      n: sql<number>`row_number() over (order by ${page.sortAt} desc, ${page.commentId} desc)`.as("n"),
    })
    .from(page)
    .orderBy(desc(page.sortAt), desc(page.commentId));
}

/** One `profileCommentsQuery` row (awaited or from a bundle's JSON). */
export function toProfileEpisodeComment(raw: unknown): ProfileEpisodeComment {
  const n = raw as Record<string, unknown>;
  return {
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
  } as ProfileEpisodeComment;
}
