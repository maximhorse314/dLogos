import { and, count, eq, gte, ne, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { episodeJobs, episodes, podcastTracking } from "@/db/schema";

/**
 * What the index's gate scripts measure (spec §11): the episodes it detected and when they were
 * released and transcribed, and the breakdown jobs its sweep queued.
 */

export interface DetectedEpisode {
  date_published: string | null;
  first_seen_at: string | null;
  transcribed_at: string | null;
}

/**
 * Episodes detected since `since` on tracked shows: of the `tier` given (the detection gate reads
 * `realtime`), and with `transcribing` only the unpaused shows tracked with `transcribe` (the
 * transcription gate).
 */
export async function listDetectedEpisodes(db: Db, { since, tier, transcribing }: { since: string; tier?: "realtime" | "standard"; transcribing?: boolean }): Promise<DetectedEpisode[]> {
  return db
    .select({ date_published: episodes.datePublished, first_seen_at: episodes.firstSeenAt, transcribed_at: episodes.transcribedAt })
    .from(episodes)
    .innerJoin(podcastTracking, eq(podcastTracking.podcastId, episodes.podcastId))
    .where(
      and(
        gte(episodes.firstSeenAt, since),
        tier ? eq(podcastTracking.tier, tier) : undefined,
        transcribing ? and(eq(podcastTracking.transcribe, true), ne(podcastTracking.tier, "paused")) : undefined,
      ),
    );
}

/** Breakdown jobs created since `since` with the realtime lane: the sweep must queue none (it is transcript-only). */
export async function countSweepBreakdownJobs(db: Db, { since }: { since: string }): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(episodeJobs)
    .where(and(eq(episodeJobs.jobType, "breakdown"), sql`${episodeJobs.payload}->>'lane' = 'realtime'`, gte(episodeJobs.createdAt, since)));
  return Number(row?.n ?? 0);
}
