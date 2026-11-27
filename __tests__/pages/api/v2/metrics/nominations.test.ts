import handler from "@/legacy/to-port/api/v2/metrics/nominations";
import { queryPostHog } from "@/legacy/to-port/api/v2/metrics";
import { createMocks } from "node-mocks-http";

jest.mock("@/utils/apiSecurity", () => ({ withPublicReadApi: jest.fn().mockResolvedValue({ success: true }) }));
jest.mock("@/legacy/to-port/api/v2/metrics", () => ({ queryPostHog: jest.fn() }));

const rpc = jest.fn().mockResolvedValue({
  data: [{
    podcast_id: "p1", podcast_name: "The Show", podcast_slug: "the-show",
    nominee_profile_id: "prof1", nominee_slug: "richard-heart", x_handle: "@richardheart",
    nominee_name: "Richard Heart", nominee_image_url: null,
    votes_total: 50, votes_window: 12, votes_prev_window: 6, pct_change: 100,
    first_vote_at: "2026-06-01T00:00:00Z", last_vote_at: "2026-08-07T00:00:00Z", shared_count: 3,
    sparkline: [{ date: "2026-06-15", value: 2 }],
  }],
  error: null,
});
jest.mock("@/services/backendAuthService", () => ({ createBackendSupabaseClient: () => ({ rpc }) }));

const mockedQueryPostHog = queryPostHog as jest.Mock;

beforeEach(() => {
  // No shares by default — each test that cares about shares sets its own return value.
  mockedQueryPostHog.mockResolvedValue({ results: [] });
});

it("returns camelCased items for a valid mode, merges PostHog shares, and builds the nomination URL", async () => {
  mockedQueryPostHog.mockResolvedValue({ results: [["p1", "richard-heart", 4]] });
  const { req, res } = createMocks({ method: "GET", query: { mode: "velocity", days: "7", limit: "10" } });
  await handler(req as any, res as any);
  expect(res._getStatusCode()).toBe(200);
  expect(rpc).toHaveBeenCalledWith("get_nominations_momentum", {
    p_mode: "velocity", p_window_days: 7, p_limit: 11, p_podcast_id: null, p_nominee_profile_id: null,
    p_search: null, p_offset: 0,
  });
  const json = JSON.parse(res._getData());
  expect(json.data.hasMore).toBe(false);
  expect(json.data.items[0]).toMatchObject({
    podcastId: "p1", podcastSlug: "the-show", nomineeProfileId: "prof1",
    nomineeSlug: "richard-heart", xHandle: "@richardheart", nomineeName: "Richard Heart",
    votesTotal: 50, votesWindow: 12, votesPrevWindow: 6, pctChange: 100,
    lastVoteAt: "2026-08-07T00:00:00Z",
    // Merged from PostHog, keyed by nominee_slug — NOT the DB shared_count (3).
    sharesWindow: 4, ratio: 0.3333,
    nominationUrl: "/podcasts/the-show/guests/richard-heart",
  });
});

it("falls back to x_handle when a PostHog row has no nominee_slug", async () => {
  mockedQueryPostHog.mockResolvedValue({ results: [["p1", "@RichardHeart", 2]] });
  const { req, res } = createMocks({ method: "GET", query: { mode: "velocity" } });
  await handler(req as any, res as any);
  const json = JSON.parse(res._getData());
  expect(json.data.items[0].sharesWindow).toBe(2);
});

it("rejects an invalid mode", async () => {
  const { req, res } = createMocks({ method: "GET", query: { mode: "nope" } });
  await handler(req as any, res as any);
  expect(res._getStatusCode()).toBe(400);
});

it("defaults mode/days/limit/page when omitted", async () => {
  rpc.mockClear();
  const { req, res } = createMocks({ method: "GET", query: {} });
  await handler(req as any, res as any);
  expect(res._getStatusCode()).toBe(200);
  expect(rpc).toHaveBeenCalledWith("get_nominations_momentum", {
    p_mode: "velocity", p_window_days: 7, p_limit: 11, p_podcast_id: null, p_nominee_profile_id: null,
    p_search: null, p_offset: 0,
  });
  const json = JSON.parse(res._getData());
  expect(json.data.page).toBe(1);
});

it("passes days=all through as a null window", async () => {
  rpc.mockClear();
  const { req, res } = createMocks({ method: "GET", query: { days: "all" } });
  await handler(req as any, res as any);
  expect(res._getStatusCode()).toBe(200);
  expect(rpc).toHaveBeenCalledWith("get_nominations_momentum", expect.objectContaining({ p_window_days: null }));
  const json = JSON.parse(res._getData());
  expect(json.data.days).toBeNull();
});

it("passes through a search string", async () => {
  rpc.mockClear();
  const { req, res } = createMocks({ method: "GET", query: { q: "  Richard Heart  " } });
  await handler(req as any, res as any);
  expect(rpc).toHaveBeenCalledWith("get_nominations_momentum", expect.objectContaining({ p_search: "Richard Heart" }));
});

it("treats a blank search string as no search", async () => {
  rpc.mockClear();
  const { req, res } = createMocks({ method: "GET", query: { q: "   " } });
  await handler(req as any, res as any);
  expect(rpc).toHaveBeenCalledWith("get_nominations_momentum", expect.objectContaining({ p_search: null }));
});

it("computes offset from page for DB-native modes and reports hasMore", async () => {
  rpc.mockClear();
  rpc.mockResolvedValueOnce({
    // limit=2 -> rpcLimit=3; returning 3 rows means there's a 4th page's worth beyond this slice.
    data: [1, 2, 3].map((n) => ({
      podcast_id: "p1", podcast_name: "Show", podcast_slug: "show", nominee_profile_id: `n${n}`,
      nominee_slug: `nominee-${n}`, x_handle: null, nominee_name: `Nominee ${n}`, nominee_image_url: null,
      votes_total: 10, votes_window: 5, votes_prev_window: 2, pct_change: 0,
      first_vote_at: "2026-08-01", last_vote_at: "2026-08-01", shared_count: 0, sparkline: [],
    })),
    error: null,
  });

  const { req, res } = createMocks({ method: "GET", query: { mode: "recent", limit: "2", page: "2" } });
  await handler(req as any, res as any);

  expect(rpc).toHaveBeenCalledWith("get_nominations_momentum", expect.objectContaining({ p_limit: 3, p_offset: 2 }));
  const json = JSON.parse(res._getData());
  expect(json.data.items).toHaveLength(2);
  expect(json.data.hasMore).toBe(true);
});

it("passes through valid podcast_id/nominee_profile_id filters", async () => {
  rpc.mockClear();
  const podcastId = "11111111-1111-1111-1111-111111111111";
  const nomineeProfileId = "22222222-2222-2222-2222-222222222222";
  const { req, res } = createMocks({
    method: "GET",
    query: { mode: "recent", podcast_id: podcastId, nominee_profile_id: nomineeProfileId },
  });
  await handler(req as any, res as any);
  expect(res._getStatusCode()).toBe(200);
  expect(rpc).toHaveBeenCalledWith("get_nominations_momentum", {
    p_mode: "recent", p_window_days: 7, p_limit: 11, p_podcast_id: podcastId, p_nominee_profile_id: nomineeProfileId,
    p_search: null, p_offset: 0,
  });
});

it("ignores a malformed podcast_id filter instead of 400ing", async () => {
  rpc.mockClear();
  const { req, res } = createMocks({ method: "GET", query: { podcast_id: "not-a-uuid" } });
  await handler(req as any, res as any);
  expect(res._getStatusCode()).toBe(200);
  expect(rpc).toHaveBeenCalledWith("get_nominations_momentum", expect.objectContaining({ p_podcast_id: null }));
});

it("best_ratio mode fetches a wide candidate pool via 'recent' and re-sorts by merged ratio", async () => {
  rpc.mockClear();
  rpc.mockResolvedValueOnce({
    data: [
      { podcast_id: "p1", podcast_name: "Show A", podcast_slug: "show-a", nominee_profile_id: "n1", nominee_slug: "low-ratio", x_handle: null, nominee_name: "Low", nominee_image_url: null, votes_total: 10, votes_window: 10, votes_prev_window: 0, pct_change: 0, first_vote_at: "2026-08-01", last_vote_at: "2026-08-01", shared_count: 0, sparkline: [] },
      { podcast_id: "p1", podcast_name: "Show A", podcast_slug: "show-a", nominee_profile_id: "n2", nominee_slug: "high-ratio", x_handle: null, nominee_name: "High", nominee_image_url: null, votes_total: 10, votes_window: 10, votes_prev_window: 0, pct_change: 0, first_vote_at: "2026-08-01", last_vote_at: "2026-08-02", shared_count: 0, sparkline: [] },
    ],
    error: null,
  });
  mockedQueryPostHog.mockResolvedValue({ results: [["p1", "low-ratio", 1], ["p1", "high-ratio", 9]] });

  const { req, res } = createMocks({ method: "GET", query: { mode: "best_ratio", limit: "5" } });
  await handler(req as any, res as any);

  expect(rpc).toHaveBeenCalledWith("get_nominations_momentum", expect.objectContaining({ p_mode: "recent", p_limit: 500, p_offset: 0 }));
  const json = JSON.parse(res._getData());
  expect(json.data.hasMore).toBe(false);
  expect(json.data.items.map((i: any) => i.nomineeSlug)).toEqual(["high-ratio", "low-ratio"]);
});

it("paginates a post-merge sort (best_ratio) using offset/limit over the full candidate pool", async () => {
  rpc.mockClear();
  rpc.mockResolvedValueOnce({
    data: [1, 2, 3].map((n) => ({
      podcast_id: "p1", podcast_name: "Show", podcast_slug: "show", nominee_profile_id: `n${n}`,
      nominee_slug: `nominee-${n}`, x_handle: null, nominee_name: `Nominee ${n}`, nominee_image_url: null,
      votes_total: 10, votes_window: 10, votes_prev_window: 0, pct_change: 0,
      first_vote_at: "2026-08-01", last_vote_at: "2026-08-01", shared_count: 0, sparkline: [],
    })),
    error: null,
  });
  // Descending share counts: nominee-3 (9) > nominee-2 (5) > nominee-1 (1) -> best_ratio order.
  mockedQueryPostHog.mockResolvedValue({
    results: [["p1", "nominee-1", 1], ["p1", "nominee-2", 5], ["p1", "nominee-3", 9]],
  });

  const { req, res } = createMocks({ method: "GET", query: { mode: "best_ratio", limit: "1", page: "2" } });
  await handler(req as any, res as any);

  const json = JSON.parse(res._getData());
  expect(json.data.items.map((i: any) => i.nomineeSlug)).toEqual(["nominee-2"]);
  expect(json.data.hasMore).toBe(true);
});
