jest.mock("@/services/podcastIndex", () => ({ spentOnDayUsd: jest.fn(), recordSpend: jest.fn(), countSpendOnDay: jest.fn() }));
// ops-runner/src/__tests__/podcastIndexSpend.test.ts
import { transcriptionCostUsd } from "../podcastIndex/spend/budget";
import * as svc from "@/services/podcastIndex";
import { createSpendRepo } from "../podcastIndex/spend/repo";
import { indexSettings } from "./helpers/indexSettings";

const t = indexSettings().transcription!;

describe("transcriptionCostUsd", () => {
  it("charges per minute, plus the keyterm rate only when keyterms were sent", () => {
    expect(transcriptionCostUsd(3600, t, false)).toBe(0.258);
    expect(transcriptionCostUsd(3600, t, true)).toBe(0.336);
    expect(transcriptionCostUsd(0, t, true)).toBe(0);
  });
});

describe("createSpendRepo", () => {
  const NOW = new Date("2026-10-13T10:00:00Z");
  const mocked = svc as jest.Mocked<typeof svc>;
  beforeEach(() => jest.clearAllMocks());

  it("reads today's lane spend through the service at the repo's clock", async () => {
    mocked.spentOnDayUsd.mockResolvedValueOnce(1.25);
    expect(await createSpendRepo(() => NOW).spentTodayUsd("realtime")).toBe(1.25);
    expect(mocked.spentOnDayUsd.mock.calls[0][1]).toEqual({ lane: "realtime", at: NOW });
  });

  it("fails closed: an unreadable ledger throws instead of reading as zero", async () => {
    mocked.spentOnDayUsd.mockRejectedValueOnce(new Error("57014"));
    await expect(createSpendRepo(() => NOW).spentTodayUsd("realtime")).rejects.toBeTruthy();
  });

  it("records a row and counts today's rows by operation and unit", async () => {
    mocked.countSpendOnDay.mockResolvedValueOnce(3);
    const repo = createSpendRepo(() => NOW);
    const row = { lane: "realtime" as const, vendor: "deepgram", operation: "transcribe" as const, units: 60, unit: "audio_seconds" as const, cost_usd: 0.01, episode_id: "e1" };
    await repo.record(row);
    expect(mocked.recordSpend.mock.calls[0][1]).toEqual({ row, at: NOW });
    expect(await repo.countToday("realtime", "identify", "searches")).toBe(3);
    expect(mocked.countSpendOnDay.mock.calls[0][1]).toEqual({ lane: "realtime", operation: "identify", unit: "searches", at: NOW });
  });
});
