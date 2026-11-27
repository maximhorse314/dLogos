/** @jest-environment node */
/**
 * The pledge and boost steps' Server Actions on the real `guard` + `callService`: the pair
 * re-resolved from slugs, the fan's Supabase token verified (never the cookie) for a pledge, each
 * route's rate limit on its per-show key, the service called with the wire body the route took, and
 * the events captured on the server for what it sees.
 */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
let identity: { profile_id: string; email: string; x_handle: null } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => identity }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => "service-client" }));
const resolvePledgeBacker = jest.fn();
jest.mock("@/services/pledges/backer", () => ({ resolvePledgeBacker: (...a: unknown[]) => resolvePledgeBacker(...a) }));
const captured = jest.fn(async (..._a: unknown[]) => undefined);
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: (...a: unknown[]) => captured(...a) }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));

const svc: Record<string, jest.Mock> = {
  preparePledge: jest.fn(),
  affirmPledgeConsent: jest.fn(),
  sendPledgedSupporterEvent: jest.fn(),
  getPledgeOutcome: jest.fn(),
  startBoostCheckout: jest.fn(),
  getBoostStatus: jest.fn(),
  getNominationBeneficiaries: jest.fn(),
};
jest.mock("@/services/pledges", () => {
  const refusal = jest.requireActual("@/services/pledges/refusal");
  return new Proxy(refusal, { get: (target, key: string) => (key in target ? target[key] : (...a: unknown[]) => svc[key](...a)) });
});
jest.mock("@/services/boosts", () => ({
  startBoostCheckout: (...a: unknown[]) => svc.startBoostCheckout(...a),
  getBoostStatus: (...a: unknown[]) => svc.getBoostStatus(...a),
}));
const SHOW = { id: "00000000-0000-4000-8000-000000000001", slug: "dwarkesh", name: "Dwarkesh" };
const SPEAKER = { slug: "demis-hassabis", handle: "demishassabis", profileId: "00000000-0000-4000-8000-0000000000aa", name: "Demis" };
jest.mock("../data", () => ({
  loadShow: async (slug: string) => (slug === "dwarkesh" ? SHOW : null),
  loadSpeaker: async (slug: string) => (slug === "demis-hassabis" ? SPEAKER : null),
}));
jest.mock("@/services/nominations", () => ({
  resolvePair: async (_db: unknown, { podcastSlug, nominee }: { podcastSlug: string; nominee: string }) =>
    podcastSlug === "dwarkesh" && nominee === "demis-hassabis"
      ? { podcastId: SHOW.id, podcastSlug, nomineeProfileId: SPEAKER.profileId, nominee: { id: SPEAKER.profileId, slug: SPEAKER.slug, x_handle: "@demishassabis" } }
      : null,
}));
jest.mock("../pledgeReads", () => ({ loadPledgeBeneficiary: jest.fn() }));

import { pledgeRefusal } from "@/services/pledges/refusal";
import {
  affirmPledgeConsentAction,
  boostStatusAction,
  loadPledgeBeneficiaryAction,
  notePledgeOutcomeAction,
  pledgeOutcomeAction,
  preparePledgeAction,
  startBoostCheckoutAction,
} from "../moneyActions";

const TOKEN = "t".repeat(40);
const KEY = "20000000-0000-4000-8000-000000000002";
const PLEDGE = "30000000-0000-4000-8000-000000000003";
const BOOST = "40000000-0000-4000-8000-000000000004";
const pair = { podcast: "dwarkesh", guest: "demis-hassabis" };
const terms = { ...pair, amountCents: 2_500, organizationId: null, isPublic: true, attemptKey: KEY };
let ipSeq = 0;
let ip = "";

beforeEach(() => {
  jest.clearAllMocks();
  identity = null;
  ipSeq += 1;
  ip = `40.0.${Math.floor(ipSeq / 200)}.${ipSeq % 200}`;
  requestHeaders = new Headers({ "x-forwarded-for": ip, "user-agent": "jest", host: "localhost:3228" });
  resolvePledgeBacker.mockResolvedValue("profile-1");
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("preparePledgeAction", () => {
  it("refuses input it cannot read, and a pair it cannot resolve, before any service", async () => {
    expect(await preparePledgeAction(TOKEN, { ...terms, attemptKey: "nope" })).toMatchObject({
      success: false,
      error: "invalid_input",
      message: "Something about this pledge request was invalid. Refresh the page and try again.",
    });
    expect(await preparePledgeAction(TOKEN, { ...terms, podcast: "unknown" })).toMatchObject({ success: false, error: "not_found", message: "This pairing cannot take pledges right now." });
    expect(svc.preparePledge).not.toHaveBeenCalled();
  });

  it("keeps the route's limit, 10 a minute on the show's own key", async () => {
    svc.preparePledge.mockResolvedValue({ pledge_id: PLEDGE });
    for (let i = 0; i < 10; i += 1) await preparePledgeAction(TOKEN, terms);
    expect(await preparePledgeAction(TOKEN, terms)).toMatchObject({ success: false, error: "rate_limited" });
    expect(svc.preparePledge).toHaveBeenCalledTimes(10);
  });

  it("hands the service the route's wire body and a backer verified from the token, and captures prepared", async () => {
    const intent = { client_secret: "s", pledge_id: PLEDGE, intent_type: "setup", expires_at: null };
    svc.preparePledge.mockImplementation(async (_db: unknown, input: { backer: () => Promise<string | null> }) => {
      expect(await input.backer()).toBe("profile-1");
      return intent;
    });
    expect(await preparePledgeAction(TOKEN, terms)).toMatchObject({ success: true, data: intent });
    const [db, input] = svc.preparePledge.mock.calls[0];
    expect(db).toBe("db");
    expect(input).toMatchObject({
      podcastId: SHOW.id,
      body: { total_amount_cents: 2_500, split_now_percent: 0, split_later_percent: 100, nominee_slug: "demis-hassabis", is_public: true, attempt_key: KEY },
      ipAddress: ip,
      userAgent: "jest",
    });
    expect(resolvePledgeBacker).toHaveBeenCalledWith("service-client", TOKEN);
    expect(captured).toHaveBeenCalledWith("pledges_v1:prepared", expect.objectContaining({ podcast_id: SHOW.id, nominee_slug: "demis-hassabis", amount_cents: 2_500, surface: "nominate_page" }));
  });

  it("captures a refusal with its registry code, and answers with that code and sentence", async () => {
    svc.preparePledge.mockRejectedValue(pledgeRefusal("pledge_saving_disabled"));
    expect(await preparePledgeAction(TOKEN, terms)).toMatchObject({
      success: false,
      error: "pledge_saving_disabled",
      message: "Pledging is paused right now. Nothing was saved and nothing was charged.",
    });
    expect(captured).toHaveBeenCalledWith("pledges_v1:refused", expect.objectContaining({ reason: "prepare", error_code: "pledge_saving_disabled" }));
    expect(captured).not.toHaveBeenCalledWith("pledges_v1:prepared", expect.anything());
  });

  it("resolves no backer from no token (the service then asks the fan to sign in), never the cookie", async () => {
    identity = { profile_id: "cookie-profile", email: "c@x.test", x_handle: null };
    let backer: string | null | undefined;
    svc.preparePledge.mockImplementation(async (_db: unknown, input: { backer: () => Promise<string | null> }) => {
      backer = await input.backer();
      throw pledgeRefusal("sign_in");
    });
    expect(await preparePledgeAction(null, terms)).toMatchObject({ success: false, error: "sign_in", message: "Please sign in to pledge." });
    expect(backer).toBeNull();
    expect(resolvePledgeBacker).not.toHaveBeenCalled();
  });
});

describe("affirmPledgeConsentAction", () => {
  const consent = { ...pair, pledgeId: PLEDGE, consentText: "I agree.", amountCents: 2_500, isPublic: true };

  it("affirms for the verified backer and captures nothing on success", async () => {
    svc.affirmPledgeConsent.mockImplementation(async (_db: unknown, input: { backer: () => Promise<string | null> }) => {
      expect(await input.backer()).toBe("profile-1");
      return { recorded: true, receipt: { status: "recorded" }, pledgedEvent: { occurredAt: "now" } };
    });
    afterQueue.length = 0;
    const answer = await affirmPledgeConsentAction(TOKEN, consent);
    expect(answer).toEqual({ success: true, data: { recorded: true, receipt: { status: "recorded" } }, message: "Your pledge is confirmed.", error: null });
    expect(svc.affirmPledgeConsent.mock.calls[0][1]).toMatchObject({ pledgeId: PLEDGE, body: { consentText: "I agree." }, ipAddress: ip, userAgent: "jest" });
    expect(captured).not.toHaveBeenCalled();
    // The marketing-tier sync runs after the response, with what the service answered.
    expect(afterQueue).toHaveLength(1);
    await afterQueue[0]();
    expect(svc.sendPledgedSupporterEvent).toHaveBeenCalledWith("db", { occurredAt: "now" });
  });

  it("says when the receipt could not be recorded", async () => {
    svc.affirmPledgeConsent.mockResolvedValue({ recorded: true, receipt: { status: "failed" }, pledgedEvent: {} });
    expect((await affirmPledgeConsentAction(TOKEN, consent)).message).toBe(
      "Your pledge is confirmed. We could not record your receipt just now, so contact team@dlogos.xyz if you need a copy.",
    );
  });

  it("captures a refused consent with its registry code", async () => {
    svc.affirmPledgeConsent.mockRejectedValue(pledgeRefusal("consent_not_open"));
    expect(await affirmPledgeConsentAction(TOKEN, consent)).toMatchObject({ success: false, error: "consent_not_open", message: "This pledge is closed, so its terms cannot be confirmed." });
    expect(captured).toHaveBeenCalledWith("pledges_v1:refused", expect.objectContaining({ reason: "consent", error_code: "consent_not_open" }));
  });
});

describe("pledgeOutcomeAction", () => {
  const look = { ...pair, pledgeId: PLEDGE, amountCents: 2_500, isPublic: true };

  it("answers sign_in without a verified backer, before any read", async () => {
    resolvePledgeBacker.mockResolvedValue(null);
    expect(await pledgeOutcomeAction(TOKEN, look)).toMatchObject({ success: false, error: "sign_in", message: "Please sign in to see this pledge." });
    expect(svc.getPledgeOutcome).not.toHaveBeenCalled();
  });

  it("captures committed once the row is confirmed", async () => {
    const pledge = { id: PLEDGE, fee_cents: 50, earmark_cents: 2_450, conditional_status: "active" };
    svc.getPledgeOutcome.mockResolvedValue({ kind: "confirmed", pledge });
    expect(await pledgeOutcomeAction(TOKEN, look)).toMatchObject({ success: true, data: { kind: "confirmed" } });
    expect(svc.getPledgeOutcome).toHaveBeenCalledWith("db", { pledgeId: PLEDGE, profileId: "profile-1" });
    expect(captured).toHaveBeenCalledWith("pledges_v1:committed", expect.objectContaining({ pledge_id: PLEDGE, fee_cents: 50 }));
  });

  it("captures a failed confirmation refused, and nothing while the webhook has not landed", async () => {
    svc.getPledgeOutcome.mockResolvedValue({ kind: "failed" });
    await pledgeOutcomeAction(TOKEN, look);
    expect(captured).toHaveBeenCalledWith("pledges_v1:refused", expect.objectContaining({ reason: "confirmation", pledge_id: PLEDGE }));
    captured.mockClear();
    svc.getPledgeOutcome.mockResolvedValue({ kind: "waiting" });
    expect(await pledgeOutcomeAction(TOKEN, look)).toMatchObject({ success: true, data: { kind: "waiting" } });
    expect(captured).not.toHaveBeenCalled();
  });
});

describe("notePledgeOutcomeAction", () => {
  it("captures only the browser-only outcomes it knows", async () => {
    await notePledgeOutcomeAction({ ...pair, event: "pledges_v1:refused", amountCents: 2_500, isPublic: true, reason: "card", errorCode: "card_declined" });
    expect(captured).toHaveBeenCalledWith("pledges_v1:refused", expect.objectContaining({ reason: "card", error_code: "card_declined", podcast_id: SHOW.id }));
    captured.mockClear();
    await notePledgeOutcomeAction({ ...pair, event: "pledges_v1:committed", amountCents: 2_500, isPublic: true });
    expect(captured).not.toHaveBeenCalled();
  });

  it("captures with the pair resolvePair names, and nothing for a pair it cannot resolve", async () => {
    await notePledgeOutcomeAction({ ...pair, event: "pledges_v1:pending", amountCents: 2_500, isPublic: false, pledgeId: PLEDGE, verified: false });
    expect(captured).toHaveBeenCalledWith("pledges_v1:pending", {
      podcast_id: SHOW.id,
      nominee_slug: SPEAKER.slug,
      x_handle: "@demishassabis",
      amount_cents: 2_500,
      is_public: false,
      surface: "nominate_page",
      pledge_id: PLEDGE,
      verified: false,
    });
    captured.mockClear();
    await notePledgeOutcomeAction({ podcast: "dwarkesh", guest: "nobody", event: "pledges_v1:refused", amountCents: 2_500, isPublic: true });
    expect(captured).not.toHaveBeenCalled();
  });
});

describe("loadPledgeBeneficiaryAction", () => {
  const BENEFICIARY = { id: "b1", name: "Cause" };

  it("reads the nomination's beneficiary by the pair from its slugs", async () => {
    svc.getNominationBeneficiaries.mockResolvedValueOnce(BENEFICIARY);
    expect(await loadPledgeBeneficiaryAction(pair)).toEqual({ status: "ready", beneficiary: BENEFICIARY });
    expect(svc.getNominationBeneficiaries).toHaveBeenCalledWith("db", { podcastId: SHOW.id, nomineeProfileId: SPEAKER.profileId, nomineeSlug: SPEAKER.slug });
  });

  it("answers unconfigured without one, unreachable on a failed read, and null for a pair it cannot read", async () => {
    svc.getNominationBeneficiaries.mockResolvedValueOnce(null);
    expect(await loadPledgeBeneficiaryAction(pair)).toMatchObject({ status: "unconfigured" });
    svc.getNominationBeneficiaries.mockRejectedValueOnce(new Error("down"));
    expect(await loadPledgeBeneficiaryAction(pair)).toMatchObject({ status: "unreachable" });
    expect(await loadPledgeBeneficiaryAction({ podcast: "dwarkesh", guest: "nobody" })).toBeNull();
    expect(await loadPledgeBeneficiaryAction({ podcast: "Not A Slug" })).toBeNull();
  });

  it("keeps the route's per-show limit (60 a minute)", async () => {
    svc.getNominationBeneficiaries.mockResolvedValue(null);
    for (let i = 0; i < 60; i++) await loadPledgeBeneficiaryAction(pair);
    expect(await loadPledgeBeneficiaryAction(pair)).toBeNull();
  });
});

describe("the boost actions", () => {
  it("start a checkout for the signed-in fan (the identity cookie: attribution only), embedded, and capture it", async () => {
    identity = { profile_id: "profile-9", email: "fan@example.com", x_handle: null };
    svc.startBoostCheckout.mockResolvedValue({ client_secret: "cs_1", session_id: "s1", boost_id: "b1" });
    expect(await startBoostCheckoutAction({ ...pair, amountCents: 2_500, displayName: "Fan F." })).toEqual({
      success: true,
      data: { clientSecret: "cs_1", boostId: "b1" },
      message: "Checkout is ready.",
      error: null,
    });
    const [db, input] = svc.startBoostCheckout.mock.calls[0];
    expect(db).toBe("db");
    expect(input.body).toMatchObject({ amount_cents: 2_500, nominee_profile_id: SPEAKER.profileId, email: "fan@example.com", embedded: true, profile_id: "profile-9", display_name: "Fan F." });
    expect(await input.authProfile()).toBe("profile-9");
    expect(input.requestBaseUrl).toBe("http://localhost:3228");
    expect(captured).toHaveBeenCalledWith("boosts_v1:checkout_started", expect.objectContaining({ boost_id: "b1", amount_cents: 2_500 }));
  });

  it("state a refused checkout in the fan's words and capture nothing", async () => {
    svc.startBoostCheckout.mockRejectedValue(new Error("Stripe is down"));
    expect(await startBoostCheckoutAction({ ...pair, amountCents: 2_500, displayName: null })).toMatchObject({ success: false, message: "Couldn't start checkout. Please try again." });
    expect(captured).not.toHaveBeenCalled();
  });

  it("read the status by the pair's podcast id and capture paid", async () => {
    svc.getBoostStatus.mockResolvedValue({ status: "paid", amount_cents: 2_500 });
    expect(await boostStatusAction({ ...pair, boostId: BOOST })).toEqual({ success: true, data: { status: "paid", amountCents: 2_500 }, message: undefined, error: null });
    expect(svc.getBoostStatus).toHaveBeenCalledWith("db", { podcastId: SHOW.id, boostId: BOOST });
    expect(captured).toHaveBeenCalledWith("boosts_v1:paid", expect.objectContaining({ boost_id: BOOST }));
  });

  it("state a failed status read and capture nothing", async () => {
    svc.getBoostStatus.mockRejectedValue(pledgeRefusal("boost_not_found"));
    expect(await boostStatusAction({ ...pair, boostId: BOOST })).toMatchObject({ success: false, error: "boost_not_found", message: "We could not check this boost just now." });
    expect(captured).not.toHaveBeenCalled();
  });
});
