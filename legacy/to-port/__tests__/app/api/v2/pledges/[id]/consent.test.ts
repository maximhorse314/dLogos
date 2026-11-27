/** @jest-environment node */
import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/pledges/[id]/consent/route";

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

// The shim carries `message` on BOTH branches. It used to drop it on the success branch,
// which silently made every assertion about a success message unwritable — the exact
// failure `cancel-later.test.ts` documents in its own mock ("replacing them with a shim
// that drops `message` would test the shim"). P3 gives this route a success message that
// changes when a receipt could not be recorded, so the slot has to reach the assertions.
jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown, message?: string) => ({ success: true, data, message, error: null }),
  errorResponse: (error: string, message?: string) => ({ success: false, error, message, data: null }),
}));

jest.mock("@/lib/pledging/http", () => ({
  getAuthenticatedProfileId: jest.fn(),
}));

/**
 * `PledgeConsentPointerError` is compared with `instanceof` by the route, so the mock
 * has to supply a REAL class and the test has to throw an instance of that same class.
 * A plain object with a `name` would slip past the branch and be reported as a generic
 * failure, which is exactly the half-state this route exists to name.
 */
jest.mock("@/lib/pledging/service", () => {
  class PledgeConsentPointerError extends Error {
    readonly consentId: string;
    constructor(consentId: string) {
      super(`Consent ${consentId} was recorded but the pledge pointer was not updated`);
      this.name = "PledgeConsentPointerError";
      this.consentId = consentId;
    }
  }

  /**
   * The lost-race refusal, which is DIFFERENT from the pointer failure above: that one means the
   * write failed, this one means it was correctly refused because the pledge moved. The route has to
   * tell them apart, so the test provides both.
   */
  class PledgeConsentRaceLostError extends Error {
    readonly consentId: string;
    constructor(consentId: string) {
      super("The pledge changed state between validating it and recording the consent");
      this.name = "PledgeConsentRaceLostError";
      this.consentId = consentId;
    }
  }

  return {
    PledgeConsentPointerError,
    PledgeConsentRaceLostError,
    isPledgeConsentRaceLostError: (error: unknown) =>
      Boolean(error) && (error as { name?: string }).name === "PledgeConsentRaceLostError",
    buildConsentMaterialFromPledgeRow: jest.fn(),
    recordPledgeConsent: jest.fn(),
  };
});

jest.mock("@/services/appConfig/pledgeGating", () => ({ getPledgeGating: jest.fn() }));

// Track C's notifier, mocked so this suite can assert the ROUTE's wiring (was it reached?
// with what?) and force a rejection it is contracted never to produce. A contract held by
// another track is not a guarantee held here.
jest.mock("@/lib/notifications/pledgeNotifications", () => ({
  notifyPledgeAffirmed: jest.fn(),
  resolveRecipientAuthId: jest.fn(),
}));

// The marketing tier. `runInBackground` really does swallow rejections, so it is kept real
// in spirit but stubbed to run inline: an un-awaited promise in a test is a leaked handle.
jest.mock("@/services/opsRunner", () => ({
  runInBackground: jest.fn((p: Promise<unknown>) => {
    void Promise.resolve(p).catch(() => undefined);
  }),
  submitSupporterEvent: jest.fn().mockResolvedValue({ success: true }),
}));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import {
  PledgeConsentPointerError,
  buildConsentMaterialFromPledgeRow,
  // Both classes come FROM the mocked module: they are declared inside the factory, because a
  // `jest.mock` call is hoisted above every file-scope declaration and a class up there would still
  // be in its temporal dead zone when the factory runs.
  PledgeConsentRaceLostError,
  recordPledgeConsent,
} from "@/lib/pledging/service";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import {
  notifyPledgeAffirmed,
  resolveRecipientAuthId,
} from "@/lib/notifications/pledgeNotifications";
import { runInBackground, submitSupporterEvent } from "@/services/opsRunner";
import { RESEND_EVENTS } from "@/constants/resend";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const SERVER_TEXT =
  "You pledge $25.00 toward this episode. You direct $23.75 of that amount to Girls Who Code as an earmarked contribution.";

const RENDER_SNAPSHOT = {
  consent_text: SERVER_TEXT,
  consent_text_version: "2.0",
  earmark_cents: 2375,
  beneficiary_assignment_id: "00000000-0000-4000-8000-0000000002a1",
};

/**
 * A pledge row carrying every column a receipt is composed from, and the suite's default: a
 * test about the consent itself must not trip the side effects below it. The minimal row that
 * breaks the receipt is kept for the block that exercises exactly that (`MINIMAL_PLEDGE_ROW`).
 * This shape is what production always has by the time a pledge can be
 * affirmed: `buildConsentMaterialFromPledgeRow` refuses anything less with
 * `consent_terms_unavailable` before this code is reached.
 */
const FULL_PLEDGE_ROW = {
  id: "pledge_123",
  backer_id: "profile-123",
  status: "pending",
  podcast_id: "podcast-1",
  nominee_profile_id: "nominee-1",
  total_amount_cents: 2500,
  earmark_cents: 2375,
  fee_cents: 125,
  recipient_organization_name_snapshot: "Girls Who Code",
  podcast_name_snapshot: "The Daily",
  podcast_slug_snapshot: "the-daily",
  guest_name_snapshot: "Ada Lovelace",
  customer_email: "ada@example.com",
  expires_at: "2026-11-04T03:00:00.000Z",
};

/** Just enough for the consent to be recorded; every side effect below it then fails. */
const MINIMAL_PLEDGE_ROW = { id: "pledge_123", backer_id: "profile-123", status: "pending" };

describe("POST /api/v2/pledges/[id]/consent", () => {
  const maybeSingle = jest.fn();
  const eqBacker = jest.fn(() => ({ maybeSingle }));
  const eqId = jest.fn(() => ({ eq: eqBacker }));
  const select = jest.fn(() => ({ eq: eqId }));
  const from = jest.fn(() => ({ select }));

  /** Every row the route inserts into the outbox, for the succeeding-path assertions. */
  let insertedCommunications: Array<Record<string, unknown>>;

  /**
   * A client on which EVERY side effect succeeds: the profile read resolves, the
   * communications switch reads as on, and the outbox insert returns a row.
   *
   * Written as a table-dispatching factory rather than one chain, because the route touches
   * four tables with three different chain shapes and a single generic mock would silently
   * satisfy a call it should not have received.
   */
  /**
   * Arm the communications switch. `getPledgeGating` is mocked at module scope here, so the
   * working client's `app_configs` branch is bypassed and the switch has to be set on the
   * mock — the client's branch still matters for the suites that exercise the real resolver.
   */
  function armCommunications() {
    (getPledgeGating as jest.Mock).mockResolvedValue({
      savingEnabled: true,
      chargingEnabled: false,
      communicationsEnabled: true,
    });
  }

  function workingClient() {
    return {
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: "profile-123",
                    email: "ada@example.com",
                    first_name: "Ada",
                    last_name: "Lovelace",
                    slug: "ada-lovelace",
                    supabase_user_id: "auth-1",
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "app_configs") {
          return {
            select: () => ({
              in: async () => ({
                data: [
                  { key: "pledge_saving_enabled", value: "true" },
                  { key: "pledge_communications_enabled", value: "true" },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === "podcast_pledge_communications") {
          return {
            insert: (values: Record<string, unknown>) => {
              insertedCommunications.push(values);
              return {
                select: () => ({ single: async () => ({ data: { id: "comm-1" }, error: null }) }),
              };
            },
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
            }),
          };
        }
        return { select };
      },
    };
  }

  /**
   * THE AFFIRMATION WRITES MORE THAN ONE ROW NOW (P4). Alongside the receipt it schedules the three
   * renewal reminders and the lapse notice, future-dated, so a count of EVERY insert answers a
   * different question than these tests are asking. Scoped by kind instead.
   */
  const affirmedInserts = () =>
    insertedCommunications.filter((row) => row.kind === "pledge_affirmed");
  const scheduledInserts = () =>
    insertedCommunications.filter((row) => row.kind !== "pledge_affirmed");

  beforeEach(() => {
    jest.clearAllMocks();
    insertedCommunications = [];
    (resolveRecipientAuthId as jest.Mock).mockResolvedValue("auth-1");
    (notifyPledgeAffirmed as jest.Mock).mockResolvedValue(undefined);
    (runInBackground as jest.Mock).mockImplementation((promise: Promise<unknown>) => {
      void Promise.resolve(promise).catch(() => undefined);
    });
    (submitSupporterEvent as jest.Mock).mockResolvedValue({ success: true });
    // A client whose side-effect reads resolve, with the communications switch off (the
    // gating mock below carries no `communicationsEnabled`), so no outbox row is written.
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(workingClient());
    (getAuthenticatedProfileId as jest.Mock).mockResolvedValue("profile-123");
    maybeSingle.mockResolvedValue({ data: FULL_PLEDGE_ROW, error: null });
    (buildConsentMaterialFromPledgeRow as jest.Mock).mockReturnValue({
      consentText: SERVER_TEXT,
      renderSnapshot: RENDER_SNAPSHOT,
    });
    // P3 widened the return: the receipt cites the affirmation it speaks for, and the
    // marketing event uses the same instant rather than a fresh clock reading.
    (recordPledgeConsent as jest.Mock).mockResolvedValue({
      consentId: "consent-1",
      confirmedAt: "2026-08-12T10:00:00.000Z",
    });
    (getPledgeGating as jest.Mock).mockResolvedValue({ savingEnabled: true, chargingEnabled: false });
  });

  function makeReq(body: Record<string, unknown> = {}) {
    return createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
      query: { id: "pledge_123" },
      body,
      headers: { "user-agent": "jest", "x-forwarded-for": "203.0.113.10" },
    });
  }

  // Recording an affirmation is part of saving, so it stops when saving does: a
  // signed agreement for a pledge the system cannot create is worse than a refusal.
  it("refuses with 503 when the SAVING switch is off, and records nothing", async () => {
    (getPledgeGating as jest.Mock).mockResolvedValue({ savingEnabled: false, chargingEnabled: true });
    const { req, res } = makeReq({ consentText: SERVER_TEXT });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(503);
    const body = JSON.parse(res._getData());
    expect(body.error).toBe("pledge_saving_disabled");
    expect(body.message).toBe("Pledging is paused right now. Nothing was saved and nothing was charged.");
    expect(recordPledgeConsent).not.toHaveBeenCalled();
  });

  it("does NOT require the charging switch (consent is a saving concern)", async () => {
    const { req, res } = makeReq({ consentText: SERVER_TEXT });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(recordPledgeConsent).toHaveBeenCalled();
  });

  /**
   * THE V2 CONTRACT. Under v1 the client posted the amounts, the fee, the recipient
   * name, the split and the rendered sentence, and the route checked them field by
   * field. The hashed artifact was therefore only as trustworthy as that comparison
   * list was complete, and for most of its life it was not.
   */
  describe("the server owns the text", () => {
    it("records the text it derived from the pledge row", async () => {
      const { req, res } = makeReq({ consentText: SERVER_TEXT });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(buildConsentMaterialFromPledgeRow).toHaveBeenCalledWith(
        expect.objectContaining({ id: "pledge_123" })
      );
      expect(recordPledgeConsent).toHaveBeenCalledWith(
        expect.anything(),
        "pledge_123",
        expect.objectContaining({
          consentText: SERVER_TEXT,
          renderSnapshot: RENDER_SNAPSHOT,
          userAgent: "jest",
          ipAddress: "203.0.113.10",
        })
      );
    });

    it("works with no echoed text at all, and still records the server's own", async () => {
      const { req, res } = makeReq({});

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(recordPledgeConsent).toHaveBeenCalledWith(
        expect.anything(),
        "pledge_123",
        expect.objectContaining({ consentText: SERVER_TEXT })
      );
    });

    it("refuses an echoed text that does not match, and records nothing", async () => {
      const { req, res } = makeReq({ consentText: "You pledge $25.00 and we keep all of it." });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(400);
      const body = JSON.parse(res._getData());
      expect(body.error).toBe("consent_payload_mismatch");
      expect(body.message).toMatch(/do not match your pledge/i);
      expect(recordPledgeConsent).not.toHaveBeenCalled();
    });

    /**
     * A v1 client posts its own sentence plus the old numeric fields. The numbers are
     * stripped by zod and ignored; the sentence cannot match the v2 text, so the
     * affirmation is refused. That is the right answer: accepting it would file an
     * affirmation of terms nobody is offering any more.
     */
    it("refuses a v1 client's payload rather than filing it", async () => {
      const { req, res } = makeReq({
        consentText:
          "By confirming, you authorize dLogos to charge $20 later if this episode is verified as released before Oct 4, 2026.",
        sendNowAmountCents: 500,
        sendLaterAmountCents: 2000,
        feeCents: 125,
        recipientOrganizationName: "Girls Who Code",
        expiresAt: "2026-10-04T00:00:00.000Z",
        splitNowPercent: 20,
        splitLaterPercent: 80,
      });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(400);
      expect(JSON.parse(res._getData()).error).toBe("consent_payload_mismatch");
      expect(recordPledgeConsent).not.toHaveBeenCalled();
    });

    // The numbers are no longer an input, so a client cannot move them by sending them.
    it("ignores numeric fields a client sends alongside a matching text", async () => {
      const { req, res } = makeReq({
        consentText: SERVER_TEXT,
        feeCents: 1,
        sendLaterAmountCents: 999_999,
        recipientOrganizationName: "Some Other Charity",
      });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      const recorded = (recordPledgeConsent as jest.Mock).mock.calls[0][2];
      expect(recorded.consentText).toBe(SERVER_TEXT);
      expect(recorded).not.toHaveProperty("feeCents");
      expect(recorded).not.toHaveProperty("recipientOrganizationName");
    });
  });

  /**
   * I2. `recordPledgeConsent` writes the affirmation onto the PLEDGE ROW as well as into the
   * append-only table, so without this gate an affirmation could be filed against a pledge
   * that is already confirmed (and possibly already charged) and silently overwrite the
   * consent columns describing what was armed.
   */
  describe("only a draft may be affirmed", () => {
    it("accepts a pending pledge", async () => {
      maybeSingle.mockResolvedValue({
        data: { ...FULL_PLEDGE_ROW, status: "pending" },
        error: null,
      });
      const { req, res } = makeReq({ consentText: SERVER_TEXT });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(recordPledgeConsent).toHaveBeenCalled();
    });

    it.each(["failed", "expired", "canceled", "refunded"])(
      "refuses a %s pledge and writes nothing",
      async (status) => {
        maybeSingle.mockResolvedValue({
          data: { id: "pledge_123", backer_id: "profile-123", status },
          error: null,
        });
        const { req, res } = makeReq({ consentText: SERVER_TEXT });

        await handler(req, res);

        expect(res._getStatusCode()).toBe(409);
        const body = JSON.parse(res._getData());
        expect(body.error).toBe("consent_not_open");
        expect(body.message).toMatch(/closed/i);
        // The row's consent columns are untouched, which is the whole point.
        expect(recordPledgeConsent).not.toHaveBeenCalled();
      }
    );

    it("refuses an already-confirmed pledge and says so plainly", async () => {
      maybeSingle.mockResolvedValue({
        data: { id: "pledge_123", backer_id: "profile-123", status: "confirmed" },
        error: null,
      });
      const { req, res } = makeReq({ consentText: SERVER_TEXT });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(409);
      const body = JSON.parse(res._getData());
      expect(body.error).toBe("consent_not_open");
      expect(body.message).toMatch(/already confirmed/i);
      expect(recordPledgeConsent).not.toHaveBeenCalled();
    });

    // The gate is on the ROW's status, so it cannot be talked past from the request body.
    it("cannot be bypassed by a status in the request body", async () => {
      maybeSingle.mockResolvedValue({
        data: { id: "pledge_123", backer_id: "profile-123", status: "canceled" },
        error: null,
      });
      const { req, res } = makeReq({ consentText: SERVER_TEXT, status: "pending" });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(409);
      expect(recordPledgeConsent).not.toHaveBeenCalled();
    });
  });

  it("scopes the pledge read to the signed-in backer", async () => {
    const { req, res } = makeReq({ consentText: SERVER_TEXT });

    await handler(req, res);

    expect(eqId).toHaveBeenCalledWith("id", "pledge_123");
    expect(eqBacker).toHaveBeenCalledWith("backer_id", "profile-123");
  });

  it("answers a pledge that is not the caller's with 404", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    const { req, res } = makeReq({ consentText: SERVER_TEXT });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(404);
    expect(JSON.parse(res._getData()).error).toBe("pledge_not_found");
    expect(recordPledgeConsent).not.toHaveBeenCalled();
  });

  /**
   * A draft written before the beneficiary assignment was recorded cannot produce a v2
   * consent. Refusing with "start the pledge again" is honest and actionable; filing an
   * affirmation with a hole where the recipient's identity belongs would not be.
   */
  it("refuses with 409 when the row cannot produce a v2 consent", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    (buildConsentMaterialFromPledgeRow as jest.Mock).mockImplementation(() => {
      throw new Error("Pledge has no recorded beneficiary assignment");
    });
    const { req, res } = makeReq({ consentText: SERVER_TEXT });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(409);
    const body = JSON.parse(res._getData());
    expect(body.error).toBe("consent_terms_unavailable");
    expect(body.message).toMatch(/start the pledge again/i);
    expect(recordPledgeConsent).not.toHaveBeenCalled();
    // The internal reason stays in the log.
    expect(JSON.stringify(body)).not.toContain("beneficiary assignment");
    expect(warnSpy).toHaveBeenCalledWith(
      "Cannot build consent text for pledge:",
      expect.objectContaining({ pledgeId: "pledge_123", buildError: expect.any(Error) })
    );
    warnSpy.mockRestore();
  });

  /**
   * THE HALF-STATE. The consent row exists and is immutable; the pledge just does not
   * point at it. Reported as its own code because a generic 500 reads as "nothing
   * happened", and the fan is told to confirm again, which is safe: the table is
   * append-only and the pointer is set from the newest row.
   */
  describe("when the consent is recorded but the pointer is not", () => {
    let errorSpy: jest.SpyInstance;
    beforeEach(() => {
      (recordPledgeConsent as jest.Mock).mockRejectedValue(new PledgeConsentPointerError("consent-9"));
      errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    });
    afterEach(() => errorSpy.mockRestore());

    it("names the reconciliation instead of reporting a generic failure", async () => {
      const { req, res } = makeReq({ consentText: SERVER_TEXT });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(500);
      const body = JSON.parse(res._getData());
      expect(body.error).toBe("consent_pointer_not_updated");
      expect(body.error).not.toBe("consent_record_failed");
      expect(body.message).toMatch(/recorded but not attached/i);
      expect(body.message).toContain("team@dlogos.xyz");
      expect(errorSpy).toHaveBeenCalledWith(
        "Pledge consent pointer not updated:",
        expect.objectContaining({ pledgeId: "pledge_123", consentId: "consent-9" })
      );
    });

    it("never reports success for a half-written affirmation", async () => {
      const { req, res } = makeReq({ consentText: SERVER_TEXT });

      await handler(req, res);

      expect(JSON.parse(res._getData()).success).toBe(false);
    });
  });

  it("keeps internals off the wire on an unexpected failure", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    (recordPledgeConsent as jest.Mock).mockRejectedValue(
      new Error("connection to db-prod-1.internal refused")
    );
    const { req, res } = makeReq({ consentText: SERVER_TEXT });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body.error).toBe("consent_record_failed");
    expect(JSON.stringify(body)).not.toContain("db-prod-1.internal");
    expect(errorSpy).toHaveBeenCalledWith("Failed to record pledge consent:", expect.any(Error));
    errorSpy.mockRestore();
  });

  /**
   * P3'S LOAD-BEARING INVARIANT: ONCE THE AFFIRMATION IS ON FILE, NOTHING CAN FAIL IT.
   *
   * Not a hypothetical guard. The first version of the P3 wiring put the receipt enqueue and
   * the in-app notification inside the route's outer try, and this suite's own client mock
   * (whose chain has no `maybeSingle` after a single `eq`, which is the shape those reads
   * use) made them throw — turning four passing cases into 500s on requests where the
   * consent row and the pointer had ALREADY been written. A fan would have been told "We
   * could not record your confirmation" about a confirmation that was recorded, and would
   * have confirmed again.
   *
   * The mock's shape is left exactly as it was, deliberately: it reproduces a throwing side
   * effect for free, so these assertions fail the moment the wrapper is removed.
   */
  describe("a failing side effect never fails the affirmation", () => {
    // The suite's original fixture, opted into here: a minimal row and the bare `{ from }`
    // client. Tests below that need a working client or a full row set their own.
    beforeEach(() => {
      maybeSingle.mockResolvedValue({ data: MINIMAL_PLEDGE_ROW, error: null });
      (createBackendServiceRoleClient as jest.Mock).mockReturnValue({ from });
    });

    /** The three side effects the bare client and minimal row break, each logged, never thrown. */
    function expectSideEffectsLogged(errorSpy: jest.SpyInstance) {
      expect(errorSpy).toHaveBeenCalledWith(
        "Could not resolve a pledge receipt recipient:",
        expect.objectContaining({ backerId: "profile-123" })
      );
      expect(errorSpy).toHaveBeenCalledWith(
        "Pledge consent affirmed but its receipt was not recorded:",
        expect.objectContaining({ pledgeId: "pledge_123", consentId: "consent-1" })
      );
      expect(errorSpy).toHaveBeenCalledWith(
        "Pledge consent affirmed but its window emails were not scheduled:",
        expect.objectContaining({ pledgeId: "pledge_123", consentId: "consent-1" })
      );
    }

    it("still answers 200 with recorded:true when the receipt and notification throw", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      const { req, res } = makeReq({ consentText: SERVER_TEXT });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      const body = JSON.parse(res._getData());
      expect(body.success).toBe(true);
      expect(body.data.recorded).toBe(true);
      // The affirmation itself was written before anything below it could fail.
      expect(recordPledgeConsent).toHaveBeenCalled();
      expectSideEffectsLogged(errorSpy);
      errorSpy.mockRestore();
    });

    /**
     * Surfaced, not swallowed. The outbox row IS the receipt, so its absence is reported —
     * in `data` and in the readable `message`, never in the envelope's `error`, which is
     * reserved for a failed request and this request succeeded.
     */
    it("reports the missing receipt in data and in the message, never in error", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      const { req, res } = makeReq({ consentText: SERVER_TEXT });

      await handler(req, res);

      const body = JSON.parse(res._getData());
      expect(body.data.receipt.status).toBe("failed");
      expect(body.error).toBeNull();
      expect(body.message).toContain("Your pledge is confirmed");
      expect(body.message).toContain("team@dlogos.xyz");
      expectSideEffectsLogged(errorSpy);
      errorSpy.mockRestore();
    });

    /**
     * The other direction: with the communications switch off there is no receipt to miss,
     * so the fan is told nothing about one. Announcing a failure would describe a deliberate
     * configuration as a fault.
     */
    /**
     * ═══ Q3: NEITHER SIDE EFFECT MAY SUPPRESS THE OTHER ═══
     *
     * The receipt's context is built from a pledge row that can legitimately lack a snapshot,
     * and `buildAffirmedReceiptContext` throws on exactly that. While both side effects
     * shared one try, that throw silently cancelled the in-app notification too — so one
     * recoverable cause cost the fan BOTH records of something they had just done, and
     * nothing anywhere said so.
     *
     * Both orderings are pinned, because "independent" is a claim about two directions.
     */
    describe("the receipt and the notification cannot suppress each other", () => {
      it("a receipt-context failure still lets the in-app notification run", async () => {
        const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
        // No beneficiary snapshot and no expiry: the receipt context cannot be built.
        maybeSingle.mockResolvedValue({
          data: {
            ...FULL_PLEDGE_ROW,
            recipient_organization_name_snapshot: null,
            expires_at: null,
          },
          error: null,
        });
        (createBackendServiceRoleClient as jest.Mock).mockReturnValue(workingClient());

        const { req, res } = makeReq({ consentText: SERVER_TEXT });
        await handler(req, res);

        const body = JSON.parse(res._getData());
        expect(res._getStatusCode()).toBe(200);
        // The receipt genuinely failed...
        expect(body.data.receipt.status).toBe("failed");
        expect(insertedCommunications).toHaveLength(0);
        // ...and the notifier was still reached, which is the property under test.
        expect(notifyPledgeAffirmed).toHaveBeenCalledTimes(1);
        expect(errorSpy).toHaveBeenCalledWith(
          "Pledge consent affirmed but its receipt was not recorded:",
          expect.objectContaining({ pledgeId: "pledge_123" })
        );
        // No expiry, so the window cannot be scheduled either.
        expect(errorSpy).toHaveBeenCalledWith(
          "Pledge consent affirmed but its window emails were not scheduled:",
          expect.objectContaining({ pledgeId: "pledge_123" })
        );
        errorSpy.mockRestore();
      });

      it("a notification failure still leaves the receipt recorded", async () => {
        const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
        maybeSingle.mockResolvedValue({ data: FULL_PLEDGE_ROW, error: null });
        (createBackendServiceRoleClient as jest.Mock).mockReturnValue(workingClient());
        armCommunications();
        (notifyPledgeAffirmed as jest.Mock).mockRejectedValue(new Error("notifications table gone"));

        const { req, res } = makeReq({ consentText: SERVER_TEXT });
        await handler(req, res);

        const body = JSON.parse(res._getData());
        expect(res._getStatusCode()).toBe(200);
        expect(body.success).toBe(true);
        // The receipt path ran to completion and reported its own real outcome.
        expect(body.data.receipt.status).toBe("enqueued");
        expect(affirmedInserts()).toHaveLength(1);
        expect(errorSpy).toHaveBeenCalledWith(
          "Pledge consent affirmed but the in-app notification failed:",
          expect.objectContaining({ pledgeId: "pledge_123", notificationError: expect.any(Error) })
        );
        errorSpy.mockRestore();
      });
    });

    /**
     * M3. Every other fixture in this block deliberately breaks a side effect, so without
     * this one the SUCCEEDING path is untested and `enqueued` had never been observed end to
     * end through the route.
     */
    it("reports `enqueued` and the plain message when the receipt is written", async () => {
      maybeSingle.mockResolvedValue({ data: FULL_PLEDGE_ROW, error: null });
      (createBackendServiceRoleClient as jest.Mock).mockReturnValue(workingClient());
      armCommunications();

      const { req, res } = makeReq({ consentText: SERVER_TEXT });
      await handler(req, res);

      const body = JSON.parse(res._getData());
      expect(res._getStatusCode()).toBe(200);
      expect(body.data.receipt.status).toBe("enqueued");
      expect(body.message).toBe("Your pledge is confirmed.");

      // The row carries STORED RENDERED CONTENT and cites its consent, which is the whole
      // of D10 in one assertion.
      expect(affirmedInserts()).toHaveLength(1);
      const row = insertedCommunications[0];
      expect(row.kind).toBe("pledge_affirmed");
      expect(row.consent_id).toBe("consent-1");
      expect(row.status).toBe("pending");
      expect(row.idempotency_key).toBe("pledge_affirmed:consent-1");
      expect(row.content_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(String(row.body_text)).toContain("Girls Who Code");
    });

    /**
     * Q4: the MARKETING tier fires from this seam. Track C declared the registry entry, its
     * properties and its segments; without this call nothing ever fires it and the tier ships
     * inert. It is a different tier from the receipt on purpose — fire-and-forget, no money
     * claim — so its failure is inconsequential and its absence is not.
     */
    it("fires CAMPAIGN_PLEDGED from the registry, in the background", async () => {
      maybeSingle.mockResolvedValue({ data: FULL_PLEDGE_ROW, error: null });
      (createBackendServiceRoleClient as jest.Mock).mockReturnValue(workingClient());

      const { req, res } = makeReq({ consentText: SERVER_TEXT });
      await handler(req, res);

      expect(runInBackground).toHaveBeenCalledTimes(1);
      expect(submitSupporterEvent).toHaveBeenCalledTimes(1);

      const submitted = (submitSupporterEvent as jest.Mock).mock.calls[0][0];
      // From the registry, never an inline literal.
      expect(submitted.eventKey).toBe(RESEND_EVENTS.CAMPAIGN_PLEDGED);
      expect(submitted.sourceId).toBe("pledge:pledge_123");
      expect(submitted.payload.email).toBe("ada@example.com");
      expect(submitted.payload.userId).toBe("profile-123");
      // The affirmation's own timestamp, not a fresh clock reading.
      expect(submitted.payload.occurredAt).toBe("2026-08-12T10:00:00.000Z");
      expect(submitted.payload.podcast).toEqual({ slug: "the-daily", name: "The Daily" });
    });

    it("does not fire CAMPAIGN_PLEDGED when there is no address to sync", async () => {
      maybeSingle.mockResolvedValue({
        data: { ...FULL_PLEDGE_ROW, customer_email: null },
        error: null,
      });
      (createBackendServiceRoleClient as jest.Mock).mockReturnValue({
        from: (table: string) => {
          if (table === "profiles") {
            return {
              select: () => ({
                eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
              }),
            };
          }
          if (table === "app_configs") {
            return { select: () => ({ in: async () => ({ data: [], error: null }) }) };
          }
          return { select };
        },
      });

      const { req, res } = makeReq({ consentText: SERVER_TEXT });
      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(submitSupporterEvent).not.toHaveBeenCalled();
    });

    it("says nothing about a receipt when the switch is off", async () => {
      /**
       * A COMPLETE pledge row, unlike the minimal fixture the rest of the suite uses. The
       * receipt context is built before the enqueue is called, so a row missing its
       * beneficiary or expiry throws and reports `failed` — correctly, but for a reason
       * that has nothing to do with the switch. That row shape is unreachable on this
       * route anyway: `buildConsentMaterialFromPledgeRow` refuses it first with
       * `consent_terms_unavailable`, so a pledge that gets as far as being affirmed always
       * carries these columns.
       */
      maybeSingle.mockResolvedValue({
        data: {
          id: "pledge_123",
          backer_id: "profile-123",
          status: "pending",
          total_amount_cents: 2500,
          earmark_cents: 2375,
          fee_cents: 125,
          recipient_organization_name_snapshot: "Girls Who Code",
          podcast_name_snapshot: "The Daily",
          podcast_slug_snapshot: "the-daily",
          guest_name_snapshot: "Ada Lovelace",
          expires_at: "2026-11-04T03:00:00.000Z",
        },
        error: null,
      });

      const profileChain = {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      };
      const configChain = { select: () => ({ in: async () => ({ data: [], error: null }) }) };
      (createBackendServiceRoleClient as jest.Mock).mockReturnValue({
        from: (table: string) => {
          if (table === "profiles") return profileChain;
          if (table === "app_configs") return configChain;
          return { select };
        },
      });

      const { req, res } = makeReq({ consentText: SERVER_TEXT });

      await handler(req, res);

      const body = JSON.parse(res._getData());
      expect(res._getStatusCode()).toBe(200);
      expect(body.data.receipt.status).toBe("disabled");
      expect(body.message).toBe("Your pledge is confirmed.");
    });
  });

  /**
   * STEP 1b: THE WINDOW'S DORMANT EMAILS. The three renewal reminders and the lapse notice are
   * enqueued at the FIRST affirmation with future `next_attempt_at` values, which is the whole
   * scheduling mechanism: a future-dated pending row sits dormant and then sends itself.
   *
   * This call site was the one seam Track C could not close, because this route is in neither
   * track's owned list. Without it a brand-new pledge runs its whole window in silence and lapses
   * with nothing telling the backer that nothing was charged.
   */
  /**
   * STEP 1b: THE WINDOW'S DORMANT EMAILS. The three renewal reminders and the lapse notice are
   * enqueued at the FIRST affirmation with future `next_attempt_at` values, which is the whole
   * scheduling mechanism: a future-dated pending row sits dormant and then sends itself, so this
   * feature needs no cron.
   *
   * This call site was the one seam Track C could not close, because this route is in neither
   * track's owned list. Without it a brand-new pledge runs its whole window in silence and lapses
   * with nothing telling the backer that nothing was charged.
   */
  describe("the window's dormant emails", () => {
    /**
     * `expires_at` is pushed into the future because the scheduler places its rows by counting BACK
     * from the deadline and skips any moment already past. `FULL_PLEDGE_ROW`'s fixed date has since
     * gone by, which would make every reminder legitimately skipped and the assertions vacuous.
     */
    const scheduled = {
      ...FULL_PLEDGE_ROW,
      expires_at: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
    };

    beforeEach(() => {
      maybeSingle.mockResolvedValue({ data: scheduled, error: null });
      (createBackendServiceRoleClient as jest.Mock).mockReturnValue(workingClient());
      armCommunications();
    });

    it("schedules the reminders and the lapse notice alongside the receipt", async () => {
      const { req, res } = makeReq({ consentText: SERVER_TEXT });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      const kinds = scheduledInserts().map((row) => row.kind);
      expect(kinds).toContain("pledge_renewal_reminder");
      expect(kinds).toContain("pledge_expired");
      // The receipt is still exactly one row: the scheduling rides beside it, not instead of it.
      expect(affirmedInserts()).toHaveLength(1);
    });

    it("dates every scheduled row in the future, so none of them sends now", async () => {
      const { req, res } = makeReq({ consentText: SERVER_TEXT });

      await handler(req, res);

      const now = Date.now();
      expect(scheduledInserts().length).toBeGreaterThan(0);
      for (const row of scheduledInserts()) {
        expect(new Date(row.next_attempt_at as string).getTime()).toBeGreaterThan(now);
      }
    });

    /**
     * ══ THE AFFIRMATION IS ON FILE BEFORE THIS RUNS. ══ Guarded alone, like its siblings: a
     * scheduling failure costs the scheduling only, never the affirmation and never the receipt.
     *
     * A pledge with no expiry is the cheapest REAL failure the scheduler has, since it cannot place
     * dated rows without a deadline. Induced through the data rather than by mocking a module this
     * suite deliberately runs for real.
     */
    it("still answers 200 with the receipt when scheduling cannot run", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      maybeSingle.mockResolvedValue({ data: { ...FULL_PLEDGE_ROW, expires_at: null }, error: null });
      const { req, res } = makeReq({ consentText: SERVER_TEXT });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(scheduledInserts()).toHaveLength(0);
      expect(errorSpy).toHaveBeenCalledWith(
        "Pledge consent affirmed but its window emails were not scheduled:",
        expect.objectContaining({ pledgeId: "pledge_123", consentId: "consent-1" })
      );
      errorSpy.mockRestore();
    });
  });

  /**
   * A LOST RACE IS NOT A FAILURE, and the difference is what the fan is told to do.
   *
   * `recordPledgeConsent` refuses when the pledge moved underneath it, so nothing was written. Left
   * unmapped this fell to the generic 500 and said "please try again" — the wrong advice for both of
   * its real causes: a pledge revoked or closed a moment ago, where retrying cannot succeed, and a
   * double-submitted confirm, where the first one already worked.
   */
  describe("when the pledge moves while the consent is being recorded", () => {
    it("answers 409 with its own code and never tells the fan to try again", async () => {
      const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
      (recordPledgeConsent as jest.Mock).mockRejectedValue(
        new PledgeConsentRaceLostError("consent-new")
      );
      const { req, res } = makeReq({ consentText: SERVER_TEXT });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(409);
      const body = JSON.parse(res._getData());
      expect(body.error).toBe("consent_race_lost");
      expect(body.message).toMatch(/nothing was recorded and nothing was charged/i);
      expect(body.message).not.toMatch(/try again/i);
      expect(warnSpy).toHaveBeenCalledWith("Pledge consent lost a race and was not recorded:", {
        pledgeId: "pledge_123",
        consentId: "consent-new",
      });
      warnSpy.mockRestore();
    });

    /** Distinct from the POINTER failure, which really is a 500 and really does say confirm again. */
    it("is not confused with the pointer failure", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      (recordPledgeConsent as jest.Mock).mockRejectedValue(new PledgeConsentPointerError("consent-new"));
      const { req, res } = makeReq({ consentText: SERVER_TEXT });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(500);
      expect(JSON.parse(res._getData()).error).toBe("consent_pointer_not_updated");
      expect(errorSpy).toHaveBeenCalledWith(
        "Pledge consent pointer not updated:",
        expect.objectContaining({ pledgeId: "pledge_123", consentId: "consent-new" })
      );
      errorSpy.mockRestore();
    });
  });

  /**
   * Where the pledge came from (ref, utm tags, landing page). It is reporting data that rides
   * on the consent_affirmed event, so it can never be the reason a confirmation fails.
   */
  describe("attribution", () => {
    const ATTRIBUTION = {
      ref: "AB12CD",
      utm_source: "newsletter",
      utm_campaign: "oct-call",
      landing_path: "/podcasts/jre/guests/saylor",
      captured_at: "2026-10-07T10:00:00.000Z",
    };

    it("passes a well-formed attribution through to the consent record", async () => {
      const { req, res } = makeReq({ consentText: SERVER_TEXT, attribution: ATTRIBUTION });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(recordPledgeConsent).toHaveBeenCalledWith(
        expect.anything(),
        "pledge_123",
        expect.objectContaining({ attribution: ATTRIBUTION })
      );
    });

    it("still confirms the pledge when the attribution is malformed, and records none", async () => {
      const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
      const { req, res } = makeReq({
        consentText: SERVER_TEXT,
        attribution: { landing_path: 42, ref: ["not", "a", "string"] },
      });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      const input = (recordPledgeConsent as jest.Mock).mock.calls[0][2];
      expect(input.attribution).toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith(
        "Pledge consent attribution dropped:",
        expect.objectContaining({ pledgeId: "pledge_123" })
      );
      warnSpy.mockRestore();
    });
  });
});
