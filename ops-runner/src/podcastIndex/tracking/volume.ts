// ops-runner/src/podcastIndex/tracking/volume.ts
// How much audio a tracked set publishes (spec §9 step 4), from each feed's
// last 30 days. Drives the refuse-to-write budget check in selectTracked.
import type { ParsedFeed } from "@/services/episodes";

export const DEFAULT_EPISODE_HOURS = 1;

export interface VolumeEstimate {
  episodesPerDay: number;
  audioHoursPerDay: number;
  /** Episodes in the window with no duration; each counted as DEFAULT_EPISODE_HOURS. */
  missingDurations: number;
}

export function estimateVolume(feeds: ParsedFeed[], now: Date, days = 30): VolumeEstimate {
  const from = now.getTime() - days * 86_400_000;
  let episodes = 0;
  let hours = 0;
  let missingDurations = 0;
  for (const f of feeds) {
    for (const e of f.episodes) {
      const t = e.datePublished ? Date.parse(e.datePublished) : NaN;
      if (!(t >= from && t <= now.getTime())) continue;
      episodes++;
      if (e.durationSeconds && e.durationSeconds > 0) hours += e.durationSeconds / 3600;
      else {
        hours += DEFAULT_EPISODE_HOURS;
        missingDurations++;
      }
    }
  }
  return { episodesPerDay: episodes / days, audioHoursPerDay: hours / days, missingDurations };
}

export function withinBudget(audioHoursPerDay: number, usdPerHour: number, dailyBudgetUsd: number): boolean {
  return audioHoursPerDay * usdPerHour <= dailyBudgetUsd;
}
