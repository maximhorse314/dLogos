// ops-runner/src/podcastIndex/jobs/wiring.ts
// Production deps for the index process's transcript job. The speakers job's
// and the identification loop's live in speakers/wiring.ts.
import { config } from "../../config";
import type { PodcastIndexSettings } from "@/schemas/podcast-index";
import { FEED_USER_AGENT } from "../feeds/fetchFeed";
import { createSpendRepo } from "../spend/repo";
import { downloadAudio } from "../transcription/audio";
import { createTranscriptContextRepo } from "../transcription/context";
import { transcribeAudio } from "../transcription/deepgram";
import { createTranscriptStore } from "../transcription/store";
import type { TranscriptJobDeps } from "./transcriptJob";

export const INDEX_JOB_TYPES = ["transcript", "speakers"];
/** Above the download (15 min) + Deepgram (20 min) deadlines with margin: never reap a job still running. */
export const STUCK_JOB_MINUTES = 45;
const FEED_TRANSCRIPT_TIMEOUT_MS = 15_000;

export function realTranscriptDeps(getSettings: () => Promise<PodcastIndexSettings>): TranscriptJobDeps {
  return {
    getSettings,
    context: createTranscriptContextRepo(),
    spend: createSpendRepo(),
    store: createTranscriptStore(),
    fetchText: async (url, signal) => {
      const res = await fetch(url, {
        headers: { "User-Agent": FEED_USER_AGENT },
        signal: AbortSignal.any([signal, AbortSignal.timeout(FEED_TRANSCRIPT_TIMEOUT_MS)]),
      });
      return res.ok ? res.text() : null;
    },
    downloadAudio: (url, signal) => downloadAudio(url, { signal }),
    transcribe: (audio, opts) => transcribeAudio(audio, { apiKey: config.deepgramApiKey ?? "", ...opts }),
    deepgramConfigured: Boolean(config.deepgramApiKey),
    now: () => new Date(),
  };
}
