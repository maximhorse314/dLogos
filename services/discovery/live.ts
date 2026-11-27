import { and, sql } from "drizzle-orm";
import { nominationSignatures as ns, topicVotes } from "@/db/schema";
import type { Db } from "@/db/client";
import { daysAgo, inIds, notHidden, unique } from "./rows";
import type { NominationCounts, NominationKey, PodcastCounts, SpeakerCounts } from "./types";

/**
 * THE LIVE NUMBERS ON A DISCOVERY CARD: read per request (a page's live holes, after
 * `connection()`), for exactly the ids the page shows. Each is one grouped statement on an
 * indexed id list; a key with no signature is absent from the map (the caller reads it as zero).
 * The counts leave hidden nominations out, as the rankings the cards were built from do.
 */

const visible = () => notHidden(ns.podcastId, ns.nomineeProfileId);
const counts = (days: number) => sql<number>`(count(*) filter (where ${ns.createdAt} >= ${daysAgo(days)}))::int`;

export const nominationKey = (key: NominationKey) => `${key.podcastId}:${key.nomineeProfileId}`;

/** Signatures per nomination: all time, the last 7 and the last 30 days. */
export async function countNominations(db: Db, keys: readonly NominationKey[]): Promise<Map<string, NominationCounts>> {
  const wanted = new Set(keys.map(nominationKey));
  const rows = await db
    .select({ podcastId: ns.podcastId, nomineeProfileId: ns.nomineeProfileId, votes: sql<number>`count(*)::int`, votes7d: counts(7), votes30d: counts(30) })
    .from(ns)
    .where(and(inIds(ns.podcastId, unique(keys.map((k) => k.podcastId))), inIds(ns.nomineeProfileId, unique(keys.map((k) => k.nomineeProfileId))), visible()))
    .groupBy(ns.podcastId, ns.nomineeProfileId);
  const map = new Map<string, NominationCounts>();
  for (const row of rows) {
    const key = nominationKey(row);
    if (wanted.has(key)) map.set(key, { votes: Number(row.votes), votes7d: Number(row.votes7d), votes30d: Number(row.votes30d) });
  }
  return map;
}

/** Per show: distinct nominees, all signatures, signatures in the last 30 days. */
export async function countPodcasts(db: Db, podcastIds: readonly string[]): Promise<Map<string, PodcastCounts>> {
  const rows = await db
    .select({
      podcastId: ns.podcastId,
      nominations: sql<number>`count(distinct ${ns.nomineeProfileId})::int`,
      votes: sql<number>`count(*)::int`,
      votes30d: counts(30),
    })
    .from(ns)
    .where(and(inIds(ns.podcastId, unique(podcastIds)), visible()))
    .groupBy(ns.podcastId);
  return new Map(rows.map((row) => [row.podcastId, { nominations: Number(row.nominations), votes: Number(row.votes), votes30d: Number(row.votes30d) }]));
}

/** Per person: the shows they are nominated on, and signatures on them across every show, all time and in the last 7 and 30 days. */
export async function countSpeakers(db: Db, profileIds: readonly string[]): Promise<Map<string, SpeakerCounts>> {
  const rows = await db
    .select({
      profileId: ns.nomineeProfileId,
      podcasts: sql<number>`count(distinct ${ns.podcastId})::int`,
      votes: sql<number>`count(*)::int`,
      votes7d: counts(7),
      votes30d: counts(30),
    })
    .from(ns)
    .where(and(inIds(ns.nomineeProfileId, unique(profileIds)), visible()))
    .groupBy(ns.nomineeProfileId);
  return new Map(
    rows.map((row) => [row.profileId, { podcasts: Number(row.podcasts), votes: Number(row.votes), votes7d: Number(row.votes7d), votes30d: Number(row.votes30d) }]),
  );
}

/** Upvotes per topic. */
export async function countTopicVotes(db: Db, topicIds: readonly string[]): Promise<Map<string, number>> {
  const rows = await db
    .select({ topicId: topicVotes.topicId, votes: sql<number>`count(*)::int` })
    .from(topicVotes)
    .where(inIds(topicVotes.topicId, unique(topicIds)))
    .groupBy(topicVotes.topicId);
  return new Map(rows.map((row) => [row.topicId, Number(row.votes)]));
}
