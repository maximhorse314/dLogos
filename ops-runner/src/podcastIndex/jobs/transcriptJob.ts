// ops-runner/src/podcastIndex/jobs/transcriptJob.ts
// The `transcript` job (spec §6.1): lane gate, budget gate, the publisher's
// transcript when it names speakers, Deepgram otherwise; raw output to Storage;
// segments replaced atomically; spend recorded the moment a paid call returns
// (even if a later write fails, the money is spent). The completion service
// atomically hands on to speakers with the latest lane and mode.
import {
  laneBudgetUsd,
  laneEnabled,
  readJobPayload,
  type PodcastIndexSettings,
} from "@/schemas/podcast-index";
import { log } from "../../log";
import { transcriptionCostUsd } from "../spend/budget";
import type { SpendRepo } from "../spend/repo";
import type { DownloadedAudio } from "../transcription/audio";
import type { DeepgramResult } from "../transcription/deepgram";
import { feedSegmentsToStored, parseTranscript, type StoredSegment } from "../transcription/feedTranscript";
import { buildKeyterms } from "../transcription/keyterms";
import type { EpisodeForTranscript, TranscriptContextRepo } from "../transcription/context";
import { rawTranscriptPath, transcriptHash, type TranscriptStore } from "../transcription/store";
import { nextUtcMidnight } from "./backoff";
import { JobFailure } from "./failure";
import type { EpisodeJobRow } from "./repo";
import type { JobHandler, JobOutcome } from "./runner";

export interface TranscriptJobDeps {
  getSettings: () => Promise<PodcastIndexSettings>;
  context: TranscriptContextRepo;
  spend: SpendRepo;
  store: TranscriptStore;
  fetchText(url: string, signal: AbortSignal): Promise<string | null>;
  downloadAudio(url: string, signal: AbortSignal): Promise<DownloadedAudio>;
  transcribe(audio: DownloadedAudio, opts: { model: string; keyterms: string[]; signal: AbortSignal }): Promise<DeepgramResult>;
  deepgramConfigured: boolean;
  now: () => Date;
}

interface Transcribed {
  segments: StoredSegment[];
  source: "rss" | "asr";
  vendor: string;
  raw: unknown;
}

const LANE_OFF_WAIT_MS = 3_600_000;

async function feedTranscript(deps: TranscriptJobDeps, ep: EpisodeForTranscript, signal: AbortSignal): Promise<StoredSegment[] | null> {
  if (!ep.transcript_url) return null;
  try {
    const content = await deps.fetchText(ep.transcript_url, signal);
    if (!content) return null;
    const segments = feedSegmentsToStored(parseTranscript(ep.transcript_mime, content));
    return segments.length > 0 ? segments : null;
  } catch (err) {
    if (signal.aborted) throw err;
    log.warn("podcast-index: feed transcript unusable, falling through", { episode: ep.id });
    return null;
  }
}

export async function runTranscript(deps: TranscriptJobDeps, job: EpisodeJobRow, signal: AbortSignal): Promise<JobOutcome> {
  const settings = await deps.getSettings();
  const payload = readJobPayload(job.payload);
  const t = settings.transcription;
  if (!t || !laneEnabled(settings, payload.lane)) {
    return { kind: "postpone", until: new Date(deps.now().getTime() + LANE_OFF_WAIT_MS), reason: "lane_disabled" };
  }
  const ep = await deps.context.loadEpisode(job.episode_id);
  if (!ep) throw new JobFailure("episode_missing", "episode not found", true);

  // Idempotent on retry: a transcript written after this job was created means
  // an earlier attempt (or a parallel run) already paid for it and only the
  // hand-on failed. Never pay twice; just hand on (free, so before the cap).
  if (ep.transcript_status === "ready" && ep.transcribed_at && Date.parse(ep.transcribed_at) >= Date.parse(job.created_at)) {
    return { kind: "done" };
  }

  if ((await deps.spend.spentTodayUsd(payload.lane)) >= laneBudgetUsd(t, payload.lane)) {
    await deps.store.setFailure(job.episode_id, "budget_exhausted");
    return { kind: "postpone", until: nextUtcMidnight(deps.now()), reason: "budget_exhausted" };
  }

  let result: Transcribed | null = null;
  const feed = await feedTranscript(deps, ep, signal);
  // Flightcast-style transcripts carry no speakers: diarize from audio when we can.
  if (feed && (feed.some((s) => s.speaker) || !ep.audio_url || !deps.deepgramConfigured)) {
    result = { segments: feed, source: "rss", vendor: "feed", raw: { mime: ep.transcript_mime, url: ep.transcript_url, segments: feed } };
    const last = feed[feed.length - 1];
    await deps.spend
      .record({ lane: payload.lane, vendor: "feed", operation: "transcribe", units: Math.round((last.end_ms ?? last.start_ms) / 1000), unit: "audio_seconds", cost_usd: 0, episode_id: ep.id })
      .catch((err) => log.error("podcast-index: spend record failed", { episode: ep.id, message: err instanceof Error ? err.message : String(err) }));
  }

  if (!result) {
    if (!ep.audio_url) throw new JobFailure("no_audio", "episode has no audio_url", true);
    if (!deps.deepgramConfigured) throw new JobFailure("vendor_unconfigured", "DEEPGRAM_API_KEY is not set", true);
    const keyterms = t.keyterms
      ? buildKeyterms({ host: ep.podcast_host, nominees: await deps.context.loadNomineeNames(ep.podcast_id), title: ep.title, description: ep.description })
      : [];
    const audio = await deps.downloadAudio(ep.audio_url, signal);
    let dg: DeepgramResult;
    try {
      dg = await deps.transcribe(audio, { model: t.model, keyterms, signal });
    } finally {
      await audio.cleanup();
    }
    await deps.spend
      .record({
        lane: payload.lane,
        vendor: "deepgram",
        operation: "transcribe",
        units: Math.round(dg.durationSeconds),
        unit: "audio_seconds",
        cost_usd: transcriptionCostUsd(dg.durationSeconds, t, keyterms.length > 0),
        episode_id: ep.id,
      })
      .catch((err) => log.error("podcast-index: spend record failed", { episode: ep.id, message: err instanceof Error ? err.message : String(err) }));
    if (dg.segments.length === 0) throw new JobFailure("vendor_failed", "deepgram found no speech", true);
    result = { segments: dg.segments, source: "asr", vendor: `deepgram:${t.model}`, raw: dg.raw };
  }

  const version = ep.transcript_version + 1;
  const rawPath = rawTranscriptPath(ep.podcast_id, ep.id, version);
  await deps.store.uploadRaw(rawPath, result.raw);
  await deps.store.replace({
    episodeId: ep.id,
    version,
    segments: result.segments,
    source: result.source,
    vendor: result.vendor,
    hash: transcriptHash(result.segments),
    rawPath,
  });
  return { kind: "done" };
}

export function createTranscriptHandler(deps: TranscriptJobDeps): JobHandler {
  return {
    type: "transcript",
    slots: (s) => (s.transcription?.enabled ? s.transcription.concurrency : 0),
    run: (job, signal) => runTranscript(deps, job, signal),
    onFinalFailure: (job, err) => deps.store.markFailed(job.episode_id, err instanceof JobFailure ? err.code : "vendor_failed"),
  };
}
