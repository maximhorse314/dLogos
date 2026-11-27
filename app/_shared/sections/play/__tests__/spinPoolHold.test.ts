/** @jest-environment node */
// /spin's pool is cached for the content tier, the pinned shows' check inside it for the deploy tier
// (the committed pool changes only with a deploy). A part that falls back (the pool served as built,
// the hidden pairs, the admin top-up) still serves the pool, held for seconds.
import { loadSpinPool } from "../load";
import { loadPoolForDatabase, readSpinPool as readStored } from "@/services/spin";
import { loadHiddenNominations } from "@/app/_shared/lib/hiddenNominations";
import type { SpinCard, SpinShow, SpinSpeaker } from "@/lib/spin/types";

const cacheLife = jest.fn();
jest.mock("next/cache", () => ({ cacheLife: (profile: string) => cacheLife(profile) }));
jest.mock("@/app/_shared/lib/timing", () => ({ timedQuery: (_label: string, read: PromiseLike<unknown>) => Promise.resolve(read) }));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/app/_shared/lib/hiddenNominations", () => ({ ...jest.requireActual("@/app/_shared/lib/hiddenNominations"), loadHiddenNominations: jest.fn() }));
jest.mock("@/lib/spin/data", () => ({ spinSpeakers: [], spinShows: [], spinCards: [], toSpeaker: (x: unknown) => x, toCards: (x: unknown) => x }));
jest.mock("@/services/spin", () => ({ loadPoolForDatabase: jest.fn(), readSpinPool: jest.fn(), loadSpinScope: jest.fn(), loadSwipeDeck: jest.fn() }));

const speaker: SpinSpeaker = { key: "carmack", name: "carmack", tagline: "", imageUrl: "", dlogosSlug: "carmack", xHandle: null, lanes: [], categories: [] };
const show: SpinShow = { key: "jre", name: "jre", host: "", imageUrl: "", dlogosId: "jre-id", dlogosSlug: "jre", lanes: [], categories: [] };
const card: SpinCard = { speakerKey: "carmack", showKey: "jre", verdict: "jackpot", headline: "", line: "", sources: [], existing: null };
const POOL = { speakers: [speaker], shows: [show], cards: [card], testPool: false };
const seconds = () => cacheLife.mock.calls.some(([profile]) => profile === "seconds");

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  (loadPoolForDatabase as jest.Mock).mockResolvedValue(POOL);
  (loadHiddenNominations as jest.Mock).mockResolvedValue([]);
  (readStored as jest.Mock).mockResolvedValue({ speakers: [], cards: [card] });
});
afterEach(() => jest.restoreAllMocks());

it("a full pool keeps the content tier; the pinned shows' check is its own deploy-tier body", async () => {
  const pool = await loadSpinPool();
  expect(cacheLife.mock.calls).toEqual([["content"], ["deploy"]]);
  expect(pool.cards).toHaveLength(1);
  expect(pool.generated.cards).toHaveLength(1);
  expect(pool).not.toHaveProperty("failed");
});

it("the pool served as built (its database reads failed): served, held for seconds", async () => {
  (loadPoolForDatabase as jest.Mock).mockRejectedValue(new Error("down"));
  const pool = await loadSpinPool();
  expect(seconds()).toBe(true);
  // The committed pool as built (empty in this mock), never a broken page.
  expect(pool).toMatchObject({ cards: [], testPool: false });
});

it("the admin top-up failed: the committed pool alone, held for seconds", async () => {
  (readStored as jest.Mock).mockRejectedValue(new Error("down"));
  const pool = await loadSpinPool();
  expect(seconds()).toBe(true);
  expect(pool.generated.cards).toEqual([]);
});

it("the hidden pairs failed: held for seconds", async () => {
  (loadHiddenNominations as jest.Mock).mockRejectedValue(new Error("down"));
  await loadSpinPool();
  expect(seconds()).toBe(true);
});

it("the top-up starts beside the pool, not after it (one wave)", async () => {
  let release: (pool: typeof POOL) => void = () => undefined;
  (loadPoolForDatabase as jest.Mock).mockReturnValue(new Promise((resolve) => (release = resolve)));
  const pending = loadSpinPool();
  await new Promise((resolve) => setImmediate(resolve));
  expect(readStored).toHaveBeenCalledTimes(1);
  release(POOL);
  expect((await pending).generated.cards).toHaveLength(1);
});

it("a test pool drops the top-up unread: its failure holds nothing", async () => {
  (loadPoolForDatabase as jest.Mock).mockResolvedValue({ ...POOL, testPool: true });
  (readStored as jest.Mock).mockRejectedValue(new Error("down"));
  const pool = await loadSpinPool();
  expect(cacheLife.mock.calls).toEqual([["content"], ["deploy"]]);
  expect(pool.generated).toEqual({ speakers: [], cards: [] });
});
