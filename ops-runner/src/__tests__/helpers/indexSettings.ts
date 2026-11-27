// ops-runner/src/__tests__/helpers/indexSettings.ts
// Settings fixture for podcast-index tests (not a test file: testMatch needs *.test.ts).
// `enabled` sets the index MASTER switch; transcription stays on. To turn
// transcription off, spread the result with `transcription: undefined`.
import { DEFAULT_SPEAKER_SETTINGS, type PodcastIndexSettings, type SpeakerSettings, type TranscriptionSettings } from "@/schemas/podcast-index";

export function speakerSettings(over: Partial<SpeakerSettings> = {}): SpeakerSettings {
  return { ...DEFAULT_SPEAKER_SETTINGS, ...over, creation: { ...DEFAULT_SPEAKER_SETTINGS.creation, ...(over.creation ?? {}) } };
}

export function indexSettings(overrides: Partial<TranscriptionSettings> & { enabled?: boolean } = {}): PodcastIndexSettings {
  const { enabled = true, ...t } = overrides;
  return {
    enabled,
    detection: { enabled: true, maxChecksPerMinute: 120, batchSize: 10, websub: false },
    transcription: {
      enabled: true,
      vendor: "deepgram",
      model: "nova-3",
      keyterms: true,
      concurrency: 2,
      dailyBudgetUsd: 16,
      onDemandDailyBudgetUsd: 10,
      backfillEnabled: false,
      backfillDailyBudgetUsd: 120,
      ratesUsdPerMin: { deepgram: 0.0043, deepgramKeyterms: 0.0013 },
      ...t,
    },
    speakers: speakerSettings(),
  };
}
