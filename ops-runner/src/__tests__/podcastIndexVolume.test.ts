// ops-runner/src/__tests__/podcastIndexVolume.test.ts
import { DEFAULT_EPISODE_HOURS, estimateVolume, withinBudget } from "../podcastIndex/tracking/volume";
import type { ParsedFeed } from "@/services/episodes";

const now = new Date("2026-10-12T00:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const feed = (eps: Array<{ ageDays: number; seconds?: number }>): ParsedFeed => ({
  hubUrl: null,
  selfUrl: null,
  episodes: eps.map((e, i) => ({ guid: `g${i}`, rawGuid: `g${i}`, title: "t", persons: [], datePublished: daysAgo(e.ageDays), durationSeconds: e.seconds })),
});

describe("estimateVolume", () => {
  it("counts only the last 30 days, per day", () => {
    const v = estimateVolume([feed([{ ageDays: 1, seconds: 7200 }, { ageDays: 10, seconds: 3600 }, { ageDays: 40, seconds: 3600 }])], now);
    expect(v.episodesPerDay).toBeCloseTo(2 / 30);
    expect(v.audioHoursPerDay).toBeCloseTo(3 / 30);
    expect(v.missingDurations).toBe(0);
  });

  it("assumes an hour for an episode with no duration, and says how many", () => {
    const v = estimateVolume([feed([{ ageDays: 2 }])], now);
    expect(v.audioHoursPerDay).toBeCloseTo(DEFAULT_EPISODE_HOURS / 30);
    expect(v.missingDurations).toBe(1);
  });

  it("ignores future-dated items", () => {
    expect(estimateVolume([feed([{ ageDays: -3, seconds: 3600 }])], now).episodesPerDay).toBe(0);
  });
});

describe("withinBudget", () => {
  it("compares daily spend with the daily budget", () => {
    expect(withinBudget(40, 0.336, 16)).toBe(true);
    expect(withinBudget(50, 0.336, 16)).toBe(false);
  });
});
