// FROZEN ORACLE (2026-10-20): the pre-builder implementation, kept only so the parity test
// (nominationBundles.pglite.ts) proves the builders return the same bytes. Never import it from app code.
import { and, desc, asc, eq, sql, type SQL } from "drizzle-orm";
import { profiles, topicComments, topicVotes, topics } from "@/db/schema";
import type { Db } from "@/db/client";

export type TopicSort = "most_upvoted" | "trending" | "most_recent";

/** The subject a topic list (or count) narrows to; every field optional, as the RPC's parameters were. */
export interface TopicFilter {
  nominationId?: string | null;
  podcastId?: string | null;
  speakerXHandle?: string | null;
  speakerProfileId?: string | null;
  /** "user": every row whose source is not `ai` (the hero's user-sourced cards); "ai": only AI rows. */
  source?: "user" | "ai" | null;
}

export interface TopicsWithStatsQuery extends TopicFilter {
  type?: "statement" | "question" | null;
  sort?: TopicSort;
  trendingDays?: number;
  limit?: number;
  offset?: number;
  /** The viewer, for `has_voted`; never part of a cached read. */
  userId?: string | null;
}

/** One row, in the shape `get_topics_with_stats` returned (callers map it unchanged), plus the columns it left out. */
export interface TopicWithStatsRow {
  id: string;
  type: string;
  title: string;
  description: string | null;
  nomination_id: string | null;
  podcast_id: string | null;
  speaker_x_handle: string | null;
  creator_id: string;
  created_at: string;
  updated_at: string;
  votes_count: number;
  votes_count_period: number;
  comments_count: number;
  has_voted: boolean;
  creator: { id: string | null; first_name: string | null; last_name: string | null; x_handle: string | null; image_url: string | null; username: string | null };
  source: string;
  is_featured: boolean;
  categories: string[];
  tags: string[];
}

/** The largest page any caller asks for (the RPC had no cap). */
const MAX_LIMIT = 500;

/** The filter's SQL: the RPC's (the handle matches case-insensitively), plus the source split. */
function whereOf(q: TopicFilter & { type?: "statement" | "question" | null }): SQL | undefined {
  const where: SQL[] = [];
  if (q.nominationId) where.push(eq(topics.nominationId, q.nominationId));
  if (q.podcastId) where.push(eq(topics.podcastId, q.podcastId));
  if (q.speakerXHandle) where.push(sql`lower(${topics.speakerXHandle}) = lower(${q.speakerXHandle})`);
  if (q.speakerProfileId) where.push(eq(topics.speakerProfileId, q.speakerProfileId));
  if (q.type) where.push(eq(topics.type, q.type));
  if (q.source === "user") where.push(sql`${topics.source} is distinct from 'ai'`);
  if (q.source === "ai") where.push(eq(topics.source, "ai"));
  return where.length ? and(...where) : undefined;
}

/**
 * Topics with their vote and comment counts: the Drizzle port of `get_topics_with_stats`, with
 * the same filters and the same total order (votes or period votes or recency, then newest, then
 * non-AI, then id), so a page 2 never duplicates or skips a row. Also the columns the RPC left out
 * (`is_featured`, `categories`, `tags`).
 */
export async function listTopicsWithStats(db: Db, q: TopicsWithStatsQuery): Promise<TopicWithStatsRow[]> {
  const sort: TopicSort = q.sort ?? "most_upvoted";
  const days = Math.max(0, Math.min(365, Math.trunc(q.trendingDays ?? 7)));
  const limit = Math.max(0, Math.min(MAX_LIMIT, Math.trunc(q.limit ?? 50)));
  const offset = Math.max(0, Math.trunc(q.offset ?? 0));
  if (limit === 0) return [];

  const votes = sql<number>`count(distinct ${topicVotes.id})::int`;
  const periodVotes = sql<number>`(count(distinct ${topicVotes.id}) filter (where ${topicVotes.createdAt} >= now() - make_interval(days => ${days})))::int`;
  const comments = sql<number>`(select count(*)::int from ${topicComments} where ${topicComments.topicId} = ${topics.id})`;
  const hasVoted = q.userId
    ? sql<boolean>`exists (select 1 from ${topicVotes} uv where uv.topic_id = ${topics.id} and uv.voter_id = ${q.userId})`
    : sql<boolean>`false`;
  const primary = sort === "trending" ? periodVotes : sort === "most_recent" ? sql`extract(epoch from ${topics.createdAt})` : votes;

  const rows = await db
    .select({
      id: topics.id,
      type: topics.type,
      title: topics.title,
      description: topics.description,
      nominationId: topics.nominationId,
      podcastId: topics.podcastId,
      speakerXHandle: topics.speakerXHandle,
      creatorId: topics.creatorId,
      createdAt: topics.createdAt,
      updatedAt: topics.updatedAt,
      source: topics.source,
      isFeatured: topics.isFeatured,
      categories: topics.categories,
      tags: topics.tags,
      votes,
      periodVotes,
      comments,
      hasVoted,
      pId: profiles.id,
      pFirst: profiles.firstName,
      pLast: profiles.lastName,
      pHandle: profiles.xHandle,
      pImage: profiles.imageUrl,
      pUsername: profiles.username,
    })
    .from(topics)
    .leftJoin(topicVotes, eq(topicVotes.topicId, topics.id))
    .leftJoin(profiles, eq(profiles.id, topics.creatorId))
    .where(whereOf(q))
    .groupBy(topics.id, profiles.id)
    .orderBy(desc(primary), desc(topics.createdAt), desc(sql`(${topics.source} is distinct from 'ai')`), asc(topics.id))
    .limit(limit)
    .offset(offset);

  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    title: r.title,
    description: r.description,
    nomination_id: r.nominationId,
    podcast_id: r.podcastId,
    speaker_x_handle: r.speakerXHandle,
    creator_id: r.creatorId,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
    votes_count: Number(r.votes),
    votes_count_period: Number(r.periodVotes),
    comments_count: Number(r.comments),
    has_voted: Boolean(r.hasVoted),
    creator: { id: r.pId, first_name: r.pFirst, last_name: r.pLast, x_handle: r.pHandle, image_url: r.pImage, username: r.pUsername },
    source: r.source,
    is_featured: !!r.isFeatured,
    categories: (r.categories ?? []).filter(Boolean),
    tags: (r.tags ?? []).filter(Boolean),
  }));
}
