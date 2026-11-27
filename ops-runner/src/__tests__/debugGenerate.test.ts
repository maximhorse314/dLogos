import {
  pickDebugDelayMs,
  runDebugGenerate,
  DEBUG_DELAY_MIN_MS,
  DEBUG_DELAY_MAX_MS,
} from "../services/structured/debugGenerate";
import { debugFixtureFor } from "../services/structured/debugFixtures";

describe("pickDebugDelayMs", () => {
  it("returns the minimum at rand=0 and (near) the maximum at rand→1", () => {
    expect(pickDebugDelayMs(() => 0)).toBe(DEBUG_DELAY_MIN_MS);
    expect(pickDebugDelayMs(() => 0.9999)).toBeGreaterThanOrEqual(DEBUG_DELAY_MAX_MS - 10);
    expect(pickDebugDelayMs(() => 0.9999)).toBeLessThanOrEqual(DEBUG_DELAY_MAX_MS);
  });

  it("always lands within the 5s–30s window", () => {
    for (const r of [0, 0.1, 0.37, 0.5, 0.83, 1]) {
      const ms = pickDebugDelayMs(() => r);
      expect(ms).toBeGreaterThanOrEqual(DEBUG_DELAY_MIN_MS);
      expect(ms).toBeLessThanOrEqual(DEBUG_DELAY_MAX_MS);
    }
  });
});

describe("runDebugGenerate", () => {
  it("waits the picked delay, then returns the schema-valid fixture + debug stats", async () => {
    const slept: number[] = [];
    const out = await runDebugGenerate("nomination.catalysts", {
      sleep: async (ms) => {
        slept.push(ms);
      },
      rand: () => 0, // deterministic → minimum delay
    });

    expect(slept).toEqual([DEBUG_DELAY_MIN_MS]); // it actually awaited the delay
    expect(out.error).toBeUndefined();
    expect(out.result).toEqual(debugFixtureFor("nomination.catalysts"));
    const stats = out.stats as { provider: string; debug: boolean; elapsed_ms: number };
    expect(stats.provider).toBe("debug");
    expect(stats.debug).toBe(true);
    expect(stats.elapsed_ms).toBe(DEBUG_DELAY_MIN_MS);
  });
});
