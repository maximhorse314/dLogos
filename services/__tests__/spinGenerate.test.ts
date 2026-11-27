/** @jest-environment node */
jest.mock("@/mocks/demo/flags", () => ({ isDemoMode: jest.fn(() => false) }));
jest.mock("@/mocks/demo/boundaries/spinResearch", () => ({ demoLaneBatch: jest.fn() }));
jest.mock("@/services/spin/research/generate", () => ({ runLaneBatch: jest.fn() }));
jest.mock("@/services/spin/store", () => ({ readSpinPool: jest.fn(), appendSpinPool: jest.fn() }));
jest.mock("@/services/search", () => ({ searchSpeakers: jest.fn() }));
jest.mock("@/services/webPeopleSearch", () => ({ mintPersonByName: jest.fn() }));

import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { generateSpinRound } from "@/services/spin/generate";
import { runLaneBatch } from "@/services/spin/research/generate";
import { appendSpinPool as appendStored, readSpinPool as readStored } from "@/services/spin/store";
import { demoLaneBatch } from "@/mocks/demo/boundaries/spinResearch";
import { isDemoMode } from "@/mocks/demo/flags";

const db = {} as Db;
const env = { ANTHROPIC_API_KEY: "k" } as unknown as NodeJS.ProcessEnv;
const card = (speakerKey: string) => ({ speakerKey, showKey: "jre", line: "why" });
const batch = (cards: ReturnType<typeof card>[], dropped = 0) => ({
  speakers: [],
  cards,
  dropped: Array.from({ length: dropped }, () => ({ name: "x", showKey: "-", reason: "r" })),
  usage: { inputTokens: 0, outputTokens: 0, searches: 0 },
});
const stored = (n: number) => ({ version: 1, updatedAt: null, speakers: [], cards: Array.from({ length: n }, (_, i) => card(`s${i}`)) });

let errorSpy: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  (readStored as jest.Mock).mockResolvedValue(stored(10));
  (appendStored as jest.Mock).mockImplementation(async (_c, add) => stored(10 + add.cards.length));
});
afterEach(() => errorSpy.mockRestore());

describe("generateSpinRound", () => {
  it("refuses to start without a research key", async () => {
    await expect(generateSpinRound(db, { lanes: ["tech"], env: {} as NodeJS.ProcessEnv })).rejects.toEqual(expect.any(AppError));
    await expect(generateSpinRound(db, { lanes: ["tech"], env: {} as NodeJS.ProcessEnv })).rejects.toMatchObject({ code: "spin_not_configured" });
    expect(runLaneBatch).not.toHaveBeenCalled();
  });

  it("runs each lane once, at most three, and saves only lanes that found pairings", async () => {
    (runLaneBatch as jest.Mock).mockImplementation(async (_d, _p, lane: string) => (lane === "tech" ? batch([card("a"), card("b")], 3) : batch([])));
    const round = await generateSpinRound(db, { lanes: ["tech", "tech", "sports", "comedy", "science"], env });
    expect((runLaneBatch as jest.Mock).mock.calls.map((c) => c[2])).toEqual(["tech", "sports", "comedy"]);
    expect(appendStored).toHaveBeenCalledTimes(1);
    expect(round.added).toBe(2);
    expect(round.storedTotal).toBe(12);
    expect(round.lanes[0]).toEqual({ lane: "tech", added: 2, dropped: 3, error: null, message: "Added 2 Tech pairings." });
    expect(round.lanes[1]).toMatchObject({ lane: "sports", added: 0, error: null, message: "No new Sports pairings this time." });
  });

  it("reports a lane's failure in its result and keeps the others", async () => {
    (runLaneBatch as jest.Mock).mockImplementation(async (_d, _p, lane: string) => {
      if (lane === "tech") throw new AppError("spin_out_of_credit");
      if (lane === "sports") throw new AppError("spin_research_failed", { details: { reason: "overloaded_error" } });
      return batch([card("c")]);
    });
    (appendStored as jest.Mock).mockRejectedValueOnce(new AppError("conflict"));
    const round = await generateSpinRound(db, { lanes: ["tech", "sports", "comedy"], env });
    expect(round.lanes.map((l) => l.error)).toEqual(["out_of_credit", "research_failed", "store_failed"]);
    expect(round.lanes[0].message).toMatch(/out of credit/);
    expect(round.lanes[1].message).toBe("Couldn't generate Sports pairings. Try that lane again.");
    expect(round.added).toBe(0);
    expect(round.storedTotal).toBeNull();
  });

  it("uses the local fake in demo mode, with no key and no research call", async () => {
    (isDemoMode as jest.Mock).mockReturnValue(true);
    (demoLaneBatch as jest.Mock).mockResolvedValue(batch([card("d")]));
    const round = await generateSpinRound(db, { lanes: ["culture"], env: {} as NodeJS.ProcessEnv });
    expect(runLaneBatch).not.toHaveBeenCalled();
    expect(round.added).toBe(1);
    (isDemoMode as jest.Mock).mockReturnValue(false);
  });
});
