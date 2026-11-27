/** @jest-environment node */
import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import Stripe from "stripe";
import * as handlerRoute from "@/legacy/app-router/api/v2/pledges/[id]/retry/route";

/**
 * RETRY NOW GOES THROUGH THE CLAIM, and that is why most of this file was restated.
 *
 * It used to check `(confirmed, failed)` in memory, derive its idempotency key as
 * `conditional_retry_${pledgeId}_${nextAttempt}` from a counter it incremented itself, and never
 * touch `podcast_pledge_charge_attempts` at all. Every one of those state guards is now inside
 * `claim_pledge_for_charge`, under a row lock, alongside eight more that the old route did not
 * have (consent currency, the window, the episode fact, the revocation flag, the attempt budget).
 * Asserting them against a chain mock here would be asserting against a mock of SQL; Track A's
 * pgTAP asserts them against a real database, including under a concurrent second session.
 *
 * What this file asserts is what the ROUTE still owns: the charging gate, OWNERSHIP (the claim
 * authorizes the charge, not the caller), the mapping from a refusal code to an honest status and
 * sentence, and the rule that a failed state write must not hand back a confirmable secret.
 */

jest.mock("stripe", () => {
  const paymentIntents = { create: jest.fn() };
  const StripeMock = jest.fn().mockImplementation(() => ({ paymentIntents }));
  Object.assign(StripeMock, { __mock: { paymentIntents } });
  return { __esModule: true, default: StripeMock };
});

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown, message?: string) => ({ success: true, data, message, error: null }),
  errorResponse: (error: string, message?: string) => ({ success: false, error, message, data: null }),
}));

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
}));

jest.mock("@/lib/pledging/http", () => ({ getAuthenticatedProfileId: jest.fn() }));

jest.mock("@/lib/pledging/server", () => ({
  mapPledgeRowToContract: jest.fn(),
  PLEDGE_CONSENT_VERSION: "2.0",
}));

/**
 * NO `requireActual` SPREAD OVER `@/lib/pledging/service`. A factory that spreads it RE-ENTERS the
 * module mid-load, and class declarations near its top are then touched before their bindings exist:
 * the suite dies with "Cannot access 'EpisodeConfirmationConflictError' before initialization", naming
 * a class this test never mentions. `jest.spyOn` is no substitute either, because the TypeScript-to-CJS
 * emit makes exports non-configurable getters.
 *
 * The refusal CLASS and its predicate are reproduced explicitly: the route branches on them to pick a
 * status and a sentence, and a `jest.fn()` returning undefined would send all fifteen refusals down
 * the 500 path with "please try again", which is wrong for every one of them.
 */
jest.mock("@/lib/pledging/service", () => {
  /**
   * DECLARED INSIDE THE FACTORY, which is the second half of the same trap. `jest.mock` calls are
   * HOISTED above everything else in the module, so a class declared at file scope is still in its
   * temporal dead zone when the factory runs — the error just moves from their class to yours. The
   * factory body runs later, when the mocked module is first required, so a class created here exists.
   */
  class PledgeClaimRefusedError extends Error {
    readonly refusalCode: string;
    readonly userMessage: string;

    constructor(refusalCode: string) {
      super(`Charge claim refused: ${refusalCode}`);
      this.name = "PledgeClaimRefusedError";
      this.refusalCode = refusalCode;
      this.userMessage =
        refusalCode === "charging_disabled"
          ? "Pledge charging is paused right now. Nothing was charged."
          : "This pledge is not in a state that can be charged. Nothing was charged.";
    }
  }

  return {
    claimPledgeForCharge: jest.fn(),
    fetchLatestFailedChargeAt: jest.fn(),
    restoreDeclinedPledgeForRetry: jest.fn(),
    PledgeClaimRefusedError,
    isPledgeClaimRefusedError: (error: unknown) =>
      Boolean(error) && (error as { name?: string }).name === "PledgeClaimRefusedError",
  };
});

jest.mock("@/lib/pledging/attempts", () => {
  const actual = jest.requireActual("@/lib/pledging/attempts");
  return {
    ...actual,
    recordChargeAttemptIntent: jest.fn(),
    markChargeAttemptFailed: jest.fn(),
  };
});

jest.mock("@/services/appConfig/pledgeGating", () => ({ getPledgeGating: jest.fn() }));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import { mapPledgeRowToContract } from "@/lib/pledging/server";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import {
  claimPledgeForCharge,
  fetchLatestFailedChargeAt,
  PledgeClaimRefusedError,
  restoreDeclinedPledgeForRetry,
} from "@/lib/pledging/service";
import { markChargeAttemptFailed, recordChargeAttemptIntent } from "@/lib/pledging/attempts";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const stripeMock = (Stripe as unknown as { __mock: { paymentIntents: { create: jest.Mock } } }).__mock;

describe("POST /api/v2/pledges/[id]/retry", () => {
  const maybeSingle = jest.fn();
  const eqBacker = jest.fn(() => ({ maybeSingle }));
  const eqId = jest.fn(() => ({ eq: eqBacker }));
  const select = jest.fn(() => ({ eq: eqId }));
  const updateEq = jest.fn<Promise<{ error: { code?: string; message?: string } | null }>, unknown[]>(
    () => Promise.resolve({ error: null })
  );
  const update = jest.fn(() => ({ eq: updateEq }));
  const from = jest.fn(() => ({ select, update }));

  beforeEach(() => {
    jest.clearAllMocks();
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({ from });
    (getAuthenticatedProfileId as jest.Mock).mockResolvedValue("profile-123");
    (getPledgeGating as jest.Mock).mockResolvedValue({ savingEnabled: false, chargingEnabled: true });
    maybeSingle.mockResolvedValue({
      data: { id: "pledge_123", status: "confirmed", conditional_status: "failed" },
      error: null,
    });
    (mapPledgeRowToContract as jest.Mock).mockReturnValue({
      id: "pledge_123",
      status: "confirmed",
      conditional_status: "failed",
      currency: "usd",
      send_later_amount_cents: 2000,
      current_consent_id: "consent-1",
    });
    (claimPledgeForCharge as jest.Mock).mockResolvedValue({
      attemptNumber: 2,
      sendLaterAmountCents: 2000,
      currency: "usd",
      stripeCustomerId: "cus_123",
      stripePaymentMethodId: "pm_123",
    });
    stripeMock.paymentIntents.create.mockResolvedValue({ id: "pi_retry", client_secret: "secret_retry" });
    updateEq.mockResolvedValue({ error: null });
    (fetchLatestFailedChargeAt as jest.Mock).mockResolvedValue(new Date().toISOString());
    (restoreDeclinedPledgeForRetry as jest.Mock).mockResolvedValue({ restored: true });
  });

  function makeReq() {
    return createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
      query: { id: "pledge_123" },
    });
  }

  it("refuses with 503 and calls Stripe not at all when CHARGING is off", async () => {
    (getPledgeGating as jest.Mock).mockResolvedValue({ savingEnabled: true, chargingEnabled: false });
    const { req, res } = makeReq();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(503);
    expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled();
    expect(claimPledgeForCharge).not.toHaveBeenCalled();
  });

  /**
   * OWNERSHIP IS THE ROUTE'S JOB. `claim_pledge_for_charge` is service-role and authorizes the
   * CHARGE, not the caller, so without this read a signed-in fan could retry a stranger's pledge
   * and be handed a client secret for it.
   */
  it("refuses a pledge that is not the caller's, before claiming", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    const { req, res } = makeReq();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(404);
    expect(eqBacker).toHaveBeenCalledWith("backer_id", "profile-123");
    expect(claimPledgeForCharge).not.toHaveBeenCalled();
  });

  it("claims before calling Stripe, and charges what the claim returned", async () => {
    const { req, res } = makeReq();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(claimPledgeForCharge).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ pledgeId: "pledge_123", consentId: "consent-1" })
    );
    const [params, options] = stripeMock.paymentIntents.create.mock.calls[0];
    expect(params).toMatchObject({ amount: 2000, customer: "cus_123" });
    // The counter-derived key is gone. It is what P0 removed from the batch path and what this
    // route kept until now.
    expect(options.idempotencyKey).not.toMatch(/conditional_retry_/);
    expect(params.metadata.attempt_key).toBe(options.idempotencyKey);
  });

  it("records the intent against its reservation", async () => {
    const { req, res } = makeReq();

    await handler(req, res);

    expect(recordChargeAttemptIntent).toHaveBeenCalledWith(expect.anything(), expect.any(String), "pi_retry");
  });

  describe("claim refusals", () => {
    /**
     * A refusal is deterministic and states WHY. 409 rather than 400: the request was
     * well-formed and the pledge's own state refused it. Every one of these happens before
     * Stripe is called, which is what makes "nothing was charged" true in each sentence.
     */
    it("answers 409 with the refusal's own code and sentence", async () => {
      (claimPledgeForCharge as jest.Mock).mockRejectedValue(
        new PledgeClaimRefusedError("pledge_state_not_chargeable")
      );
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(409);
      const body = res._getJSONData();
      expect(body.error).toBe("pledge_state_not_chargeable");
      expect(body.message).toContain("Nothing was charged");
      expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled();
    });

    it("answers 404 when the claim cannot find the pledge", async () => {
      (claimPledgeForCharge as jest.Mock).mockRejectedValue(new PledgeClaimRefusedError("pledge_not_found"));
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(404);
    });

    /**
     * The switch can close between this route's own check and the claim's. The claim is the
     * authority, and its refusal must reach the fan as the pause it is rather than as a failure.
     */
    it("passes the claim's charging_disabled refusal through rather than reporting a failure", async () => {
      (claimPledgeForCharge as jest.Mock).mockRejectedValue(new PledgeClaimRefusedError("charging_disabled"));
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getJSONData().error).toBe("charging_disabled");
      expect(res._getJSONData().message).toContain("paused");
    });
  });

  /**
   * THE INTENT EXISTS AT STRIPE by the time the state write runs, so an unchecked failure here
   * would hand the client a client_secret it can confirm while the pledge row has no record of
   * the attempt. The attempt ROW does have one, which is what an operator reconciles from.
   */
  it("refuses to hand back a client_secret when the pledge-state write fails", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    updateEq.mockResolvedValue({ error: { code: "23514", message: "check constraint" } });
    const { req, res } = makeReq();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(500);
    const body = res._getJSONData();
    expect(body.error).toBe("retry_intent_created_pledge_state_write_failed");
    expect(body.data).toBeNull();
    expect(body.message).toContain("Nothing has been charged");
    expect(errorSpy).toHaveBeenCalledWith(
      "Retry intent created but the pledge-state write failed:",
      expect.objectContaining({ pledgeId: "pledge_123", error: { code: "23514", message: "check constraint" } })
    );
    errorSpy.mockRestore();
  });

  /**
   * RESTATED, because C3 changed the contract this asserted. A bare Error is NOT a definitive
   * decline, so settling the reservation here would assert that no money moved when nobody knows.
   * The split's two real branches are asserted in "the Stripe outcome split" below.
   */
  it("does NOT settle the reservation when the Stripe call throws indeterminately", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    stripeMock.paymentIntents.create.mockRejectedValue(new Error("gateway timeout"));
    const { req, res } = makeReq();

    await handler(req, res);

    expect(markChargeAttemptFailed).not.toHaveBeenCalled();
    expect(res._getStatusCode()).toBe(409);
    expect(errorSpy).toHaveBeenCalledWith(
      "Pledge retry outcome unknown:",
      expect.objectContaining({ pledgeId: "pledge_123" })
    );
    errorSpy.mockRestore();
  });

  it("returns the client secret on the clean path", async () => {
    const { req, res } = makeReq();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData().data).toMatchObject({
      client_secret: "secret_retry",
      pledge_id: "pledge_123",
      intent_type: "payment",
    });
  });

  /**
   * C2: DECLINE RECOVERY, and without it this route could never once have succeeded.
   *
   * A retry is by definition an attempt on a pledge whose charge FAILED, so the row is
   * `(confirmed, failed)`. The claim's guard 3 admits only `(confirmed, active |
   * scheduled_for_charge)` — correctly, those are the two states a charge may be claimed from — and
   * no writer in the tree restored a claimable state from a decline. So the grace period, the
   * update-card route and the decline email all pointed at a path that ended in
   * `pledge_state_not_chargeable`, every time, for everyone.
   *
   * The first version of this suite could not see that, because it mocked the claim to SUCCEED.
   */
  describe("decline recovery before the claim", () => {
    it("restores the staging marker on a declined pledge, then claims", async () => {
      const { req, res } = makeReq();

      await handler(req, res);

      expect(restoreDeclinedPledgeForRetry).toHaveBeenCalled();
      // ORDER, not just presence: claiming first would be refused by guard 3 and the restore would
      // then be pointless.
      expect((restoreDeclinedPledgeForRetry as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
        (claimPledgeForCharge as jest.Mock).mock.invocationCallOrder[0]
      );
      expect(res._getStatusCode()).toBe(200);
    });

    /**
     * The grace window is anchored on the DECLINE, read from the failed transaction rather than the
     * pledge's `updated_at`: any later write to the pledge (a card replacement, an admin edit) would
     * otherwise extend the window silently.
     */
    it("anchors the window on the failed charge's own timestamp", async () => {
      const { req, res } = makeReq();

      await handler(req, res);

      expect(fetchLatestFailedChargeAt).toHaveBeenCalledWith(expect.anything(), "pledge_123");
      /**
       * FOUR arguments now (Imp-1): the deadline is computed by THIS route through
       * `computeCureDeadline` and handed to the service function, because `renewal.ts` imports that
       * module and importing back would be a cycle. The date enforced and the date the decline email
       * states therefore come from one implementation.
       */
      expect(restoreDeclinedPledgeForRetry).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.any(String),
        expect.any(String)
      );

      const [, , declinedAt, deadline] = (restoreDeclinedPledgeForRetry as jest.Mock).mock.calls[0];
      // The window runs FORWARD from the decline, and the decline is the transaction's timestamp
      // rather than the pledge's `updated_at`, which any later write would have moved.
      expect(new Date(deadline).getTime()).toBeGreaterThan(new Date(declinedAt as string).getTime());
    });

    it("answers 409 with its own sentence when the grace window has closed, and never claims", async () => {
      (restoreDeclinedPledgeForRetry as jest.Mock).mockResolvedValue({
        restored: false,
        reason: "grace_window_closed",
      });
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(409);
      expect(res._getJSONData().error).toBe("pledge_grace_window_closed");
      expect(res._getJSONData().message).toContain("Nothing was charged");
      expect(claimPledgeForCharge).not.toHaveBeenCalled();
    });

    /**
     * The restore is conditional on the episode fact so a refused claim cannot leave the pledge
     * wearing a `scheduled_for_charge` marker no confirmation backs — a lie told to the admin queue.
     */
    it("answers 409 when the episode is no longer confirmed", async () => {
      (restoreDeclinedPledgeForRetry as jest.Mock).mockResolvedValue({
        restored: false,
        reason: "episode_not_confirmed",
      });
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(409);
      expect(res._getJSONData().error).toBe("episode_not_confirmed");
      expect(claimPledgeForCharge).not.toHaveBeenCalled();
    });

    /**
     * A LOST RACE IS NOT A REFUSAL. Somebody else moved the pledge between the read and the write, so
     * the route proceeds to the claim, which reports whatever the real state now is. Deciding here
     * would be guessing on stale data.
     */
    it("proceeds to the claim when the restore lost a race", async () => {
      (restoreDeclinedPledgeForRetry as jest.Mock).mockResolvedValue({
        restored: false,
        reason: "lost_race",
      });
      const { req, res } = makeReq();

      await handler(req, res);

      expect(claimPledgeForCharge).toHaveBeenCalled();
    });

    it("does not attempt recovery on a pledge that is not declined", async () => {
      (mapPledgeRowToContract as jest.Mock).mockReturnValue({
        id: "pledge_123",
        status: "confirmed",
        conditional_status: "scheduled_for_charge",
        currency: "usd",
        send_later_amount_cents: 2000,
        current_consent_id: "consent-1",
      });
      const { req, res } = makeReq();

      await handler(req, res);

      expect(restoreDeclinedPledgeForRetry).not.toHaveBeenCalled();
      expect(claimPledgeForCharge).toHaveBeenCalled();
    });
  });

  /**
   * C3: THE RESERVATION SPLIT, mirroring `chargeLaterPledge` exactly.
   *
   * The first version settled the reservation on EVERY Stripe failure while its own comment described
   * doing the opposite. A timeout does not prove the charge did not happen, so marking the attempt
   * `failed` asserted a fact nobody had — and it also took the row out of
   * `pledge_stale_charge_reservations()`, whose predicate is `status = 'reserved' AND
   * stripe_intent_id IS NULL`, making the 409 branch below unreachable.
   */
  describe("the Stripe outcome split", () => {
    it("settles the reservation on a DEFINITIVE decline", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      stripeMock.paymentIntents.create.mockRejectedValue(
        Object.assign(new Error("Your card was declined"), {
          type: "StripeCardError",
          decline_code: "insufficient_funds",
        })
      );
      const { req, res } = makeReq();

      await handler(req, res);

      expect(markChargeAttemptFailed).toHaveBeenCalled();
      expect(res._getStatusCode()).toBe(500);
      expect(errorSpy).toHaveBeenCalledWith("Failed to prepare pledge retry:", expect.any(Error));
      errorSpy.mockRestore();
    });

    it("leaves the reservation RESERVED on a transport failure, and answers 409", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      stripeMock.paymentIntents.create.mockRejectedValue(
        Object.assign(new Error("socket hang up"), { type: "StripeConnectionError" })
      );
      const { req, res } = makeReq();

      await handler(req, res);

      // The row stays `reserved` with a NULL intent id, which is the table's encoding for "unknown"
      // and the only shape the stale-reservation predicate can see.
      expect(markChargeAttemptFailed).not.toHaveBeenCalled();
      expect(recordChargeAttemptIntent).not.toHaveBeenCalled();
      // The 409 branch, which was dead code while the reservation was always settled.
      expect(res._getStatusCode()).toBe(409);
      expect(res._getJSONData().error).toBe("charge_outcome_unknown");
      expect(res._getJSONData().message).toContain("Do not try again");
      expect(errorSpy).toHaveBeenCalledWith(
        "Pledge retry outcome unknown:",
        expect.objectContaining({ pledgeId: "pledge_123" })
      );
      errorSpy.mockRestore();
    });
  });
});
