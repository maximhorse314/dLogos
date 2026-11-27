// ops-runner/src/podcastIndex/transcription/store.ts
// Writes for the transcript job (spec §4.3): the vendor's raw output to the
// private bucket, then segments + episode columns in ONE transaction,
// version-checked (services/podcastIndex replaceEpisodeTranscript), run
// through callService. A refused write is a JobFailure the runner retries.
import { createHash } from "node:crypto";
import { callService } from "@/lib/services/callService";
import {
  markTranscriptFailed,
  rawTranscriptPath,
  replaceEpisodeTranscript,
  setPipelineFailure,
  storeRawTranscript,
  TRANSCRIPTS_BUCKET,
} from "@/services/podcastIndex";
import { JobFailure, type FailureCode } from "../jobs/failure";
import type { StoredSegment } from "./feedTranscript";

export { rawTranscriptPath, TRANSCRIPTS_BUCKET };

export function transcriptHash(segments: StoredSegment[]): string {
  const h = createHash("sha256");
  for (const s of segments) h.update(`${s.start_ms}|${s.speaker_label ?? ""}|${s.text}\n`);
  return h.digest("hex");
}

export interface ReplaceInput {
  episodeId: string;
  version: number;
  segments: StoredSegment[];
  source: "rss" | "asr";
  vendor: string;
  hash: string;
  rawPath: string;
}

export interface TranscriptStore {
  uploadRaw(path: string, raw: unknown): Promise<void>;
  replace(input: ReplaceInput): Promise<void>;
  /** pipeline_failure only (a budget wait keeps any ready transcript visible). */
  setFailure(episodeId: string, code: FailureCode | "budget_exhausted"): Promise<void>;
  /** The job gave up: record the code; status becomes failed unless a transcript is already ready. */
  markFailed(episodeId: string, code: FailureCode): Promise<void>;
}

/** The AppError's code (conflict, invalid_input, ...): short, fixed, safe for the public episode_jobs.error. */
const codeOf = (err: unknown): string => String((err as { code?: unknown } | null)?.code ?? "internal");

export function createTranscriptStore(): TranscriptStore {
  return {
    async uploadRaw(path, raw) {
      try {
        await callService(storeRawTranscript, { path, raw });
      } catch {
        throw new JobFailure("write_failed", "raw transcript upload failed");
      }
    },
    async replace({ episodeId, version, segments, source, vendor, hash, rawPath }) {
      try {
        await callService(replaceEpisodeTranscript, { episodeId, version, segments, meta: { source, vendor, hash, rawPath } });
      } catch (err) {
        throw new JobFailure("write_failed", `transcript replace refused (${codeOf(err)})`);
      }
    },
    async setFailure(episodeId, code) {
      await callService(setPipelineFailure, { episodeId, code });
    },
    async markFailed(episodeId, code) {
      await callService(markTranscriptFailed, { episodeId, code });
    },
  };
}
