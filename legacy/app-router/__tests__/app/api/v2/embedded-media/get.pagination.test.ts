/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/embedded-media/route";

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(() => Promise.resolve({ success: true })),
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/authServer", () => ({
  getDeepAuthUserIds: jest.fn(() => Promise.resolve({ supabaseUserId: null })),
}));

const ROWS = [
  { id: "m1", asset_type: "media", order: 0, created_at: "2026-01-01" },
  { id: "l1", asset_type: "link", order: 1, created_at: "2026-01-02" },
  { id: "m2", asset_type: "media", order: 2, created_at: "2026-01-03" },
];

let lastEqCalls: [string, unknown][];
let lastInCalls: [string, unknown][];
let rangeArgs: [number, number] | null;

function buildChain(rows: typeof ROWS) {
  lastEqCalls = [];
  lastInCalls = [];
  rangeArgs = null;
  const chain: any = {};
  chain.select = jest.fn(() => chain);
  chain.eq = jest.fn((...args: [string, unknown]) => {
    lastEqCalls.push(args);
    return chain;
  });
  chain.in = jest.fn((...args: [string, unknown]) => {
    lastInCalls.push(args);
    return chain;
  });
  chain.order = jest.fn(() => chain);
  chain.range = jest.fn((from: number, to: number) => {
    rangeArgs = [from, to];
    // Simulate DB-side slicing for the assertions below.
    const sliced = rows.slice(from, to + 1);
    return Promise.resolve({ data: sliced, error: null, count: rows.length });
  });
  return chain;
}

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
  createBackendServiceRoleClient: jest.fn(),
  getBackendSupabaseUser: jest.fn().mockResolvedValue(null),
}));

import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

describe("GET /api/v2/embedded-media — pagination + asset_type merge", () => {
  const PODCAST_ID = "00000000-0000-4000-8000-000000000001";
  let chain: ReturnType<typeof buildChain>;

  beforeEach(() => {
    jest.clearAllMocks();
    chain = buildChain(ROWS);
    (createBackendSupabaseClient as jest.Mock).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === "podcasts") {
          return {
            select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { id: PODCAST_ID }, error: null }) }) }),
          };
        }
        return chain;
      }),
    });
  });

  it("defaults to asset_type='media' only (unchanged single-type behavior)", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { podcast_id: PODCAST_ID },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const eqCalls = lastEqCalls.map((c) => c[0]);
    expect(eqCalls).toContain("asset_type");
    expect(lastEqCalls.find((c) => c[0] === "asset_type")?.[1]).toBe("media");
    expect(lastInCalls.length).toBe(0);
  });

  it("merges both asset types with .in() when asset_type=media,link", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { podcast_id: PODCAST_ID, asset_type: "media,link" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(lastInCalls.find((c) => c[0] === "asset_type")?.[1]).toEqual(["media", "link"]);
    const body = res._getJSONData();
    expect(body.data.map((r: any) => r.asset_type).sort()).toEqual(["link", "media", "media"].sort());
  });

  it("slices via page/limit and returns a correct pagination object", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { podcast_id: PODCAST_ID, asset_type: "media,link", page: "2", limit: "2" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(rangeArgs).toEqual([2, 3]);
    const body = res._getJSONData();
    expect(body.pagination).toEqual({
      page: 2,
      limit: 2,
      total_count: 3,
      total_pages: 2,
    });
    // data stays a flat array (back-compat), pagination is a sibling field
    expect(Array.isArray(body.data)).toBe(true);
  });

  it("rejects an invalid asset_type value", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { podcast_id: PODCAST_ID, asset_type: "media,bogus" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
  });
});
