import type { WebSearchCallMeta, WebPerson, CachedWebPerson } from "@/services/webPeopleSearch/types";
import type { Db } from "@/db/client";

// Mock the collaborators so the orchestrator is tested in isolation.
jest.mock("@/services/webPeopleSearch/provider", () => ({
  callProvider: jest.fn(),
}));
jest.mock("@/services/webPeopleSearch/enrich", () => ({
  enrichPeopleImages: jest.fn(),
}));

import { callProvider } from "@/services/webPeopleSearch/provider";
import { enrichPeopleImages } from "@/services/webPeopleSearch/enrich";

const mockCallProvider = callProvider as jest.MockedFunction<typeof callProvider>;
const mockEnrich = enrichPeopleImages as jest.MockedFunction<typeof enrichPeopleImages>;

// A person as returned by the provider (no person_key yet).
const PERSON: WebPerson = {
  name: "Sam Altman",
  headline: "CEO of OpenAI",
  profiles: [{ platform: "x", url: "https://x.com/sama", handle: "sama" }],
};

/** The cache and the call ledger, as the orchestrator sees them (their SQL is pinned on PGlite). */
const cache = { readCache: jest.fn(), writeCache: jest.fn() };
const ledger = { countSearchCallsToday: jest.fn(), countCallerCallsToday: jest.fn(), logSearchCall: jest.fn(async () => undefined) };
const db = {} as Db;

function makeStore(opts: { cacheHit?: unknown; writeRow?: unknown; countToday?: number }) {
  cache.readCache.mockResolvedValue(opts.cacheHit ?? null);
  cache.writeCache.mockImplementation(async (_db: unknown, qn: string, provider: string, results: unknown[]) => ({ ...(opts.writeRow as object), query_normalized: qn, provider, results }));
  ledger.countSearchCallsToday.mockResolvedValue(opts.countToday ?? 0);
  ledger.countCallerCallsToday.mockResolvedValue(0);
}

/**
 * Re-import the orchestrator in a fresh module registry so the module-level
 * `inFlight` map does not leak between tests. Returns the fresh module.
 */
function freshSearch(): typeof import("@/services/webPeopleSearch") {
  let mod!: typeof import("@/services/webPeopleSearch");
  jest.isolateModules(() => {
    jest.doMock("@/services/webPeopleSearch/provider", () => ({ callProvider: mockCallProvider }));
    jest.doMock("@/services/webPeopleSearch/enrich", () => ({ enrichPeopleImages: mockEnrich }));
    jest.doMock("@/services/webPeopleSearch/cache", () => ({ ...jest.requireActual("@/services/webPeopleSearch/cache"), ...cache }));
    jest.doMock("@/services/webPeopleSearch/log", () => ({ ...jest.requireActual("@/services/webPeopleSearch/log"), ...ledger }));
    mod = require("@/services/webPeopleSearch");
  });
  return mod;
}

beforeEach(() => {
  jest.clearAllMocks();
  // Default: enrichment is a passthrough.
  mockEnrich.mockImplementation(async (people: WebPerson[]) => people);
  delete process.env.WEB_PEOPLE_SEARCH_DAILY_CAP;
  process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED = "true";
});

describe("searchWebPeople", () => {
  it("returns the cached row and does NOT call the provider on a cache hit", async () => {
    const cachedPeople: CachedWebPerson[] = [{ ...PERSON, person_key: "key-1" }];
    makeStore({
      cacheHit: {
        id: "cache-row",
        query_normalized: "sam altman",
        provider: "anthropic",
        results: cachedPeople,
        expires_at: "2999-01-01T00:00:00.000Z",
        hit_count: 0,
      },
    });

    const { searchWebPeople } = freshSearch();
    const result = await searchWebPeople(db, { query: "@Sam Altman" });

    expect(result).toEqual({
      search_id: "cache-row",
      query: "sam altman",
      provider: "anthropic",
      people: cachedPeople,
      cached: true,
    });
    expect(mockCallProvider).not.toHaveBeenCalled();
  });

  it("on a cache miss calls the provider once and returns people carrying person_key", async () => {
    mockCallProvider.mockResolvedValue({ people: [PERSON], llmMs: 12, meta: { model: "gemini-3.5-flash-lite", searchQueries: 1, tokensIn: 900, tokensOut: 300 } });
    makeStore({
      cacheHit: null,
      countToday: 0,
      writeRow: {
        id: "new-row",
        query_normalized: "sam altman",
        provider: "anthropic",
        results: [],
        expires_at: "2999-01-08T00:00:00.000Z",
      },
    });

    const { searchWebPeople } = freshSearch();
    const result = await searchWebPeople(db, { query: "Sam Altman" });

    expect(mockCallProvider).toHaveBeenCalledTimes(1);
    // Default provider is gemini as of 2026-07-22 (see webPeopleSearch/index.ts).
    expect(mockCallProvider).toHaveBeenCalledWith("sam altman", "gemini");
    expect(result.search_id).toBe("new-row");
    expect(result.cached).toBe(false);
    expect(result.people).toHaveLength(1);
    // person_key is server-computed and attached.
    expect(result.people[0].person_key).toEqual(expect.any(String));
    expect(result.people[0].person_key.length).toBeGreaterThan(0);
    // The upsert payload's results carry the person_key.
    expect(cache.writeCache.mock.calls[0][3][0].person_key).toBe(result.people[0].person_key);
  });

  it("coalesces two concurrent identical queries into ONE provider call", async () => {
    // Deferred whose resolver exists up-front, so we can hold the single provider
    // call open while both searches are in flight, then release it.
    let resolveProvider!: (v: { people: WebPerson[]; llmMs: number; meta: WebSearchCallMeta }) => void;
    const providerGate = new Promise<{ people: WebPerson[]; llmMs: number; meta: WebSearchCallMeta }>(
      (res) => { resolveProvider = res; },
    );
    mockCallProvider.mockImplementation(() => providerGate);
    makeStore({
      cacheHit: null,
      countToday: 0,
      writeRow: {
        id: "coalesced-row",
        query_normalized: "sam altman",
        provider: "anthropic",
        results: [],
        expires_at: "2999-01-08T00:00:00.000Z",
      },
    });

    const { searchWebPeople } = freshSearch();
    const p1 = searchWebPeople(db, { query: "Sam Altman" });
    const p2 = searchWebPeople(db, { query: "@sam  altman" });

    // Let both searches reach (and coalesce on) the single provider call.
    while (mockCallProvider.mock.calls.length === 0) {
      await Promise.resolve();
    }
    // A few extra ticks so p2 has definitely observed p1's inFlight entry.
    await Promise.resolve();
    await Promise.resolve();
    resolveProvider({ people: [PERSON], llmMs: 5, meta: { model: "gemini-3.5-flash-lite", searchQueries: 1, tokensIn: 900, tokensOut: 300 } });

    const [r1, r2] = await Promise.all([p1, p2]);

    expect(mockCallProvider).toHaveBeenCalledTimes(1);
    expect(r1).toBe(r2); // literally the same coalesced promise result
    expect(r1.search_id).toBe("coalesced-row");
  });

  it("throws web_people_search_cap and never calls the provider when the daily cap is reached", async () => {
    process.env.WEB_PEOPLE_SEARCH_DAILY_CAP = "10";
    makeStore({ cacheHit: null, countToday: 10 });

    const { searchWebPeople } = freshSearch();

    await expect(searchWebPeople(db, { query: "Sam Altman" })).rejects.toMatchObject({ code: "web_people_search_cap" });
    expect(mockCallProvider).not.toHaveBeenCalled();
  });

  it("treats an EMPTY cached result set as a miss — retries the provider and overwrites the row", async () => {
    mockCallProvider.mockResolvedValue({ people: [PERSON], llmMs: 9, meta: { model: "gemini-3.5-flash-lite", searchQueries: 1, tokensIn: 900, tokensOut: 300 } });
    makeStore({
      cacheHit: {
        id: "poisoned-empty-row",
        query_normalized: "sam altman",
        provider: "anthropic",
        results: [], // a transient LLM flop got cached — must not pin "no results"
        expires_at: "2999-01-01T00:00:00.000Z",
        hit_count: 3,
      },
      countToday: 0,
      writeRow: {
        id: "refreshed-row",
        query_normalized: "sam altman",
        provider: "anthropic",
        results: [],
        expires_at: "2999-01-08T00:00:00.000Z",
      },
    });

    const { searchWebPeople } = freshSearch();
    const result = await searchWebPeople(db, { query: "Sam Altman" });

    expect(mockCallProvider).toHaveBeenCalledTimes(1);
    expect(result.cached).toBe(false);
    expect(result.search_id).toBe("refreshed-row");
    expect(result.people).toHaveLength(1);
  });

  it("does NOT cache an empty provider result (no upsert, empty search_id)", async () => {
    mockCallProvider.mockResolvedValue({ people: [], llmMs: 7, meta: { model: "gemini-3.5-flash-lite", searchQueries: 1, tokensIn: 900, tokensOut: 300 } });
    makeStore({ cacheHit: null, countToday: 0 });

    const { searchWebPeople } = freshSearch();
    const result = await searchWebPeople(db, { query: "nobody at all" });

    expect(mockCallProvider).toHaveBeenCalledTimes(1);
    expect(cache.writeCache).not.toHaveBeenCalled();
    expect(result).toEqual({
      search_id: "",
      query: "nobody at all",
      provider: "gemini",
      people: [],
      cached: false,
    });
  });

  it("with nocache:true skips the cache read entirely", async () => {
    mockCallProvider.mockResolvedValue({ people: [PERSON], llmMs: 3, meta: { model: "gemini-3.5-flash-lite", searchQueries: 1, tokensIn: 900, tokensOut: 300 } });
    makeStore({
      cacheHit: {
        id: "should-be-ignored",
        query_normalized: "sam altman",
        provider: "anthropic",
        results: [{ ...PERSON, person_key: "ignored" }],
        expires_at: "2999-01-01T00:00:00.000Z",
      },
      countToday: 0,
      writeRow: {
        id: "fresh-row",
        query_normalized: "sam altman",
        provider: "anthropic",
        results: [],
        expires_at: "2999-01-08T00:00:00.000Z",
      },
    });

    const { searchWebPeople } = freshSearch();
    const result = await searchWebPeople(db, { query: "Sam Altman", nocache: true });

    expect(cache.readCache).not.toHaveBeenCalled();
    expect(mockCallProvider).toHaveBeenCalledTimes(1);
    expect(result.search_id).toBe("fresh-row");
    expect(result.cached).toBe(false);
  });
});

describe("searchWebPeople's switch and caps", () => {
  it("refuses while the feature is off", async () => {
    process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED = "false";
    const { searchWebPeople } = freshSearch();
    await expect(searchWebPeople(db, { query: "Sam Altman" })).rejects.toMatchObject({ code: "web_people_search_disabled" });
    expect(cache.readCache).not.toHaveBeenCalled();
  });

  it("names a caller over their allowance, with the limit", async () => {
    makeStore({ cacheHit: null, countToday: 0 });
    ledger.countCallerCallsToday.mockResolvedValue(20);
    const { searchWebPeople } = freshSearch();
    await expect(searchWebPeople(db, { query: "Sam Altman", callerHash: "h", callerTier: "external" })).rejects.toMatchObject({
      code: "web_people_search_caller_cap",
      details: { limit: 20 },
    });
    expect(mockCallProvider).not.toHaveBeenCalled();
  });

  it("meters a failed provider call and answers web_people_search_failed", async () => {
    makeStore({ cacheHit: null, countToday: 0 });
    mockCallProvider.mockRejectedValue(new Error("HTTP 500"));
    const { searchWebPeople } = freshSearch();
    await expect(searchWebPeople(db, { query: "Sam Altman" })).rejects.toMatchObject({ code: "web_people_search_failed" });
    expect(ledger.logSearchCall).toHaveBeenCalledWith(db, expect.objectContaining({ outcome: "error" }));
  });
});
