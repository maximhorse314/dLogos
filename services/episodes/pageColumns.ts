import { and, asc, desc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { episodeChapters, episodeClaims, episodeCommentLikes, episodeComments, episodeRatings, episodeSaves, episodeTakeaways, episodes, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, jsonObject, jsonOne, jsonRows, type IdRef } from "@/db/bundle";
import { bareHandle, personName, toHandle } from "@/services/profiles/identity";
import { rankedJson, toRankedNomination, type RankNominationsQuery } from "@/services/discovery/rankings";
import type {
  CampaignGuest,
  EpisodeBreakdown,
  EpisodeClaim,
  EpisodeClaimVerdict,
  EpisodeCommentRow,
  EpisodeCounts,
  EpisodeFollowUp,
  EpisodeRatings,
  MoreEpisode,
  ViewerEpisodeState,
} from "./types";

/**
 * THE EPISODE READS AS BUILDERS (docs/playbooks/services.md §4, "The data path"). Each read is ONE
 * scalar column (a subquery answering JSON) plus its mapper, written once here: the runners in
 * `page.ts`, `counts.ts` and `viewer.ts` run one column each (one statement), and a page bundle puts
 * several side by side in one statement (`pageBundle.ts`; the podcast page's Featured Episode keys
 * them by its own rows). Every id is an `IdRef` (`db/bundle.ts`): a value in hand, or an expression the
 * statement resolves itself (the episode page's slugs, a correlated outer column).
 *
 * Lists are built in two steps (an inner select of the page's ids and sort keys with `where`,
 * `order by`, `limit`, then the outer select joining what the row shows over those rows only), and each
 * row carries `n`, its place on the page, which orders the JSON array. A row is keyed by its SQL alias
 * (`jsonFields`), so timestamps and numerics read as the driver's text, as an awaited select gives them.
 */

/** "First Last", or null (the row shows its username instead). */
const fullName = (first: string | null | undefined, last: string | null | undefined): string | null => personName(first, last) || null;

const round1 = (n: number) => Math.round(n * 10) / 10;

/** A subquery as a scalar value. */
const scalar = (query: SQL | { getSQL(): SQL }): SQL => sql`(${query})`;

/** A row's place on its page: `row_number()` over the page's own rows (never the whole match). */
const place = (order: SQL) => sql<number>`row_number() over (order by ${order})`;

// ─── Live counts ────────────────────────────────────────────────────────────

/** The episode's saves by kind, its fan notes and its rating (count and average): one JSON object. */
export function episodeCountsColumn(db: Db, episodeId: IdRef): SQL {
  const saves = (kind: "favorite" | "watchlist") =>
    scalar(db.select({ n: sql`count(*)` }).from(episodeSaves).where(and(eq(episodeSaves.episodeId, episodeId), eq(episodeSaves.kind, kind))));
  return jsonObject({
    favorites: saves("favorite"),
    watchlist: saves("watchlist"),
    notes: scalar(db.select({ n: sql`count(*)` }).from(episodeComments).where(eq(episodeComments.episodeId, episodeId))),
    ratingCount: scalar(db.select({ n: sql`count(*)` }).from(episodeRatings).where(eq(episodeRatings.episodeId, episodeId))),
    ratingAverage: scalar(db.select({ a: sql`avg(${episodeRatings.stars})::text` }).from(episodeRatings).where(eq(episodeRatings.episodeId, episodeId))),
  });
}

type RawCounts = { favorites: unknown; watchlist: unknown; notes: unknown; ratingCount: unknown; ratingAverage: string | null };

export function toEpisodeCounts(raw: RawCounts): EpisodeCounts {
  const ratingCount = Number(raw.ratingCount ?? 0);
  return {
    favorites: Number(raw.favorites ?? 0),
    watchlist: Number(raw.watchlist ?? 0),
    notes: Number(raw.notes ?? 0),
    rating: { average: ratingCount > 0 && raw.ratingAverage != null ? round1(Number(raw.ratingAverage)) : null, count: ratingCount },
  };
}

// ─── Ratings and reviews ────────────────────────────────────────────────────

const REVIEWS_SHOWN = 20;

/** The 20 newest written reviews, with each author. */
export function episodeReviewsQuery(db: Db, episodeId: IdRef) {
  const page = db
    .select({ id: episodeRatings.id, createdAt: episodeRatings.createdAt })
    .from(episodeRatings)
    .where(and(eq(episodeRatings.episodeId, episodeId), isNotNull(episodeRatings.review)))
    .orderBy(desc(episodeRatings.createdAt), desc(episodeRatings.id))
    .limit(REVIEWS_SHOWN)
    .as("review_page");
  return db
    .select(
      jsonFields({
        id: episodeRatings.id,
        stars: episodeRatings.stars,
        review: episodeRatings.review,
        createdAt: episodeRatings.createdAt,
        authorId: profiles.id,
        firstName: profiles.firstName,
        lastName: profiles.lastName,
        username: profiles.username,
        imageUrl: profiles.imageUrl,
        n: place(sql`${page.createdAt} desc, ${page.id} desc`),
      }),
    )
    .from(page)
    .innerJoin(episodeRatings, eq(episodeRatings.id, page.id))
    .leftJoin(profiles, eq(profiles.id, episodeRatings.profileId));
}

/** The rating summary (count, average) and the written reviews: one JSON object. */
export function episodeRatingsColumn(db: Db, episodeId: IdRef): SQL {
  return jsonObject({
    count: scalar(db.select({ n: sql`count(*)` }).from(episodeRatings).where(eq(episodeRatings.episodeId, episodeId))),
    average: scalar(db.select({ a: sql`avg(${episodeRatings.stars})::text` }).from(episodeRatings).where(eq(episodeRatings.episodeId, episodeId))),
    reviews: jsonRows(episodeReviewsQuery(db, episodeId), sql`s.n`),
  });
}

type RawReview = {
  id: string;
  stars: string;
  review: string | null;
  createdAt: string;
  authorId: string | null;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  imageUrl: string | null;
};

export function toEpisodeRatings(raw: { count: unknown; average: string | null; reviews: RawReview[] }): EpisodeRatings {
  const count = Number(raw.count ?? 0);
  return {
    average: count > 0 && raw.average != null ? round1(Number(raw.average)) : null,
    count,
    reviews: raw.reviews.map((r) => ({
      id: r.id,
      stars: Number(r.stars),
      review: r.review,
      created_at: r.createdAt,
      author: { id: r.authorId ?? "", name: fullName(r.firstName, r.lastName), username: r.username ?? null, image_url: r.imageUrl ?? null },
    })),
  };
}

// ─── Campaign guest ─────────────────────────────────────────────────────────

/** The episode's campaign guest (`campaign_guest_profile_id`), to key `campaignGuestColumn` by an episode. */
export function campaignGuestIdOf(db: Db, episodeId: IdRef): SQL {
  return scalar(db.select({ id: episodes.campaignGuestProfileId }).from(episodes).where(eq(episodes.id, episodeId)));
}

/** The fan-funded campaign's guest (slug, name parts, photo), or JSON null. */
export function campaignGuestColumn(db: Db, profileId: IdRef): SQL {
  return jsonOne(
    db
      .select(jsonFields({ slug: profiles.slug, firstName: profiles.firstName, lastName: profiles.lastName, imageUrl: profiles.imageUrl }))
      .from(profiles)
      .where(eq(profiles.id, profileId))
      .limit(1),
  );
}

type RawGuest = { slug: string | null; firstName: string | null; lastName: string | null; imageUrl: string | null };

export function toCampaignGuest(raw: RawGuest | null): CampaignGuest | null {
  return raw ? { slug: raw.slug ?? null, name: fullName(raw.firstName, raw.lastName), imageUrl: raw.imageUrl ?? null } : null;
}

// ─── Breakdown ──────────────────────────────────────────────────────────────

/** Takeaways, chapters and fact-checked claims, each in position order: one JSON object. */
export function episodeBreakdownColumn(db: Db, episodeId: IdRef): SQL {
  const takeaways = db
    .select(jsonFields({ text: episodeTakeaways.text, tags: episodeTakeaways.tags, position: episodeTakeaways.position, start_ms: episodeTakeaways.startMs }))
    .from(episodeTakeaways)
    .where(eq(episodeTakeaways.episodeId, episodeId));
  const chapters = db
    .select(jsonFields({ title: episodeChapters.title, start_ms: episodeChapters.startMs, position: episodeChapters.position }))
    .from(episodeChapters)
    .where(eq(episodeChapters.episodeId, episodeId));
  const claims = db
    .select(
      jsonFields({
        claim: episodeClaims.claim,
        verdict: episodeClaims.verdict,
        explanation: episodeClaims.explanation,
        source_name: episodeClaims.sourceName,
        source_url: episodeClaims.sourceUrl,
        start_ms: episodeClaims.startMs,
        position: episodeClaims.position,
      }),
    )
    .from(episodeClaims)
    .where(eq(episodeClaims.episodeId, episodeId));
  const byPosition = sql`s.position`;
  return jsonObject({ takeaways: jsonRows(takeaways, byPosition), chapters: jsonRows(chapters, byPosition), claims: jsonRows(claims, byPosition) });
}

type RawTakeaway = { text: string; tags: string[] | null; position: number; start_ms: number | null };
type RawChapter = { title: string; start_ms: number; position: number };
type RawClaim = { claim: string; verdict: string; explanation: string; source_name: string | null; source_url: string | null; start_ms: number | null; position: number };

export function toEpisodeBreakdown(raw: { takeaways: RawTakeaway[]; chapters: RawChapter[]; claims: RawClaim[] }): EpisodeBreakdown {
  return {
    takeaways: raw.takeaways.map((t) => ({ text: t.text, tags: t.tags ?? [], position: t.position, start_ms: t.start_ms ?? null })),
    chapters: raw.chapters.map((c) => ({ title: c.title, start_ms: c.start_ms, position: c.position })),
    claims: raw.claims.map(
      (c): EpisodeClaim => ({
        claim: c.claim,
        verdict: c.verdict as EpisodeClaimVerdict,
        explanation: c.explanation,
        source_name: c.source_name ?? "",
        source_url: c.source_url ?? "",
        start_ms: c.start_ms ?? null,
        position: c.position,
      }),
    ),
  };
}

// ─── Discussion ─────────────────────────────────────────────────────────────

const COMMENTS_SHOWN = 100;

/** The discussion's page: the 100 newest comments' ids and sort keys (the viewer's likes are read over it). */
export function episodeCommentsPage(db: Db, episodeId: IdRef) {
  return db
    .select({ id: episodeComments.id, createdAt: episodeComments.createdAt })
    .from(episodeComments)
    .where(eq(episodeComments.episodeId, episodeId))
    .orderBy(desc(episodeComments.createdAt), desc(episodeComments.id))
    .limit(COMMENTS_SHOWN);
}

/** The discussion: the 100 newest comments, each with its like count and its author's rating of the episode. */
export function episodeCommentsQuery(db: Db, episodeId: IdRef) {
  const page = episodeCommentsPage(db, episodeId).as("comment_page");
  return db
    .select(
      jsonFields({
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
        likes: scalar(db.select({ n: sql`count(*)` }).from(episodeCommentLikes).where(eq(episodeCommentLikes.commentId, episodeComments.id))),
        rating: scalar(
          db
            .select({ stars: sql`${episodeRatings.stars}::text` })
            .from(episodeRatings)
            .where(and(eq(episodeRatings.episodeId, episodeComments.episodeId), eq(episodeRatings.profileId, profiles.id))),
        ),
        n: place(sql`${page.createdAt} desc, ${page.id} desc`),
      }),
    )
    .from(page)
    .innerJoin(episodeComments, eq(episodeComments.id, page.id))
    .leftJoin(profiles, eq(profiles.id, episodeComments.profileId));
}

/** The discussion as one JSON array, newest first. */
export function episodeCommentsColumn(db: Db, episodeId: IdRef): SQL {
  return jsonRows(episodeCommentsQuery(db, episodeId), sql`s.n`);
}

type RawComment = {
  id: string;
  content: string;
  timestampMs: number | null;
  parentCommentId: string | null;
  createdAt: string;
  authorId: string | null;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  slug: string | null;
  imageUrl: string | null;
  likes: unknown;
  rating: string | null;
};

export function toEpisodeComments(raws: RawComment[]): EpisodeCommentRow[] {
  return raws.map((r) => ({
    id: r.id,
    content: r.content,
    timestamp_ms: r.timestampMs ?? null,
    parent_comment_id: r.parentCommentId ?? null,
    created_at: r.createdAt,
    likes_count: Number(r.likes ?? 0),
    author: {
      id: r.authorId ?? "",
      name: fullName(r.firstName, r.lastName),
      username: r.username ?? null,
      slug: r.slug ?? null,
      image_url: r.imageUrl ?? null,
      rating: r.authorId && r.rating != null ? Number(r.rating) : null,
    },
  }));
}

// ─── More from this show ────────────────────────────────────────────────────

const MORE_EPISODES_READ = 12;

/** The show's twelve newest synced episodes (ids and sort key): the "More from this show" page. */
export function showLatestEpisodesPage(db: Db, podcastId: IdRef) {
  return db
    .select({ id: episodes.id, datePublished: episodes.datePublished })
    .from(episodes)
    .where(eq(episodes.podcastId, podcastId))
    .orderBy(sql`${episodes.datePublished} desc nulls last`, asc(episodes.id))
    .limit(MORE_EPISODES_READ);
}

/** "More from this show": the twelve newest, less this one (and any without a slug). */
export function moreEpisodesQuery(db: Db, podcastId: IdRef, currentEpisodeId: IdRef) {
  const page = showLatestEpisodesPage(db, podcastId).as("latest_page");
  return db
    .select(
      jsonFields({
        id: episodes.id,
        slug: episodes.slug,
        title: episodes.title,
        image_url: episodes.imageUrl,
        duration_seconds: episodes.durationSeconds,
        n: place(sql`${page.datePublished} desc nulls last, ${page.id}`),
      }),
    )
    .from(page)
    .innerJoin(episodes, eq(episodes.id, page.id))
    .where(and(sql`${episodes.slug} <> ''`, sql`${episodes.id} is distinct from ${currentEpisodeId}`));
}

export function moreEpisodesColumn(db: Db, podcastId: IdRef, currentEpisodeId: IdRef): SQL {
  return jsonRows(moreEpisodesQuery(db, podcastId, currentEpisodeId), sql`s.n`);
}

type RawMoreEpisode = { id: string; slug: string; title: string; image_url: string | null; duration_seconds: number | null };

export function toMoreEpisodes(raws: RawMoreEpisode[]): MoreEpisode[] {
  return raws.map((e) => ({ id: e.id, slug: e.slug, title: e.title, image_url: e.image_url, duration_seconds: e.duration_seconds }));
}

// ─── Follow-ups ─────────────────────────────────────────────────────────────

/**
 * The show's four top nominees by signatures (the discovery ranking), so three remain without the campaign
 * guest, with each one's bio off the profile row the ranking joins.
 */
const followUpRanking = (podcastId: IdRef): RankNominationsQuery => ({ podcastId, sort: "votes", limit: 4, personBio: true });

/**
 * "Keep the conversation going": the show's top nominees and their bios (the discovery service's ranking, by
 * its rule, aggregated once), in the ranking's order. The mapper drops the campaign guest and keeps three.
 */
export function episodeFollowUpsColumn(db: Db, podcastId: IdRef): SQL {
  return rankedJson.nominations(db, followUpRanking(podcastId));
}

type RawFollowUp = Parameters<typeof toRankedNomination>[0];

export function toEpisodeFollowUps(raw: RawFollowUp[], campaignGuestProfileId: string | null): EpisodeFollowUp[] {
  return raw
    .map((row) => ({ row, ranked: toRankedNomination(row) }))
    .filter(({ ranked }) => ranked.nominee.slug && ranked.nominee.id !== campaignGuestProfileId)
    .slice(0, 3)
    .map(({ row, ranked }) => {
      const handle = toHandle(ranked.nominee.xHandle);
      const pitch = row.personBio;
      return {
        profileSlug: ranked.nominee.slug as string,
        xHandle: bareHandle(handle) || null,
        name: personName(row.personFirst, row.personLast, handle) || "Guest",
        imageUrl: row.personImage ?? null,
        pitch: pitch ? pitch.slice(0, 140) : null,
        votes: ranked.votes,
      };
    });
}

// ─── The viewer's own ───────────────────────────────────────────────────────

/** The viewer's saves on one episode, their rating of it and their avatar: one JSON object. */
export function viewerEpisodeColumn(db: Db, profileId: string, episodeId: IdRef): SQL {
  return jsonObject({
    kinds: scalar(
      db
        .select({ kinds: sql`coalesce(json_agg(${episodeSaves.kind}), '[]'::json)` })
        .from(episodeSaves)
        .where(and(eq(episodeSaves.episodeId, episodeId), eq(episodeSaves.profileId, profileId))),
    ),
    rating: jsonOne(
      db
        .select(jsonFields({ stars: episodeRatings.stars, review: episodeRatings.review }))
        .from(episodeRatings)
        .where(and(eq(episodeRatings.episodeId, episodeId), eq(episodeRatings.profileId, profileId)))
        .limit(1),
    ),
    me: jsonOne(
      db
        .select(jsonFields({ firstName: profiles.firstName, lastName: profiles.lastName, username: profiles.username, imageUrl: profiles.imageUrl }))
        .from(profiles)
        .where(eq(profiles.id, profileId))
        .limit(1),
    ),
  });
}

type RawViewerEpisode = {
  kinds: string[];
  rating: { stars: string; review: string | null } | null;
  me: { firstName: string | null; lastName: string | null; username: string | null; imageUrl: string | null } | null;
};

export function toViewerEpisodeState(raw: RawViewerEpisode): ViewerEpisodeState {
  const kinds = new Set(raw.kinds);
  const { rating, me } = raw;
  return {
    favorite: kinds.has("favorite"),
    watchlist: kinds.has("watchlist"),
    myRating: rating ? { stars: Number(rating.stars), review: rating.review ?? null } : null,
    me: me ? { name: personName(me.firstName, me.lastName) || null, username: me.username ?? null, imageUrl: me.imageUrl ?? null } : null,
  };
}

/** Which of these episodes (ids, or a subquery of ids) the viewer has favorited. */
export function viewerFavoriteEpisodesQuery(db: Db, profileId: string, episodeIds: readonly string[] | SQL) {
  return db
    .select(jsonFields({ episodeId: episodeSaves.episodeId }))
    .from(episodeSaves)
    .where(and(eq(episodeSaves.profileId, profileId), eq(episodeSaves.kind, "favorite"), inArray(episodeSaves.episodeId, episodeIds as string[] | SQL)));
}

/** Which of these comments (ids, or a subquery of ids) the viewer has liked. */
export function viewerLikedCommentsQuery(db: Db, profileId: string, commentIds: readonly string[] | SQL) {
  return db
    .select(jsonFields({ commentId: episodeCommentLikes.commentId }))
    .from(episodeCommentLikes)
    .where(and(eq(episodeCommentLikes.profileId, profileId), inArray(episodeCommentLikes.commentId, commentIds as string[] | SQL)));
}
