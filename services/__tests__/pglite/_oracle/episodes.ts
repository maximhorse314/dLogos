// FROZEN ORACLE (2026-10-21, develop c5fd003dc): the episode page's reads before the one-column
// builders (services/episodes/pageColumns.ts), kept only so the parity test (episodeBundles.pglite.ts)
// proves the builders and bundles return the same bytes. Never import it from app code.
// Copied from services/episodes/page.ts, counts.ts and viewer.ts; `listEpisodeFollowUps` calls the
// discovery service's public runner `rankPodcastNominees`, whose own output is pinned by its tests.
import { and, asc, avg, count, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { episodeChapters, episodeClaims, episodeCommentLikes, episodeComments, episodeRatings, episodeSaves, episodeTakeaways, episodes, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { bareHandle, personName } from "@/services/profiles/identity";
import { rankPodcastNominees } from "@/services/discovery";
import type {
  CampaignGuest,
  EpisodeBreakdown,
  EpisodeClaim,
  EpisodeClaimVerdict,
  EpisodeCommentRow,
  EpisodeCounts,
  EpisodeFollowUp,
  EpisodeRatings,
  EpisodeSubject,
  MoreEpisode,
  ViewerEpisodeState,
} from "@/services/episodes/types";

/** "First Last", or null (the row shows its username instead). */
const fullName = (first: string | null | undefined, last: string | null | undefined): string | null => personName(first, last) || null;

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The rating summary (average to one decimal, count) and the 20 newest written reviews. */
export async function getEpisodeRatings(db: Db, { episodeId }: EpisodeSubject): Promise<EpisodeRatings> {
  const [summary, reviews] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int`, average: sql<string | null>`avg(${episodeRatings.stars})` })
      .from(episodeRatings)
      .where(eq(episodeRatings.episodeId, episodeId)),
    db
      .select({
        id: episodeRatings.id,
        stars: episodeRatings.stars,
        review: episodeRatings.review,
        createdAt: episodeRatings.createdAt,
        authorId: profiles.id,
        firstName: profiles.firstName,
        lastName: profiles.lastName,
        username: profiles.username,
        imageUrl: profiles.imageUrl,
      })
      .from(episodeRatings)
      .leftJoin(profiles, eq(profiles.id, episodeRatings.profileId))
      .where(and(eq(episodeRatings.episodeId, episodeId), isNotNull(episodeRatings.review)))
      .orderBy(desc(episodeRatings.createdAt))
      .limit(20),
  ]);
  const count = Number(summary[0]?.n ?? 0);
  return {
    average: count > 0 && summary[0]?.average != null ? round1(Number(summary[0].average)) : null,
    count,
    reviews: reviews.map((r) => ({
      id: r.id,
      stars: Number(r.stars),
      review: r.review,
      created_at: r.createdAt,
      author: { id: r.authorId ?? "", name: fullName(r.firstName, r.lastName), username: r.username ?? null, image_url: r.imageUrl ?? null },
    })),
  };
}

/** The fan-funded campaign's guest (hero provenance line, share card); null without one. */
export async function getCampaignGuest(db: Db, { profileId }: { profileId: string | null }): Promise<CampaignGuest | null> {
  if (!profileId) return null;
  const [row] = await db
    .select({ slug: profiles.slug, firstName: profiles.firstName, lastName: profiles.lastName, imageUrl: profiles.imageUrl })
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
  return row ? { slug: row.slug ?? null, name: fullName(row.firstName, row.lastName), imageUrl: row.imageUrl ?? null } : null;
}

/** Takeaways, chapters and fact-checked claims: three indexed reads, together. */
export async function getEpisodeBreakdown(db: Db, { episodeId }: EpisodeSubject): Promise<EpisodeBreakdown> {
  const [takeaways, chapters, claims] = await Promise.all([
    db
      .select({ text: episodeTakeaways.text, tags: episodeTakeaways.tags, position: episodeTakeaways.position, start_ms: episodeTakeaways.startMs })
      .from(episodeTakeaways)
      .where(eq(episodeTakeaways.episodeId, episodeId))
      .orderBy(asc(episodeTakeaways.position)),
    db
      .select({ title: episodeChapters.title, start_ms: episodeChapters.startMs, position: episodeChapters.position })
      .from(episodeChapters)
      .where(eq(episodeChapters.episodeId, episodeId))
      .orderBy(asc(episodeChapters.position)),
    db
      .select({
        claim: episodeClaims.claim,
        verdict: episodeClaims.verdict,
        explanation: episodeClaims.explanation,
        source_name: episodeClaims.sourceName,
        source_url: episodeClaims.sourceUrl,
        start_ms: episodeClaims.startMs,
        position: episodeClaims.position,
      })
      .from(episodeClaims)
      .where(eq(episodeClaims.episodeId, episodeId))
      .orderBy(asc(episodeClaims.position)),
  ]);
  return {
    takeaways: takeaways.map((t) => ({ ...t, tags: t.tags ?? [], start_ms: t.start_ms ?? null })),
    chapters,
    claims: claims.map(
      (c): EpisodeClaim => ({
        ...c,
        verdict: c.verdict as EpisodeClaimVerdict,
        source_name: c.source_name ?? "",
        source_url: c.source_url ?? "",
        start_ms: c.start_ms ?? null,
      }),
    ),
  };
}

/**
 * The discussion: the 100 newest comments, each with its like count and its author's rating of
 * this episode. The viewer's own likes are `listViewerLikedComments`.
 */
export async function listEpisodeComments(db: Db, { episodeId }: EpisodeSubject): Promise<EpisodeCommentRow[]> {
  const rows = await db
    .select({
      id: episodeComments.id,
      content: episodeComments.content,
      timestampMs: episodeComments.timestampMs,
      parentCommentId: episodeComments.parentCommentId,
      createdAt: episodeComments.createdAt,
      authorId: profiles.id,
      firstName: profiles.firstName,
      lastName: profiles.lastName,
      username: profiles.username,
      slug: profiles.slug,
      imageUrl: profiles.imageUrl,
    })
    .from(episodeComments)
    .leftJoin(profiles, eq(profiles.id, episodeComments.profileId))
    .where(eq(episodeComments.episodeId, episodeId))
    .orderBy(desc(episodeComments.createdAt))
    .limit(100);
  const commentIds = rows.map((r) => r.id);
  const authorIds = Array.from(new Set(rows.map((r) => r.authorId).filter((id): id is string => !!id)));
  const [likes, ratings] = await Promise.all([
    commentIds.length
      ? db
          .select({ commentId: episodeCommentLikes.commentId, n: sql<number>`count(*)::int` })
          .from(episodeCommentLikes)
          .where(inArray(episodeCommentLikes.commentId, commentIds))
          .groupBy(episodeCommentLikes.commentId)
      : [],
    authorIds.length
      ? db
          .select({ profileId: episodeRatings.profileId, stars: episodeRatings.stars })
          .from(episodeRatings)
          .where(and(eq(episodeRatings.episodeId, episodeId), inArray(episodeRatings.profileId, authorIds)))
      : [],
  ]);
  const likeCount = new Map(likes.map((l) => [l.commentId, Number(l.n)]));
  const ratingBy = new Map(ratings.map((r) => [r.profileId, Number(r.stars)]));
  return rows.map((r) => ({
    id: r.id,
    content: r.content,
    timestamp_ms: r.timestampMs ?? null,
    parent_comment_id: r.parentCommentId ?? null,
    created_at: r.createdAt,
    likes_count: likeCount.get(r.id) ?? 0,
    author: {
      id: r.authorId ?? "",
      name: fullName(r.firstName, r.lastName),
      username: r.username ?? null,
      slug: r.slug ?? null,
      image_url: r.imageUrl ?? null,
      rating: r.authorId ? (ratingBy.get(r.authorId) ?? null) : null,
    },
  }));
}

/** "More from this show": the show's twelve newest synced episodes, less this one. */
export async function listMoreEpisodes(db: Db, { podcastId, episodeId }: { podcastId: string; episodeId: string }): Promise<MoreEpisode[]> {
  const rows = await db
    .select({ id: episodes.id, slug: episodes.slug, title: episodes.title, image_url: episodes.imageUrl, duration_seconds: episodes.durationSeconds })
    .from(episodes)
    .where(eq(episodes.podcastId, podcastId))
    .orderBy(sql`${episodes.datePublished} desc nulls last`)
    .limit(12);
  return rows.filter((e) => e.slug && e.id !== episodeId);
}

/**
 * "Keep the conversation going": the show's top nominees (by signatures) minus the campaign guest
 * this episode delivered, three at most, with their name, photo and a short pitch from their bio.
 */
export async function listEpisodeFollowUps(
  db: Db,
  { podcastId, campaignGuestProfileId }: { podcastId: string; campaignGuestProfileId: string | null },
): Promise<EpisodeFollowUp[]> {
  const ranked = (await rankPodcastNominees(db, { podcastId, limit: 4 })).rows;
  const top = ranked.filter((n) => n.slug && n.nominee_profile_id !== campaignGuestProfileId).slice(0, 3);
  if (top.length === 0) return [];
  const people = await db
    .select({ id: profiles.id, firstName: profiles.firstName, lastName: profiles.lastName, imageUrl: profiles.imageUrl, bio: profiles.bio })
    .from(profiles)
    .where(inArray(profiles.id, top.map((n) => n.nominee_profile_id)));
  const byId = new Map(people.map((p) => [p.id, p]));
  return top.map((n) => {
    const p = byId.get(n.nominee_profile_id);
    return {
      profileSlug: n.slug as string,
      xHandle: bareHandle(n.x_handle) || null,
      name: personName(p?.firstName, p?.lastName, n.x_handle) || "Guest",
      imageUrl: p?.imageUrl ?? null,
      pitch: p?.bio ? p.bio.slice(0, 140) : null,
      votes: n.total_count,
    };
  });
}

export async function getEpisodeCounts(db: Db, { episodeId }: EpisodeSubject): Promise<EpisodeCounts> {
  const [saves, notes, ratings] = await Promise.all([
    db.select({ kind: episodeSaves.kind, n: count() }).from(episodeSaves).where(eq(episodeSaves.episodeId, episodeId)).groupBy(episodeSaves.kind),
    db.select({ n: count() }).from(episodeComments).where(eq(episodeComments.episodeId, episodeId)),
    db.select({ n: count(), average: avg(episodeRatings.stars) }).from(episodeRatings).where(eq(episodeRatings.episodeId, episodeId)),
  ]);
  const saved = (kind: string) => Number(saves.find((s) => s.kind === kind)?.n ?? 0);
  const ratingCount = Number(ratings[0]?.n ?? 0);
  const average = ratingCount > 0 && ratings[0]?.average != null ? Math.round(Number(ratings[0].average) * 10) / 10 : null;
  return {
    favorites: saved("favorite"),
    watchlist: saved("watchlist"),
    notes: Number(notes[0]?.n ?? 0),
    rating: { average, count: ratingCount },
  };
}

const SIGNED_OUT: ViewerEpisodeState = { favorite: false, watchlist: false, myRating: null, me: null };

/** The viewer's saves on one episode, their rating of it and their avatar (the composer). */
export async function getViewerEpisode(db: Db, { profileId, episodeId }: { profileId: string | null; episodeId: string }): Promise<ViewerEpisodeState> {
  if (!profileId) return SIGNED_OUT;
  const [saves, rating, me] = await Promise.all([
    db
      .select({ kind: episodeSaves.kind })
      .from(episodeSaves)
      .where(and(eq(episodeSaves.episodeId, episodeId), eq(episodeSaves.profileId, profileId))),
    db
      .select({ stars: episodeRatings.stars, review: episodeRatings.review })
      .from(episodeRatings)
      .where(and(eq(episodeRatings.episodeId, episodeId), eq(episodeRatings.profileId, profileId)))
      .limit(1),
    db
      .select({ firstName: profiles.firstName, lastName: profiles.lastName, username: profiles.username, imageUrl: profiles.imageUrl })
      .from(profiles)
      .where(eq(profiles.id, profileId))
      .limit(1),
  ]);
  const kinds = new Set(saves.map((r) => r.kind));
  const mine = rating[0];
  const person = me[0];
  return {
    favorite: kinds.has("favorite"),
    watchlist: kinds.has("watchlist"),
    myRating: mine ? { stars: Number(mine.stars), review: mine.review ?? null } : null,
    me: person ? { name: personName(person.firstName, person.lastName) || null, username: person.username ?? null, imageUrl: person.imageUrl ?? null } : null,
  };
}

/** Which of these episodes the viewer has favorited (the carousel's hearts). */
export async function listViewerFavoriteEpisodes(db: Db, { profileId, episodeIds }: { profileId: string | null; episodeIds: string[] }): Promise<string[]> {
  if (!profileId || episodeIds.length === 0) return [];
  const rows = await db
    .select({ episodeId: episodeSaves.episodeId })
    .from(episodeSaves)
    .where(and(eq(episodeSaves.profileId, profileId), eq(episodeSaves.kind, "favorite"), inArray(episodeSaves.episodeId, episodeIds)));
  return rows.map((r) => r.episodeId);
}

/** Which of these comments the viewer has liked (the discussion's filled hearts). */
export async function listViewerLikedComments(db: Db, { profileId, commentIds }: { profileId: string | null; commentIds: string[] }): Promise<string[]> {
  if (!profileId || commentIds.length === 0) return [];
  const rows = await db
    .select({ commentId: episodeCommentLikes.commentId })
    .from(episodeCommentLikes)
    .where(and(eq(episodeCommentLikes.profileId, profileId), inArray(episodeCommentLikes.commentId, commentIds)));
  return rows.map((r) => r.commentId);
}
