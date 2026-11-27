/** @jest-environment node */
/**
 * The dashboard's and the per-pledge screens' Server Actions on the real `guard` + `callService`:
 * the fan's Supabase token verified (never the cookie), each old route's rate-limit key, the service
 * called with the verified profile, a refusal answered with its registry code and sentence (or the
 * surface's own where it words one differently), the surface's own sentence on success, and the
 * events captured on the server after the answer.
 */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => ({ profile_id: "cookie-profile", email: "cookie@x.test", x_handle: null }) }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => "service-client" }));
const resolvePledgeBacker = jest.fn();
jest.mock("@/services/pledges/backer", () => ({ resolvePledgeBacker: (...a: unknown[]) => resolvePledgeBacker(...a) }));
const captureServerEvent = jest.fn(async () => undefined);
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: (...a: unknown[]) => captureServerEvent(...(a as [])) }));

const svc: Record<string, jest.Mock> = {
  getPledgesDashboard: jest.fn(),
  getBackerPledgeDetail: jest.fn(),
  getPledgeConfirmation: jest.fn(),
  listPledgeCommunications: jest.fn(),
  revokePledge: jest.fn(),
  renewPledge: jest.fn(),
  reaffirmPledge: jest.fn(),
  reactivatePledge: jest.fn(),
  prepareChargeRetry: jest.fn(),
  prepareCardUpdate: jest.fn(),
};
jest.mock("@/services/pledges", () => {
  const refusal = jest.requireActual("@/services/pledges/refusal");
  return new Proxy(refusal, { get: (target, key: string) => (key in target ? target[key] : (...a: unknown[]) => svc[key](...a)) });
});

import { pledgeRefusal } from "@/services/pledges/refusal";
import {
  affirmPledgeAction,
  loadPledgeCommunications,
  loadPledgeConfirmation,
  loadPledgeDetail,
  loadPledgesDashboard,
  prepareCardUpdateAction,
  retryPledgeChargeAction,
  revokePledgeAction,
} from "../actions";

const TOKEN = "t".repeat(40);
const PLEDGE = "10000000-0000-4000-8000-000000000001";
const PODCAST = "20000000-0000-4000-8000-000000000002";
let ipSeq = 0;
let ip = "";
const flushAfter = async () => {
  for (const task of afterQueue.splice(0)) await task();
};

beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  ipSeq += 1;
  ip = `30.0.${Math.floor(ipSeq / 200)}.${ipSeq % 200}`;
  requestHeaders = new Headers({ "x-forwarded-for": ip, "user-agent": "jest", cookie: "identity=any" });
  resolvePledgeBacker.mockResolvedValue("profile-1");
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("the backer's proof", () => {
  it("answers sign_in without a token, or with one Supabase does not verify, before any service", async () => {
    expect(await loadPledgesDashboard(null)).toMatchObject({ success: false, error: "sign_in", message: "Please sign in to manage your pledges." });
    expect(resolvePledgeBacker).not.toHaveBeenCalled();
    resolvePledgeBacker.mockResolvedValue(null);
    expect(await revokePledgeAction(TOKEN, PLEDGE)).toMatchObject({ success: false, error: "sign_in" });
    expect(svc.revokePledge).not.toHaveBeenCalled();
  });

  it("verifies the token it was given and acts for that profile, never the cookie's", async () => {
    svc.getPledgesDashboard.mockResolvedValue({ pledges: [], organizations: [], nomineeSlugs: {} });
    await loadPledgesDashboard(TOKEN);
    expect(resolvePledgeBacker).toHaveBeenCalledWith("service-client", TOKEN);
    expect(svc.getPledgesDashboard).toHaveBeenCalledWith("db", { profileId: "profile-1", selected: null });
  });
});

describe("loadPledgesDashboard", () => {
  it("returns the service's dashboard", async () => {
    const data = { pledges: [{ id: PLEDGE }], organizations: [{ id: "o1" }], nomineeSlugs: { n1: "jane" } };
    svc.getPledgesDashboard.mockResolvedValue(data);
    expect(await loadPledgesDashboard(TOKEN)).toEqual({ success: true, data, message: undefined, error: null });
  });

  it("opens on the deep-linked pledge it was given, and ignores a malformed one", async () => {
    svc.getPledgesDashboard.mockResolvedValue({ pledges: [], organizations: [], nomineeSlugs: {}, selected: null });
    await loadPledgesDashboard(TOKEN, PLEDGE);
    expect(svc.getPledgesDashboard).toHaveBeenLastCalledWith("db", { profileId: "profile-1", selected: PLEDGE });
    await loadPledgesDashboard(TOKEN, "not-a-uuid");
    expect(svc.getPledgesDashboard).toHaveBeenLastCalledWith("db", { profileId: "profile-1", selected: null });
  });

  it("fails an unexpected error with the surface's sentence and no internals", async () => {
    svc.getPledgesDashboard.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.1"));
    const result = await loadPledgesDashboard(TOKEN);
    expect(result).toMatchObject({ success: false, error: "internal", message: "We could not load your pledges. Please try again." });
    expect(JSON.stringify(result)).not.toContain("ECONNREFUSED");
  });

  it("keeps the list route's limit (60 a minute on /api/v2/pledges)", async () => {
    svc.getPledgesDashboard.mockResolvedValue({ pledges: [], organizations: [], nomineeSlugs: {} });
    for (let i = 0; i < 60; i += 1) await loadPledgesDashboard(TOKEN);
    expect(await loadPledgesDashboard(TOKEN)).toMatchObject({ success: false, error: "rate_limited" });
  });
});

describe("per-pledge reads", () => {
  it("rejects an id that is not a uuid before any service", async () => {
    expect(await loadPledgeDetail(TOKEN, "x")).toMatchObject({ success: false, error: "invalid_input", message: "We could not tell which pledge this is for." });
    expect(await loadPledgeCommunications(TOKEN, "x")).toMatchObject({ success: false, error: "invalid_input" });
    expect(svc.getBackerPledgeDetail).not.toHaveBeenCalled();
  });

  it("answers the backer's own pledge, and a refusal with its own code and registry sentence", async () => {
    svc.getBackerPledgeDetail.mockResolvedValue({ pledge: { id: PLEDGE }, events: [], transactions: [] });
    expect(await loadPledgeDetail(TOKEN, PLEDGE)).toMatchObject({ success: true, data: { pledge: { id: PLEDGE } } });
    expect(svc.getBackerPledgeDetail).toHaveBeenCalledWith("db", { profileId: "profile-1", pledgeId: PLEDGE });
    svc.listPledgeCommunications.mockRejectedValue(pledgeRefusal("pledge_not_yours"));
    expect(await loadPledgeCommunications(TOKEN, PLEDGE)).toEqual({ success: false, data: null, error: "pledge_not_yours", message: "That pledge is not on your account." });
  });
});

describe("loadPledgeConfirmation", () => {
  it("answers the verdict for the verified backer", async () => {
    svc.getPledgeConfirmation.mockResolvedValue({ kind: "confirmed", pledge: { id: PLEDGE } });
    expect(await loadPledgeConfirmation(TOKEN, PODCAST, PLEDGE)).toMatchObject({ success: true, data: { kind: "confirmed", pledge: { id: PLEDGE } } });
    expect(svc.getPledgeConfirmation).toHaveBeenCalledWith("db", { profileId: "profile-1", pledgeId: PLEDGE });
  });

  it("answers a refusal with its code and sentence, and rejects a bad podcast id first", async () => {
    svc.getPledgeConfirmation.mockRejectedValue(pledgeRefusal("pledge_not_found"));
    expect(await loadPledgeConfirmation(TOKEN, PODCAST, PLEDGE)).toEqual({ success: false, data: null, error: "pledge_not_found", message: "We could not find that pledge." });
    expect(await loadPledgeConfirmation(TOKEN, "pod", PLEDGE)).toMatchObject({ success: false, error: "invalid_input" });
    expect(svc.getPledgeConfirmation).toHaveBeenCalledTimes(1);
  });
});

describe("revokePledgeAction", () => {
  const row = { id: PLEDGE, podcast_id: "pod", status: "confirmed", conditional_status: "canceled" };

  it("answers the canonical row with the surface's sentence, and captures after the answer", async () => {
    svc.revokePledge.mockResolvedValue({ pledge: row, outcome: "revoked", receipt: { status: "recorded" } });
    expect(await revokePledgeAction(TOKEN, PLEDGE)).toEqual({ success: true, data: row, message: "Your pledge is revoked. Nothing was charged.", error: null });
    expect(svc.revokePledge).toHaveBeenCalledWith("db", { profileId: "profile-1", pledgeId: PLEDGE });
    expect(captureServerEvent).not.toHaveBeenCalled();
    await flushAfter();
    expect(captureServerEvent).toHaveBeenCalledWith("pledges_v1:revoked", { pledge_id: PLEDGE, podcast_id: "pod", outcome: "confirmed/canceled", surface: "pledges_dashboard" });
  });

  it("says when the receipt could not be recorded, and when a charge in flight only recorded the request", async () => {
    svc.revokePledge.mockResolvedValue({ pledge: row, outcome: "revoked", receipt: { status: "failed" } });
    expect((await revokePledgeAction(TOKEN, PLEDGE)).message).toBe("Your pledge is revoked. Nothing was charged. We could not record your confirmation email just now.");
    svc.revokePledge.mockResolvedValue({ pledge: row, outcome: "revocation_requested", receipt: { status: "suppressed" } });
    expect((await revokePledgeAction(TOKEN, PLEDGE)).message).toMatch(/^We recorded your revocation\. A charge on this pledge was already in progress/);
  });

  it("words an unavailable revocation by the pledge's state and captures nothing; an unexpected error gets the surface's sentence", async () => {
    svc.revokePledge.mockRejectedValue(pledgeRefusal("revocation_not_available", { state: "charged" }));
    expect(await revokePledgeAction(TOKEN, PLEDGE)).toMatchObject({
      success: false,
      error: "revocation_not_available",
      message: "This pledge has already been charged, so it can no longer be revoked.",
    });
    svc.revokePledge.mockRejectedValue(pledgeRefusal("revocation_not_available", { state: "canceled" }));
    expect((await revokePledgeAction(TOKEN, PLEDGE)).message).toBe("This pledge has already been revoked. Nothing was charged.");
    svc.revokePledge.mockRejectedValue(new Error("JSON object requested, multiple (or no) rows returned"));
    const failed = await revokePledgeAction(TOKEN, PLEDGE);
    expect(failed).toMatchObject({ success: false, error: "internal", message: "We could not revoke that pledge just now. Nothing was charged. Please try again." });
    expect(JSON.stringify(failed)).not.toContain("JSON object");
    await flushAfter();
    expect(captureServerEvent).not.toHaveBeenCalled();
  });
});

describe("affirmPledgeAction", () => {
  it("runs the chosen service with the fan's IP and agent, and words the result", async () => {
    svc.renewPledge.mockResolvedValue({ renewed: true, expires_at: "2027-01-01T00:00:00Z", renewal_count: 1, capped_by_total_window: false, receipt: { status: "recorded" } });
    expect(await affirmPledgeAction(TOKEN, PLEDGE, "renew")).toEqual({ success: true, data: { expires_at: "2027-01-01T00:00:00Z" }, message: "Your pledge window is extended.", error: null });
    expect(svc.renewPledge).toHaveBeenCalledWith("db", { profileId: "profile-1", pledgeId: PLEDGE, ipAddress: ip, userAgent: "jest" });
    await flushAfter();
    expect(captureServerEvent).toHaveBeenCalledWith("pledges_v1:renewed", { pledge_id: PLEDGE, surface: "pledges_dashboard" });
  });

  it("says when the receipt is missing, and rejects an unknown action before any service", async () => {
    svc.reaffirmPledge.mockResolvedValue({ expires_at: null, receipt: { status: "failed" } });
    expect((await affirmPledgeAction(TOKEN, PLEDGE, "reaffirm")).message).toBe(
      "Your pledge terms are confirmed. We could not record your receipt just now, so contact team@dlogos.xyz if you need a copy.",
    );
    expect(await affirmPledgeAction(TOKEN, PLEDGE, "charge")).toMatchObject({ success: false, error: "invalid_input" });
    expect(svc.renewPledge).not.toHaveBeenCalled();
  });

  it("words renew's closed window its own way, and keeps the registry's sentence elsewhere", async () => {
    svc.renewPledge.mockRejectedValue(pledgeRefusal("pledge_window_closed"));
    expect(await affirmPledgeAction(TOKEN, PLEDGE, "renew")).toMatchObject({
      success: false,
      error: "pledge_window_closed",
      message: "This pledge's window has already closed, so there is nothing to extend. You can start a new pledge for this nomination.",
    });
    svc.reactivatePledge.mockRejectedValue(pledgeRefusal("total_window_exhausted"));
    expect(await affirmPledgeAction(TOKEN, PLEDGE, "reactivate")).toMatchObject({ success: false, error: "total_window_exhausted" });
  });
});

describe("retryPledgeChargeAction", () => {
  it("answers the PaymentIntent's secret and captures retry_prepared", async () => {
    svc.prepareChargeRetry.mockResolvedValue({ pledge_id: PLEDGE, client_secret: "pi_secret" });
    expect(await retryPledgeChargeAction(TOKEN, PLEDGE)).toEqual({
      success: true,
      data: { pledge_id: PLEDGE, client_secret: "pi_secret" },
      message: "Confirm the payment to complete your pledge.",
      error: null,
    });
    expect(svc.prepareChargeRetry).toHaveBeenCalledWith("db", { profileId: "profile-1", pledgeId: PLEDGE });
    await flushAfter();
    expect(captureServerEvent).toHaveBeenCalledWith("pledges_v1:retry_prepared", { pledge_id: PLEDGE, surface: "pledge_complete" });
  });

  it("answers a claim refusal with the claim's code and captures it refused with that code", async () => {
    svc.prepareChargeRetry.mockRejectedValue(pledgeRefusal("charge_already_settled", { claim: "charge_already_settled", attemptKey: "k" }));
    expect(await retryPledgeChargeAction(TOKEN, PLEDGE)).toMatchObject({
      success: false,
      error: "charge_already_settled",
      message: "This pledge has already been charged. It was not charged again.",
    });
    await flushAfter();
    expect(captureServerEvent).toHaveBeenCalledWith("pledges_v1:refused", { pledge_id: PLEDGE, reason: "retry", error_code: "charge_already_settled", surface: "pledge_complete" });
  });

  it("words the recovery's own refusals, and a claim refusal in the claim's terms", async () => {
    svc.prepareChargeRetry.mockRejectedValue(pledgeRefusal("episode_not_confirmed"));
    expect((await retryPledgeChargeAction(TOKEN, PLEDGE)).message).toBe("The episode for this nomination is not confirmed, so there is nothing to charge yet. Nothing was charged.");
    svc.prepareChargeRetry.mockRejectedValue(pledgeRefusal("pledge_window_closed", { claim: "pledge_window_closed", attemptKey: "k" }));
    expect(await retryPledgeChargeAction(TOKEN, PLEDGE)).toMatchObject({
      error: "pledge_window_closed",
      message: "This pledge's window has closed, so it can no longer be charged. Nothing was charged.",
    });
  });

  it("reports a half-done retry (a 5xx refusal) and keeps its sentence", async () => {
    svc.prepareChargeRetry.mockRejectedValue(pledgeRefusal("retry_intent_created_pledge_state_write_failed"));
    expect(await retryPledgeChargeAction(TOKEN, PLEDGE)).toMatchObject({
      success: false,
      error: "retry_intent_created_pledge_state_write_failed",
      message: "We prepared the retry but could not record it against your pledge. Nothing has been charged. Please contact support before trying again.",
    });
    expect(console.error).toHaveBeenCalled();
  });
});

describe("prepareCardUpdateAction", () => {
  it("answers the SetupIntent's secret and captures card_update_prepared", async () => {
    svc.prepareCardUpdate.mockResolvedValue({ pledge_id: PLEDGE, client_secret: "seti_secret" });
    expect(await prepareCardUpdateAction(TOKEN, PLEDGE)).toMatchObject({ success: true, data: { client_secret: "seti_secret" } });
    await flushAfter();
    expect(captureServerEvent).toHaveBeenCalledWith("pledges_v1:card_update_prepared", { pledge_id: PLEDGE, surface: "pledge_update_card" });
  });

  it("words a refusal and captures it refused", async () => {
    svc.prepareCardUpdate.mockRejectedValue(pledgeRefusal("pledge_card_not_replaceable"));
    expect(await prepareCardUpdateAction(TOKEN, PLEDGE)).toMatchObject({
      success: false,
      error: "pledge_card_not_replaceable",
      message: "This pledge is not in a state where its card can be replaced. Nothing was charged.",
    });
    await flushAfter();
    expect(captureServerEvent).toHaveBeenCalledWith("pledges_v1:refused", { pledge_id: PLEDGE, reason: "card_update", error_code: "pledge_card_not_replaceable", surface: "pledge_update_card" });
  });
});
