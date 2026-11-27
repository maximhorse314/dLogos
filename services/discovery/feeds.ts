import { inArray, sql, type SQL } from "drizzle-orm";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { bareHandle, toHandle } from "@/services/profiles/identity";
import { activityQuery, activityRowOrder, listActivity, toActivityPage } from "./activity";
import { jsonRows, runBundle } from "@/db/bundle";
import { nominationKeys, type NominationRef } from "@/services/nominations/pairKeys";
import { TEAM_USERNAMES, unique } from "./rows";
import { nominationActivityKey, type NominationActivity as NominationActivityLine, type NominationActivityRequest } from "@/lib/nomination/activityTypes";
import type { ActivityKind, ActivityPage, ActivityQuery, ActivityRow } from "./types";

/**
 * THE FEEDS: thin variants of `listActivity` (activity.ts), each fixing a subject and its kinds.
 */

const SITE_KINDS: readonly ActivityKind[] = ["vote", "topic", "question"];
const PODCAST_KINDS: readonly ActivityKind[] = ["vote", "topic", "question", "video"];
const FAN_KINDS: readonly ActivityKind[] = [
  "vote",
  "topic",
  "question",
  "topic_upvote",
  "topic_comment",
  "topic_share",
  "nomination_share",
  "podcast_favorite",
  "speaker_favorite",
];
const SPEAKER_KINDS: readonly ActivityKind[] = ["vote", "speaker_favorite"];

/** The team's own accounts, as a subquery the feed's statement runs (no round trip of its own). */
const teamIds = (db: Db) => sql`${db.select({ id: profiles.id }).from(profiles).where(inArray(profiles.username, [...TEAM_USERNAMES]))}`;

/** The whole site's newest votes, topics and questions (`types` narrows), without the team's accounts: one statement. */
export async function listSiteActivity(
  db: Db,
  { types = SITE_KINDS, cursor, limit, sinceDays }: { types?: readonly ActivityKind[]; cursor?: string | null; limit: number; sinceDays?: number },
): Promise<ActivityPage> {
  return listActivity(db, siteActivityFeed(db, { types, cursor, limit, sinceDays }));
}

/** `listSiteActivity`'s query, for a bundle (`activityQuery`, mapped by `toActivityPage`). */
export function siteActivityFeed(
  db: Db,
  { types = SITE_KINDS, cursor, limit, sinceDays }: { types?: readonly ActivityKind[]; cursor?: string | null; limit: number | SQL; sinceDays?: number },
): ActivityQuery {
  return { types: types.filter((t) => SITE_KINDS.includes(t)), excludeActorIds: teamIds(db), cursor, limit, sinceDays };
}

/** A show's feed (votes, topics, questions, approved testimonials), or one nomination's on it with `nomineeProfileId`; the show may be one id its statement resolves (a page's slug lookup). */
export const listPodcastActivity = (db: Db, input: PodcastFeedInput): Promise<ActivityPage> => listActivity(db, podcastActivityFeed(input));

export interface PodcastFeedInput {
  podcastId: string | SQL;
  nomineeProfileId?: string;
  types?: readonly ActivityKind[];
  cursor?: string | null;
  limit: number;
}

/** `listPodcastActivity`'s query (`activityQuery`, mapped by `toActivityPage`). */
const podcastActivityFeed = ({ podcastId, nomineeProfileId, types = PODCAST_KINDS, cursor, limit }: PodcastFeedInput): ActivityQuery => ({
  filter: { podcastId, ...(nomineeProfileId ? { nomineeProfileId } : {}) },
  types: types.filter((t) => PODCAST_KINDS.includes(t)),
  cursor,
  limit,
});

/**
 * `listPodcastActivity`'s page as one bundle column (`key`: the podcast page's live statement); map it with
 * `toActivityPage(raw, { limit })`, the runner's mapper.
 */
export function podcastActivityColumn(db: Db, key: string, input: PodcastFeedInput): SQL.Aliased {
  const built = activityQuery(db, podcastActivityFeed(input));
  return (built ? jsonRows(built.rows, activityRowOrder) : sql`'[]'::json`).as(key);
}

/**
 * One nomination's feed (the nomination page's marquee), named by the page's slugs (or ids): the pair's
 * ids are resolved inside the feed's own statement (`nominationKeys`), so it starts beside the page's
 * core read.
 */
export const listPairActivity = (db: Db, { pair, types = PODCAST_KINDS, limit }: { pair: NominationRef; types?: readonly ActivityKind[]; limit: number }): Promise<ActivityPage> => {
  const keys = nominationKeys(pair);
  return listActivity(db, { filter: { podcastId: keys.podcastId as SQL | string, nomineeProfileId: keys.nomineeProfileId as SQL | string }, types: types.filter((t) => PODCAST_KINDS.includes(t)), limit });
};

/** One page of a feed read by page number: the first `page × perPage` rows, the last page returned. */
async function pageOf(db: Db, query: Parameters<typeof listActivity>[1], page: number, perPage: number) {
  const result = await listActivity(db, { ...query, limit: page * perPage, withCount: true });
  return { rows: result.rows.slice((page - 1) * perPage), total: result.total ?? 0, full: result.rows.length === page * perPage };
}

/** A fan's own feed: what they did (`profileId` in hand, or resolved by its statement). */
const fanFeed = (profileId: string | SQL): ActivityQuery => ({ filter: { actorProfileId: profileId }, types: FAN_KINDS, limit: 0 });
/** The feed around a speaker: votes for them, fans favoriting them. */
const speakerFeed = (profileId: string | SQL): ActivityQuery => ({ filter: { nomineeProfileId: profileId }, types: SPEAKER_KINDS, limit: 0 });
const pageNumber = (page: number) => Math.max(1, Math.floor(page));

/**
 * A fan's own activity (votes, topics, upvotes, comments, shares, favorites), by page (`page` from
 * 1). Replaces `get_user_activity_feed` (which read the deprecated votes table).
 */
export const listFanActivity = (db: Db, { profileId, page, perPage = 10 }: { profileId: string; page: number; perPage?: number }) =>
  pageOf(db, { ...fanFeed(profileId), limit: perPage }, pageNumber(page), perPage);

/** The activity around a speaker (votes for them, fans favoriting them), by page. Replaces `get_kol_activity_feed`. */
export const listSpeakerActivity = (db: Db, { profileId, page, perPage = 10 }: { profileId: string; page: number; perPage?: number }) =>
  pageOf(db, { ...speakerFeed(profileId), limit: perPage }, pageNumber(page), perPage);

export interface FeedPageInput {
  /** The profile's id, or an expression its statement resolves (`IdRef`: a page keyed by the profile's slug). */
  profileId: string | SQL;
  page: number;
  perPage?: number;
}

/** A feed page as a bundle's two columns (`<key>`: the rows, `<key>_total`): the rows `listActivity` reads for it, and its total. */
function feedPageColumns(db: Db, key: string, query: ActivityQuery, page: number, perPage: number): Record<string, SQL.Aliased> {
  const built = activityQuery(db, { ...query, limit: page * perPage });
  return {
    [key]: (built ? jsonRows(built.rows, activityRowOrder) : sql`'[]'::json`).as(key),
    [`${key}_total`]: (built ? built.total : sql<number>`0`).as(`${key}_total`),
  };
}

/** `listFanActivity`'s page as bundle columns (`fanActivityColumns(db, "fan_activity", …)`); map with `toFeedPage`. */
export const fanActivityColumns = (db: Db, key: string, { profileId, page, perPage = 10 }: FeedPageInput) =>
  feedPageColumns(db, key, fanFeed(profileId), pageNumber(page), perPage);

/** `listSpeakerActivity`'s page as bundle columns; map with `toFeedPage`. */
export const speakerActivityColumns = (db: Db, key: string, { profileId, page, perPage = 10 }: FeedPageInput) =>
  feedPageColumns(db, key, speakerFeed(profileId), pageNumber(page), perPage);

/** A feed page from its bundle columns, as `listFanActivity` / `listSpeakerActivity` answer it. */
export function toFeedPage(row: Record<string, unknown>, key: string, { page, perPage = 10 }: Omit<FeedPageInput, "profileId">) {
  const n = pageNumber(page);
  const { rows } = toActivityPage((row[key] as unknown[]) ?? [], { limit: n * perPage });
  return { rows: rows.slice((n - 1) * perPage), total: Number(row[`${key}_total`] ?? 0), full: rows.length === n * perPage };
}

// ─── A card's ticker ────────────────────────────────────────────────────────

/** Lines kept per nomination; the ticker rotates through them. */
export const DEFAULT_PER_NOMINATION = 4;
/**
 * Rows read per kind for each card: its lines, plus two for the rows `bucketTicker` drops (an actor nobody
 * can name), so a card shows its own newest lines whatever the other cards hold.
 */
export const tickerRowsPerKind = (per: number) => Math.max(1, per) + 2;

/** Newest first, then round-robin across kinds, so one busy kind cannot hide a rarer one. */
function interleaveByKind(rows: NominationActivityLine[]): NominationActivityLine[] {
  const byKind = new Map<string, NominationActivityLine[]>();
  for (const row of [...rows].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id))) {
    byKind.set(row.kind, [...(byKind.get(row.kind) ?? []), row]);
  }
  const lists = Array.from(byKind.values());
  const longest = Math.max(0, ...lists.map((l) => l.length));
  const out: NominationActivityLine[] = [];
  for (let i = 0; i < longest; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

/** Which requested keys each `podcastId:nomineeProfileId` pair answers (a pair asked for under both key forms answers both). */
export function tickerLookup(requests: readonly NominationActivityRequest[], idByHandle: ReadonlyMap<string, string>): Map<string, Set<string>> {
  const lookup = new Map<string, Set<string>>();
  for (const r of requests) {
    const key = nominationActivityKey(r);
    const id = r.nomineeProfileId || idByHandle.get(bareHandle(r.xHandle));
    if (key && id) lookup.set(`${r.podcastId}:${id}`, (lookup.get(`${r.podcastId}:${id}`) ?? new Set()).add(key));
  }
  return lookup;
}

/**
 * THE TICKERS' FEED, PER CARD (a builder): for each `(podcast_id, nominee_profile_id)` row of `pairs` (a
 * subquery the statement selects, or `pairValues` for pairs in hand), that pair's own newest votes, topics
 * and questions, `tickerRowsPerKind(per)` of each kind, as `activityQuery` reads them (a lateral per pair,
 * each kind on the pair's index). No card spends another's budget. Read it with `jsonRows(…,
 * activityRowOrder)`, map with `toActivityPage(raws, { limit: 0, exact: true })`, then `bucketTicker`.
 */
export function tickerQuery(db: Db, pairs: SQL, per: number): SQL {
  const perKind = tickerRowsPerKind(per);
  const built = activityQuery(db, {
    filter: { podcastId: sql`tp.podcast_id`, nomineeProfileId: sql`tp.nominee_profile_id` },
    types: SITE_KINDS,
    limit: perKind * SITE_KINDS.length,
    perKind,
    exact: true,
  });
  // Every site kind names a show and a nominee, so the plan is never empty.
  if (!built) throw new Error("[feeds] ticker kinds lost their show or nominee column");
  return sql`(select t.* from (select distinct * from (${pairs}) x(podcast_id, nominee_profile_id)) tp cross join lateral (${built.rows}) t)`;
}

/** Pairs in hand as `tickerQuery`'s `pairs`: a `values` list of `(podcast_id, nominee_profile_id)`. */
export const pairValues = (pairs: readonly { podcastId: string; nomineeProfileId: string }[]): SQL =>
  sql`select * from (values ${sql.join(
    pairs.map((p) => sql`(${p.podcastId}::uuid, ${p.nomineeProfileId}::uuid)`),
    sql`, `,
  )}) v(podcast_id, nominee_profile_id)`;

/**
 * The tickers from the feed's rows (pure): each row into the buckets of the keys its pair answers
 * (`tickerLookup`), a row whose actor cannot be named dropped (a column of "A supporter" states the
 * opposite of what a ticker proves), then newest first round-robin across kinds, `per` lines each.
 * Every key gets a bucket.
 */
export function bucketTicker(rows: readonly ActivityRow[], keys: readonly string[], lookup: ReadonlyMap<string, ReadonlySet<string>>, per: number): Map<string, NominationActivityLine[]> {
  const buckets = new Map<string, NominationActivityLine[]>(keys.map((key) => [key, []]));
  for (const row of rows) {
    const keysOf = row.podcast && row.nominee?.id ? lookup.get(`${row.podcast.id}:${row.nominee.id}`) : undefined;
    if (!keysOf || !row.actor.name) continue;
    for (const key of Array.from(keysOf)) buckets.get(key)?.push({ id: row.id, kind: row.kind, actorName: row.actor.name, createdAt: row.createdAt });
  }
  for (const [key, lines] of Array.from(buckets.entries())) buckets.set(key, interleaveByKind(lines).slice(0, Math.max(1, per)));
  return buckets;
}

/**
 * Each nomination's latest votes, topics and questions for its card's ticker: one statement for a whole
 * page of cards, each pair's own newest rows (`tickerQuery`), bucketed per pair (`bucketTicker`). Every
 * requested key gets a bucket.
 */
export async function listNominationActivity(
  db: Db,
  { requests, perNomination = DEFAULT_PER_NOMINATION }: { requests: readonly NominationActivityRequest[]; perNomination?: number },
): Promise<Map<string, NominationActivityLine[]>> {
  const keys = unique(requests.map(nominationActivityKey));
  if (keys.length === 0) return new Map();

  // A request keyed only by handle is resolved to its profile id, so the feed reads by id.
  const handles = unique(requests.filter((r) => !r.nomineeProfileId).map((r) => toHandle(r.xHandle)));
  const byHandle = handles.length
    ? new Map((await db.select({ id: profiles.id, handle: profiles.xHandle }).from(profiles).where(inArray(profiles.xHandle, handles))).map((p) => [bareHandle(p.handle), p.id]))
    : new Map<string, string>();
  const lookup = tickerLookup(requests, byHandle);
  if (lookup.size === 0) return bucketTicker([], keys, lookup, perNomination);

  const pairs = Array.from(lookup.keys()).map((k) => ({ podcastId: k.split(":")[0], nomineeProfileId: k.split(":")[1] }));
  const row = await runBundle(db, { rows: jsonRows(tickerQuery(db, pairValues(pairs), perNomination), activityRowOrder).as("rows") });
  const { rows } = toActivityPage((row.rows as unknown[]) ?? [], { limit: 0, exact: true });
  return bucketTicker(rows, keys, lookup, perNomination);
}
