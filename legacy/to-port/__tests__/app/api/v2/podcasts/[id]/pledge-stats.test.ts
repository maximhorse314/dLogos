/** @jest-environment node */
import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/podcasts/[id]/pledge-stats/route";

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
 * The RPC's guest filter is `p_nominee_profile_id, else p_x_handle, else TRUE`. Sending
 * only the handle meant an X-LESS nominee -- who has no handle to send -- fell through both
 * arms to ELSE TRUE and was reported the WHOLE SHOW's pledge total as their own.
 */
describe("GET /api/v2/podcasts/[id]/pledge-stats", () => {
  const rpc = jest.fn();
  const maybeSingle = jest.fn();
  const eq = jest.fn(() => ({ maybeSingle }));
  const select = jest.fn(() => ({ eq }));
  const from = jest.fn(() => ({ select }));

  beforeEach(() => {
    jest.clearAllMocks();
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({ from, rpc });
    rpc.mockResolvedValue({
      data: [{ total_amount_cents: 5000, pledge_count: 3, unique_backers: 2, private_backer_count: 1 }],
      error: null,
    });
    maybeSingle.mockResolvedValue({ data: null, error: null });
  });

  function request(query: Record<string, string>) {
    return createMocks<NextApiRequest, NextApiResponse>({
      method: "GET" as RequestMethod,
      query: { id: "podcast-1", ...query },
    });
  }

  it("passes the resolved profile id, not just the handle", async () => {
    maybeSingle.mockResolvedValueOnce({ data: null, error: null }); // slug miss
    maybeSingle.mockResolvedValueOnce({ data: { id: "nominee-1" }, error: null }); // handle hit
    const { req, res } = request({ x_handle: "lexfridman" });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      "get_public_podcast_pledge_stats",
      expect.objectContaining({
        p_podcast_id: "podcast-1",
        p_nominee_profile_id: "nominee-1",
        p_x_handle: "@lexfridman",
      })
    );
  });

  it("resolves an X-less nominee by slug", async () => {
    maybeSingle.mockResolvedValueOnce({ data: { id: "nominee-2" }, error: null });
    const { req, res } = request({ x_handle: "jamie-lee-curtis-1a2b3c" });

    await handler(req, res);

    expect(rpc).toHaveBeenCalledWith(
      "get_public_podcast_pledge_stats",
      expect.objectContaining({ p_nominee_profile_id: "nominee-2" })
    );
  });

  // A wrong zero is visibly empty; a wrong aggregate looks like a real number and credits
  // one guest with every backer of the show.
  it("returns ZEROES rather than the show-wide total when the identifier does not resolve", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    const { req, res } = request({ x_handle: "nobody" });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    // `toEqual`, deliberately, NOT `objectContaining`: this pin is exact so that the next key
    // added to the payload fails HERE rather than shipping unpinned. That is not hypothetical --
    // P5 added `private_backer_count` and this assertion is what caught the omission.
    expect(JSON.parse(res._getData()).data).toEqual({
      total_amount_cents: 0,
      pledge_count: 0,
      unique_backers: 0,
      private_backer_count: 0,
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  /**
   * The route writes the zero shape by hand in THREE places -- the unresolved-identifier branch,
   * the no-rows fallback, and the field list that copies the RPC row -- so a key can be added to
   * one and missed in the others. The consequence is not a visible zero: an absent key arrives as
   * `undefined`, and a surface reading it renders a blank or `NaN` where a real 0 belongs.
   *
   * So this pins the two key SETS equal rather than listing the keys a third time. It fails
   * whichever literal the next key is missing from, without naming any of them.
   */
  it("answers with the same key set whether or not the guest resolved", async () => {
    maybeSingle.mockResolvedValueOnce({ data: { id: "nominee-1" }, error: null });
    const hit = request({ x_handle: "lexfridman" });
    await handler(hit.req, hit.res);

    // The default mock leaves every lookup a miss, so this one takes the zeroes branch.
    const miss = request({ x_handle: "nobody" });
    await handler(miss.req, miss.res);

    const resolvedKeys = Object.keys(JSON.parse(hit.res._getData()).data).sort();
    const zeroKeys = Object.keys(JSON.parse(miss.res._getData()).data).sort();

    expect(resolvedKeys).toContain("private_backer_count");
    expect(zeroKeys).toEqual(resolvedKeys);
  });

  /**
   * `private_backer_count` is the figure the section's privacy sentence is COMPUTED from (C1),
   * so a route that dropped it would put the surface back on subtracting two differently
   * defined populations -- the exact defect the column was added to remove.
   */
  it("passes the private backer count through from the row", async () => {
    maybeSingle.mockResolvedValueOnce({ data: { id: "nominee-1" }, error: null });
    const { req, res } = request({ x_handle: "lexfridman" });

    await handler(req, res);

    expect(JSON.parse(res._getData()).data).toEqual({
      total_amount_cents: 5000,
      pledge_count: 3,
      unique_backers: 2,
      private_backer_count: 1,
    });
  });

  /**
   * RESTATED IN P5, not relaxed. This asserted that a request naming no guest fell through
   * to the show-wide total -- which is the second half of the S9 defect. The RPC's guest
   * filter is `p_nominee_profile_id, else p_x_handle, else TRUE`, and the only caller sent
   * no handle for an X-LESS nominee, so that guest's pledge step displayed the whole show's
   * total as their own. Nothing renders a show-wide pledge total, so the fall-through had no
   * consumer and one silent victim.
   */
  it("refuses when the request identifies no nominee, instead of answering show-wide", async () => {
    const { req, res } = request({});

    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(false);
    expect(body.error).toBe("nominee_required");
    expect(body.message).toContain("which nomination these totals are for");
    // The refusal is before the read: no chance of the ELSE TRUE arm running at all.
    expect(rpc).not.toHaveBeenCalled();
  });

  it("takes nominee_profile_id directly, which is the only identity an X-less nominee has", async () => {
    const { req, res } = request({ nominee_profile_id: "nominee-profile-9" });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      "get_public_podcast_pledge_stats",
      expect.objectContaining({ p_nominee_profile_id: "nominee-profile-9" })
    );
  });

  it("prefers the profile id over a handle when both are sent", async () => {
    const { req, res } = request({ nominee_profile_id: "nominee-profile-9", x_handle: "someoneelse" });

    await handler(req, res);

    expect(rpc).toHaveBeenCalledWith(
      "get_public_podcast_pledge_stats",
      expect.objectContaining({ p_nominee_profile_id: "nominee-profile-9" })
    );
  });
});
