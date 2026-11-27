import { and, asc, desc, eq, gt, isNotNull, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { episodes, nominationSignatures as ns, podcasts, profiles, topics, topicVotes } from "@/db/schema";
import type { Db } from "@/db/client";
import { toHandle } from "@/services/profiles/identity";
import { jsonFields, jsonOne, jsonRows, type IdRef } from "@/db/bundle";
import { clamp, daysAgo, iso, notHidden, personColumns, podcastColumns, toPersonRef, toPodcastRef, type PersonCols, type PodcastCols } from "./rows";
import { countPodcasts } from "./live";
import type { NominationKey, RankedNomination, RankedNominees, RankedPodcast, RankedSpeaker, SiteTotals, TopQuestion } from "./types";

/**
 * THE DISCOVERY RANKINGS: one core per subject (`rankNominations`, `rankPodcasts`, `rankSpeakers`),
 * each one statement over `nomination_signatures` (the vote source), and thin variants that fix a
 * policy. They replace `get_podcast_nomination_votes`, `get_podcast_list`, `get_user_list`,
 * `get_nomination_counts_v2`, `get_podcast_engagement_metrics`, `get_global_metrics` and the
 * questions read. They aggregate the whole table, so a page reads them in a cached tier, never
 * per request. Ties break on stable keys so a rebuild renders the same order. A hidden nomination
 * (`notHidden`) is in none of them: not its row, not its signatures in a show's or a person's
 * counts, so a show or a person whose only nominations are hidden is not ranked.
 */

/** The signature's nomination is not hidden. */
const visible = () => notHidden(ns.podcastId, ns.nomineeProfileId);
/** A query's `offset` as rows to skip: a whole number, never below zero. */
const skip = (offset?: number) => Math.max(0, Math.floor(offset ?? 0));
const within = (days: number) => sql`${ns.createdAt} >= ${daysAgo(days)}`;

export interface RankNominationsQuery {
  /**
   * `votes`: most signatures first; `newest`: latest first signature first; `latest`: latest
   * signature first; `hot`: most signatures in the last `recentDays`, then most overall.
   */
  sort?: "votes" | "newest" | "latest" | "hot";
  /** Count only signatures inside the last N days (and rank only nominations with one). */
  windowDays?: number | null;
  /** The window `recentVotes` counts (and the `hot` sort ranks) over; 0 recent votes without one. */
  recentDays?: number | null;
  /** The show: its id, or an expression the statement resolves (`IdRef`, a slug's lookup). */
  podcastId?: IdRef;
  /** The nominee: their profile id, or an expression the statement resolves (`IdRef`). */
  nomineeProfileId?: IdRef;
  /**
   * Only these nominations: a subquery of `(podcast_id, nominee_profile_id)` rows the statement reads
   * (a viewer's favourites, a page's own set), as `(podcast_id, nominee_profile_id) in (…)`.
   */
  pairs?: SQL;
  /** Nominations left out before the limit (a pinned strip above the list). */
  exclude?: readonly NominationKey[];
  /** At most this many nominations per show (applied before the limit). */
  maxPerPodcast?: number;
  limit: number;
  /** Also the nominee's bio (`personBio`), off the profile row the ranking joins (the episode page's follow-ups' pitch). */
  personBio?: boolean;
}

type RankCols = { votes: SQL | SQL.Aliased; recent: SQL | SQL.Aliased; first: SQL | SQL.Aliased; last: SQL | SQL.Aliased };

/** The order for a sort, over the aggregate's own expressions or its aliased columns. */
function rankOrder(sort: RankNominationsQuery["sort"], c: RankCols): SQL[] {
  switch (sort) {
    case "newest":
      return [desc(c.first)];
    case "latest":
      return [desc(c.last)];
    case "hot":
      return [desc(c.recent), desc(c.votes), asc(c.first)];
    default:
      return [desc(c.votes), asc(c.first)];
  }
}

/** Nominations (a show and a nominee) ranked by their signatures. THE nomination-ranking core: one statement (`rankNominationsQuery`). */
export async function rankNominations(db: Db, query: RankNominationsQuery): Promise<RankedNomination[]> {
  return ((await rankNominationsQuery(db, query)) as RawRankedNomination[]).map(toRankedNomination);
}

/** `rankNominations`' builder (unawaited; one row per nomination, `jsonFields`), for a bundle (`rankedJson`) or the runner. */
export function rankNominationsQuery(db: Db, query: RankNominationsQuery) {
  const exclude = query.exclude ?? [];
  const where = and(
    visible(),
    query.windowDays ? within(query.windowDays) : undefined,
    query.podcastId ? eq(ns.podcastId, query.podcastId) : undefined,
    query.nomineeProfileId ? eq(ns.nomineeProfileId, query.nomineeProfileId) : undefined,
    query.pairs ? sql`(${ns.podcastId}, ${ns.nomineeProfileId}) in (${query.pairs})` : undefined,
    exclude.length
      ? sql`(${ns.podcastId}, ${ns.nomineeProfileId}) not in (${sql.join(
          exclude.map((k) => sql`(${k.podcastId}::uuid, ${k.nomineeProfileId}::uuid)`),
          sql`, `,
        )})`
      : undefined,
  );
  const votes = sql<number>`count(*)::int`;
  const recent = query.recentDays ? sql<number>`(count(*) filter (where ${within(query.recentDays)}))::int` : sql<number>`0`;
  const first = sql<string>`min(${ns.createdAt})`;
  const last = sql<string>`max(${ns.createdAt})`;
  const order = rankOrder(query.sort, { votes, recent, first, last });
  const capped = query.maxPerPodcast && query.maxPerPodcast > 0 ? Math.floor(query.maxPerPodcast) : null;

  const grouped = db
    .select({
      podcastId: ns.podcastId,
      nomineeProfileId: ns.nomineeProfileId,
      votes: votes.as("votes"),
      recentVotes: recent.as("recent_votes"),
      firstVoteAt: first.as("first_vote_at"),
      lastVoteAt: last.as("last_vote_at"),
      podcastRank: sql<number>`row_number() over (partition by ${ns.podcastId} order by ${sql.join(order, sql`, `)}, ${ns.nomineeProfileId})`.as("podcast_rank"),
    })
    .from(ns)
    .where(where)
    .groupBy(ns.podcastId, ns.nomineeProfileId);
  // Without a per-show cap the limit applies inside the aggregate; with one, after it.
  const agg = (capped ? grouped : grouped.orderBy(...order, asc(ns.podcastId), asc(ns.nomineeProfileId)).limit(clamp(query.limit))).as("agg");
  const outer = rankOrder(query.sort, { votes: sql`${agg.votes}`, recent: sql`${agg.recentVotes}`, first: sql`${agg.firstVoteAt}`, last: sql`${agg.lastVoteAt}` });

  return db
    .select(
      jsonFields({
        votes: agg.votes,
        recentVotes: agg.recentVotes,
        firstVoteAt: agg.firstVoteAt,
        lastVoteAt: agg.lastVoteAt,
        categories: podcasts.categories,
        ...podcastColumns,
        ...personColumns,
        ...(query.personBio ? { personBio: profiles.bio } : {}),
      }),
    )
    .from(agg)
    .innerJoin(podcasts, eq(podcasts.id, agg.podcastId))
    .innerJoin(profiles, eq(profiles.id, agg.nomineeProfileId))
    .where(capped ? lte(agg.podcastRank, capped) : undefined)
    .orderBy(...outer, asc(agg.podcastId), asc(agg.nomineeProfileId))
    .limit(clamp(query.limit));
}

/**
 * `rankNominationsQuery`'s order over its own row's keys: `s.<key>` by default (its rows as one JSON array),
 * or `on(key)` (an outer select over it as a subquery).
 */
export function rankNominationsOrder(query: RankNominationsQuery, on: (key: string) => SQL = col): SQL {
  return sql.join([...rankOrder(query.sort, { votes: on("votes"), recent: on("recentVotes"), first: on("firstVoteAt"), last: on("lastVoteAt") }), asc(on("podcastId")), asc(on("personId"))], sql`, `);
}

type RawRankedNomination = PodcastCols &
  PersonCols & { votes: unknown; recentVotes: unknown; firstVoteAt: unknown; lastVoteAt: unknown; categories: string[] | null; personBio?: string | null };

export function toRankedNomination(row: RawRankedNomination): RankedNomination {
  return {
    podcast: { ...toPodcastRef(row), categories: row.categories ?? [] },
    nominee: toPersonRef(row),
    votes: Number(row.votes),
    recentVotes: Number(row.recentVotes),
    firstVoteAt: iso(row.firstVoteAt),
    lastVoteAt: iso(row.lastVoteAt),
  };
}

/**
 * The site's trending nominations: most signatures in the last `recentDays`, then most overall,
 * at most `maxPerPodcast` per show (today's 20: one busy show cannot fill the deck alone).
 */
export const listHottestNominations = (db: Db, input: HottestNominationsInput): Promise<RankedNomination[]> => rankNominations(db, hottestNominationsQuery(input));

export type HottestNominationsInput = { recentDays: number; limit: number; exclude?: readonly NominationKey[]; maxPerPodcast?: number };

/** `listHottestNominations`' ranking as a query, for a bundle (`getDiscoveryBundle`). */
export const hottestNominationsQuery = ({ recentDays, limit, exclude, maxPerPodcast = 20 }: HottestNominationsInput): RankNominationsQuery => ({
  sort: "hot",
  recentDays,
  limit,
  exclude,
  maxPerPodcast,
});

/** One show's nominations, most signatures first (or `sort`); `windowDays` counts only that window. */
export const listNominationsForPodcast = (
  db: Db,
  { podcastId, sort = "votes", windowDays, limit }: { podcastId: string; sort?: "votes" | "newest"; windowDays?: number | null; limit: number },
): Promise<RankedNomination[]> => rankNominations(db, { podcastId, sort, windowDays, limit });

/** One person's nominations across every show, most signatures first (or `sort`). */
export const listNominationsForSpeaker = (
  db: Db,
  { nomineeProfileId, sort = "votes", windowDays, limit }: { nomineeProfileId: string; sort?: "votes" | "newest"; windowDays?: number | null; limit: number },
): Promise<RankedNomination[]> => rankNominations(db, { nomineeProfileId, sort, windowDays, limit });

/**
 * A show's nominees by signature count (the leaderboard and the sidebar), first `limit` rows, with
 * the show's nominee total. Replaces `get_nomination_counts_v2` (sort by votes, no window).
 */
export async function rankPodcastNominees(db: Db, { podcastId, limit }: { podcastId: string; limit: number }): Promise<RankedNominees> {
  const [rows, counts] = await Promise.all([
    limit > 0 ? listNominationsForPodcast(db, { podcastId, limit }) : Promise.resolve([] as RankedNomination[]),
    countPodcasts(db, [podcastId]),
  ]);
  return {
    rows: rows.map((n) => ({ nominee_profile_id: n.nominee.id, slug: n.nominee.slug, x_handle: toHandle(n.nominee.xHandle), total_count: n.votes })),
    total: counts.get(podcastId)?.nominations ?? 0,
  };
}

export interface RankPodcastsQuery {
  /** `votes`: all-time signatures; `window`: signatures in the window (shows with one only); `nominations`: distinct nominees. */
  sort: "votes" | "window" | "nominations";
  windowDays?: number | null;
  limit: number;
  /** Rows of the ranking skipped before the limit: a page further down it (the onboarding picker). */
  offset?: number;
}

/** Shows by fan demand, with their all-time totals and the window's count. THE podcast-ranking core: one statement (`rankPodcastsQuery`). */
export async function rankPodcasts(db: Db, query: RankPodcastsQuery): Promise<RankedPodcast[]> {
  return ((await rankPodcastsQuery(db, query)) as RawRankedPodcast[]).map(toRankedPodcast);
}

/** `rankPodcasts`' builder (unawaited; one row per show, `jsonFields`), for a bundle (`rankedJson`) or the runner. */
export function rankPodcastsQuery(db: Db, query: RankPodcastsQuery) {
  const { agg, sortColumn } = podcastRanking(db, query);
  return db
    .select(jsonFields({ votes: agg.votes, votesWindow: agg.votesWindow, nominations: agg.nominations, categories: podcasts.categories, ...podcastColumns }))
    .from(agg)
    .innerJoin(podcasts, eq(podcasts.id, agg.podcastId))
    .orderBy(desc(sortColumn), desc(agg.votes), asc(agg.podcastId));
}

/** `rankPodcastsQuery`'s order over its own row (`s.<key>`). */
function rankPodcastsOrder(query: RankPodcastsQuery): SQL {
  const key = query.sort === "window" ? "votesWindow" : query.sort === "nominations" ? "nominations" : "votes";
  return sql.join([desc(col(key)), desc(col("votes")), asc(col("podcastId"))], sql`, `);
}

type RawRankedPodcast = PodcastCols & { votes: unknown; votesWindow: unknown; nominations: unknown; categories: string[] | null };

export function toRankedPodcast(row: RawRankedPodcast): RankedPodcast {
  return {
    ...toPodcastRef(row),
    categories: row.categories ?? [],
    nominations: Number(row.nominations),
    votes: Number(row.votes),
    votesWindow: Number(row.votesWindow),
  };
}

/** The ranking itself (the shows' totals, ordered and cut), as a subquery other reads join (`rankPodcasts`, `getTopShowNewestEpisode`). */
function podcastRanking(db: Db, query: RankPodcastsQuery) {
  const inWindow = query.windowDays ? within(query.windowDays) : sql`false`;
  const votes = sql<number>`count(*)::int`;
  const votesWindow = sql<number>`(count(*) filter (where ${inWindow}))::int`;
  const nominations = sql<number>`count(distinct ${ns.nomineeProfileId})::int`;
  const key = query.sort === "window" ? votesWindow : query.sort === "nominations" ? nominations : votes;
  const agg = db
    .select({ podcastId: ns.podcastId, votes: votes.as("votes"), votesWindow: votesWindow.as("votes_window"), nominations: nominations.as("nominations") })
    .from(ns)
    .where(visible())
    .groupBy(ns.podcastId)
    .having(query.sort === "window" ? sql`count(*) filter (where ${inWindow}) > 0` : undefined)
    .orderBy(desc(key), desc(votes), asc(ns.podcastId))
    .limit(clamp(query.limit))
    .offset(skip(query.offset))
    .as("agg");
  const sortColumn = query.sort === "window" ? agg.votesWindow : query.sort === "nominations" ? agg.nominations : agg.votes;
  return { agg, sortColumn };
}

/** Every nominated show, most signatures first, a page at a time (the onboarding picker's list). Replaces `get_podcast_list` by votes. */
export const listPodcastsByVotes = (db: Db, { limit, offset }: { limit: number; offset?: number }): Promise<RankedPodcast[]> =>
  rankPodcasts(db, { sort: "votes", limit, offset });

/**
 * The newest dated episode of the highest-ranked show (of the ranking's first `limit`, `rankPodcasts`)
 * that has one, with that show's slug, else `null`: the saved episode page's pick (`SAVED_PAGES`). ONE
 * statement: the ranking, each show's newest dated episode (an index lookup per show) and the pick.
 */
export async function getTopShowNewestEpisode(db: Db, query: RankPodcastsQuery): Promise<TopShowEpisode | null> {
  const [row] = (await topShowNewestEpisodeQuery(db, query)) as RawTopShowEpisode[];
  return toTopShowEpisode(row ?? null);
}

/** `getTopShowNewestEpisode`'s builder (unawaited; at most one row), for a bundle (`rankedJson`) or the runner. */
export function topShowNewestEpisodeQuery(db: Db, query: RankPodcastsQuery) {
  const { agg, sortColumn } = podcastRanking(db, query);
  const newest = db
    .select({ slug: episodes.slug })
    .from(episodes)
    .where(and(eq(episodes.podcastId, agg.podcastId), isNotNull(episodes.datePublished)))
    .orderBy(desc(episodes.datePublished), asc(episodes.id))
    .limit(1)
    .as("newest");
  return db
    .select(jsonFields({ podcastSlug: podcasts.slug, slug: newest.slug }))
    .from(agg)
    .innerJoin(podcasts, eq(podcasts.id, agg.podcastId))
    .innerJoinLateral(newest, sql`true`)
    .where(and(isNotNull(podcasts.slug), ne(podcasts.slug, "")))
    .orderBy(desc(sortColumn), desc(agg.votes), asc(agg.podcastId))
    .limit(1);
}

/** A show's slug and its newest dated episode's (the saved episode page). */
export interface TopShowEpisode {
  podcastSlug: string;
  slug: string;
}

type RawTopShowEpisode = { podcastSlug: string | null; slug: string | null };

export function toTopShowEpisode(row: RawTopShowEpisode | null): TopShowEpisode | null {
  return row?.slug && row.podcastSlug ? { podcastSlug: row.podcastSlug, slug: row.slug } : null;
}

/** The curated up-and-coming rotation (`featured_index` 1..50, in order), with all-time totals (hidden nominations left out). */
export async function listEmergingPodcasts(db: Db, { limit, windowDays }: { limit: number; windowDays?: number }): Promise<RankedPodcast[]> {
  const inWindow = windowDays ? within(windowDays) : sql`false`;
  const rows = await db
    .select({
      ...podcastColumns,
      categories: podcasts.categories,
      votes: sql<number>`(select count(*)::int from ${ns} where ${and(eq(ns.podcastId, podcasts.id), visible())})`,
      votesWindow: sql<number>`(select count(*)::int from ${ns} where ${and(eq(ns.podcastId, podcasts.id), visible(), inWindow)})`,
      nominations: sql<number>`(select count(distinct ${ns.nomineeProfileId})::int from ${ns} where ${and(eq(ns.podcastId, podcasts.id), visible())})`,
    })
    .from(podcasts)
    .where(gt(podcasts.featuredIndex, 0))
    .orderBy(asc(podcasts.featuredIndex))
    .limit(clamp(limit));
  return rows.map((row) => ({
    ...toPodcastRef(row),
    categories: row.categories ?? [],
    nominations: Number(row.nominations),
    votes: Number(row.votes),
    votesWindow: Number(row.votesWindow),
  }));
}

export interface RankSpeakersQuery {
  /** `votes`: all-time signatures; `week` / `month`: the last 7 / 30 days; `followers`: X audience. */
  sort: "votes" | "week" | "month" | "followers";
  /** Only registered KOLs (`node_type = 'kol'`). */
  isKol?: boolean;
  limit: number;
  /** Rows of the ranking skipped before the limit: a page further down it (the onboarding picker). */
  offset?: number;
}

/** Nominees by fan demand: every person with a signature, ranked. THE speaker-ranking core: one statement (`rankSpeakersQuery`). */
export async function rankSpeakers(db: Db, query: RankSpeakersQuery): Promise<RankedSpeaker[]> {
  return ((await rankSpeakersQuery(db, query)) as RawRankedSpeaker[]).map(toRankedSpeaker);
}

const SPEAKER_SORT_KEY = { votes: "votes", week: "votes7d", month: "votes30d", followers: "followers" } as const;

/** `rankSpeakers`' builder (unawaited; one row per person, `jsonFields`), for a bundle (`rankedJson`) or the runner. */
export function rankSpeakersQuery(db: Db, query: RankSpeakersQuery) {
  const count = (days: number) => sql<number>`(count(*) filter (where ${within(days)}))::int`;
  const agg = db
    .select({
      nomineeProfileId: ns.nomineeProfileId,
      votes: sql<number>`count(*)::int`.as("votes"),
      podcasts: sql<number>`count(distinct ${ns.podcastId})::int`.as("podcasts"),
      votes7d: count(7).as("votes_7d"),
      votes30d: count(30).as("votes_30d"),
    })
    .from(ns)
    .where(visible())
    .groupBy(ns.nomineeProfileId)
    .as("agg");
  const followers = sql<number>`coalesce(${profiles.xFollowerCount}, 0)`;
  const key = { votes: agg.votes, week: agg.votes7d, month: agg.votes30d, followers }[query.sort];
  return db
    .select(jsonFields({ votes: agg.votes, podcasts: agg.podcasts, votes7d: agg.votes7d, votes30d: agg.votes30d, followers, categories: profiles.categories, ...personColumns }))
    .from(agg)
    .innerJoin(profiles, eq(profiles.id, agg.nomineeProfileId))
    .where(query.isKol ? eq(profiles.nodeType, "kol") : undefined)
    .orderBy(desc(key), desc(agg.votes), asc(profiles.slug))
    .limit(clamp(query.limit))
    .offset(skip(query.offset));
}

/** `rankSpeakersQuery`'s order over its own row (`s.<key>`). */
function rankSpeakersOrder(query: RankSpeakersQuery): SQL {
  return sql.join([desc(col(SPEAKER_SORT_KEY[query.sort])), desc(col("votes")), asc(col("personSlug"))], sql`, `);
}

type RawRankedSpeaker = PersonCols & { votes: unknown; podcasts: unknown; votes7d: unknown; votes30d: unknown; followers: unknown; categories: string[] | null };

export function toRankedSpeaker(row: RawRankedSpeaker): RankedSpeaker {
  return {
    ...toPersonRef(row),
    followers: Number(row.followers),
    categories: row.categories ?? [],
    votes: Number(row.votes),
    podcasts: Number(row.podcasts),
    votes7d: Number(row.votes7d),
    votes30d: Number(row.votes30d),
  };
}

/** A builder's column in its JSON array's `order by` (`jsonRows`: the subquery is `s`). */
const col = (key: string) => sql.raw(`s."${key}"`);

/** A ranking's rows as one JSON column in the ranking's order, for a bundle; map each row with its `to<Thing>` mapper. */
export const rankedJson = {
  nominations: (db: Db, query: RankNominationsQuery) => jsonRows<RawRankedNomination>(rankNominationsQuery(db, query), rankNominationsOrder(query)),
  podcasts: (db: Db, query: RankPodcastsQuery) => jsonRows<RawRankedPodcast>(rankPodcastsQuery(db, query), rankPodcastsOrder(query)),
  speakers: (db: Db, query: RankSpeakersQuery) => jsonRows<RawRankedSpeaker>(rankSpeakersQuery(db, query), rankSpeakersOrder(query)),
  topShowEpisode: (db: Db, query: RankPodcastsQuery) => jsonOne<RawTopShowEpisode>(topShowNewestEpisodeQuery(db, query)),
};

/** Every nominated person, most signatures first, a page at a time (the onboarding picker's list). Replaces `get_user_list` by votes. */
export const listSpeakersByVotes = (db: Db, { limit, offset }: { limit: number; offset?: number }): Promise<RankedSpeaker[]> =>
  rankSpeakers(db, { sort: "votes", limit, offset });

/**
 * The KOL rail (the profile's "add a favorite speaker" lists): registered KOLs with a signature,
 * by X audience (`popularity`), all-time signatures, or the last `periodDays` (7 or 30).
 * Replaces `get_user_list` behind the retired `/api/v2/kols`.
 */
export const listKols = (
  db: Db,
  { sort, periodDays = 30, limit }: { sort: "popularity" | "votes" | "period"; periodDays?: 7 | 30; limit: number },
): Promise<RankedSpeaker[]> =>
  rankSpeakers(db, { sort: sort === "popularity" ? "followers" : sort === "votes" ? "votes" : periodDays === 7 ? "week" : "month", isKol: true, limit });

/**
 * A big table's row count from the planner's statistics (`pg_class.reltuples`, kept by autovacuum and
 * ANALYZE): no scan. An exact `count(*)` over `podcasts` (2.8M rows) read ~2 GB per call in production
 * and saturated the disk (2026-10-29, docs/playbooks/services.md §9). A table never analyzed
 * (reltuples -1: PGlite, a fresh preview branch) is counted exactly; the count is an InitPlan, run only then.
 */
const estimatedRows = (table: "podcasts" | "profiles", exact: SQL) =>
  sql<number>`(select case when c.reltuples >= 0 then c.reltuples::bigint else ${exact} end from pg_class c where c.oid = ${`public.${table}`}::regclass)`;

/**
 * The share of a `public.profiles` column equal to `value`, by the planner's equality rule over
 * `pg_stats`: its `most_common_freqs` entry when `value` is a most common value, else the rest
 * spread over the other distinct values (capped at the least common MCV). Null with no stats row.
 */
const profilesShare = (column: "profile_type" | "node_type", value: string) =>
  sql`(select case
    when array_position(s.most_common_vals::text::text[], ${value}::text) is not null
      then s.most_common_freqs[array_position(s.most_common_vals::text::text[], ${value}::text)]::float8
    else least(
      greatest(0, 1 - coalesce((select sum(f) from unnest(s.most_common_freqs) f), 0) - s.null_frac)::float8
        / greatest(1, (case when s.n_distinct < 0 then -s.n_distinct * c.reltuples else s.n_distinct end) - coalesce(cardinality(s.most_common_freqs), 0)),
      coalesce(s.most_common_freqs[cardinality(s.most_common_freqs)], 1))
  end from pg_stats s where s.schemaname = 'public' and s.tablename = 'profiles' and s.attname = ${column}::name)`;

/**
 * The rows of `profiles` matching either of two column values, from the planner's statistics
 * (`reltuples` × max(a, b), each share `profilesShare`): no scan. `max` assumes the smaller group
 * sits inside the larger, as reserved people (created `kol`, `services/profiles/people.ts`) do;
 * the planner's own a + b − ab assumes independence and counted most of them twice. It undercounts
 * by the smaller group's members outside the larger one; exact needs extended statistics on both
 * columns (database tech debt "Site totals"). The exact count read all of
 * `profiles` (no index covers the OR) and made the site totals 15% of production DB time, 21 s mean
 * (2026-10-30 Query Performance). Accuracy follows ANALYZE. Never analyzed (reltuples -1, or no
 * `pg_stats` row: PGlite, a fresh preview branch) is counted exactly, like `estimatedRows`.
 */
const estimatedProfilesEither = (a: Parameters<typeof profilesShare>, b: Parameters<typeof profilesShare>, exact: SQL) =>
  sql<number>`(select case when c.reltuples >= 0 and f.a is not null and f.b is not null
    then round(c.reltuples::float8 * greatest(f.a, f.b))::bigint else ${exact} end
    from pg_class c, lateral (select ${profilesShare(...a)} as a, ${profilesShare(...b)} as b) f
    where c.oid = 'public.profiles'::regclass)`;

/**
 * The site's headline numbers (hidden nominations left out): the podcast, profile and speaker totals
 * are the planner's estimates (`estimatedRows`, `estimatedProfilesEither`), as the Pages-era count was
 * (PostgREST `count: "estimated"`); the signature counts are exact, from one scan of the visible
 * signatures grouped by pair (hashable, unlike `count(distinct (a, b))`, which sorts records). One statement, read in a cached tier, not per request.
 */
export async function getSiteTotals(db: Db): Promise<SiteTotals> {
  const [row] = await db
    .select({
      podcasts: estimatedRows("podcasts", sql`(select count(*) from ${podcasts})`),
      speakers: estimatedProfilesEither(
        ["profile_type", "reserved"],
        ["node_type", "kol"],
        sql`(select count(*) from ${profiles} where ${or(eq(profiles.profileType, "reserved"), eq(profiles.nodeType, "kol"))})`,
      ),
      nominations: sql<number>`sig.nominations`,
      votes: sql<number>`sig.votes`,
      profiles: estimatedRows("profiles", sql`(select count(*) from ${profiles})`),
    })
    .from(
      sql`(select coalesce(sum(pair.n), 0)::int as votes, count(*)::int as nominations from (select count(*) as n from ${ns} where ${visible()} group by ${ns.podcastId}, ${ns.nomineeProfileId}) pair) sig`,
    );
  return {
    podcasts: Number(row?.podcasts ?? 0),
    speakers: Number(row?.speakers ?? 0),
    nominations: Number(row?.nominations ?? 0),
    votes: Number(row?.votes ?? 0),
    profiles: Number(row?.profiles ?? 0),
  };
}

/**
 * The most upvoted of the latest fan-filed questions: the newest `pool` questions on a show and a
 * nominee (AI-seeded ones and hidden nominations' excluded), ranked by upvotes then recency.
 */
export async function listTopQuestions(db: Db, { limit, pool = 60 }: { limit: number; pool?: number }): Promise<TopQuestion[]> {
  const recent = db
    .select({
      id: topics.id,
      title: topics.title,
      createdAt: topics.createdAt,
      podcastId: topics.podcastId,
      speakerProfileId: topics.speakerProfileId,
      speakerXHandle: topics.speakerXHandle,
    })
    .from(topics)
    .where(and(eq(topics.type, "question"), or(isNull(topics.source), ne(topics.source, "ai")), isNotNull(topics.podcastId), isNotNull(topics.speakerXHandle)))
    .orderBy(desc(topics.createdAt), asc(topics.id))
    .limit(clamp(pool))
    .as("recent");
  const votes = sql<number>`(select count(*)::int from ${topicVotes} where ${topicVotes.topicId} = ${recent.id})`;
  const rows = await db
    .select({ id: recent.id, title: recent.title, createdAt: recent.createdAt, votes, ...podcastColumns, ...personColumns })
    .from(recent)
    .innerJoin(podcasts, eq(podcasts.id, recent.podcastId))
    .innerJoin(profiles, or(eq(profiles.id, recent.speakerProfileId), and(isNull(recent.speakerProfileId), eq(profiles.xHandle, recent.speakerXHandle))))
    .where(notHidden(recent.podcastId, profiles.id))
    .orderBy(desc(votes), desc(recent.createdAt), asc(recent.id))
    .limit(clamp(limit));
  return rows.map((row) => ({ id: row.id, text: row.title, votes: Number(row.votes), podcast: toPodcastRef(row), nominee: toPersonRef(row) }));
}
