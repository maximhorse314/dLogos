/** @jest-environment node */
import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import Stripe from "stripe";
import * as handlerRoute from "@/app/api/v2/podcasts/[id]/pledge/route";

jest.mock("stripe", () => {
  const paymentIntents = { create: jest.fn(), update: jest.fn() };
  const setupIntents = { create: jest.fn(), update: jest.fn(), retrieve: jest.fn() };

  const StripeMock = jest.fn().mockImplementation(() => ({ paymentIntents, setupIntents }));
  Object.assign(StripeMock, { __mock: { paymentIntents, setupIntents } });

  return { __esModule: true, default: StripeMock };
});

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/lib/pledging/http", () => ({ getAuthenticatedProfileId: jest.fn() }));

jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (error: string, message?: string) => ({ success: false, error, message, data: null }),
}));

jest.mock("@/lib/pledging/service", () => ({
  attachSetupIntentToDraft: jest.fn(),
  createOrUpdatePendingPledgeDraft: jest.fn(),
  ensureStripeCustomerForProfile: jest.fn(),
  fetchPodcastPledgeContext: jest.fn(),
}));

// The set is mocked; the pick between its members is the real rule.
jest.mock("@/lib/pledging/beneficiary", () => ({
  resolveBeneficiaries: jest.fn(),
  pickBeneficiary: jest.requireActual("@/lib/pledging/beneficiary").pickBeneficiary,
}));

jest.mock("@/lib/pledging/attempts", () => ({
  reserveChargeAttempt: jest.fn(),
  recordChargeAttemptIntent: jest.fn(),
}));

jest.mock("@/services/appConfig/pledgeGating", () => ({ getPledgeGating: jest.fn() }));

jest.mock("@/lib/nomination/hasSignedNomination", () => ({
  hasSignedNomination: jest.fn(),
  resolveSignerIdentity: jest.fn(),
}));

import { pledgeRequestErrors } from "@/lib/pledging/errors";

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import {
  attachSetupIntentToDraft,
  createOrUpdatePendingPledgeDraft,
  ensureStripeCustomerForProfile,
  fetchPodcastPledgeContext,
} from "@/lib/pledging/service";
import { resolveBeneficiaries as resolveBeneficiary } from "@/lib/pledging/beneficiary";
import { recordChargeAttemptIntent, reserveChargeAttempt } from "@/lib/pledging/attempts";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { hasSignedNomination, resolveSignerIdentity } from "@/lib/nomination/hasSignedNomination";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const stripeMock = (
  Stripe as unknown as {
    __mock: {
      paymentIntents: { create: jest.Mock; update: jest.Mock };
      setupIntents: { create: jest.Mock; update: jest.Mock; retrieve: jest.Mock };
    };
  }
).__mock;

const ORG_ID = "00000000-0000-4000-8000-000000000101";
const ATTEMPT_KEY = "11111111-1111-4111-8111-111111111111";
const ASSIGNMENT_ID = "00000000-0000-4000-8000-0000000002a1";

const ORG = {
  id: ORG_ID,
  name: "Girls Who Code",
  website_url: "https://girlswhocode.com",
  display_description: "Closing the gender gap in technology.",
  ein: "12-3456789",
  is_active: true,
  is_501c3_verified: true,
  total_raised_cents: 0,
};

const BENEFICIARY = {
  assignment_id: ASSIGNMENT_ID,
  set_by_role: "admin" as const,
  is_podcast_default: false,
  organization: ORG,
  organization_name_snapshot: ORG.name,
  organization_ein_snapshot: ORG.ein,
};

function makeReq(body: Record<string, unknown> = {}) {
  return createMocks<NextApiRequest, NextApiResponse>({
    method: "POST" as RequestMethod,
    query: { id: "podcast-123" },
    body: {
      total_amount_cents: 2500,
      attempt_key: ATTEMPT_KEY,
      x_handle: "lexfridman",
      is_public: true,
      ...body,
    },
  });
}

function noStripeIntentsCreated() {
  expect(stripeMock.setupIntents.create).not.toHaveBeenCalled();
  expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled();
}

describe("POST /api/v2/podcasts/[id]/pledge", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({});
    (getPledgeGating as jest.Mock).mockResolvedValue({ savingEnabled: true, chargingEnabled: false });
    (getAuthenticatedProfileId as jest.Mock).mockResolvedValue("profile-123");
    (fetchPodcastPledgeContext as jest.Mock).mockResolvedValue({
      podcastId: "podcast-123",
      podcastName: "My Podcast",
      podcastSlug: "my-podcast",
      nomineeProfileId: "nominee-profile-1",
      guestXHandle: "@lexfridman",
      guestName: "Lex Fridman",
    });
    (resolveSignerIdentity as jest.Mock).mockResolvedValue({
      profileId: "profile-123",
      email: "fan@example.com",
    });
    (hasSignedNomination as jest.Mock).mockResolvedValue(true);
    (resolveBeneficiary as jest.Mock).mockResolvedValue([BENEFICIARY]);
    (ensureStripeCustomerForProfile as jest.Mock).mockResolvedValue({
      stripeCustomerId: "cus_123",
      profile: { id: "profile-123", email: "fan@example.com", first_name: "Fan", last_name: "User" },
    });
    (createOrUpdatePendingPledgeDraft as jest.Mock).mockResolvedValue({
      id: "pledge_123",
      expires_at: "2026-10-04T00:00:00.000Z",
      consent_text_snapshot: "You pledge $25.00 toward this episode. ...",
      /**
       * The draft is what carries the assignment id into the Stripe metadata, not the
       * resolver's answer. A nomination inheriting the show-level or global default
       * resolves with NO assignment id; the draft chokepoint materializes the row, so
       * the id that exists is the draft's.
       */
      beneficiary_assignment_id: ASSIGNMENT_ID,
    });
    (reserveChargeAttempt as jest.Mock).mockResolvedValue({
      id: "attempt-1",
      pledge_id: "pledge_123",
      purpose: "setup",
      attempt_key: ATTEMPT_KEY,
      stripe_intent_id: null,
      status: "reserved",
      reused: false,
    });
    (recordChargeAttemptIntent as jest.Mock).mockResolvedValue(undefined);
    (attachSetupIntentToDraft as jest.Mock).mockResolvedValue(undefined);
    stripeMock.setupIntents.create.mockResolvedValue({ id: "seti_123", client_secret: "seti_secret_123" });
    stripeMock.setupIntents.retrieve.mockResolvedValue({
      id: "seti_123",
      client_secret: "seti_secret_123",
    });
  });

  describe("verified pledge ownership", () => {
    it("rejects an unverified identity before any pledge or Stripe write", async () => {
      (getAuthenticatedProfileId as jest.Mock).mockRejectedValue(new Error("Authentication required"));
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(401);
      expect(createOrUpdatePendingPledgeDraft).not.toHaveBeenCalled();
      expect(ensureStripeCustomerForProfile).not.toHaveBeenCalled();
      expect(reserveChargeAttempt).not.toHaveBeenCalled();
      noStripeIntentsCreated();
    });
  });

  /**
   * P5-R2's vote gate. Enumerated rather than sampled: every property the gate has to hold
   * is one a reviewer would otherwise have to take on trust, and the boost precedent for a
   * server-side gate does not exist (boost-checkout.ts is requireAuth: false).
   */
  describe("the vote gate (P5-R2)", () => {
    it("refuses with a stable code and a sentence the fan can act on", async () => {
      (hasSignedNomination as jest.Mock).mockResolvedValue(false);
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(409);
      const body = JSON.parse(res._getData());
      expect(body.success).toBe(false);
      expect(body.error).toBe("pledge_vote_required");
      // Names the way out. A gate that says only "not allowed" teaches nothing.
      expect(body.message).toBe("Vote for this nomination first, then you can pledge.");
    });

    it("refuses BEFORE Stripe, before the draft, and before the reservation", async () => {
      (hasSignedNomination as jest.Mock).mockResolvedValue(false);
      const { req, res } = makeReq();

      await handler(req, res);

      noStripeIntentsCreated();
      expect(ensureStripeCustomerForProfile).not.toHaveBeenCalled();
      expect(createOrUpdatePendingPledgeDraft).not.toHaveBeenCalled();
      expect(reserveChargeAttempt).not.toHaveBeenCalled();
      // The beneficiary read is a DB round trip a refused request has no business making.
      expect(resolveBeneficiary).not.toHaveBeenCalled();
    });

    it("checks the RESOLVED nominee, not the identifier the request sent", async () => {
      // The request says "lexfridman"; the context resolved it to a profile id. Checking
      // the raw identifier would duplicate the context resolver and would not work for a
      // slug or an X-less nominee.
      const { req, res } = makeReq({ x_handle: "lexfridman" });

      await handler(req, res);

      expect(hasSignedNomination).toHaveBeenCalledWith(expect.anything(), {
        podcastId: "podcast-123",
        nomineeProfileId: "nominee-profile-1",
        identity: { profileId: "profile-123", email: "fan@example.com" },
      });
    });

    it("passes BOTH identity axes, because signer_id may be null on a real signature", async () => {
      const { req, res } = makeReq();

      await handler(req, res);

      expect(resolveSignerIdentity).toHaveBeenCalledWith(expect.anything(), "profile-123");
      const identity = (hasSignedNomination as jest.Mock).mock.calls[0][1].identity;
      expect(identity.profileId).toBe("profile-123");
      expect(identity.email).toBe("fan@example.com");
    });

    it("admits a fan who has voted and lets the pledge through", async () => {
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(stripeMock.setupIntents.create).toHaveBeenCalledTimes(1);
    });

    /**
     * A broken read must not read as "has not voted". Telling a fan who HAS voted to go and
     * vote is an instruction they cannot follow, so the helper throws and this route answers
     * 500 -- keeping the actionable 409 for the fan who genuinely has not.
     */
    it("answers 500, not the vote refusal, when the has-voted read fails", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      (hasSignedNomination as jest.Mock).mockRejectedValue(new Error("connection reset"));
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(500);
      const body = JSON.parse(res._getData());
      expect(body.error).toBe("pledge_preparation_failed");
      expect(body.error).not.toBe("pledge_vote_required");
      noStripeIntentsCreated();
      expect(errorSpy).toHaveBeenCalledWith("Error preparing pledge:", expect.any(Error));
      errorSpy.mockRestore();
    });

    it("runs AFTER the saving kill-switch, so a paused system never reads a signature", async () => {
      (getPledgeGating as jest.Mock).mockResolvedValue({ savingEnabled: false, chargingEnabled: false });
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(503);
      expect(hasSignedNomination).not.toHaveBeenCalled();
    });
  });

  describe("the saving kill-switch", () => {
    it("refuses with 503 and touches NOTHING when saving is off", async () => {
      (getPledgeGating as jest.Mock).mockResolvedValue({ savingEnabled: false, chargingEnabled: true });
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(503);
      const body = JSON.parse(res._getData());
      expect(body.error).toBe("pledge_saving_disabled");
      expect(body.message).toBe("Pledging is paused right now. Nothing was saved and nothing was charged.");

      // The whole point of gating first: no intent, no draft, no reservation.
      noStripeIntentsCreated();
      expect(createOrUpdatePendingPledgeDraft).not.toHaveBeenCalled();
      expect(reserveChargeAttempt).not.toHaveBeenCalled();
    });

    it("refuses when the gate cannot be resolved (fail closed reaches the route)", async () => {
      // getPledgeGating never rejects; it resolves closed. Asserted here so the
      // route is not written to depend on a throw it will never see.
      (getPledgeGating as jest.Mock).mockResolvedValue({ savingEnabled: false, chargingEnabled: false });
      const { req, res } = makeReq();
      await handler(req, res);
      expect(res._getStatusCode()).toBe(503);
    });

    it("proceeds when saving is on, and does NOT require charging to be on", async () => {
      (getPledgeGating as jest.Mock).mockResolvedValue({ savingEnabled: true, chargingEnabled: false });
      const { req, res } = makeReq();
      await handler(req, res);
      expect(res._getStatusCode()).toBe(200);
    });
  });

  describe("conditional-only (D1)", () => {
    it.each([
      [100, 0],
      [20, 80],
      [50, 50],
    ])("rejects the %i/%i split with 400 before any Stripe call", async (now, later) => {
      const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
      const { req, res } = makeReq({ split_now_percent: now, split_later_percent: later });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(400);
      expect(JSON.parse(res._getData()).error).toBe("invalid_pledge_request");
      noStripeIntentsCreated();
      expect(warnSpy).toHaveBeenCalledWith(
        "Rejected pledge request:",
        expect.objectContaining({ podcastId: "podcast-123" })
      );
      warnSpy.mockRestore();
    });

    it("accepts an omitted split and always creates a SetupIntent, never a PaymentIntent", async () => {
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(stripeMock.setupIntents.create).toHaveBeenCalledTimes(1);
      expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled();
      expect(stripeMock.setupIntents.create).toHaveBeenCalledWith(
        expect.objectContaining({
          customer: "cus_123",
          usage: "off_session",
          metadata: expect.objectContaining({ flow_phase: "setup_only" }),
        }),
        expect.objectContaining({ idempotencyKey: ATTEMPT_KEY })
      );
      expect(JSON.parse(res._getData()).data.intent_type).toBe("setup");
    });

    it("rejects a missing attempt key", async () => {
      const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
      const { req, res } = makeReq({ attempt_key: undefined });
      await handler(req, res);
      expect(res._getStatusCode()).toBe(400);
      noStripeIntentsCreated();
      expect(warnSpy).toHaveBeenCalledWith("Rejected pledge request:", {
        podcastId: "podcast-123",
        issues: ["attempt_key: Required"],
      });
      warnSpy.mockRestore();
    });
  });

  describe("ordering (S5)", () => {
    it("writes the draft BEFORE creating the intent", async () => {
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      const draftOrder = (createOrUpdatePendingPledgeDraft as jest.Mock).mock.invocationCallOrder[0];
      const reserveOrder = (reserveChargeAttempt as jest.Mock).mock.invocationCallOrder[0];
      const intentOrder = stripeMock.setupIntents.create.mock.invocationCallOrder[0];
      expect(draftOrder).toBeLessThan(reserveOrder);
      expect(reserveOrder).toBeLessThan(intentOrder);
    });

    it("leaves a saved draft (never a draftless intent) when Stripe fails", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      stripeMock.setupIntents.create.mockRejectedValue(new Error("card_declined at Stripe"));
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(500);
      // The pledge row exists and is findable; the old order left an intent at
      // Stripe that no row pointed at.
      expect(createOrUpdatePendingPledgeDraft).toHaveBeenCalledTimes(1);
      // And the raw Stripe message never reaches the client.
      const body = JSON.parse(res._getData());
      expect(body.error).toBe("pledge_preparation_failed");
      expect(JSON.stringify(body)).not.toContain("card_declined");
      expect(errorSpy).toHaveBeenCalledWith("Error preparing pledge:", expect.any(Error));
      errorSpy.mockRestore();
    });

    it("sets metadata.pledge_id at CREATION, so the webhook can match without the follow-up write", async () => {
      const { req, res } = makeReq();

      await handler(req, res);

      expect(stripeMock.setupIntents.create).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({ pledge_id: "pledge_123" }),
        }),
        expect.anything()
      );
    });

    it("binds the intent to both the reservation and the draft", async () => {
      const { req, res } = makeReq();

      await handler(req, res);

      expect(recordChargeAttemptIntent).toHaveBeenCalledWith(expect.anything(), ATTEMPT_KEY, "seti_123");
      expect(attachSetupIntentToDraft).toHaveBeenCalledWith(expect.anything(), "pledge_123", "seti_123");
    });
  });

  describe("idempotency (S6, S17)", () => {
    it("creates ONE Stripe intent when the same attempt key is submitted twice", async () => {
      const first = makeReq();
      await handler(first.req, first.res);
      expect(first.res._getStatusCode()).toBe(200);

      // Second submit: the unique index rejected the insert, so the reservation
      // comes back reused with the intent it already made.
      (reserveChargeAttempt as jest.Mock).mockResolvedValue({
        id: "attempt-1",
        pledge_id: "pledge_123",
        purpose: "setup",
        attempt_key: ATTEMPT_KEY,
        stripe_intent_id: "seti_123",
        status: "reserved",
        reused: true,
      });

      const second = makeReq();
      await handler(second.req, second.res);

      expect(second.res._getStatusCode()).toBe(200);
      expect(stripeMock.setupIntents.create).toHaveBeenCalledTimes(1);
      expect(stripeMock.setupIntents.retrieve).toHaveBeenCalledWith("seti_123");
      // Same secret both times, so the client can resume the very same card entry.
      expect(JSON.parse(second.res._getData()).data.client_secret).toBe("seti_secret_123");
    });

    // The crash-recovery case, and the reason the Stripe idempotency key is passed
    // even though a reservation exists: the key was claimed but the process died
    // before the intent id was recorded, so we cannot know from our own data whether
    // Stripe already made one. Retrying with the same key lets Stripe answer that.
    it("retries through Stripe's own idempotency when a reservation was claimed but never bound", async () => {
      (reserveChargeAttempt as jest.Mock).mockResolvedValue({
        id: "attempt-1",
        pledge_id: "pledge_123",
        purpose: "setup",
        attempt_key: ATTEMPT_KEY,
        stripe_intent_id: null,
        status: "reserved",
        reused: true,
      });
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(stripeMock.setupIntents.retrieve).not.toHaveBeenCalled();
      expect(stripeMock.setupIntents.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ idempotencyKey: ATTEMPT_KEY })
      );
    });

    it("reserves against the pledge id from OUR draft, never from the request body", async () => {
      const { req, res } = makeReq({ pledge_id: "someone-elses-pledge" });

      await handler(req, res);

      expect(reserveChargeAttempt).toHaveBeenCalledWith(expect.anything(), {
        pledgeId: "pledge_123",
        purpose: "setup",
        attemptKey: ATTEMPT_KEY,
      });
    });

    it("surfaces a refused reservation as a failure rather than charging on", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      (reserveChargeAttempt as jest.Mock).mockRejectedValue(new Error("That attempt key is already in use"));
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(500);
      noStripeIntentsCreated();
      expect(errorSpy).toHaveBeenCalledWith("Error preparing pledge:", expect.any(Error));
      errorSpy.mockRestore();
    });
  });

  /**
   * D4. The single most important property of this route after P2: where the earmarked
   * money goes is not an input.
   */
  describe("the beneficiary is the server's to decide", () => {
    it("resolves it from the nomination and ignores anything the client sends", async () => {
      const { req, res } = makeReq({ recipient_organization_id: "99999999-9999-4999-8999-999999999999" });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(resolveBeneficiary).toHaveBeenCalledWith(
        expect.anything(),
        "podcast-123",
        "nominee-profile-1"
      );
      // The draft is written from the RESOLVER's assignment, not the body's uuid.
      expect(createOrUpdatePendingPledgeDraft).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ beneficiary: BENEFICIARY })
      );
      const metadata = stripeMock.setupIntents.create.mock.calls[0][0].metadata;
      expect(metadata.recipient_organization_id).toBe(ORG_ID);
      expect(metadata.beneficiary_assignment_id).toBe(ASSIGNMENT_ID);
    });

    /**
     * RESTATED IN P5, not relaxed. This test used to assert that a nominee-less
     * ("podcast-level") pledge resolved the podcast-level beneficiary default, and its
     * intent was that `resolveBeneficiary` receives the resolved nominee -- including
     * `null` -- rather than deriving it itself.
     *
     * P5-R2's gate makes that path unreachable through this route: every pledge surface P5
     * ships is per-nomination, a vote gate has nothing to check when there is no
     * nomination, and recording money against a show through a route whose only UI is
     * per-nomination would be allowing a product by omission. The threading the old test
     * cared about is still pinned by "resolves the beneficiary only after the nominee has
     * resolved" below; what changed is that the nominee-less case now refuses.
     */
    it("refuses a nominee-less pledge before it reads a beneficiary", async () => {
      (fetchPodcastPledgeContext as jest.Mock).mockResolvedValue({
        podcastId: "podcast-123",
        podcastName: "My Podcast",
        podcastSlug: "my-podcast",
        nomineeProfileId: null,
        guestXHandle: null,
        guestName: "Guest",
      });
      const { req, res } = makeReq({ x_handle: undefined });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(400);
      const body = JSON.parse(res._getData());
      expect(body.error).toBe("pledge_nominee_required");
      expect(body.message).toContain("which nomination this pledge is for");
      expect(resolveBeneficiary).not.toHaveBeenCalled();
      noStripeIntentsCreated();
      expect(createOrUpdatePendingPledgeDraft).not.toHaveBeenCalled();
    });

    // It needs the RESOLVED nominee, so it cannot run beside the context read. Pinned
    // because parallelising it back would resolve the beneficiary for the wrong
    // nomination (or for none).
    it("resolves the beneficiary only after the nominee has resolved", async () => {
      const { req, res } = makeReq();

      await handler(req, res);

      const contextOrder = (fetchPodcastPledgeContext as jest.Mock).mock.invocationCallOrder[0];
      const beneficiaryOrder = (resolveBeneficiary as jest.Mock).mock.invocationCallOrder[0];
      expect(contextOrder).toBeLessThan(beneficiaryOrder);
    });
  });

  // O1. The amount is the one number the fan chose, so the refusal names the range.
  describe("amount bounds (O1)", () => {
    it.each([
      ["below the floor", 99],
      ["above the ceiling", 25_000_001],
    ])("refuses an amount %s with the range, before any Stripe call", async (_label, amount) => {
      const { req, res } = makeReq({ total_amount_cents: amount });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(400);
      const body = JSON.parse(res._getData());
      expect(body.error).toBe("pledge_amount_out_of_range");
      expect(body.message).toContain("$1");
      expect(body.message).toContain("$250,000");
      // Never a rate: below $10 the real fee rate exceeds 5%.
      expect(body.message).not.toContain("%");
      noStripeIntentsCreated();
      expect(createOrUpdatePendingPledgeDraft).not.toHaveBeenCalled();
    });

    it("accepts a five-figure pledge the old $1,000 ceiling refused", async () => {
      const { req, res } = makeReq({ total_amount_cents: 100_001 });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
    });

    // A non-amount schema failure keeps the generic answer: those paths are a stale or
    // broken client, not something a fan can correct by typing a different number.
    it("keeps the generic refusal for a non-amount schema failure", async () => {
      const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
      const { req, res } = makeReq({ attempt_key: "not-a-uuid" });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(400);
      expect(JSON.parse(res._getData()).error).toBe("invalid_pledge_request");
      expect(warnSpy).toHaveBeenCalledWith(
        "Rejected pledge request:",
        expect.objectContaining({ podcastId: "podcast-123" })
      );
      warnSpy.mockRestore();
    });
  });

  // O3. The toggle reaches the draft, replacing the value that used to be hardcoded.
  describe("anonymity (O3)", () => {
    it.each([true, false])("threads is_public=%s to the draft", async (isPublic) => {
      const { req, res } = makeReq({ is_public: isPublic });

      await handler(req, res);

      expect(createOrUpdatePendingPledgeDraft).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ isPublic })
      );
      expect(stripeMock.setupIntents.create.mock.calls[0][0].metadata.is_public).toBe(String(isPublic));
    });

    it("defaults to public when the client omits it", async () => {
      const { req, res } = makeReq({ is_public: undefined });

      await handler(req, res);

      expect(createOrUpdatePendingPledgeDraft).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ isPublic: true })
      );
    });
  });

  // The client can render the operative sentence instead of composing it a second time.
  it("returns the server's own consent text with the prepared intent", async () => {
    const { req, res } = makeReq();

    await handler(req, res);

    expect(JSON.parse(res._getData()).data.consent_text).toContain("You pledge $25.00");
  });

  describe("identity (S9)", () => {
    it("passes the resolved nominee profile id to the draft", async () => {
      const { req, res } = makeReq();

      await handler(req, res);

      expect(createOrUpdatePendingPledgeDraft).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          nomineeProfileId: "nominee-profile-1",
          guestXHandle: "@lexfridman",
        })
      );
    });

    it("supports an X-less nominee (profile id present, handle null)", async () => {
      (fetchPodcastPledgeContext as jest.Mock).mockResolvedValue({
        podcastId: "podcast-123",
        podcastName: "My Podcast",
        podcastSlug: "my-podcast",
        nomineeProfileId: "nominee-profile-2",
        guestXHandle: null,
        guestName: "Jamie Lee Curtis",
      });
      const { req, res } = makeReq({ x_handle: "jamie-lee-curtis-1a2b3c" });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(createOrUpdatePendingPledgeDraft).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ nomineeProfileId: "nominee-profile-2", guestXHandle: null })
      );
    });
  });

  /**
   * These four are DETERMINISTIC: retrying produces the identical answer every time.
   * Collapsing them into a 500 "please try again" told the fan something false and
   * invited them to keep hammering a request that cannot succeed.
   */
  describe("deterministic refusals are not 500s", () => {
    it.each([
      ["pledging switched off for the show", "pledgingNotEnabled", 400, "pledge_not_enabled_for_podcast"],
      ["an unknown podcast", "podcastNotFound", 404, "podcast_not_found"],
      ["an unresolvable nominee", "nomineeNotFound", 404, "nominee_not_found"],
    ] as const)("answers %s with %s", async (_label, factory, status, code) => {
      (fetchPodcastPledgeContext as jest.Mock).mockRejectedValue(pledgeRequestErrors[factory]());
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(status);
      const body = JSON.parse(res._getData());
      expect(body.error).toBe(code);
      expect(body.message).toBeTruthy();
      expect(body.message).not.toMatch(/try again/i);
      noStripeIntentsCreated();
    });

    /**
     * D4/S21. The old shape of this test asked what happens when the FAN's chosen
     * organization is unavailable, and there is no such thing any more: the beneficiary
     * comes from the nomination. What is left is a nomination with no usable recipient,
     * which is equally deterministic and equally not a 500.
     */
    it("pledges to the beneficiary the fan picked, when it is one of the nomination's", async () => {
      const SECOND = {
        ...BENEFICIARY,
        assignment_id: "33333333-3333-4333-8333-333333333333",
        position: 2,
        organization: { ...ORG, id: "44444444-4444-4444-8444-444444444444", name: "Second Cause" },
        organization_name_snapshot: "Second Cause",
      };
      (resolveBeneficiary as jest.Mock).mockResolvedValue([BENEFICIARY, SECOND]);
      const { req, res } = makeReq({ beneficiary_organization_id: SECOND.organization.id });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(createOrUpdatePendingPledgeDraft).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ beneficiary: SECOND, beneficiaries: [BENEFICIARY, SECOND] })
      );
    });

    it("refuses a beneficiary that is not one of the nomination's, rather than swapping in the primary", async () => {
      const { req, res } = makeReq({ beneficiary_organization_id: "99999999-9999-4999-8999-999999999999" });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(409);
      expect(JSON.parse(res._getData()).error).toBe("pledge_beneficiary_not_offered");
      noStripeIntentsCreated();
      expect(createOrUpdatePendingPledgeDraft).not.toHaveBeenCalled();
    });

    it("answers a nomination with no usable beneficiary with pledge_no_beneficiary", async () => {
      (resolveBeneficiary as jest.Mock).mockRejectedValue(pledgeRequestErrors.noBeneficiary());
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(404);
      const body = JSON.parse(res._getData());
      expect(body.error).toBe("pledge_no_beneficiary");
      expect(body.message).toBe("This nomination is not accepting pledges yet.");
      expect(body.message).not.toMatch(/try again/i);
      // And no card was set up for a pledge that has nowhere to send its earmark.
      noStripeIntentsCreated();
      expect(createOrUpdatePendingPledgeDraft).not.toHaveBeenCalled();
    });

    it("still answers a genuinely unexpected failure with a 500 and no internals", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      (fetchPodcastPledgeContext as jest.Mock).mockRejectedValue(
        new Error("connection to db-prod-1.internal refused")
      );
      const { req, res } = makeReq();

      await handler(req, res);

      expect(res._getStatusCode()).toBe(500);
      const body = JSON.parse(res._getData());
      expect(body.error).toBe("pledge_preparation_failed");
      expect(JSON.stringify(body)).not.toContain("db-prod-1.internal");
      expect(errorSpy).toHaveBeenCalledWith("Error preparing pledge:", expect.any(Error));
      errorSpy.mockRestore();
    });
  });
});
