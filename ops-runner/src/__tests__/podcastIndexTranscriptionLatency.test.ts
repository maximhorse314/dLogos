// ops-runner/src/__tests__/podcastIndexTranscriptionLatency.test.ts
import { transcriptionGateStats } from "../scripts/podcast-index/transcriptionLatency";

describe("transcriptionGateStats", () => {
  it("coverage over detected episodes and p50/p95 of release -> transcribed", () => {
    const at = (m: number) => new Date(Date.UTC(2026, 9, 13, 0, m)).toISOString();
    expect(
      transcriptionGateStats([
        { date_published: at(0), first_seen_at: at(1), transcribed_at: at(5) },
        { date_published: at(0), first_seen_at: at(2), transcribed_at: at(10) },
        { date_published: at(0), first_seen_at: at(2), transcribed_at: null },
        { date_published: at(0), first_seen_at: null, transcribed_at: at(3) },
      ]),
    ).toEqual({ n: 3, transcribed: 2, coverage: 2 / 3, p50Seconds: 300, p95Seconds: 600 });
    expect(transcriptionGateStats([])).toEqual({ n: 0, transcribed: 0, coverage: null, p50Seconds: null, p95Seconds: null });
  });
});
