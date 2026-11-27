/** @jest-environment node */
import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/pledges/[id]/cancel-later/route";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

// The REAL helpers, not stubs: this suite is about what lands in the envelope's two slots,
// so replacing them with a shim that drops `message` would test the shim.
//
// The client needs a working read chain from P3 on. After revoking, the route resolves the
// backer's address and records an outbox row, and a bare `{}` made both throw. The route
// absorbs that correctly (a side effect can never fail a revocation), but every success
// case then asserted against the DEGRADED message, which is not what this suite is about.
// The chain below is the minimum those reads touch; `getPledgeGating` returns the
// fail-closed default from an empty `in()`, so no communication row is written here.
jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(() => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        in: async () => ({ data: [], error: null }),
      }),
    }),
  })),
}));

jest.mock("@/lib/pledging/http", () => ({ getAuthenticatedProfileId: jest.fn() }));

jest.mock("@/lib/pledging/service", () => ({ cancelLaterChargeForUser: jest.fn() }));

// Track C's notifier, mocked so this suite can assert whether the ROUTE reached it and can
// force a rejection it is contracted never to produce.
jest.mock("@/lib/notifications/pledgeNotifications", () => ({
  notifyPledgeRevoked: jest.fn(),
  resolveRecipientAuthId: jest.fn(),
}));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import { cancelLaterChargeForUser } from "@/lib/pledging/service";
import { pledgeRequestErrors } from "@/lib/pledging/errors";
import {
  notifyPledgeRevoked,
  resolveRecipientAuthId,
} from "@/lib/notifications/pledgeNotifications";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

/**
 * REVOCATION IS THE PROMISE (D6): `/terms` §6.4, `/privacy` §5.3 and the hashed consent
 * sentence all say a backer can revoke until the episode is confirmed. What this route says
 * when it refuses is therefore part of that promise, not chrome.
 *
 * Every branch is asserted to carry BOTH envelope slots, because the failure this suite
 * exists to prevent is subtle: a single-argument `errorResponse` leaves `message` absent,
 * and `hooks/usePledges.ts::fetchJson` then falls back to `error` — so the fan is shown a
 * developer string and the client's own fallback copy can never be reached.
 */
describe("POST /api/v2/pledges/[id]/cancel-later", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getAuthenticatedProfileId as jest.Mock).mockResolvedValue("profile-123");
    // P4: the service returns the outcome ALONGSIDE the pledge, because "revoked" and
    // "revocation recorded while a charge was in flight" are different answers and the route
    // must not collapse them into one sentence.
    (cancelLaterChargeForUser as jest.Mock).mockResolvedValue({
      pledge: { id: "pledge_123" },
      outcome: "revoked",
    });
    (resolveRecipientAuthId as jest.Mock).mockResolvedValue("auth-1");
    (notifyPledgeRevoked as jest.Mock).mockResolvedValue(undefined);
  });

  function makeReq(method: RequestMethod = "POST" as RequestMethod, query: Record<string, string> = { id: "pledge_123" }) {
    return createMocks<NextApiRequest, NextApiResponse>({ method, query });
  }

  function body(res: ReturnType<typeof makeReq>["res"]) {
    return JSON.parse(res._getData());
  }

  /**
   * A client on which the communications switch reads ON and the outbox insert then FAILS.
   *
   * Needed because a bare `{}` client reports `disabled`, not `failed`: the gate read fails
   * closed before an insert is ever attempted, which is correct and is exactly why it cannot
   * be used to exercise the failure path.
   */
  function clientWithFailingOutbox() {
    return {
      from: (table: string) => {
        if (table === "app_configs") {
          return {
            select: () => ({
              in: async () => ({
                data: [{ key: "pledge_communications_enabled", value: "true" }],
                error: null,
              }),
            }),
          };
        }
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: "profile-123", email: "ada@example.com", first_name: "Ada", last_name: "Lovelace" },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          insert: () => ({
            select: () => ({
              single: async () => ({
                data: null,
                error: { code: "23514", message: "violates check constraint" },
              }),
            }),
          }),
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
        };
      },
    };
  }

  it("carries a user-facing message on success", async () => {
    const { req, res } = makeReq();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(body(res).success).toBe(true);
    expect(body(res).message).toBe("Your pledge is revoked. Nothing was charged.");
  });

  /**
   * The old wrong-state message. Asserted absent by exact string, because it is the one that
   * actually reached fans: an internal phrase, in vocabulary the product does not use
   * anywhere else ("later charge" rather than the pledge being revoked).
   */
  it("never puts the old internal string on the wire", async () => {
    (cancelLaterChargeForUser as jest.Mock).mockRejectedValue(
      pledgeRequestErrors.revocationNotAvailable("charged")
    );
    const { req, res } = makeReq();

    await handler(req, res);

    expect(res._getData()).not.toContain("Later charge is not active");
  });

  describe("every failure branch fills both slots", () => {
    it("answers a wrong-method request with a code and a sentence", async () => {
      const { req, res } = makeReq("GET" as RequestMethod);

      await handler(req, res);

      expect(res._getStatusCode()).toBe(405);
      expect(body(res).error).toBe("method_not_allowed");
      expect(body(res).message).toBeTruthy();
    });

    it("answers a missing pledge id with a code and a sentence", async () => {
      const { req, res } = makeReq("POST" as RequestMethod, {});

      await handler(req, res);

      expect(res._getStatusCode()).toBe(400);
      expect(body(res).error).toBe("pledge_id_required");
      expect(body(res).message).toBeTruthy();
    });

    // Its own branch and a 401: a signed-out caller has to sign in, which is a different
    // instruction from every refusal below, and the old catch-all reported it as a 400.
    it("answers a signed-out caller with 401 and a sentence, without touching the pledge", async () => {
      (getAuthenticatedProfileId as jest.Mock).mockRejectedValue(new Error("No authorization header"));
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(401);
      expect(body(res).error).toBe("authentication_required");
      expect(body(res).message).toMatch(/sign in/i);
      expect(cancelLaterChargeForUser).not.toHaveBeenCalled();
      // And the raw auth error stays server-side.
      expect(res._getData()).not.toContain("No authorization header");
    });

    it("answers an unknown pledge with 404 and a sentence", async () => {
      (cancelLaterChargeForUser as jest.Mock).mockRejectedValue(pledgeRequestErrors.pledgeNotFound());
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(404);
      expect(body(res).error).toBe("pledge_not_found");
      expect(body(res).message).toBe("We could not find that pledge.");
      // Deterministic: retrying gives the same answer.
      expect(body(res).message).not.toMatch(/try again/i);
    });

    /**
     * THE HONESTY RULE ON THIS PATH. "Nothing was charged" is true of a draft, a revoked and
     * an expired pledge, and FALSE of a charged or refunded one. Saying it to somebody whose
     * card was charged would be the worst sentence in the product.
     */
    it.each([
      ["none", /nothing to revoke/i, true],
      ["canceled", /already been revoked/i, true],
      ["expired", /already expired/i, true],
      ["scheduled_for_charge", /queued for its charge/i, false],
      ["charged", /already been charged/i, false],
      ["refunded", /already refunded/i, false],
      ["failed", /already failed/i, false],
    ] as const)(
      "explains a %s pledge in D6 vocabulary",
      async (conditionalStatus, matcher, nothingCharged) => {
        (cancelLaterChargeForUser as jest.Mock).mockRejectedValue(
          pledgeRequestErrors.revocationNotAvailable(conditionalStatus)
        );
        const { req, res } = makeReq();

        await handler(req, res);

        expect(res._getStatusCode()).toBe(409);
        expect(body(res).error).toBe("revocation_not_available");
        expect(body(res).message).toMatch(matcher);

        if (nothingCharged) {
          expect(body(res).message).toContain("Nothing was charged");
        } else {
          // Money moved, or is about to. Claiming otherwise would be the lie that matters.
          expect(body(res).message).not.toMatch(/nothing was charged/i);
        }
      }
    );

    it("gives an unrecognized state a refusal rather than an empty message", async () => {
      (cancelLaterChargeForUser as jest.Mock).mockRejectedValue(
        pledgeRequestErrors.revocationNotAvailable("some_future_status")
      );
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(409);
      expect(body(res).message).toBeTruthy();
      expect(body(res).message).toContain("team@dlogos.xyz");
    });

    // The branch the raw PostgREST and Postgres messages used to escape through.
    it("keeps internals off the wire on an unexpected failure, and says nothing was charged", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      (cancelLaterChargeForUser as jest.Mock).mockRejectedValue(
        new Error("JSON object requested, multiple (or no) rows returned")
      );
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(500);
      expect(body(res).error).toBe("revocation_failed");
      expect(body(res).message).toContain("Nothing was charged");
      expect(res._getData()).not.toContain("JSON object requested");
      expect(errorSpy).toHaveBeenCalledWith("Failed to revoke pledge:", expect.any(Error));
      errorSpy.mockRestore();
    });
  });

  /**
   * The client contract, pinned here because it is the reason the message slot matters:
   * `fetchJson` prefers `result.message` and keeps `result.error` on the Error for branching.
   * A refusal must therefore satisfy BOTH readers at once.
   */
  it("gives the client a sentence to show and a code to branch on", async () => {
    (cancelLaterChargeForUser as jest.Mock).mockRejectedValue(
      pledgeRequestErrors.revocationNotAvailable("charged")
    );
    const { req, res } = makeReq();

    await handler(req, res);

    const envelope = body(res);
    expect(envelope.success).toBe(false);
    expect(typeof envelope.error).toBe("string");
    expect(typeof envelope.message).toBe("string");
    // The code is stable and machine-shaped; the message is a sentence for a person.
    expect(envelope.error).toMatch(/^[a-z_]+$/);
    expect(envelope.message).toMatch(/[.!?]$/);
    expect(envelope.message).not.toBe(envelope.error);
  });

  /**
   * THE SAME INVARIANT AS THE AFFIRMATION ROUTE, and here it matters more.
   *
   * Revocation is the one promise `/terms` §6.4, `/privacy` §5.3 and the hashed consent
   * sentence all make. A route that threw AFTER revoking would answer 500 and tell a fan
   * their pledge is still live when it is not, which is the worst single thing this
   * endpoint could say. P3 added two side effects after the revocation lands, so the
   * property is now something that has to be held rather than something that is true by
   * having no code there.
   */
  describe("a failing side effect never fails the revocation", () => {
    it("still answers 200 with the pledge when the receipt and notification throw", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      // A client with no read chain at all: every side effect below the revocation throws.
      // `Once`, so the broken client does not leak into the tests after this one.
      (createBackendServiceRoleClient as jest.Mock).mockReturnValueOnce({});
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(body(res).success).toBe(true);
      expect(body(res).data).toEqual({ id: "pledge_123" });
      expect(cancelLaterChargeForUser).toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith(
        "Could not resolve a pledge receipt recipient:",
        expect.objectContaining({ backerId: "profile-123" })
      );
      errorSpy.mockRestore();
    });

    it("still leads with the two facts that matter, and says the confirmation did not go out", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      (createBackendServiceRoleClient as jest.Mock).mockReturnValueOnce(clientWithFailingOutbox());
      const { req, res } = makeReq();

      await handler(req, res);

      const message = body(res).message as string;
      expect(message).toContain("Your pledge is revoked.");
      expect(message).toContain("Nothing was charged.");
      expect(message).toContain("could not record your confirmation");
      // Still a success envelope: the revocation happened, so no error code is carried.
      // (`successResponse` OMITS the key rather than setting null, hence `?? null`.)
      expect(body(res).error ?? null).toBeNull();
      expect(body(res).success).toBe(true);
      expect(errorSpy).toHaveBeenCalledWith(
        "Pledge communication was not recorded:",
        expect.objectContaining({ pledgeId: "pledge_123", kind: "pledge_revoked" })
      );
      errorSpy.mockRestore();
    });
  });

  /**
   * ═══ Q3 + M2: THE TWO SIDE EFFECTS, AND HOW THE OUTCOME IS REPORTED ═══
   */
  describe("the receipt and the notification are independent", () => {
    it("reports the receipt outcome machine-readably as well as in prose (M2)", async () => {
      const { req, res } = makeReq();

      await handler(req, res);

      // `data` is untouched: it stays the PledgeContract the dashboard consumes.
      expect(body(res).data).toEqual({ id: "pledge_123" });
      // The receipt rides beside the envelope, so a client need not parse English to decide
      // whether to offer "email me a copy". The consent route already answers this shape.
      expect(body(res).receipt).toEqual({ status: expect.any(String) });
    });

    it("a receipt failure still lets the in-app notification run", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      (createBackendServiceRoleClient as jest.Mock).mockReturnValueOnce(clientWithFailingOutbox());
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(body(res).receipt.status).toBe("failed");
      // The notifier was still reached, which is the property under test.
      expect(notifyPledgeRevoked).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledWith(
        "Pledge communication was not recorded:",
        expect.objectContaining({ pledgeId: "pledge_123", kind: "pledge_revoked" })
      );
      errorSpy.mockRestore();
    });

    it("a notification failure still leaves the revocation reported as a success", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      (notifyPledgeRevoked as jest.Mock).mockRejectedValue(new Error("notifications table gone"));
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(body(res).success).toBe(true);
      expect(body(res).data).toEqual({ id: "pledge_123" });
      expect(errorSpy).toHaveBeenCalledWith(
        "Pledge revoked but the in-app notification failed:",
        expect.objectContaining({ pledgeId: "pledge_123", notificationError: expect.any(Error) })
      );
      errorSpy.mockRestore();
    });
  });
});
