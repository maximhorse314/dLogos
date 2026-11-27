/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const getUser = jest.fn();
jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: () => ({ auth: { getUser } }),
  isAuthOutage: jest.requireActual("@/services/backendAuthService").isAuthOutage,
}));
const claimCatalyst = jest.fn();
jest.mock("@/services/catalysts", () => ({ claimCatalyst: (...a: unknown[]) => claimCatalyst(...a) }));
const afterNewVote = jest.fn();
jest.mock("@/app/_shared/votes/effects", () => ({ afterNewVote: (...a: unknown[]) => afterNewVote(...a) }));
const captured: Array<[string, Record<string, unknown>]> = [];
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (event: string, props: Record<string, unknown>) => void captured.push([event, props]) }));

import { AppError } from "@/lib/errors";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { claimCatalystAction } from "../actions";

const TOKEN = "a".repeat(40);
const X_USER = { id: "u1", email: "nora@example.com", identities: [{ provider: "twitter", id: "777", identity_data: { user_name: "noraquinn" } }] };
const target = { catalystId: "c1", podcast: { id: "pod", name: "Show", slug: "show" }, nominee: { id: "nom", slug: "nominee", x_handle: "@nominee", first_name: "N", last_name: "M" } };
const claimed = (newlyClaimed: boolean, isNew: boolean | null) => ({
  handle: "@noraquinn",
  pagePath: "/c/noraquinn",
  claimerId: "nora-profile",
  nominations: [{ catalystId: "c1", podcastId: "pod", nomineeProfileId: "nom", refCode: "noraq7k2", newlyClaimed }],
  votes: isNew === null ? [] : [{ target, vote: { id: "sig-1", inviteCode: "ABC", signatureNumber: 4, comment: null, isNew } }],
});

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  captured.length = 0;
  afterQueue.length = 0;
  requestHeaders = new Headers({ "x-forwarded-for": `50.0.0.${++ipSeq}` });
  getUser.mockResolvedValue({ data: { user: X_USER } });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const run = () => Promise.all(afterQueue.map((task) => task()));

describe("claimCatalystAction", () => {
  it("claims with the verified X identity, its vote in the same call, and answers how many votes counted (never the voter's details)", async () => {
    claimCatalyst.mockResolvedValue(claimed(true, true));
    const result = await claimCatalystAction(TOKEN, "@noraquinn");
    expect(claimCatalyst).toHaveBeenCalledWith("db", {
      identity: { handle: "@noraquinn", xUserId: "777" },
      supabaseUserId: "u1",
      accountEmail: "nora@example.com",
      ipHash: Buffer.from(`50.0.0.${ipSeq}`).toString("base64"),
    });
    expect(result).toEqual({
      success: true,
      data: { handle: "@noraquinn", pagePath: "/c/noraquinn", newlyClaimed: 1, votesCounted: 1 },
      message: "You're championing it, and it counts as your vote.",
      error: null,
    });
    expect(JSON.stringify(result)).not.toContain("nora@example.com");
    expect(afterNewVote).toHaveBeenCalledWith({ pair: { podcastId: "pod", nomineeProfileId: "nom" }, signatureId: "sig-1", source: "catalyst", signerId: "nora-profile", nomineeXHandle: "@nominee" });
    await run();
    expect(captured).toEqual([
      [ANALYTICS_EVENTS.engage.quickVoteCreated, { podcast_id: "pod", nominee_slug: "nominee", x_handle: "@nominee", surface: "catalyst_claim", already_signed: false }],
      [ANALYTICS_EVENTS.catalyst.claimCompleted, { handle: "@noraquinn", newly_claimed: 1, votes_counted: 1 }],
    ]);
  });

  it("a champion who had already voted counts without new-vote effects; a repeat claim casts nothing", async () => {
    claimCatalyst.mockResolvedValue(claimed(true, false));
    expect((await claimCatalystAction(TOKEN, "@noraquinn")).message).toBe("You're championing it, and it counts as your vote.");
    expect(afterNewVote).not.toHaveBeenCalled();

    claimCatalyst.mockResolvedValue(claimed(false, null));
    const repeat = await claimCatalystAction(TOKEN, "@noraquinn");
    expect(repeat.data).toMatchObject({ newlyClaimed: 0, votesCounted: 0 });
    expect(repeat.message).toBe("You already champion this.");
  });

  it("answers Supabase Auth being down (a 5xx, or no response) as try again, never sign in", async () => {
    for (const error of [{ status: 500, name: "AuthApiError" }, { status: 0, name: "AuthRetryableFetchError" }]) {
      getUser.mockResolvedValue({ data: { user: null }, error });
      expect(await claimCatalystAction(TOKEN, "@noraquinn")).toMatchObject({ success: false, error: "internal", message: "We couldn't make you a champion just now. Please try again in a moment." });
    }
    getUser.mockResolvedValue({ data: { user: null }, error: { status: 401, name: "AuthApiError" } });
    expect(await claimCatalystAction(TOKEN, "@noraquinn")).toMatchObject({ success: false, error: "sign_in" });
    expect(claimCatalyst).not.toHaveBeenCalled();
  });

  it("refuses without a verified sign-in, and captures every refusal with its code", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    expect(await claimCatalystAction(TOKEN, "@noraquinn")).toEqual({ success: false, data: null, error: "sign_in", message: "Sign in with X to claim this." });
    expect(claimCatalyst).not.toHaveBeenCalled();

    getUser.mockResolvedValue({ data: { user: X_USER } });
    claimCatalyst.mockRejectedValue(new AppError("not_invited"));
    expect(await claimCatalystAction(TOKEN, "@noraquinn")).toEqual({ success: false, data: null, error: "not_invited", message: "There is nothing for @noraquinn to champion yet." });

    claimCatalyst.mockRejectedValue(new Error("connection lost"));
    expect(await claimCatalystAction(TOKEN, "@noraquinn")).toMatchObject({ success: false, error: "internal", message: "We couldn't make you a champion just now. Please try again in a moment." });
    await run();
    expect(captured).toEqual([
      [ANALYTICS_EVENTS.catalyst.claimRejected, { handle: "@noraquinn", reason: "sign_in" }],
      [ANALYTICS_EVENTS.catalyst.claimRejected, { handle: "@noraquinn", reason: "not_invited" }],
      [ANALYTICS_EVENTS.catalyst.claimRejected, { handle: "@noraquinn", reason: "internal" }],
    ]);
  });
});
