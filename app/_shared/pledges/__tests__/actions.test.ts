/** @jest-environment node */
/**
 * The shared money islands' actions on the real `guard` + `callService`: the backer's own pledges
 * (the fan's Supabase token, never the cookie), the badges' top contributors (public), and the
 * viewer's own boost total (the identity cookie: attribution, not money proof).
 */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
let identity: { profile_id: string; email: string; x_handle: null } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => identity }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => "service-client" }));
const resolvePledgeBacker = jest.fn();
jest.mock("@/services/pledges/backer", () => ({ resolvePledgeBacker: (...a: unknown[]) => resolvePledgeBacker(...a) }));
const svc: Record<string, jest.Mock> = { listBackerPledges: jest.fn(), getPledgeLeaderboard: jest.fn(), listBoostHistory: jest.fn(), getViewerBoostTotal: jest.fn() };
jest.mock("@/services/pledges", () => ({
  listBackerPledges: (...a: unknown[]) => svc.listBackerPledges(...a),
  getPledgeLeaderboard: (...a: unknown[]) => svc.getPledgeLeaderboard(...a),
}));
jest.mock("@/services/boosts", () => ({
  listBoostHistory: (...a: unknown[]) => svc.listBoostHistory(...a),
  getViewerBoostTotal: (...a: unknown[]) => svc.getViewerBoostTotal(...a),
}));

import { loadMyBoostCents, loadMyPledges, loadTopContributors } from "../actions";

const TOKEN = "t".repeat(40);
const PODCAST = "00000000-0000-4000-8000-000000000001";
const NOMINEE = "00000000-0000-4000-8000-0000000000aa";
let ipSeq = 0;

beforeEach(() => {
  jest.clearAllMocks();
  identity = null;
  ipSeq += 1;
  requestHeaders = new Headers({ "x-forwarded-for": `50.0.${Math.floor(ipSeq / 200)}.${ipSeq % 200}` });
  resolvePledgeBacker.mockResolvedValue("p1");
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("loadMyPledges", () => {
  it("needs a token, and reads nothing without one", async () => {
    expect(await loadMyPledges(null)).toMatchObject({ success: false, error: "sign_in", message: "Please sign in to see your pledges." });
    expect(svc.listBackerPledges).not.toHaveBeenCalled();
  });

  it("refuses a token that is not a verified Supabase session, whatever the cookie says", async () => {
    identity = { profile_id: "cookie-profile", email: "c@x.test", x_handle: null };
    resolvePledgeBacker.mockResolvedValueOnce(null);
    expect(await loadMyPledges(TOKEN)).toMatchObject({ success: false, error: "sign_in" });
    expect(svc.listBackerPledges).not.toHaveBeenCalled();
  });

  it("returns the backer's pledges", async () => {
    svc.listBackerPledges.mockResolvedValueOnce([{ id: "x" }]);
    expect(await loadMyPledges(TOKEN)).toEqual({ success: true, data: [{ id: "x" }], message: undefined, error: null });
    expect(resolvePledgeBacker).toHaveBeenCalledWith("service-client", TOKEN);
    expect(svc.listBackerPledges).toHaveBeenCalledWith("db", { profileId: "p1" });
  });

  it("keeps the pledges route's rate limit (60 a minute)", async () => {
    svc.listBackerPledges.mockResolvedValue([]);
    for (let i = 0; i < 60; i += 1) await loadMyPledges(TOKEN);
    expect(await loadMyPledges(TOKEN)).toMatchObject({ success: false, error: "rate_limited" });
  });

  it("states a failed read", async () => {
    svc.listBackerPledges.mockRejectedValueOnce(new Error("boom"));
    expect(await loadMyPledges(TOKEN)).toMatchObject({ success: false, error: "internal", message: "We could not load your pledges. Please try again." });
  });
});

describe("loadTopContributors", () => {
  const subject = { podcastId: PODCAST, nomineeProfileId: NOMINEE };

  it("names the three largest public backers", async () => {
    svc.getPledgeLeaderboard.mockResolvedValueOnce([
      { display_name: "Ann", total_amount_cents: 5000 },
      { display_name: "", total_amount_cents: "3000" },
      { display_name: "Cy", total_amount_cents: 1000 },
      { display_name: "Dee", total_amount_cents: 500 },
    ]);
    expect((await loadTopContributors({ kind: "pledge", ...subject })).data).toEqual([
      { name: "Ann", amountCents: 5000 },
      { name: "A backer", amountCents: 3000 },
      { name: "Cy", amountCents: 1000 },
    ]);
    expect(svc.getPledgeLeaderboard).toHaveBeenCalledWith("db", { ...subject, limit: 3 });
  });

  it("merges a booster's boosts among the latest ten and ranks them", async () => {
    svc.listBoostHistory.mockResolvedValueOnce([
      { id: "b1", profile_id: "u1", display_name: "Ann", avatar_url: null, amount_cents: 300, paid_at: "2026-10-01T00:00:00Z" },
      { id: "b2", profile_id: "u2", display_name: "Bob", avatar_url: null, amount_cents: 500, paid_at: "2026-10-02T00:00:00Z" },
      { id: "b3", profile_id: "u1", display_name: "Ann", avatar_url: null, amount_cents: 400, paid_at: "2026-10-03T00:00:00Z" },
    ]);
    expect((await loadTopContributors({ kind: "boost", ...subject })).data).toEqual([
      { name: "Ann", amountCents: 700 },
      { name: "Bob", amountCents: 500 },
    ]);
    expect(svc.listBoostHistory).toHaveBeenCalledWith("db", { ...subject, limit: 10 });
  });

  it("refuses an input it cannot read", async () => {
    expect(await loadTopContributors({ kind: "pledge", podcastId: "x", nomineeProfileId: NOMINEE })).toMatchObject({ success: false, error: "invalid_input" });
  });
});

describe("loadMyBoostCents", () => {
  const input = { podcastId: PODCAST, nomineeProfileId: NOMINEE, xHandle: null };

  it("is 0 signed out, without a read", async () => {
    expect(await loadMyBoostCents(input)).toMatchObject({ success: true, data: 0 });
    expect(svc.getViewerBoostTotal).not.toHaveBeenCalled();
  });

  it("is the viewer's own paid total", async () => {
    identity = { profile_id: "v1", email: "v@x.test", x_handle: null };
    svc.getViewerBoostTotal.mockResolvedValueOnce({ my_amount_cents: 1200 });
    expect(await loadMyBoostCents(input)).toMatchObject({ success: true, data: 1200 });
    expect(svc.getViewerBoostTotal).toHaveBeenCalledWith("db", { ...input, profileId: "v1" });
  });
});
