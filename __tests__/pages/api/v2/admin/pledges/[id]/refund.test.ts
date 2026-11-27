import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import Stripe from "stripe";
import handler from "@/legacy/to-port/api/v2/admin/pledges/[id]/refund";

jest.mock("stripe", () => {
  const refunds = {
    create: jest.fn(),
  };

  const StripeMock = jest.fn().mockImplementation(() => ({
    refunds,
  }));

  Object.assign(StripeMock, {
    __mock: { refunds },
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
  errorResponse: (error: string, message?: string) => ({ success: false, error, message }),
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

// The engine's writes, on the Drizzle db (services/pledges). The pair guard is the real one
// (`isAdmittedPledgeStatePair`, @/interfaces/pledge), a pure predicate the route branches on.
jest.mock("@/services/pledges", () => ({ refreshOrganizationTotals: jest.fn() }));
jest.mock("@/services/pledges/events", () => ({ insertPledgeEvent: jest.fn() }));
jest.mock("@/services/pledges/transactions", () => ({ upsertPledgeTransaction: jest.fn() }));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { refreshOrganizationTotals } from "@/services/pledges";
import { insertPledgeEvent } from "@/services/pledges/events";
import { upsertPledgeTransaction } from "@/services/pledges/transactions";

const stripeMock = (Stripe as unknown as {
  __mock: { refunds: { create: jest.Mock } };
}).__mock;

describe("POST /api/v2/admin/pledges/[id]/refund", () => {
  const pledgeUpdateEq = jest.fn();
  const pledgeUpdate = jest.fn(() => ({ eq: pledgeUpdateEq }));
  const pledgeSelectSingle = jest.fn();
  const pledgeEq = jest.fn(() => ({ single: pledgeSelectSingle }));
  const pledgeSelect = jest.fn(() => ({ eq: pledgeEq }));

  const transactionsFinalEq = jest.fn();
  const transactionsNeq = jest.fn(() => ({ eq: transactionsFinalEq }));
  const transactionsEq = jest.fn(() => ({ neq: transactionsNeq }));
  const transactionsSelect = jest.fn(() => ({ eq: transactionsEq }));

  const from = jest.fn((table: string) => {
    if (table === "podcast_pledges") {
      return {
        select: pledgeSelect,
        update: pledgeUpdate,
      };
    }

    if (table === "podcast_pledge_transactions") {
      return {
        select: transactionsSelect,
      };
    }

    throw new Error(`Unexpected table: ${table}`);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({ from });
    (requirePledgeAdmin as jest.Mock).mockResolvedValue({
      adminEmail: "ops@dlogos.xyz",
      serviceClient: { from },
      adminProfileId: "admin-profile-id",
    });
    pledgeSelectSingle.mockResolvedValue({
      data: {
        recipient_organization_id: "org-1",
        status: "confirmed",
        conditional_status: "active",
        send_later_amount_cents: 2000,
        refunded_at: null,
      },
      error: null,
    });
    transactionsFinalEq.mockResolvedValue({
      data: [
        {
          id: "txn-1",
          transaction_type: "send_now_charge",
          amount_cents: 500,
          stripe_payment_intent_id: "pi_now",
          status: "succeeded",
        },
      ],
      error: null,
    });
    pledgeUpdateEq.mockResolvedValue({ data: null, error: null });
    stripeMock.refunds.create.mockResolvedValue({
      id: "re_123",
      status: "succeeded",
    });
    (upsertPledgeTransaction as jest.Mock).mockResolvedValue(undefined);
    (insertPledgeEvent as jest.Mock).mockResolvedValue(undefined);
    (refreshOrganizationTotals as jest.Mock).mockResolvedValue(undefined);
  });

  it("requires a refund reason", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
      query: { id: "3d8e13fb-7c5f-4ce6-bcb7-f73ff920df9d" },
      body: { reason: "bad" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(stripeMock.refunds.create).not.toHaveBeenCalled();
  });

  it("refunds the immediate charge and cancels the later portion", async () => {
    const pledgeId = "3d8e13fb-7c5f-4ce6-bcb7-f73ff920df9d";
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
      query: { id: pledgeId },
      body: { reason: "Customer requested cancellation before release" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(stripeMock.refunds.create).toHaveBeenCalledWith(
      expect.objectContaining({
        payment_intent: "pi_now",
        metadata: expect.objectContaining({
          pledge_id: pledgeId,
          refund_reason: "Customer requested cancellation before release",
        }),
      }),
      expect.objectContaining({
        idempotencyKey: `refund_${pledgeId}_txn-1`,
      })
    );
    expect(pledgeUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "refunded",
        conditional_status: "canceled",
      })
    );
  });

  /**
   * By the time the pledge-row UPDATE runs, the Stripe refund is DONE and its transaction
   * row is written. Unchecked, a rejection of that UPDATE (the pair CHECK refusing the
   * computed pair, for instance) left the refund real, the pledge row silent about it, and
   * the response a clean 200 — the operator had no way to know money had moved.
   */
  describe("when the pledge-state write fails after a successful Stripe refund", () => {
    // Every case here drives the route's logged failure branch on purpose.
    let errorSpy: jest.SpyInstance;
    afterEach(() => errorSpy.mockRestore());

    beforeEach(() => {
      errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      pledgeUpdateEq.mockResolvedValue({
        data: null,
        error: {
          code: "23514",
          message: "violates check constraint podcast_pledges_status_pair_check",
        },
      });
    });

    function refundRequest() {
      return createMocks<NextApiRequest, NextApiResponse>({
        method: "POST" as RequestMethod,
        query: { id: "11111111-1111-4111-8111-111111111111" },
        body: { reason: "Backer asked for their money back" },
      });
    }

    it("does NOT report success, so the operator cannot read it as clean", async () => {
      const { req, res } = refundRequest();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(500);
      const body = JSON.parse(res._getData());
      expect(body.success).toBe(false);
      expect(body.error).toBe("refund_succeeded_pledge_state_write_failed");
      // The message has to say both halves: money went back, record did not move.
      expect(body.message).toMatch(/went through at Stripe/i);
      expect(body.message).toMatch(/reconcile/i);
      expect(errorSpy).toHaveBeenCalledWith(
        "Refund succeeded at Stripe but the pledge-state write failed:",
        expect.objectContaining({ attemptedStatus: "refunded" })
      );
    });

    it("still reports the refunds that really went out, which is what gets reconciled", async () => {
      const { req, res } = refundRequest();

      await handler(req, res);

      const body = JSON.parse(res._getData());
      expect(body.data.refunds).toEqual([{ refund_id: "re_123", amount_cents: 500 }]);
      expect(body.data.pledge_state_updated).toBe(false);
    });

    it("records the refund transaction row and an anomaly event naming the attempted pair", async () => {
      const { req, res } = refundRequest();

      await handler(req, res);

      // The refund transaction is written before the failing UPDATE, and stays written.
      expect(upsertPledgeTransaction).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ transactionType: "refund", stripeRefundId: "re_123" })
      );
      expect(insertPledgeEvent).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          eventType: "refund_issued",
          description: expect.stringMatching(/needs reconciliation/i),
          payload: expect.objectContaining({
            pledge_state_write_failed: true,
            attempted_status: "refunded",
            refunds: [{ refund_id: "re_123", amount_cents: 500 }],
          }),
        })
      );
    });

    // This branch exists to reach the operator, so it must survive its own bookkeeping
    // failing. Otherwise the outer catch answers with the generic "could not refund",
    // which is the one thing that must never be said once money has moved.
    it("still returns the reconciliation envelope when the anomaly event itself fails", async () => {
      (insertPledgeEvent as jest.Mock).mockRejectedValue(new Error("events table unavailable"));
      const { req, res } = refundRequest();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(500);
      const body = JSON.parse(res._getData());
      expect(body.error).toBe("refund_succeeded_pledge_state_write_failed");
      expect(body.data.refunds).toHaveLength(1);
      expect(errorSpy).toHaveBeenCalledWith("Could not record the refund anomaly event:", expect.any(Error));
    });
  });

  it("reports pledge_state_updated on the clean path", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
      query: { id: "11111111-1111-4111-8111-111111111111" },
      body: { reason: "Backer asked for their money back" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data.pledge_state_updated).toBe(true);
  });
});
