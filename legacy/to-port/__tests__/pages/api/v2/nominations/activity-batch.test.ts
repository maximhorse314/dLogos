import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
  createBackendServiceRoleClient: jest.fn(),
  getBackendSupabaseUser: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(async () => ({ success: true })),
  withApiSecurity: jest.fn(async () => ({ success: true })),
}));

const mockBatch = jest.fn();
jest.mock("@/lib/nomination/nominationActivity", () => {
  const actual = jest.requireActual("@/lib/nomination/nominationActivity");
  return { ...actual, loadNominationActivityBatch: (...args: unknown[]) => mockBatch(...args) };
});

import handler from "@/legacy/to-port/api/v2/nominations/activity-batch";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

const mockClient = createBackendSupabaseClient as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route: anything under pages/
 * with a page extension becomes a ROUTE, and a test file there ships as one —
 * it broke develop's Vercel build once already (g148).
 *
 * Contract test for the fan dashboard's card-ticker read. The SSR surfaces call
 * the loader directly; this route exists because that page is client-fetched,
 * and it is BATCHED because a fan backing 50 nominations would otherwise make
 * 50 requests to paint one board.
 */
const POD = "10000000-0000-4000-8000-000000000001";
const PROFILE = "20000000-0000-4000-8000-000000000002";

function call(body: unknown, method = "POST") {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: method as any,
    body: body as any,
  });
  return handler(req, res).then(() => res);
}

beforeEach(() => {
  mockBatch.mockReset();
  mockClient.mockReset();
  mockClient.mockReturnValue({});
  mockBatch.mockResolvedValue(new Map());
});

describe("POST /api/v2/nominations/activity-batch", () => {
  it("answers the standard envelope, one entry per requested pairing", async () => {
    mockBatch.mockResolvedValue(
      new Map([
        [`${POD}:${PROFILE}`, [{ id: "s1", kind: "vote", actorName: "Ada", createdAt: "2026-08-14T00:00:00.000Z" }]],
      ]),
    );

    const res = await call({
      nominations: [
        { podcast_id: POD, nominee_profile_id: PROFILE },
        { podcast_id: POD, x_handle: "grace" },
      ],
    });

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.message).toBeTruthy();
    expect(Object.keys(body.data.activity).sort()).toEqual([`${POD}:${PROFILE}`, `${POD}:grace`]);
    // A pairing nothing came back for is an EMPTY list, not a missing key: the
    // client must be able to tell "quiet" from "never answered".
    expect(body.data.activity[`${POD}:grace`]).toEqual([]);
    expect(typeof body.data.asOf).toBe("string");
  });

  it("carries ONE asOf for the whole board, so two cards cannot date the same age differently", async () => {
    const res = await call({ nominations: [{ podcast_id: POD, x_handle: "ada" }] });
    const body = JSON.parse(res._getData());
    expect(Number.isNaN(Date.parse(body.data.asOf))).toBe(false);
  });

  it("rejects a pairing with no identity rather than reading a whole show's feed", async () => {
    const res = await call({ nominations: [{ podcast_id: POD }] });
    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).success).toBe(false);
    expect(mockBatch).not.toHaveBeenCalled();
  });

  it("caps the batch, the same cap batch-vote-status carries", async () => {
    const res = await call({
      nominations: Array.from({ length: 51 }, () => ({ podcast_id: POD, x_handle: "ada" })),
    });
    expect(res._getStatusCode()).toBe(400);
    expect(mockBatch).not.toHaveBeenCalled();
  });

  it("refuses a non-POST", async () => {
    const res = await call({}, "GET");
    expect(res._getStatusCode()).toBe(405);
  });

  it("reports a failure as a failure, with a user-facing message and no leaked internals", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    mockBatch.mockRejectedValue(new Error("relation \"nomination_signatures\" does not exist"));
    const res = await call({ nominations: [{ podcast_id: POD, x_handle: "ada" }] });
    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(false);
    expect(body.message).toBeTruthy();
    expect(body.error).not.toContain("nomination_signatures");
    expect(errorSpy).toHaveBeenCalledWith("[nominations/activity-batch] failed:", expect.any(Error));
    errorSpy.mockRestore();
  });
});
