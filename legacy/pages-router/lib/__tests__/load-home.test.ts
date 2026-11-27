jest.mock("@/lib/load-podcasts", () => ({
  loadTrendingPodcasts: jest.fn().mockResolvedValue([{ id: "p1", slug: "p", name: "P", votes_count: 10 }]),
}));
jest.mock("@/lib/load-speakers", () => ({
  loadTrendingSpeakers: jest.fn().mockResolvedValue([{ x_handle: "sama", display_name: "Sam Altman", votes_count: 12 }]),
  loadHottestNominationsForSpeakersPage: jest.fn().mockResolvedValue([]),
}));
jest.mock("@/lib/load-delphi-landing", () => ({
  loadDelphiLandingData: jest.fn().mockResolvedValue({ source: "live" }),
}));
jest.mock("@/services/backendAuthService"); // required — loadGlobalCounters calls createBackendSupabaseClient directly

// loadGlobalCounters caches its RPC result in a module-level variable for 24h
// (see lib/load-home.ts) so SSR requests don't re-run the COUNT queries every
// time. Get a fresh, uncached module instance per test via isolateModules —
// requiring both load-home and its backendAuthService dependency in the same
// sandbox keeps the mock reference and the module-under-test in sync.
function freshLoadHomeModule() {
  let loadHomeModule!: typeof import("../load-home");
  let authModule!: typeof import("@/services/backendAuthService");
  jest.isolateModules(() => {
    authModule = require("@/services/backendAuthService");
    loadHomeModule = require("../load-home");
  });
  return { ...loadHomeModule, createBackendSupabaseClient: authModule.createBackendSupabaseClient };
}

const mockMetricsRpc = (
  createBackendSupabaseClient: unknown,
  totals: { podcasts: number; speakers: number; nominations: number; votes: number; profiles: number },
) => {
  (createBackendSupabaseClient as jest.Mock).mockReturnValue({
    rpc: jest.fn().mockResolvedValue({ data: [totals], error: null }),
  });
};

beforeEach(() => {
  jest.resetModules();
});

it("loadHomeData returns trending podcasts + speakers + counters", async () => {
  const { loadHomeData, createBackendSupabaseClient } = freshLoadHomeModule();
  mockMetricsRpc(createBackendSupabaseClient, { podcasts: 100, speakers: 200, nominations: 30, votes: 75, profiles: 500 });
  const r = await loadHomeData();
  expect(r.trendingPodcasts).toHaveLength(1);
  expect(r.trendingSpeakers).toHaveLength(1);
  expect(r.totals).toEqual({ podcasts: 100, speakers: 200, nominations: 30, votes: 75, profiles: 500 });
  expect(r.delphiLanding).toEqual({ source: "live" });
});

it("nominations and votes are semantically distinct (not identical row counts)", async () => {
  const { loadHomeData, createBackendSupabaseClient } = freshLoadHomeModule();
  mockMetricsRpc(createBackendSupabaseClient, { podcasts: 1, speakers: 1, nominations: 30, votes: 75, profiles: 1 });
  const r = await loadHomeData();
  expect(r.totals.nominations).not.toBe(r.totals.votes);
});

it("loadGlobalCounters returns zeros if the RPC errors (e.g. migration not yet deployed)", async () => {
  const { loadHomeData, createBackendSupabaseClient } = freshLoadHomeModule();
  (createBackendSupabaseClient as jest.Mock).mockReturnValue({
    rpc: jest.fn().mockResolvedValue({ data: null, error: { message: "function does not exist" } }),
  });
  const r = await loadHomeData();
  expect(r.totals).toEqual({ podcasts: 0, speakers: 0, nominations: 0, votes: 0, profiles: 0 });
});

it("loadExploreData returns the same datasets sorted differently", async () => {
  const { loadExploreData, createBackendSupabaseClient } = freshLoadHomeModule();
  mockMetricsRpc(createBackendSupabaseClient, { podcasts: 1, speakers: 1, nominations: 0, votes: 0, profiles: 1 });
  const r = await loadExploreData();
  expect(r.newestNominations).toBeDefined();
});

it("caches the RPC result across repeated calls within the TTL", async () => {
  const { loadHomeData, createBackendSupabaseClient } = freshLoadHomeModule();
  const rpc = jest.fn().mockResolvedValue({
    data: [{ podcasts: 1, speakers: 2, nominations: 3, votes: 4, profiles: 5 }],
    error: null,
  });
  (createBackendSupabaseClient as jest.Mock).mockReturnValue({ rpc });
  await loadHomeData();
  await loadHomeData();
  expect(rpc).toHaveBeenCalledTimes(1);
});
