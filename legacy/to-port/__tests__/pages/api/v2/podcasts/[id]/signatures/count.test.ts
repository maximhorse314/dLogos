import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/podcasts/[id]/signatures/count";

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
}));
jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(() => Promise.resolve({ success: true })),
}));
jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (message: string) => ({ success: false, error: message, data: null }),
}));

import { createBackendSupabaseClient } from "@/services/backendAuthService";

/**
 * Performance regression guard.
 *
 * `nomination_signatures.x_handle` is CHECK-constrained to `@lowercase` (see
 * migration 20260429000000_normalize_x_handle_at_prefix.sql). Using `.ilike()`
 * on this column forces the planner to filter rows post-index-scan instead of
 * using `idx_nomination_signatures_podcast_x_handle` cleanly — EXPLAIN ANALYZE
 * on prod shows ~14x execution time and ~8x buffers vs `.eq()`. New code must
 * use `.eq()` for x_handle equality.
 */
describe("GET /api/v2/podcasts/[id]/signatures/count — query shape", () => {
  const PODCAST_ID = "00000000-0000-4000-8000-000000000001";

  let eqMock: jest.Mock;
  let ilikeMock: jest.Mock;
  let selectMock: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();

    // Build a chainable mock where every step returns `this` so the call site
    // can chain .eq / .ilike freely. The terminal `await` resolves to the count.
    const chain: any = {};
    chain.then = (resolve: (v: { count: number; error: null }) => unknown) =>
      resolve({ count: 42, error: null });
    chain.eq = jest.fn(() => chain);
    chain.ilike = jest.fn(() => chain);
    chain.select = jest.fn(() => chain);

    eqMock = chain.eq;
    ilikeMock = chain.ilike;
    selectMock = chain.select;

    (createBackendSupabaseClient as jest.Mock).mockReturnValue({
      from: jest.fn(() => chain),
    });
  });

  it("uses .eq() (not .ilike()) for x_handle equality", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { id: PODCAST_ID, x_handle: "saylor" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);

    // Must call .eq for x_handle, must NOT call .ilike for it.
    const eqCalls = eqMock.mock.calls.map((c) => c[0]);
    const ilikeCalls = ilikeMock.mock.calls.map((c) => c[0]);

    expect(eqCalls).toContain("x_handle");
    expect(ilikeCalls).not.toContain("x_handle");
  });

  it("passes the @-prefixed lowercase handle to .eq()", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { id: PODCAST_ID, x_handle: "Saylor" },
    });

    await handler(req, res);

    // formatTwitterHandle should normalize "Saylor" → "@saylor" before reaching
    // the supabase call.
    const xHandleEqCall = eqMock.mock.calls.find((c) => c[0] === "x_handle");
    expect(xHandleEqCall).toBeDefined();
    expect(xHandleEqCall![1]).toBe("@saylor");
  });
});
