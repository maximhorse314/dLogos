import { and, desc, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { profiles, topicComments, topicVotes, topics } from "@/db/schema";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Db } from "@/db/client";
import { nominationKeys } from "@/services/nominations/pairKeys";
import type { NominationPair } from "@/services/nominations/types";
import { countOf, type IdRef, jsonFields, jsonObject, jsonOne, jsonRows, rowColumns, rowOf, runBundle } from "@/db/bundle";

export type TopicSort = "most_upvoted" | "trending" | "most_recent";

/** The subject a topic list (or count) narrows to; every field optional, as the RPC's parameters were. */
export interface TopicFilter {
  nominationId?: string | null;
  podcastId?: IdRef | null;
  speakerXHandle?: string | null;
  speakerProfileId?: IdRef | null;
  /** "user": every row whose source is not `ai` (the hero's user-sourced cards); "ai": only AI rows. */
  source?: "user" | "ai" | null;
  /** A nomination named by its slugs (the nomination page's first wave): its show and nominee, resolved in the statement. */
  pair?: NominationPair;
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
  if (q.pair) {
    const keys = nominationKeys(q.pair);
    where.push(eq(topics.podcastId, keys.podcastId), eq(topics.speakerProfileId, keys.nomineeProfileId));
  }
  return where.length ? and(...where) : undefined;
}

/**
 * TOPICS WITH THEIR VOTE AND COMMENT COUNTS (builder, `db/bundle.ts`): the Drizzle port of
 * `get_topics_with_stats`, with the same filters and the same total order (votes or period votes or
 * recency, then newest, then non-AI, then id), so a page 2 never duplicates or skips a row. Also the
 * columns the RPC left out (`is_featured`, `categories`, `tags`). Null for an empty page (`limit` 0).
 */
export function topicsWithStatsQuery(db: Db, q: TopicsWithStatsQuery) {
  const sort: TopicSort = q.sort ?? "most_upvoted";
  const days = Math.max(0, Math.min(365, Math.trunc(q.trendingDays ?? 7)));
  const limit = Math.max(0, Math.min(MAX_LIMIT, Math.trunc(q.limit ?? 50)));
  const offset = Math.max(0, Math.trunc(q.offset ?? 0));
  if (limit === 0) return null;

  const votes = sql<number>`count(distinct ${topicVotes.id})::int`;
  const periodVotes = sql<number>`(count(distinct ${topicVotes.id}) filter (where ${topicVotes.createdAt} >= now() - make_interval(days => ${days})))::int`;
  const comments = sql<number>`(select count(*)::int from ${topicComments} where ${topicComments.topicId} = ${topics.id})`;
  const hasVoted = q.userId
    ? sql<boolean>`exists (select 1 from ${topicVotes} uv where uv.topic_id = ${topics.id} and uv.voter_id = ${q.userId})`
    : sql<boolean>`false`;
  const primary = sort === "trending" ? periodVotes : sort === "most_recent" ? sql`extract(epoch from ${topics.createdAt})` : votes;
  const human = sql`(${topics.source} is distinct from 'ai')`;
  // The page's ids and sort keys first (votes need the topic's votes grouped), then the row over those only.
  const page = db
    .select({
      id: topics.id,
      votes: votes.as("page_votes"),
      period: periodVotes.as("page_period"),
      primary: sql<number>`${primary}`.as("page_primary"),
      at: topics.createdAt,
      human: sql<boolean>`${human}`.as("page_human"),
    })
    .from(topics)
    .leftJoin(topicVotes, eq(topicVotes.topicId, topics.id))
    .where(whereOf(q))
    .groupBy(topics.id)
    .orderBy(desc(primary), desc(topics.createdAt), desc(human), asc(topics.id))
    .limit(limit)
    .offset(offset)
    .as("page");
  const order = [desc(page.primary), desc(page.at), desc(page.human), asc(page.id)];
  const nonEmpty = (values: PgColumn) => sql`array(select v from unnest(${values}) as v where v is not null and v <> '')`;

  const row = jsonObject({
    id: topics.id,
    type: topics.type,
    title: topics.title,
    description: topics.description,
    nomination_id: topics.nominationId,
    podcast_id: topics.podcastId,
    speaker_x_handle: topics.speakerXHandle,
    creator_id: topics.creatorId,
    created_at: topics.createdAt,
    updated_at: topics.updatedAt,
    votes_count: page.votes,
    votes_count_period: page.period,
    comments_count: comments,
    has_voted: hasVoted,
    creator: jsonObject({
      id: profiles.id,
      first_name: profiles.firstName,
      last_name: profiles.lastName,
      x_handle: profiles.xHandle,
      image_url: profiles.imageUrl,
      username: profiles.username,
    }),
    source: topics.source,
    is_featured: sql`coalesce(${topics.isFeatured}, false)`,
    categories: nonEmpty(topics.categories),
    tags: nonEmpty(topics.tags),
  });

  return db
    .select(rowColumns(row, order, countOf(topics, whereOf(q))))
    .from(page)
    .innerJoin(topics, eq(topics.id, page.id))
    .leftJoin(profiles, eq(profiles.id, topics.creatorId))
    .orderBy(...order);
}

/** A page of topics with their stats (`topicsWithStatsQuery`): one statement. */
export async function listTopicsWithStats(db: Db, q: TopicsWithStatsQuery): Promise<TopicWithStatsRow[]> {
  const builder = topicsWithStatsQuery(db, q);
  return builder ? (await builder).map(rowOf<TopicWithStatsRow>) : [];
}

/** Every count a topics view labels (all, statements, questions, featured). */
export interface TopicTabCounts {
  all: number;
  statements: number;
  questions: number;
  featured: number;
}

/** THE TAB COUNTS (builder, `db/bundle.ts`): every count a topics view labels, for one filter; one row (`toTopicTabCounts`). */
export function topicTabCountsQuery(db: Db, filter: TopicFilter) {
  return db
    .select(
      jsonFields({
        all: sql<number>`count(*)::int`,
        statements: sql<number>`(count(*) filter (where ${topics.type} = 'statement'))::int`,
        questions: sql<number>`(count(*) filter (where ${topics.type} = 'question'))::int`,
        featured: sql<number>`(count(*) filter (where ${topics.isFeatured}))::int`,
      }),
    )
    .from(topics)
    .where(whereOf(filter));
}

export function toTopicTabCounts(row: Partial<Record<keyof TopicTabCounts, unknown>> | null | undefined): TopicTabCounts {
  return { all: Number(row?.all ?? 0), statements: Number(row?.statements ?? 0), questions: Number(row?.questions ?? 0), featured: Number(row?.featured ?? 0) };
}

/** Every count a topics view labels, for one filter (`topicTabCountsQuery`): one statement. */
export async function countTopicTabs(db: Db, filter: TopicFilter): Promise<TopicTabCounts> {
  const [row] = await topicTabCountsQuery(db, filter);
  return toTopicTabCounts(row);
}

/** A topics view's rows (`topicsWithStatsQuery`) as one JSON column of a bundle; map with `rowOf`. */
export function topicRowsJson(db: Db, q: TopicsWithStatsQuery) {
  const builder = topicsWithStatsQuery(db, q);
  return builder ? jsonRows<{ row: TopicWithStatsRow }>(builder, sql`s.n`) : sql<{ row: TopicWithStatsRow }[]>`'[]'::json`;
}

/**
 * A topics view's page: its rows (`topicsWithStatsQuery`) and its tab counts (`topicTabCountsQuery`,
 * over `counts`, the view's filter without the tab's type) in ONE statement.
 */
export async function readTopicsPage(db: Db, input: { rows: TopicsWithStatsQuery; counts: TopicFilter }): Promise<{ rows: TopicWithStatsRow[]; counts: TopicTabCounts }> {
  const row = await runBundle(db, { rows: topicRowsJson(db, input.rows), counts: jsonOne<Record<keyof TopicTabCounts, unknown>>(topicTabCountsQuery(db, input.counts)) });
  return { rows: row.rows.map(rowOf<TopicWithStatsRow>), counts: toTopicTabCounts(row.counts) };
}

/**
 * Of these shows, the ones where the fan has shaped the conversation about a speaker: created a
 * topic about them there, or upvoted one (the speaker profile's board picks "Shape" or "Rally" by
 * it). Topics are keyed by the speaker's handle, matched case-insensitively as `whereOf` does.
 */
export async function listShapedPodcasts(db: Db, input: { profileId: string; speakerXHandle: string; podcastIds: readonly string[] }): Promise<string[]> {
  if (input.podcastIds.length === 0) return [];
  const about = and(sql`lower(${topics.speakerXHandle}) = lower(${input.speakerXHandle})`, inArray(topics.podcastId, [...input.podcastIds]));
  const [created, upvoted] = await Promise.all([
    db.select({ podcastId: topics.podcastId }).from(topics).where(and(eq(topics.creatorId, input.profileId), about)),
    db
      .select({ podcastId: topics.podcastId })
      .from(topicVotes)
      .innerJoin(topics, eq(topics.id, topicVotes.topicId))
      .where(and(eq(topicVotes.voterId, input.profileId), about)),
  ]);
  const shaped = new Set<string>();
  for (const row of [...created, ...upvoted]) if (row.podcastId) shaped.add(row.podcastId);
  return Array.from(shaped);
}

/**
 * THE TOPIC SPEAKERS' NAMES (builder): the profiles behind these bare X handles (a list, or a subquery of
 * `@handle`s the statement reads), for a show-wide topics list that names each row's speaker. Map with
 * `toTopicSpeakerNames`. Topics still key their speaker by handle (people-identity debt).
 */
export function topicSpeakerNamesQuery(db: Db, handles: readonly string[] | SQL) {
  return db
    .select(jsonFields({ xHandle: profiles.xHandle, firstName: profiles.firstName, lastName: profiles.lastName }))
    .from(profiles)
    .where(Array.isArray(handles) ? inArray(profiles.xHandle, handles.map((h) => `@${h.replace(/^@/, "").toLowerCase()}`)) : sql`${profiles.xHandle} in (${handles})`);
}

/** The `@handle`s of a show's topic speakers, as a subquery (a show-wide list's names in its own statement). */
export const showTopicSpeakerHandles = (podcastId: IdRef): SQL =>
  sql`select '@' || lower(regexp_replace(${topics.speakerXHandle}, '^@', '')) from ${topics} where ${and(eq(topics.podcastId, podcastId), sql`${topics.speakerXHandle} is not null`)}`;

/** Bare lowercase handle → "First Last" (else the stored handle). */
export function toTopicSpeakerNames(rows: Record<"xHandle" | "firstName" | "lastName", unknown>[]): Record<string, string> {
  const names: Record<string, string> = {};
  for (const p of rows) {
    const handle = p.xHandle as string | null;
    if (!handle) continue;
    names[handle.replace(/^@/, "").toLowerCase()] = [p.firstName as string | null, p.lastName as string | null].filter(Boolean).join(" ") || handle;
  }
  return names;
}

/** The names behind these bare handles (`topicSpeakerNamesQuery`): one statement. */
export async function listTopicSpeakerNames(db: Db, bareHandles: string[]): Promise<Record<string, string>> {
  if (bareHandles.length === 0) return {};
  return toTopicSpeakerNames(await topicSpeakerNamesQuery(db, bareHandles));
}
