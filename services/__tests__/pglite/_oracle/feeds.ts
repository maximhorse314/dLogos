// FROZEN ORACLE (2026-10-21, base c5fd003dc): the feeds before their builders (`activityQuery`, the one-statement site feed,
// the ticker split), kept only so feedBuilders.pglite.ts proves the refactored reads return the same bytes. Never import it from app code.
import { inArray, type SQL } from "drizzle-orm";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { bareHandle, toHandle } from "@/services/profiles/identity";
import { listActivity } from "./activity";
import { nominationKeys, type NominationRef } from "@/services/nominations/pairKeys";
import { TEAM_USERNAMES, unique } from "@/services/discovery/rows";
import { nominationActivityKey, type NominationActivity as NominationActivityLine, type NominationActivityRequest } from "@/lib/nomination/activityTypes";
import type { ActivityKind, ActivityPage, ActivityRow } from "@/services/discovery/types";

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

async function teamIds(db: Db): Promise<string[]> {
  const rows = await db.select({ id: profiles.id }).from(profiles).where(inArray(profiles.username, [...TEAM_USERNAMES]));
  return rows.map((r) => r.id);
}

/** The whole site's newest votes, topics and questions (`types` narrows), without the team's accounts. */
export async function listSiteActivity(
  db: Db,
  { types = SITE_KINDS, cursor, limit, sinceDays }: { types?: readonly ActivityKind[]; cursor?: string | null; limit: number; sinceDays?: number },
): Promise<ActivityPage> {
  return listActivity(db, { types: types.filter((t) => SITE_KINDS.includes(t)), excludeActorIds: await teamIds(db), cursor, limit, sinceDays });
}

/** A show's feed (votes, topics, questions, approved testimonials), or one nomination's on it with `nomineeProfileId`. */
export const listPodcastActivity = (
  db: Db,
  { podcastId, nomineeProfileId, types = PODCAST_KINDS, cursor, limit }: { podcastId: string; nomineeProfileId?: string; types?: readonly ActivityKind[]; cursor?: string | null; limit: number },
): Promise<ActivityPage> =>
  listActivity(db, { filter: { podcastId, ...(nomineeProfileId ? { nomineeProfileId } : {}) }, types: types.filter((t) => PODCAST_KINDS.includes(t)), cursor, limit });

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

/**
 * A fan's own activity (votes, topics, upvotes, comments, shares, favorites), by page (`page` from
 * 1). Replaces `get_user_activity_feed` (which read the deprecated votes table).
 */
export const listFanActivity = (db: Db, { profileId, page, perPage = 10 }: { profileId: string; page: number; perPage?: number }) =>
  pageOf(db, { filter: { actorProfileId: profileId }, types: FAN_KINDS, limit: perPage }, Math.max(1, Math.floor(page)), perPage);

/** The activity around a speaker (votes for them, fans favoriting them), by page. Replaces `get_kol_activity_feed`. */
export const listSpeakerActivity = (db: Db, { profileId, page, perPage = 10 }: { profileId: string; page: number; perPage?: number }) =>
  pageOf(db, { filter: { nomineeProfileId: profileId }, types: SPEAKER_KINDS, limit: perPage }, Math.max(1, Math.floor(page)), perPage);

// ─── A card's ticker ────────────────────────────────────────────────────────

/** Lines kept per nomination; the ticker rotates through them. */
export const DEFAULT_PER_NOMINATION = 4;
/** Row budget per requested pairing, spent newest first across the page. */
const ROWS_PER_KEY = 6;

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

/**
 * Each nomination's latest votes, topics and questions for its card's ticker: one feed read for a
 * whole page of cards, bucketed per pair. A row whose actor cannot be named is dropped (a column of
 * "A supporter" states the opposite of what a ticker proves). Every requested key gets a bucket.
 */
export async function listNominationActivity(
  db: Db,
  { requests, perNomination = DEFAULT_PER_NOMINATION }: { requests: readonly NominationActivityRequest[]; perNomination?: number },
): Promise<Map<string, NominationActivityLine[]>> {
  const keys = unique(requests.map(nominationActivityKey));
  const buckets = new Map<string, NominationActivityLine[]>(keys.map((key) => [key, []]));
  if (keys.length === 0) return buckets;

  // A request keyed only by handle is resolved to its profile id, so the feed reads by id.
  const handles = unique(requests.filter((r) => !r.nomineeProfileId).map((r) => toHandle(r.xHandle)));
  const byHandle = handles.length
    ? new Map((await db.select({ id: profiles.id, handle: profiles.xHandle }).from(profiles).where(inArray(profiles.xHandle, handles))).map((p) => [bareHandle(p.handle), p.id]))
    : new Map<string, string>();
  // One pair can be asked for under both key forms: each gets the pair's lines.
  const lookup = new Map<string, Set<string>>();
  for (const r of requests) {
    const key = nominationActivityKey(r);
    const id = r.nomineeProfileId || byHandle.get(bareHandle(r.xHandle));
    if (key && id) lookup.set(`${r.podcastId}:${id}`, (lookup.get(`${r.podcastId}:${id}`) ?? new Set()).add(key));
  }
  const nomineeIds = unique(Array.from(lookup.keys()).map((k) => k.split(":")[1]));
  if (nomineeIds.length === 0) return buckets;

  const per = Math.max(1, perNomination);
  const { rows } = await listActivity(db, {
    filter: { podcastId: unique(requests.map((r) => r.podcastId)), nomineeProfileId: nomineeIds },
    types: SITE_KINDS,
    limit: Math.max(120, keys.length * per * ROWS_PER_KEY),
  });
  for (const row of rows as ActivityRow[]) {
    const keysOf = row.podcast && row.nominee?.id ? lookup.get(`${row.podcast.id}:${row.nominee.id}`) : undefined;
    if (!keysOf || !row.actor.name) continue;
    for (const key of Array.from(keysOf)) buckets.get(key)?.push({ id: row.id, kind: row.kind, actorName: row.actor.name, createdAt: row.createdAt });
  }
  for (const [key, lines] of Array.from(buckets.entries())) buckets.set(key, interleaveByKind(lines).slice(0, per));
  return buckets;
}
