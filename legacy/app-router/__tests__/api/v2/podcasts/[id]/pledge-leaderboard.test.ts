/** @jest-environment node */
import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/legacy/app-router/api/v2/podcasts/[id]/pledge-leaderboard/route";

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (error: string, message?: string) => ({ success: false, error, message }),
}));

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
}));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

/**
 * S4's read. The properties worth pinning at the route layer are the ones the RPC cannot
 * enforce on its own behalf: that a nominee-less request is REFUSED rather than answered
 * show-wide (S9's shape), that an unresolvable identifier is an EMPTY board rather than a
 * refusal, and that `avatar_url` reaches the client RAW so it can be resolved through
 * getAvatarImageUrl before the proxy (g66/g67).
 */
describe("GET /api/v2/podcasts/[id]/pledge-leaderboard", () => {
  const rpc = jest.fn();
  const maybeSingle = jest.fn();
  const eq = jest.fn(() => ({ maybeSingle }));
  const select = jest.fn(() => ({ eq }));
  const from = jest.fn(() => ({ select }));

  const ROW = {
    rank: 1,
    backer_id: "backer-1",
    display_name: "Ada Lovelace",
    avatar_url: "ada.png",
    total_amount_cents: "5000",
    first_pledged_at: "2026-01-02T00:00:00.000Z",
    is_founder: true,
    named_backer_total: "1",
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({ from, rpc });
    rpc.mockResolvedValue({ data: [ROW], error: null });
    maybeSingle.mockResolvedValue({ data: null, error: null });
  });

  function request(query: Record<string, string> = {}) {
    return createMocks<NextApiRequest, NextApiResponse>({
      method: "GET" as RequestMethod,
      query: { id: "podcast-1", ...query },
    });
  }

  it("refuses when the request identifies no nominee", async () => {
    const { req, res } = request();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    const body = JSON.parse(res._getData());
    expect(body.error).toBe("nominee_required");
    expect(body.message).toContain("which nomination this board is for");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("takes the profile id directly, which is the only identity an X-less nominee has", async () => {
    const { req, res } = request({ nominee_profile_id: "nominee-1" });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      "get_nomination_pledge_leaderboard",
      expect.objectContaining({ p_podcast_id: "podcast-1", p_nominee_profile_id: "nominee-1" })
    );
    // The handle arm is never used when the id is supplied, so a stale handle cannot
    // silently re-scope the board.
    expect(from).not.toHaveBeenCalled();
  });

  it("resolves a slug, then a handle, before reading the board", async () => {
    maybeSingle.mockResolvedValueOnce({ data: null, error: null }); // slug miss
    maybeSingle.mockResolvedValueOnce({ data: { id: "nominee-9" }, error: null }); // handle hit
    const { req, res } = request({ x_handle: "lexfridman" });

    await handler(req, res);

    expect(rpc).toHaveBeenCalledWith(
      "get_nomination_pledge_leaderboard",
      expect.objectContaining({ p_nominee_profile_id: "nominee-9" })
    );
  });

  /**
   * An identifier we cannot resolve is "no backers yet", not an error and never the
   * show-wide board. The page renders this for a guest whose slug may be stale, and the
   * honest answer about a nominee we cannot find is an empty board.
   */
  it("answers with an empty board for an unresolvable identifier", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    const { req, res } = request({ x_handle: "whoisthis" });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data).toEqual({ entries: [], named_backer_count: 0 });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("passes the row through with numbers coerced and the avatar left RAW", async () => {
    const { req, res } = request({ nominee_profile_id: "nominee-1" });

    await handler(req, res);

    const data = JSON.parse(res._getData()).data;
    expect(data.entries).toEqual([
      {
        rank: 1,
        backer_id: "backer-1",
        display_name: "Ada Lovelace",
        // RAW. A bare filename proxied directly renders podcast artwork on a person's face,
        // so the resolution belongs to the client (getAvatarImageUrl, then the proxy).
        avatar_url: "ada.png",
        total_amount_cents: 5000,
        first_pledged_at: "2026-01-02T00:00:00.000Z",
        is_founder: true,
      },
    ]);
    expect(data.named_backer_count).toBe(1);
  });

  /**
   * C1. `named_backer_count` USED TO BE `entries.length`, computed after the RPC's LIMIT, and
   * the surface subtracts it from `unique_backers` to state how many backers chose privacy.
   * So a truncated board described people who chose to BE NAMED as having chosen the opposite.
   *
   * The fixture makes the truncation VISIBLE -- 8 named backers, 5 returned, 2 anonymous -- and
   * the assertion computes the sentence's own inputs rather than trusting the field, because
   * the field being right is only useful if the sentence it feeds comes out right.
   */
  describe("the not-shown count survives truncation", () => {
    const LIMIT = 5;
    const NAMED_TOTAL = 8;
    const UNIQUE_BACKERS = 10; // 8 named + 2 who chose privacy

    function truncatedBoard() {
      return Array.from({ length: LIMIT }, (_, i) => ({
        ...ROW,
        rank: i + 1,
        backer_id: `backer-${i + 1}`,
        display_name: `Backer ${i + 1}`,
        is_founder: i === 0,
        // Every row carries the WHOLE board's size, from the RPC's window count.
        named_backer_total: String(NAMED_TOTAL),
      }));
    }

    it("reports the whole board's size, not the number of rows returned", async () => {
      rpc.mockResolvedValue({ data: truncatedBoard(), error: null });
      const { req, res } = request({ nominee_profile_id: "n1", limit: String(LIMIT) });

      await handler(req, res);

      const data = JSON.parse(res._getData()).data;
      expect(data.entries).toHaveLength(LIMIT);
      expect(data.named_backer_count).toBe(NAMED_TOTAL);
      expect(data.named_backer_count).not.toBe(data.entries.length);
    });

    it("makes the not-shown sentence name only the backers who chose privacy", async () => {
      rpc.mockResolvedValue({ data: truncatedBoard(), error: null });
      const { req, res } = request({ nominee_profile_id: "n1", limit: String(LIMIT) });

      await handler(req, res);

      const data = JSON.parse(res._getData()).data;
      // The exact arithmetic useNominationPledgeData does.
      const unnamed = Math.max(0, UNIQUE_BACKERS - data.named_backer_count);
      expect(unnamed).toBe(2);
      // What the bug produced, spelled out so a regression cannot pass quietly.
      const unnamedFromRowCount = Math.max(0, UNIQUE_BACKERS - data.entries.length);
      expect(unnamedFromRowCount).toBe(5);
      expect(unnamed).not.toBe(unnamedFromRowCount);
    });

    it("never claims more hidden backers than exist when the board is complete", async () => {
      // Complete board: every backer is named, so nobody chose privacy.
      rpc.mockResolvedValue({
        data: [{ ...ROW, named_backer_total: "3" }, { ...ROW, rank: 2, named_backer_total: "3" }, { ...ROW, rank: 3, named_backer_total: "3" }],
        error: null,
      });
      const { req, res } = request({ nominee_profile_id: "n1", limit: "50" });

      await handler(req, res);

      const data = JSON.parse(res._getData()).data;
      expect(Math.max(0, 3 - data.named_backer_count)).toBe(0);
    });

    it("falls back to the row count only when the RPC sends no rows", async () => {
      rpc.mockResolvedValue({ data: [], error: null });
      const { req, res } = request({ nominee_profile_id: "n1" });

      await handler(req, res);

      const data = JSON.parse(res._getData()).data;
      expect(data.entries).toEqual([]);
      expect(data.named_backer_count).toBe(0);
    });
  });

  it("clamps the limit and defaults it", async () => {
    const { req, res } = request({ nominee_profile_id: "n1", limit: "500" });
    await handler(req, res);
    expect(rpc).toHaveBeenCalledWith(
      "get_nomination_pledge_leaderboard",
      expect.objectContaining({ p_limit: 50 })
    );

    jest.clearAllMocks();
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({ from, rpc });
    rpc.mockResolvedValue({ data: [], error: null });
    const second = request({ nominee_profile_id: "n1" });
    await handler(second.req, second.res);
    expect(rpc).toHaveBeenCalledWith(
      "get_nomination_pledge_leaderboard",
      expect.objectContaining({ p_limit: 10 })
    );
  });

  it("answers 500 with a sanitized code when the read fails", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: "relation does not exist" } });
    const { req, res } = request({ nominee_profile_id: "nominee-1" });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body.error).toBe("pledge_leaderboard_failed");
    // Driver text never crosses the wire.
    expect(JSON.stringify(body)).not.toContain("relation does not exist");
    expect(errorSpy).toHaveBeenCalledWith("Error fetching nomination pledge leaderboard:", {
      message: "relation does not exist",
    });
    errorSpy.mockRestore();
  });
});
