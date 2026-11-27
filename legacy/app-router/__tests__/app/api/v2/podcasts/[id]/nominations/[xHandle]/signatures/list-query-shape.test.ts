/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/route";

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
  createBackendServiceRoleClient: jest.fn(),
  getBackendSupabaseUser: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(() => Promise.resolve({ success: true })),
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));
jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (message: string) => ({ success: false, error: message, data: null }),
}));
jest.mock("@/services/nomineeProfileService", () => ({
  resolveNomineeIdentifier: jest.fn().mockResolvedValue({
    id: "profile-uuid-1",
    slug: "saylor",
    x_handle: "@saylor",
    first_name: "Michael",
    last_name: "Saylor",
    image_url: null,
    profile_type: "reserved",
    node_type: "kol",
    x_follower_count: null,
  }),
  createNominationSignature: jest.fn(),
}));

import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

/**
 * Performance regression guard — updated for the profile-keyed redesign.
 *
 * The GET handler now:
 * 1. Resolves the nominee by x_handle via getProfileByXHandle (profile lookup)
 * 2. Queries nomination_signatures using .eq("nominee_profile_id", ...) — NOT x_handle
 *
 * This guarantees: (a) no .ilike() on x_handle hits the DB, (b) the FK index on
 * nominee_profile_id is used instead of the old x_handle index, (c) X-less nominees
 * (null x_handle) are reachable.
 */
describe("GET /signatures (list) — query shape", () => {
  const PODCAST_ID = "00000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "profile-uuid-1";

  let eqMock: jest.Mock;
  let ilikeMock: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();

    // The handler builds a query, optionally chains filters, then awaits
    // `.range(offset, end)` which resolves to `{ data, error, count }`.
    const chain: any = {};
    chain.select = jest.fn(() => chain);
    chain.eq = jest.fn(() => chain);
    chain.ilike = jest.fn(() => chain);
    chain.not = jest.fn(() => chain);
    chain.order = jest.fn(() => chain);
    chain.range = jest.fn(() =>
      Promise.resolve({ data: [], error: null, count: 0 })
    );
    chain.in = jest.fn(() => chain);

    eqMock = chain.eq;
    ilikeMock = chain.ilike;

    // GET now uses the request-scoped client (RLS enforcement); service-role
    // client is only used internally by resolveNomineeIdentifier (mocked above).
    (createBackendSupabaseClient as jest.Mock).mockReturnValue({
      from: jest.fn(() => chain),
    });
  });

  it("filters by nominee_profile_id with .eq() (not x_handle / not .ilike())", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { id: PODCAST_ID, xHandle: "saylor", page: "1", limit: "20" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);

    const eqCalls = eqMock.mock.calls.map((c) => c[0]);
    const ilikeCalls = ilikeMock.mock.calls.map((c) => c[0]);

    // Must use nominee_profile_id, not x_handle, for the main filter
    expect(eqCalls).toContain("nominee_profile_id");
    expect(eqCalls).not.toContain("x_handle");
    expect(ilikeCalls).not.toContain("x_handle");
  });

  it("passes the resolved profile id to .eq('nominee_profile_id', ...)", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { id: PODCAST_ID, xHandle: "Saylor", page: "1", limit: "20" },
    });

    await handler(req, res);

    const profileIdEqCall = eqMock.mock.calls.find(
      (c) => c[0] === "nominee_profile_id"
    );
    expect(profileIdEqCall).toBeDefined();
    expect(profileIdEqCall![1]).toBe(PROFILE_ID);
  });

  it("resolves the nominee via resolveNomineeIdentifier with the RAW route param (C1: no @-prefix added)", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { id: PODCAST_ID, xHandle: "Saylor", page: "1", limit: "20" },
    });

    await handler(req, res);

    // C1: The handler must pass the RAW route param to resolveNomineeIdentifier.
    // Adding '@' before a slug would break the slug lookup path. The resolver's
    // internal getProfileByXHandle applies formatTwitterHandle itself for handles.
    expect(resolveNomineeIdentifier).toHaveBeenCalledWith("Saylor");
  });

  it("resolves a slug param without @-prefix (C1: slug URL does not 404)", async () => {
    // Simulate a slug-based URL segment (no '@', contains '-')
    const slugParam = "michael-saylor-abc123";
    (resolveNomineeIdentifier as jest.Mock).mockResolvedValueOnce({
      id: PROFILE_ID,
      slug: slugParam,
      x_handle: "@saylor",
      first_name: "Michael",
      last_name: "Saylor",
      image_url: null,
      profile_type: "reserved",
      node_type: "kol",
      x_follower_count: null,
    });

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { id: PODCAST_ID, xHandle: slugParam, page: "1", limit: "20" },
    });

    await handler(req, res);

    // Resolver must receive the raw slug, not '@michael-saylor-abc123'
    expect(resolveNomineeIdentifier).toHaveBeenCalledWith(slugParam);
    expect(res._getStatusCode()).toBe(200);
  });

  it("returns 404 when nominee profile does not exist", async () => {
    (resolveNomineeIdentifier as jest.Mock).mockResolvedValueOnce(null);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { id: PODCAST_ID, xHandle: "unknown_handle", page: "1", limit: "20" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(404);
  });
});
