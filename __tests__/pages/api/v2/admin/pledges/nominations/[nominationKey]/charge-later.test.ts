import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import Stripe from "stripe";
import handler from "@/legacy/to-port/api/v2/admin/pledges/nominations/[nominationKey]/charge-later";

jest.mock("stripe", () => {
  const paymentIntents = {
    create: jest.fn(),
  };

  const StripeMock = jest.fn().mockImplementation(() => ({
    paymentIntents,
  }));

  Object.assign(StripeMock, {
    __mock: { paymentIntents },
  });

  return {
    __esModule: true,
    default: StripeMock,
  };
});

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (error: string, message?: string) => ({ success: false, error, message, data: null }),
}));

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
}));

jest.mock("@/admin-legacy/lib/pledging/http", () => ({
  // R5: the gate is `requirePledgeAdmin` now, which OWNS the response on refusal and returns
  // null. Mocking it as "always admits" keeps these tests about the route's own behaviour; the
  // gate's own refusals are asserted in lib/pledging/__tests__/adminGate.test.ts against the
  // real `requireAdmin` and the real `isDLogosEmail`.
  requirePledgeAdmin: jest.fn(),
}));

// The engine (services/pledges, on the Drizzle db). Its refusals are `AppError`s with a registry
// code: `pledge_charging_disabled` for the switch, the claim ladder's code otherwise.
jest.mock("@/services/pledges", () => ({ chargeLaterPledge: jest.fn(), fetchReleaseQueue: jest.fn() }));
jest.mock("@/services/pledges/pledgeState", () => ({ finalizePledgeStatus: jest.fn() }));
jest.mock("@/services/pledges/events", () => ({ insertPledgeEvent: jest.fn() }));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));

jest.mock("@/lib/pledging/server", () => ({
  mapPledgeRowToContract: jest.fn((row) => row),
}));

jest.mock("@/services/appConfig/pledgeGating", () => ({ getPledgeGating: jest.fn() }));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { chargeLaterPledge, fetchReleaseQueue } from "@/services/pledges";
import { finalizePledgeStatus } from "@/services/pledges/pledgeState";
import { insertPledgeEvent } from "@/services/pledges/events";
import { AppError } from "@/lib/errors";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { PLEDGE_CHARGING_DISABLED } from "@/lib/pledging/gating";
import { ChargeOutcomeUnknownError } from "@/services/pledges/attempts";

describe("POST /api/v2/admin/pledges/nominations/[nominationKey]/charge-later", () => {
  const inIds = jest.fn();
  const select = jest.fn(() => ({ in: inIds }));
  const from = jest.fn(() => ({ select }));

  beforeEach(() => {
    jest.clearAllMocks();
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({ from });
    (requirePledgeAdmin as jest.Mock).mockResolvedValue({
      adminEmail: "ops@dlogos.xyz",
      serviceClient: { from },
      adminProfileId: "admin-profile-id",
    });
    (fetchReleaseQueue as jest.Mock).mockResolvedValue([
      {
        nomination_key: "podcast-id::nominee-profile-1",
        pledge_ids: ["pledge-1", "pledge-2"],
      },
    ]);
    inIds.mockResolvedValue({
      data: [
        {
          id: "pledge-1",
          conditional_status: "scheduled_for_charge",
          status: "confirmed",
          send_later_amount_cents: 2000,
        },
        {
          id: "pledge-2",
          conditional_status: "active",
          status: "confirmed",
          send_later_amount_cents: 2000,
        },
      ],
      error: null,
    });
    (chargeLaterPledge as jest.Mock).mockResolvedValue({ id: "pi_later_123" });
    (insertPledgeEvent as jest.Mock).mockResolvedValue(undefined);
    (finalizePledgeStatus as jest.Mock).mockResolvedValue(undefined);
    (getPledgeGating as jest.Mock).mockResolvedValue({ savingEnabled: false, chargingEnabled: true });
  });

  it("charges only scheduled pledges from the grouped queue", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
      query: { nominationKey: "podcast-id::nominee-profile-1" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(chargeLaterPledge).toHaveBeenCalledTimes(1);
    expect(insertPledgeEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        pledgeId: "pledge-1",
        eventType: "later_charge_attempted",
        actorId: "admin-profile-id",
      })
    );
    expect(finalizePledgeStatus).not.toHaveBeenCalled();
  });

  it("passes a fresh uuid attempt key per queue item, so the Stripe call is idempotent within the run", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
      query: { nominationKey: "podcast-id::nominee-profile-1" },
    });

    await handler(req, res);

    expect(chargeLaterPledge).toHaveBeenCalledTimes(1);
    const attemptKey = (chargeLaterPledge as jest.Mock).mock.calls[0][3];
    expect(attemptKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  it("refuses with 503 and charges nothing when the CHARGING switch is off", async () => {
    (getPledgeGating as jest.Mock).mockResolvedValue({ savingEnabled: true, chargingEnabled: false });
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
      query: { nominationKey: "podcast-id::nominee-profile-1" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(503);
    const body = JSON.parse(res._getData());
    expect(body.error).toBe("pledge_charging_disabled");
    expect(body.message).toBe("Pledge charging is paused right now. Nothing was charged.");
    expect(chargeLaterPledge).not.toHaveBeenCalled();
    expect(fetchReleaseQueue).not.toHaveBeenCalled();
  });

  /**
   * The switch is enforced inside chargeLaterPledge too, so it can trip part-way
   * through a run. Two things must hold: the pledge is NOT marked failed (an admin
   * flipping a switch is not a declined card), and the results already accumulated are
   * still returned. A bare 503 would discard the record of pledges that DID just get
   * charged, which is the one thing an operator cannot reconstruct.
   */
  it("never marks a pledge failed when the switch trips mid-run", async () => {
    (chargeLaterPledge as jest.Mock).mockRejectedValue(new AppError("pledge_charging_disabled"));
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
      query: { nominationKey: "podcast-id::nominee-profile-1" },
    });

    await handler(req, res);

    expect(finalizePledgeStatus).not.toHaveBeenCalled();
    const body = JSON.parse(res._getData());
    expect(body.data.charging_paused_mid_run).toBe(true);
    expect(body.data.results[0]).toMatchObject({
      pledge_id: "pledge-1",
      outcome: "skipped",
      error: "pledge_charging_disabled",
    });
  });

  it("keeps the pledges that already charged when the switch trips on a later one", async () => {
    // Two eligible rows this time; the first charges, the second hits the flipped switch.
    inIds.mockResolvedValue({
      data: [
        { id: "pledge-1", conditional_status: "scheduled_for_charge", status: "confirmed", send_later_amount_cents: 2000 },
        { id: "pledge-2", conditional_status: "scheduled_for_charge", status: "confirmed", send_later_amount_cents: 3000 },
      ],
      error: null,
    });
    (chargeLaterPledge as jest.Mock)
      .mockResolvedValueOnce({ id: "pi_ok" })
      .mockRejectedValueOnce(new AppError("pledge_charging_disabled"));
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
      query: { nominationKey: "podcast-id::nominee-profile-1" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const { results, charging_paused_mid_run } = JSON.parse(res._getData()).data;
    expect(charging_paused_mid_run).toBe(true);
    expect(results).toHaveLength(2);
    // The charge that happened is still on the record.
    expect(results[0]).toMatchObject({ pledge_id: "pledge-1", outcome: "charged", payment_intent_id: "pi_ok" });
    expect(results[1]).toMatchObject({ pledge_id: "pledge-2", outcome: "skipped" });
    expect(finalizePledgeStatus).not.toHaveBeenCalled();
  });

  /**
   * An indeterminate charge must not be recorded as a decline: Stripe may have taken
   * the money, and an operator reading "failed" would retry it.
   */
  it("surfaces an unknown outcome without touching the pledge's conditional_status", async () => {
    (chargeLaterPledge as jest.Mock).mockRejectedValue(
      new ChargeOutcomeUnknownError({ attemptKey: "key-1", reason: "transport" })
    );
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
      query: { nominationKey: "podcast-id::nominee-profile-1" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(finalizePledgeStatus).not.toHaveBeenCalled();
    const result = JSON.parse(res._getData()).data.results[0];
    expect(result).toMatchObject({ outcome: "unknown", error: "charge_outcome_unknown" });
    expect(result.message).toMatch(/check this pledge against stripe/i);
    // And the operator gets a durable breadcrumb naming the attempt to reconcile.
    expect(insertPledgeEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        description: expect.stringMatching(/outcome unknown/i),
        payload: expect.objectContaining({ attempt_key: "key-1", reason: "transport" }),
      })
    );
  });

  /**
   * A claim refusal is not a decline: the engine refused before Stripe was called, so nothing is
   * written against the pledge and the operator reads the refusal's own sentence.
   */
  it("reports a claim refusal without marking the pledge failed", async () => {
    (chargeLaterPledge as jest.Mock).mockRejectedValue(new AppError("charge_refused"));
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
      query: { nominationKey: "podcast-id::nominee-profile-1" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(finalizePledgeStatus).not.toHaveBeenCalled();
    expect(JSON.parse(res._getData()).data.results[0]).toMatchObject({
      outcome: "refused",
      error: "charge_refused",
      message: "This pledge could not be charged. Nothing was charged.",
    });
    expect(insertPledgeEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ payload: { refused: true, refusal_code: "charge_refused" } })
    );
  });

  it("still records a REAL charge failure against the pledge", async () => {
    (chargeLaterPledge as jest.Mock).mockRejectedValue(new Error("Your card was declined"));
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
      query: { nominationKey: "podcast-id::nominee-profile-1" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(finalizePledgeStatus).toHaveBeenCalledWith(
      expect.anything(),
      "pledge-1",
      expect.objectContaining({ conditionalStatus: "failed" })
    );
    expect(JSON.parse(res._getData()).data.results[0]).toMatchObject({ outcome: "declined" });
  });
});
