// FROZEN ORACLE (2026-10-21): the shell's site-wide reads before their builders (the rankings, the saved
// episode pick, the featured strip), kept only so the parity test (shellBundle.pglite.ts) proves the
// builders and the shell bundle return the same bytes. Never import it from app code.
import { and, asc, desc, eq, isNotNull, lte, ne, not, or, sql, type SQL } from "drizzle-orm";
import { episodes, exploreFeaturedNominations as pins, nominationSignatures as ns, podcastNominationMetadata as meta, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { renderableImage } from "@/lib/images/renderable";
import { bareHandle } from "@/services/profiles/identity";
import { clamp, daysAgo, iso, notHidden, personColumns, personName, podcastColumns, toPersonRef, toPodcastRef } from "@/services/discovery/rows";
import type { FeaturedNomination, RankedNomination, RankedPodcast, RankedSpeaker } from "@/services/discovery/types";
import type { RankNominationsQuery, RankPodcastsQuery, RankSpeakersQuery } from "@/services/discovery";

/** The signature's nomination is not hidden. */
const visible = () => notHidden(ns.podcastId, ns.nomineeProfileId);
const within = (days: number) => sql`${ns.createdAt} >= ${daysAgo(days)}`;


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

/** Nominations (a show and a nominee) ranked by their signatures. THE nomination-ranking core. */
export async function rankNominations(db: Db, query: RankNominationsQuery): Promise<RankedNomination[]> {
  const exclude = query.exclude ?? [];
  const where = and(
    visible(),
    query.windowDays ? within(query.windowDays) : undefined,
    query.podcastId ? eq(ns.podcastId, query.podcastId) : undefined,
    query.nomineeProfileId ? eq(ns.nomineeProfileId, query.nomineeProfileId) : undefined,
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

  const rows = await db
    .select({
      votes: agg.votes,
      recentVotes: agg.recentVotes,
      firstVoteAt: agg.firstVoteAt,
      lastVoteAt: agg.lastVoteAt,
      categories: podcasts.categories,
      ...podcastColumns,
      ...personColumns,
    })
    .from(agg)
    .innerJoin(podcasts, eq(podcasts.id, agg.podcastId))
    .innerJoin(profiles, eq(profiles.id, agg.nomineeProfileId))
    .where(capped ? lte(agg.podcastRank, capped) : undefined)
    .orderBy(...outer, asc(agg.podcastId), asc(agg.nomineeProfileId))
    .limit(clamp(query.limit));
  return rows.map((row) => ({
    podcast: { ...toPodcastRef(row), categories: row.categories ?? [] },
    nominee: toPersonRef(row),
    votes: Number(row.votes),
    recentVotes: Number(row.recentVotes),
    firstVoteAt: iso(row.firstVoteAt),
    lastVoteAt: iso(row.lastVoteAt),
  }));
}


/** Shows by fan demand, with their all-time totals and the window's count. THE podcast-ranking core. */
export async function rankPodcasts(db: Db, query: RankPodcastsQuery): Promise<RankedPodcast[]> {
  const { agg, sortColumn } = podcastRanking(db, query);
  const rows = await db
    .select({ votes: agg.votes, votesWindow: agg.votesWindow, nominations: agg.nominations, categories: podcasts.categories, ...podcastColumns })
    .from(agg)
    .innerJoin(podcasts, eq(podcasts.id, agg.podcastId))
    .orderBy(desc(sortColumn), desc(agg.votes), asc(agg.podcastId));
  return rows.map((row) => ({
    ...toPodcastRef(row),
    categories: row.categories ?? [],
    nominations: Number(row.nominations),
    votes: Number(row.votes),
    votesWindow: Number(row.votesWindow),
  }));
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
    .as("agg");
  const sortColumn = query.sort === "window" ? agg.votesWindow : query.sort === "nominations" ? agg.nominations : agg.votes;
  return { agg, sortColumn };
}


/**
 * The newest dated episode of the highest-ranked show (of the ranking's first `limit`, `rankPodcasts`)
 * that has one, with that show's slug, else `null`: the saved episode page's pick (`SAVED_PAGES`). ONE
 * statement: the ranking, each show's newest dated episode (an index lookup per show) and the pick.
 */
export async function getTopShowNewestEpisode(db: Db, query: RankPodcastsQuery): Promise<{ podcastSlug: string; slug: string } | null> {
  const { agg, sortColumn } = podcastRanking(db, query);
  const newest = db
    .select({ slug: episodes.slug })
    .from(episodes)
    .where(and(eq(episodes.podcastId, agg.podcastId), isNotNull(episodes.datePublished)))
    .orderBy(desc(episodes.datePublished), asc(episodes.id))
    .limit(1)
    .as("newest");
  const [row] = await db
    .select({ podcastSlug: podcasts.slug, slug: newest.slug })
    .from(agg)
    .innerJoin(podcasts, eq(podcasts.id, agg.podcastId))
    .innerJoinLateral(newest, sql`true`)
    .where(and(isNotNull(podcasts.slug), ne(podcasts.slug, "")))
    .orderBy(desc(sortColumn), desc(agg.votes), asc(agg.podcastId))
    .limit(1);
  return row?.slug && row.podcastSlug ? { podcastSlug: row.podcastSlug, slug: row.slug } : null;
}


/** Nominees by fan demand: every person with a signature, ranked. THE speaker-ranking core. */
export async function rankSpeakers(db: Db, query: RankSpeakersQuery): Promise<RankedSpeaker[]> {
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
  const rows = await db
    .select({ votes: agg.votes, podcasts: agg.podcasts, votes7d: agg.votes7d, votes30d: agg.votes30d, followers, categories: profiles.categories, ...personColumns })
    .from(agg)
    .innerJoin(profiles, eq(profiles.id, agg.nomineeProfileId))
    .where(query.isKol ? eq(profiles.nodeType, "kol") : undefined)
    .orderBy(desc(key), desc(agg.votes), asc(profiles.slug))
    .limit(clamp(query.limit));
  return rows.map((row) => ({
    ...toPersonRef(row),
    followers: Number(row.followers),
    categories: row.categories ?? [],
    votes: Number(row.votes),
    podcasts: Number(row.podcasts),
    votes7d: Number(row.votes7d),
    votes30d: Number(row.votes30d),
  }));
}


/**
 * The admin-pinned nominations (`explore_featured_nominations`) in position order, each with its
 * show, its nominee's profile (a reserved or KOL profile holding the handle) and its signature
 * count. One statement (the one featured read). A pin whose nomination is hidden (`page_config.hidden`,
 * matched on the pin's handle) is left out: its page is a 404 for visitors.
 */
export async function listFeaturedNominations(db: Db): Promise<FeaturedNomination[]> {
  const handle = sql<string>`lower(regexp_replace(${pins.xHandle}, '^@', ''))`;
  const hidden = sql`exists (select 1 from ${meta} join ${profiles} hidden_nominee on hidden_nominee.id = ${meta.nomineeProfileId} where ${meta.podcastId} = ${pins.podcastId} and lower(regexp_replace(hidden_nominee.x_handle, '^@', '')) = ${handle} and ${meta.pageConfig} @> '{"hidden": true}'::jsonb)`;
  const rows = await db
    .select({
      position: pins.position,
      xHandle: pins.xHandle,
      ...podcastColumns,
      nomineeSlug: profiles.slug,
      nomineeFirst: profiles.firstName,
      nomineeLast: profiles.lastName,
      nomineeImage: profiles.imageUrl,
      votes: sql<number>`(select count(*)::int from ${ns} where ${ns.podcastId} = ${pins.podcastId} and lower(regexp_replace(${ns.xHandle}, '^@', '')) = ${handle})`,
    })
    .from(pins)
    .innerJoin(podcasts, eq(podcasts.id, pins.podcastId))
    .leftJoin(profiles, and(eq(profiles.xHandle, sql`'@' || ${handle}`), or(eq(profiles.profileType, "reserved"), eq(profiles.nodeType, "kol"))))
    .where(not(hidden))
    .orderBy(asc(pins.position));
  return rows.map((row) => ({
    position: row.position,
    xHandle: bareHandle(row.xHandle),
    podcast: toPodcastRef(row),
    nominee: row.nomineeSlug
      ? { slug: row.nomineeSlug, name: personName(row.nomineeFirst, row.nomineeLast, row.xHandle), imageUrl: renderableImage(row.nomineeImage, "person") }
      : null,
    votes: Number(row.votes),
  }));
}
