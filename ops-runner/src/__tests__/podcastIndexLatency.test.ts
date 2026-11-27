// ops-runner/src/__tests__/podcastIndexLatency.test.ts
import { detectionLatencyStats } from "../scripts/podcast-index/detectionLatency";

describe("detectionLatencyStats", () => {
  it("computes p50/p95 of first_seen_at - date_published, ignoring catalog rows", () => {
    const t = (s: string) => new Date(`2026-10-12T00:${s}Z`).toISOString();
    const r = detectionLatencyStats([
      { date_published: t("00:00"), first_seen_at: t("01:00") },
      { date_published: t("00:00"), first_seen_at: t("02:00") },
      { date_published: t("00:00"), first_seen_at: t("10:00") },
      { date_published: "2026-01-01T00:00:00Z", first_seen_at: t("00:00") },
      { date_published: null, first_seen_at: t("00:00") },
    ]);
    expect(r).toEqual({ n: 3, p50Seconds: 120, p95Seconds: 600 });
  });
});
