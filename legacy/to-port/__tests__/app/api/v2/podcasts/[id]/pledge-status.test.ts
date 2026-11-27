/** @jest-environment node */
import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/podcasts/[id]/pledge-status/route";

/**
 * THE STATUS PAGE IS NOW A THIN CALLER, and that is the change this file records.
 *
 * The reconciler used to be a private function INSIDE this route, and this suite asserted its
 * behaviour through the handler. S8 moved it into `lib/pledging/service` so an admin route could
 * reach it too: before that, a fan who closed the tab had a stuck pledge nobody could fix,
 * because loading this page was the only way to run it.
 *
 * Its guarantees moved with it, in full, to `lib/pledging/__tests__/serviceReconcile.test.ts`:
 * the pure-send-now row left alone, the anomaly event not repeated, `(confirmed, active)` for a
 * conditional row, D1's 0/100 shape, and the arm-once guard. Re-asserting them here would mean
 * asserting them against a mock of the function that performs them.
 *
 * What is left for this file is what the route still decides: that it scopes the reconcile to
 * the CALLER'S OWN pledge, that a missing pledge is a 404 rather than a 500, and that it reports
 * the row the reconciler returned.
 */

jest.mock("stripe", () => {
  const StripeMock = jest.fn().mockImplementation(() => ({
    paymentIntents: { retrieve: jest.fn() },
    setupIntents: { retrieve: jest.fn() },
  }));
  return { __esModule: true, default: StripeMock };
});

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (error: string, message?: string) => ({ success: false, error, message }),
}));

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(() => ({ stub: true })),
}));

jest.mock("@/lib/pledging/http", () => ({ getAuthenticatedProfileId: jest.fn() }));

jest.mock("@/lib/pledging/service", () => ({
  fetchPledgeTransactions: jest.fn(),
  reconcilePendingPledge: jest.fn(),
}));

import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import { fetchPledgeTransactions, reconcilePendingPledge } from "@/lib/pledging/service";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

describe("GET /api/v2/podcasts/[id]/pledge-status", () => {
  function request() {
    return createMocks<NextApiRequest, NextApiResponse>({
      method: "GET" as RequestMethod,
      query: { id: "podcast-1", pledge_id: "pledge-123" },
    });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    (getAuthenticatedProfileId as jest.Mock).mockResolvedValue("profile-123");
    (fetchPledgeTransactions as jest.Mock).mockResolvedValue([]);
    (reconcilePendingPledge as jest.Mock).mockResolvedValue({
      status: "confirmed",
      conditional_status: "active",
    });
  });

  /**
   * THE OWNERSHIP FILTER IS THE POINT OF THIS ASSERTION. The reconciler takes an OPTIONAL backer
   * and treats null as "do not filter", which is exactly what the admin route wants and exactly
   * what this surface must never do: a fan reconciling by pledge id alone could touch a stranger's
   * row.
   */
  it("reconciles only the caller's own pledge", async () => {
    const { req, res } = request();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(reconcilePendingPledge).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      { pledgeId: "pledge-123", backerProfileId: "profile-123" }
    );
  });

  it("reports the state the reconciler returned", async () => {
    const { req, res } = request();

    await handler(req, res);

    expect(res._getJSONData().data).toMatchObject({
      status: "confirmed",
      conditional_status: "active",
    });
  });

  it("answers 404 when the pledge is not the caller's or does not exist", async () => {
    (reconcilePendingPledge as jest.Mock).mockResolvedValue(null);
    const { req, res } = request();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(404);
  });

  it("reports retry_required from the row rather than deriving it a second way", async () => {
    (reconcilePendingPledge as jest.Mock).mockResolvedValue({
      status: "confirmed",
      conditional_status: "failed",
    });
    const { req, res } = request();

    await handler(req, res);

    expect(res._getJSONData().data.retry_required).toBe(true);
  });

  it("requires a pledge_id", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET" as RequestMethod,
      query: { id: "podcast-1" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(reconcilePendingPledge).not.toHaveBeenCalled();
  });
});
