// schemas/podcast-index/settings.ts
/**
 * SHARED CONTRACT FILE (app + ops-runner). Imports zod only.
 *
 * app_configs.podcast_index_settings (spec §4.10). Later phases add sections
 * (speakers, subjects, ...); this parser strips unknown keys so an older
 * build reads a newer row safely. FAILS CLOSED: anything unreadable means off.
 */
import { z } from "zod";
import type { JobLane } from "./jobs";

export const TranscriptionSettingsSchema = z.object({
  enabled: z.boolean(),
  vendor: z.literal("deepgram"),
  model: z.string().min(1).max(40),
  keyterms: z.boolean(),
  concurrency: z.number().int().min(1).max(16),
  dailyBudgetUsd: z.number().min(0).max(1000),
  onDemandDailyBudgetUsd: z.number().min(0).max(1000),
  backfillEnabled: z.boolean(),
  backfillDailyBudgetUsd: z.number().min(0).max(5000),
  ratesUsdPerMin: z.object({
    deepgram: z.number().min(0).max(1),
    deepgramKeyterms: z.number().min(0).max(1),
  }),
});
export type TranscriptionSettings = z.infer<typeof TranscriptionSettingsSchema>;

export const SpeakerSettingsSchema = z.object({
  enabled: z.boolean(),
  concurrency: z.number().int().min(1).max(8),
  linkThreshold: z.number().min(0.5).max(1),
  linkMargin: z.number().min(0).max(0.5),
  publicMinConfidence: z.number().min(0.5).max(1),
  llmUsdPerMTokIn: z.number().min(0).max(100),
  llmUsdPerMTokOut: z.number().min(0).max(100),
  creation: z.object({
    enabled: z.boolean(),
    dailyCap: z.number().int().min(0).max(1000),
    backfillDailyCap: z.number().int().min(0).max(5000),
    minSpeakingMs: z.number().int().min(0).max(3_600_000),
    identifyCostUsd: z.number().min(0).max(5),
  }),
});
export type SpeakerSettings = z.infer<typeof SpeakerSettingsSchema>;

/** The values 20261028120000_podcast_index_speakers.sql seeds; also the eval scripts' fallback. */
export const DEFAULT_SPEAKER_SETTINGS: SpeakerSettings = {
  enabled: true,
  concurrency: 2,
  linkThreshold: 0.85,
  linkMargin: 0.15,
  publicMinConfidence: 0.9,
  llmUsdPerMTokIn: 1,
  llmUsdPerMTokOut: 5,
  // Every named guest is linked or created by web search, from the appearance floor (two minutes; the engineer, 2026-10-28).
  creation: { enabled: true, dailyCap: 60, backfillDailyCap: 150, minSpeakingMs: 120_000, identifyCostUsd: 0.03 },
};

export const PODCAST_INDEX_SETTINGS_KEY = "podcast_index_settings";

export const PodcastIndexSettingsSchema = z.object({
  enabled: z.boolean(),
  detection: z.object({
    enabled: z.boolean(),
    maxChecksPerMinute: z.number().int().min(1).max(1200),
    batchSize: z.number().int().min(1).max(50),
    websub: z.boolean(),
  }),
  // A broken section becomes undefined (transcription off) instead of failing
  // the whole row closed, so detection keeps running.
  transcription: TranscriptionSettingsSchema.optional().catch(undefined),
  // Same rule as transcription: a broken section turns speakers off, nothing else.
  speakers: SpeakerSettingsSchema.optional().catch(undefined),
});
export type PodcastIndexSettings = z.infer<typeof PodcastIndexSettingsSchema>;

export const DISABLED_PODCAST_INDEX_SETTINGS: PodcastIndexSettings = {
  enabled: false,
  detection: { enabled: false, maxChecksPerMinute: 120, batchSize: 10, websub: false },
};

export function parsePodcastIndexSettings(raw: unknown): PodcastIndexSettings {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return DISABLED_PODCAST_INDEX_SETTINGS;
    }
  }
  const parsed = PodcastIndexSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : DISABLED_PODCAST_INDEX_SETTINGS;
}

export function detectionActive(s: PodcastIndexSettings): boolean {
  return s.enabled && s.detection.enabled;
}

export function websubActive(s: PodcastIndexSettings): boolean {
  return detectionActive(s) && s.detection.websub;
}

/**
 * on_demand (generate button, partner API) runs whenever transcription is on,
 * even with the index master switch off; realtime needs the index on; backfill
 * also needs backfillEnabled.
 */
export function laneEnabled(s: PodcastIndexSettings, lane: JobLane): boolean {
  const t = s.transcription;
  if (!t?.enabled) return false;
  if (lane === "on_demand") return true;
  if (lane === "realtime") return s.enabled;
  return s.enabled && t.backfillEnabled;
}

export function laneBudgetUsd(t: TranscriptionSettings, lane: JobLane): number {
  if (lane === "realtime") return t.dailyBudgetUsd;
  if (lane === "on_demand") return t.onDemandDailyBudgetUsd;
  return t.backfillDailyBudgetUsd;
}

/**
 * Speaker naming follows the transcription lanes: on_demand (a fan's request)
 * whenever speakers is on, realtime and backfill only with the index on.
 */
export function speakersLaneEnabled(s: PodcastIndexSettings, lane: JobLane): boolean {
  if (!s.speakers?.enabled) return false;
  return lane === "on_demand" ? true : s.enabled;
}

export function identifyDailyCap(sp: SpeakerSettings, lane: JobLane): number {
  return lane === "backfill" ? sp.creation.backfillDailyCap : sp.creation.dailyCap;
}
