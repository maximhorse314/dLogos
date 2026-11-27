/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
let viewer: { profile_id: string; email: string; x_handle: null } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => viewer }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const resolvePledgeBacker = jest.fn();
jest.mock("@/services/pledges/backer", () => ({ resolvePledgeBacker: (...a: unknown[]) => resolvePledgeBacker(...a) }));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => "service-client" }));
const castBackerVote = jest.fn();
const castPublicVote = jest.fn();
const castPrivateVote = jest.fn();
const setSignatureComment = jest.fn();
jest.mock("@/services/votes", () => ({
  ...jest.requireActual("@/services/votes/shared"),
  castBackerVote: (...a: unknown[]) => castBackerVote(...a),
  castPublicVote: (...a: unknown[]) => castPublicVote(...a),
  castPrivateVote: (...a: unknown[]) => castPrivateVote(...a),
  setSignatureComment: (...a: unknown[]) => setSignatureComment(...a),
}));
jest.mock("@/services/shareLinks", () => ({ findNominationShareAlias: async () => "abc" }));
const afterNewVote = jest.fn();
jest.mock("@/app/_shared/votes/effects", () => ({ afterNewVote: (...a: unknown[]) => afterNewVote(...a) }));
const captureServerEvent = jest.fn(async () => undefined);
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: (...a: unknown[]) => captureServerEvent(...(a as [])) }));
jest.mock("@/services/nominations", () => ({
  resolvePair: async () => ({
    podcastId: "00000000-0000-4000-8000-000000000001",
    podcastSlug: "dwarkesh",
    nomineeProfileId: "00000000-0000-4000-8000-0000000000aa",
    nominee: { id: "00000000-0000-4000-8000-0000000000aa", slug: "demis-hassabis", x_handle: "@demishassabis" },
  }),
}));

import { AppError } from "@/lib/errors";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { castBackingVoteAction, saveVoteCommentAction } from "../actions";

const TOKEN = "t".repeat(40);
const PAIR = { podcastId: "00000000-0000-4000-8000-000000000001", nomineeProfileId: "00000000-0000-4000-8000-0000000000aa" };
const base = { podcast: "dwarkesh", guest: "demis-hassabis", firstName: "", lastName: "", isPublic: true };
const newVote = { id: "sig-1", inviteCode: "ABC", signatureNumber: 7, comment: null, isNew: true };

let ipSeq = 0;
beforeEach(() => {
  viewer = null;
  jest.clearAllMocks();
  afterQueue.length = 0;
  requestHeaders = new Headers({ "x-forwarded-for": `40.0.0.${++ipSeq}` });
  resolvePledgeBacker.mockResolvedValue(null);
  castBackerVote.mockResolvedValue(newVote);
  castPublicVote.mockResolvedValue(newVote);
  castPrivateVote.mockResolvedValue(newVote);
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const run = () => Promise.all(afterQueue.map((task) => task()));

describe("a pledge's vote", () => {
  it("needs a Supabase-verified account: the identity cookie alone casts nothing", async () => {
    viewer = { profile_id: "cookie-profile", email: "cookie@example.com", x_handle: null };
    expect(await castBackingVoteAction({ ...base, kind: "pledge", accessToken: null })).toMatchObject({
      success: false,
      error: "sign_in",
      message: "Verify your email before we record your vote.",
    });
    expect(castBackerVote).not.toHaveBeenCalled();
  });

  it("is the verified backer's (castBackerVote), with the typed names, and is captured as the vote", async () => {
    resolvePledgeBacker.mockResolvedValue("p1");
    const result = await castBackingVoteAction({ ...base, kind: "pledge", firstName: "Jane", isPublic: false, accessToken: TOKEN });
    expect(result).toMatchObject({ success: true, data: { signatureId: "sig-1", alreadySigned: false, shareAlias: "abc" }, message: "Vote recorded." });
    expect(resolvePledgeBacker).toHaveBeenCalledWith("service-client", TOKEN);
    expect(castBackerVote).toHaveBeenCalledWith("db", { pair: PAIR, backerId: "p1", typed: { firstName: "Jane", lastName: "" }, isPublic: false, ipHash: expect.any(String) });
    expect(afterNewVote).toHaveBeenCalledWith({ pair: PAIR, signatureId: "sig-1", source: "fan", signerId: "p1", nomineeXHandle: "@demishassabis" });
    await run();
    expect(captureServerEvent).toHaveBeenCalledWith(ANALYTICS_EVENTS.engage.quickVoteCreated, expect.objectContaining({ variant: "pledge", already_signed: false }));
  });

  it("refuses a vote that belongs to another profile, with that sentence, and captures nothing", async () => {
    resolvePledgeBacker.mockResolvedValue("p1");
    castBackerVote.mockRejectedValue(new AppError("vote_not_yours"));
    expect(await castBackingVoteAction({ ...base, kind: "pledge", accessToken: TOKEN })).toEqual({
      success: false,
      data: null,
      error: "vote_not_yours",
      message: "This vote belongs to another profile.",
    });
    await run();
    expect(captureServerEvent).not.toHaveBeenCalled();
  });
});

describe("a boost's vote", () => {
  it("is the identity cookie's (a shallow sign-in is enough), public or private as chosen, under the typed names", async () => {
    viewer = { profile_id: "p9", email: "Fan@Example.com", x_handle: null };
    expect((await castBackingVoteAction({ ...base, kind: "boost", firstName: "Fan", lastName: "Friend", accessToken: null })).success).toBe(true);
    expect(resolvePledgeBacker).not.toHaveBeenCalled();
    expect(castPublicVote).toHaveBeenCalledWith("db", expect.objectContaining({ signer: expect.objectContaining({ profileId: "p9", email: "Fan@Example.com", displayName: "Fan F." }) }));
    await castBackingVoteAction({ ...base, kind: "boost", isPublic: false, accessToken: null });
    expect(castPrivateVote).toHaveBeenCalledWith("db", expect.objectContaining({ signer: expect.objectContaining({ displayName: "Anonymous" }) }));
  });

  it("asks for a sign-in when there is no session at all", async () => {
    expect(await castBackingVoteAction({ ...base, kind: "boost", accessToken: null })).toMatchObject({ success: false, error: "sign_in", message: "Sign in to vote." });
  });
});

describe("the fan's words on their vote", () => {
  const words = { podcast: "dwarkesh", guest: "demis-hassabis", signatureId: "6f9c1c55-7d0c-4c43-9a3c-5b7e0f2d4a11", comment: " Mine. ", variant: "voice" };

  it("lands on the viewer's own signature and is captured", async () => {
    viewer = { profile_id: "p9", email: "fan@example.com", x_handle: null };
    setSignatureComment.mockResolvedValue({ id: words.signatureId });
    expect(await saveVoteCommentAction(words)).toEqual({ success: true, data: { signatureId: words.signatureId }, message: "Thanks for adding your voice.", error: null });
    expect(setSignatureComment).toHaveBeenCalledWith("db", { pair: PAIR, signatureId: words.signatureId, viewer: { profileId: "p9", email: "fan@example.com" }, comment: " Mine. " });
    await run();
    expect(captureServerEvent).toHaveBeenCalledWith(ANALYTICS_EVENTS.nominations.voteCommentSaved, expect.objectContaining({ variant: "voice", surface: "nominate_flow" }));
  });

  it("someone else's signature is not found; signed out asks for a sign-in", async () => {
    viewer = { profile_id: "p9", email: "fan@example.com", x_handle: null };
    setSignatureComment.mockRejectedValue(new AppError("not_found"));
    expect(await saveVoteCommentAction(words)).toMatchObject({ success: false, error: "not_found", message: "We couldn't find your vote to add this to." });
    viewer = null;
    expect(await saveVoteCommentAction(words)).toMatchObject({ success: false, error: "sign_in", message: "Sign in to add your voice." });
  });
});
