/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/kols/route";
import { TRENDING_PERIOD_DAYS } from "@/constants/trending";

// The hidden pairs (podcast_nomination_metadata.page_config.hidden) and each pair's signatures.
let mockHidden: unknown[] = [];
jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
  createBackendServiceRoleClient: () => ({
    from: () => ({ select: () => ({ contains: async () => ({ data: mockHidden, error: null }) }) }),
  }),
}));
jest.mock("@/lib/load-speakers", () => ({
  loadHottestNominationsForSpeakersPage: async ({ days }: { days: number }) => [{ votes_count: days > 365 ? 4 : 1 }],
}));

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(async () => ({ success: true })),
}));

import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const mockCreateBackendSupabaseClient = createBackendSupabaseClient as jest.Mock;

/**
 * Contract test — GET /api/v2/kols and the window behind its "trending" sort.
 *
 * get_user_list's `votes_count_period` silently returns the ALL-TIME total when
 * no `period_days` is passed, and every caller of this endpoint used to omit
 * it, so the vote picker's Trending pill ranked speakers by lifetime votes
 * under a recency label. The failure mode is invisible: the endpoint answers
 * 200 with a plausible, well-ordered list that simply is not trending.
 *
 * These assertions are about what reaches the RPC, because that is the only
 * place the difference is observable.
 */
describe("GET /api/v2/kols — trending window", () => {
  let rpc: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    rpc = jest.fn(async () => ({ data: [], error: null }));
    mockCreateBackendSupabaseClient.mockReturnValue({ rpc });
  });

  async function call(query: Record<string, string>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query,
    });
    await handler(req, res);
    return { res, args: rpc.mock.calls[0]?.[1] as Record<string, unknown> | undefined };
  }

  it("defaults the window for the period sort, so trending can never mean all-time", async () => {
    const { res, args } = await call({ sort_by: "votes_count_period", limit: "12", page: "1" });

    expect(res._getStatusCode()).toBe(200);
    expect(rpc).toHaveBeenCalledWith("get_user_list", expect.objectContaining({
      sort_by: "votes_count_period",
      period_days: TRENDING_PERIOD_DAYS,
    }));
    expect(args?.period_days).toBe(TRENDING_PERIOD_DAYS);
  });

  it("honours an explicit window, so a caller can ask a narrower question", async () => {
    const { args } = await call({ sort_by: "votes_count_period", period_days: "7" });
    expect(args?.period_days).toBe(7);
  });

  /*
   * The absolute sorts must send NO window at all, not a defaulted one.
   * `votes_count` means lifetime votes; handing the RPC a window there would
   * quietly turn every other surface that reads this endpoint into a
   * 30-day ranking. Asserting absence (not just "not 30") is what makes a
   * blanket default fail this test.
   */
  it.each(["votes_count", "popularity"])(
    "sends no window for the absolute sort %s",
    async (sortBy) => {
      const { args } = await call({ sort_by: sortBy });
      expect(args).not.toHaveProperty("period_days");
    }
  );

  it("sends no window when no sort is given, since the default sort is all-time", async () => {
    const { args } = await call({});
    expect(args?.sort_by).toBe("votes_count");
    expect(args).not.toHaveProperty("period_days");
  });

  it("rejects a nonsense window rather than passing it to the RPC", async () => {
    const { res } = await call({ sort_by: "votes_count_period", period_days: "0" });
    expect(res._getStatusCode()).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
});

/*
 * get_user_list does not return profiles.categories, and the nominate flow's
 * speaker category filter needs it — so the route enriches its rows with a
 * second lookup (one indexed read over the page's ids). The contract
 * worth pinning is that the enrichment is BEST-EFFORT: it can never cost the
 * list itself, only the categories.
 */
describe("GET /api/v2/kols — categories enrichment", () => {
  let rpc: jest.Mock;
  let from: jest.Mock;
  let inFn: jest.Mock;

  function mockClient(
    kolRows: unknown[],
    catResult: { data: unknown; error: unknown }
  ) {
    jest.clearAllMocks();
    rpc = jest.fn(async () => ({ data: kolRows, error: null }));
    inFn = jest.fn(async () => catResult);
    const select = jest.fn(() => ({ in: inFn }));
    from = jest.fn(() => ({ select }));
    mockCreateBackendSupabaseClient.mockReturnValue({ rpc, from });
  }

  async function call() {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: {},
    });
    await handler(req, res);
    return JSON.parse(res._getData());
  }

  it("attaches each profile's real categories to its row", async () => {
    mockClient(
      [
        { id: "u1", slug: "saylor" },
        { id: "u2", slug: "naval" },
      ],
      { data: [{ id: "u1", categories: ["ai", "crypto-finance"] }], error: null }
    );
    const body = await call();
    expect(from).toHaveBeenCalledWith("profiles");
    expect(inFn).toHaveBeenCalledWith("id", ["u1", "u2"]);
    expect(body.data.kols[0].categories).toEqual(["ai", "crypto-finance"]);
    // A profile the lookup did not return carries null, not a fabricated [].
    expect(body.data.kols[1].categories).toBeNull();
  });

  it("still answers the list when the categories lookup fails", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    mockClient([{ id: "u1", slug: "saylor" }], {
      data: null,
      error: { message: "boom" },
    });
    const body = await call();
    expect(body.success).toBe(true);
    expect(body.data.kols).toHaveLength(1);
    // No categories claimed for anyone: absent, not empty.
    expect(body.data.kols[0].categories).toBeUndefined();
    expect(errorSpy).toHaveBeenCalledWith("KOLs categories lookup failed:", { message: "boom" });
    errorSpy.mockRestore();
  });

  it("skips the lookup entirely for an empty page", async () => {
    mockClient([], { data: [], error: null });
    const body = await call();
    expect(body.data.kols).toEqual([]);
    expect(from).not.toHaveBeenCalled();
  });
});

describe("GET /api/v2/kols — hidden nominations", () => {
  afterEach(() => {
    mockHidden = [];
  });

  it("takes a hidden pair's signatures off its person and drops a person it empties", async () => {
    mockHidden = [
      { podcast_id: "s1", nominee_profile_id: "u1", podcast: { slug: "bankless" }, nominee: { slug: "vitalik", x_handle: "@vitalikbuterin" } },
      { podcast_id: "s1", nominee_profile_id: "u2", podcast: { slug: "bankless" }, nominee: { slug: "naval", x_handle: "@naval" } },
    ];
    const rows = [
      { id: "u1", slug: "vitalik", votes_count: 4, votes_count_period: 1, podcasts_count: 1 },
      { id: "u2", slug: "naval", votes_count: 6, votes_count_period: 2, podcasts_count: 2 },
      { id: "u3", slug: "saylor", votes_count: 3, votes_count_period: 3, podcasts_count: 1 },
    ];
    const rpc = jest.fn(async () => ({ data: rows, error: null }));
    const from = jest.fn(() => ({ select: () => ({ in: async () => ({ data: [], error: null }) }) }));
    mockCreateBackendSupabaseClient.mockReturnValue({ rpc, from });
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET", query: { sort_by: "votes_count_period" } });
    await handler(req, res);
    const body = JSON.parse(res._getData());
    expect(body.data.kols.map((k: Record<string, unknown>) => [k.id, k.votes_count, k.votes_count_period, k.podcasts_count])).toEqual([
      ["u3", 3, 3, 1],
      ["u2", 2, 1, 1],
    ]);
  });
});
