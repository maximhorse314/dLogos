// ops-runner/src/podcastIndex/spend/budget.ts
// What a transcription costs, from settings rates (spec §4.8: a price change is a settings edit).
import type { TranscriptionSettings } from "@/schemas/podcast-index";

export function transcriptionCostUsd(audioSeconds: number, t: TranscriptionSettings, keyterms: boolean): number {
  const perMinute = t.ratesUsdPerMin.deepgram + (keyterms ? t.ratesUsdPerMin.deepgramKeyterms : 0);
  return Math.round((audioSeconds / 60) * perMinute * 10_000) / 10_000;
}
