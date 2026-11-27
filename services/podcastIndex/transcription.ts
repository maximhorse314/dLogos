import { gzipSync } from "node:zlib";
import { eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { episodeTranscriptSegments, episodes, podcasts, profiles } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { topNomineeIds } from "./nominees";

/**
 * THE TRANSCRIPT JOB'S DATABASE (ops-runner's `transcript` job): what it reads about an episode, the
 * raw vendor output in the private `episode-transcripts` bucket, the versioned replace of the
 * segments, and the failure stamp.
 */

export const TRANSCRIPTS_BUCKET = "episode-transcripts";

/** `{podcast}/{episode}/v{n}.json.gz`: one object per transcript version. */
export function rawTranscriptPath(podcastId: string, episodeId: string, version: number): string {
  return `${podcastId}/${episodeId}/v${version}.json.gz`;
}

export interface TranscriptEpisode {
  id: string;
  podcast_id: string;
  title: string;
  description: string | null;
  audio_url: string | null;
  transcript_url: string | null;
  transcript_mime: string | null;
  transcript_version: number;
  transcript_status: string | null;
  transcribed_at: string | null;
  podcast_name: string | null;
  podcast_host: string | null;
}

/** The episode with its show's name and host; null for an unknown episode. */
export async function getTranscriptEpisode(db: Db, { episodeId }: { episodeId: string }): Promise<TranscriptEpisode | null> {
  const [row] = await db
    .select({
      id: episodes.id,
      podcast_id: episodes.podcastId,
      title: episodes.title,
      description: episodes.description,
      audio_url: episodes.audioUrl,
      transcript_url: episodes.transcriptUrl,
      transcript_mime: episodes.transcriptMime,
      transcript_version: episodes.transcriptVersion,
      transcript_status: episodes.transcriptStatus,
      transcribed_at: episodes.transcribedAt,
      podcast_name: podcasts.name,
      podcast_host: podcasts.host,
    })
    .from(episodes)
    .leftJoin(podcasts, eq(podcasts.id, episodes.podcastId))
    .where(eq(episodes.id, episodeId))
    .limit(1);
  return row ?? null;
}

/** The full names of the people fans vote onto this show, most-voted first: Deepgram's keyterms. */
export async function topNomineeNames(db: Db, { podcastId }: { podcastId: string }): Promise<string[]> {
  const ids = await topNomineeIds(db, { podcastId });
  if (ids.length === 0) return [];
  const people = await db.select({ id: profiles.id, first: profiles.firstName, last: profiles.lastName }).from(profiles).where(inArray(profiles.id, ids));
  const byId = new Map(people.map((p) => [p.id, p]));
  return ids
    .map((id) => byId.get(id))
    .filter((p): p is { id: string; first: string; last: string } => Boolean(p?.first && p?.last))
    .map((p) => `${p.first} ${p.last}`);
}

/** The vendor's raw output, gzipped JSON at `path` in the private bucket (replacing an earlier upload). */
export async function storeRawTranscript(_db: Db, { path, raw }: { path: string; raw: unknown }): Promise<void> {
  // Storage (supabase-js) loads on use: nothing else in this service needs it.
  const { storePrivateObject } = await import("@/services/profilePhotoService");
  await storePrivateObject({ bucket: TRANSCRIPTS_BUCKET, path, bytes: gzipSync(Buffer.from(JSON.stringify(raw), "utf8")), contentType: "application/gzip" });
}

export interface TranscriptSegmentInput {
  idx: number;
  start_ms: number;
  end_ms: number | null;
  /** The display name ("Speaker 0" until the speakers job names it). */
  speaker: string | null;
  /** The vendor's raw diarization label. */
  speaker_label: string | null;
  text: string;
}

export interface TranscriptMeta {
  source: "rss" | "asr";
  vendor: string;
  hash: string;
  rawPath: string;
}

const SEGMENT_CHUNK = 1000;

/**
 * Replaces an episode's transcript (`replace_episode_transcript`, retired), in one transaction: the
 * episode row is locked; `version` must be the stored version + 1 (`conflict` otherwise, a parallel
 * run already wrote); at least one segment (`invalid_input`); the segments are replaced, never
 * appended; the episode becomes `ready` with its source, vendor, version, hash, raw path and
 * `transcribed_at`, and its `pipeline_failure` is cleared. `episode_not_found` for an unknown episode.
 */
export async function replaceEpisodeTranscript(
  db: Db,
  { episodeId, version, segments, meta }: { episodeId: string; version: number; segments: TranscriptSegmentInput[]; meta: TranscriptMeta },
): Promise<{ version: number }> {
  return db.transaction(async (tx) => {
    const [current] = await tx.select({ version: episodes.transcriptVersion }).from(episodes).where(eq(episodes.id, episodeId)).for("update");
    if (!current) throw new AppError("episode_not_found", { details: { episodeId } });
    if (version !== current.version + 1) throw new AppError("conflict", { details: { episodeId, version, current: current.version } });
    if (segments.length === 0) throw new AppError("invalid_input", { details: { episodeId, reason: "no_segments" } });

    await tx.delete(episodeTranscriptSegments).where(eq(episodeTranscriptSegments.episodeId, episodeId));
    for (let i = 0; i < segments.length; i += SEGMENT_CHUNK) {
      await tx.insert(episodeTranscriptSegments).values(
        segments.slice(i, i + SEGMENT_CHUNK).map((s) => ({
          episodeId,
          idx: s.idx,
          startMs: s.start_ms,
          endMs: s.end_ms,
          speaker: s.speaker,
          speakerLabel: s.speaker_label,
          text: s.text,
        })),
      );
    }
    await tx
      .update(episodes)
      .set({
        transcriptStatus: "ready",
        transcriptSource: meta.source,
        transcriptVendor: meta.vendor,
        transcriptVersion: version,
        transcriptHash: meta.hash,
        transcriptRawPath: meta.rawPath,
        transcribedAt: sql`now()`,
        pipelineFailure: null,
      })
      .where(eq(episodes.id, episodeId));
    return { version };
  });
}

/** Stamps the last pipeline failure code (a budget wait keeps a ready transcript visible). */
export async function setPipelineFailure(db: Db, { episodeId, code }: { episodeId: string; code: string }): Promise<void> {
  await db.update(episodes).set({ pipelineFailure: code }).where(eq(episodes.id, episodeId));
}

/** The job gave up: the code is stamped, and the status becomes `failed` unless a transcript is already ready. */
export async function markTranscriptFailed(db: Db, { episodeId, code }: { episodeId: string; code: string }): Promise<void> {
  await db
    .update(episodes)
    .set({ pipelineFailure: code, transcriptStatus: sql`case when ${episodes.transcriptStatus} = 'ready' then 'ready' else 'failed' end` })
    .where(eq(episodes.id, episodeId));
}
