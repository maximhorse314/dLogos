/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
let viewer: { profile_id: string; email: string; x_handle: null } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => viewer }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const castPublicVote = jest.fn();
const castPrivateVote = jest.fn();
jest.mock("@/services/votes", () => ({
  ...jest.requireActual("@/services/votes/shared"),
  castPublicVote: (...a: unknown[]) => castPublicVote(...a),
  castPrivateVote: (...a: unknown[]) => castPrivateVote(...a),
}));
jest.mock("@/services/shareLinks", () => ({ findNominationShareAlias: async () => "jre-ada" }));
const mint = jest.fn();
jest.mock("@/services/webPeopleSearch", () => ({ pickPersonForVote: (...a: unknown[]) => mint(...a) }));
const indexPerson = jest.fn(async () => true);
jest.mock("@/services/search", () => ({ indexPerson: (...a: unknown[]) => indexPerson(...(a as [])) }));
const captureServerEvent = jest.fn(async () => undefined);
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: (...a: unknown[]) => captureServerEvent(...(a as [])) }));
const afterNewVote = jest.fn();
jest.mock("../effects", () => ({ afterNewVote: (...a: unknown[]) => afterNewVote(...a) }));
const PEOPLE: Record<string, { id: string; slug: string; x_handle: string | null }> = {
  ada: { id: "ada-1", slug: "ada", x_handle: "@ada" },
  "new-1": { id: "new-1", slug: "new-person", x_handle: null },
};
// The show gate a web pick checks before it mints anyone.
jest.mock("@/services/podcasts", () => ({ getPodcastGate: async (_db: unknown, { slug }: { slug: string }) => (slug === "jre" ? { id: "pod-1", slug } : null) }));
// The one pair resolver: the show by slug, the person by slug or id.
jest.mock("@/services/nominations", () => ({
  resolvePair: async (_db: unknown, { podcastSlug, nominee }: { podcastSlug: string; nominee: string }) => {
    const person = PEOPLE[nominee];
    return podcastSlug === "jre" && person ? { podcastId: "pod-1", podcastSlug, nomineeProfileId: person.id, nominee: person } : null;
  },
}));

import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { castVoteAction } from "../actions";

const VOTE = { podcast: "jre", guest: "ada", web: null, comment: "  Because.  ", firstName: "Fia", lastName: "Fan", username: null, referrerCode: null, surface: "spin" };
const FAN = { profile_id: "fan-1", email: "fia@example.com", x_handle: null };

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  viewer = FAN;
  requestHeaders = new Headers({ "x-forwarded-for": `30.0.0.${++ipSeq}` });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("castVoteAction", () => {
  it("casts the signed-in fan's public vote, answers with the vote, then captures it and sets off the new vote's effects", async () => {
    castPublicVote.mockResolvedValueOnce({ id: "sig-1", inviteCode: "ABC123", signatureNumber: 7, comment: "Because.", isNew: true });
    const result = await castVoteAction(VOTE);
    expect(result).toEqual({
      success: true,
      data: { signatureId: "sig-1", inviteCode: "ABC123", signatureNumber: 7, alreadySigned: false, votedFor: { slug: "ada", handle: "ada", profileId: "ada-1" }, shareAlias: "jre-ada" },
      message: "Vote recorded.",
      error: null,
    });
    expect(castPublicVote).toHaveBeenCalledWith("db", {
      pair: { podcastId: "pod-1", nomineeProfileId: "ada-1" },
      signer: { profileId: "fan-1", email: "fia@example.com", firstName: "Fia", lastName: "Fan", displayName: "Fia" },
      comment: "Because.",
      ipHash: Buffer.from(`30.0.0.${ipSeq}`).toString("base64"),
      referrerCode: null,
    });
    expect(afterNewVote).toHaveBeenCalledWith({ pair: { podcastId: "pod-1", nomineeProfileId: "ada-1" }, signatureId: "sig-1", source: "fan", signerId: "fan-1", nomineeXHandle: "@ada" });
    await Promise.all(afterQueue.map((task) => task()));
    expect(captureServerEvent).toHaveBeenCalledWith(ANALYTICS_EVENTS.engage.quickVoteCreated, {
      podcast_id: "pod-1",
      nominee_slug: "ada",
      x_handle: "@ada",
      surface: "spin",
      already_signed: false,
    });
  });

  it("an address that already voted gets its vote back, with no new-vote effects; a private vote is Anonymous", async () => {
    castPublicVote.mockResolvedValueOnce({ id: "sig-1", inviteCode: "ABC123", signatureNumber: 7, comment: null, isNew: false });
    const again = await castVoteAction(VOTE);
    expect(again).toMatchObject({ success: true, data: { alreadySigned: true }, message: expect.stringContaining("already voted") });
    expect(afterNewVote).not.toHaveBeenCalled();

    castPrivateVote.mockResolvedValueOnce({ id: "sig-2", inviteCode: "DEF456", signatureNumber: 8, comment: null, isNew: true });
    await castVoteAction({ ...VOTE, isPublic: false });
    expect(castPrivateVote).toHaveBeenCalledWith("db", expect.objectContaining({ signer: expect.objectContaining({ displayName: "Anonymous" }) }));
  });

  it("refuses a signed-out fan, an unknown pair and a malformed vote before any write", async () => {
    viewer = null;
    expect(await castVoteAction(VOTE)).toEqual({ success: false, data: null, error: "sign_in", message: "Sign in to vote." });
    viewer = FAN;
    expect(await castVoteAction({ ...VOTE, guest: "nobody" })).toMatchObject({ success: false, error: "nominee_unresolvable" });
    expect(await castVoteAction({ ...VOTE, guest: null })).toMatchObject({ success: false, error: "invalid_input", message: "That vote couldn't be read. Please try again." });
    expect(castPublicVote).not.toHaveBeenCalled();
  });

  it("a web pick that matches a profile already on dLogos casts nothing and returns the candidates", async () => {
    mint.mockResolvedValueOnce({ kind: "existing", existing: [{ slug: "brian-lowenstein-16b624", name: "Brian Lowenstein" }] });
    const web = { searchId: "6f9c1c55-7d0c-4c43-9a3c-5b7e0f2d4a11", personKey: "brian-lowenstein" };
    expect(await castVoteAction({ ...VOTE, guest: null, web })).toEqual({
      success: false,
      error: "needs_review",
      message: expect.any(String),
      data: { existing: [{ slug: "brian-lowenstein-16b624", name: "Brian Lowenstein" }] },
    });
    expect(castPublicVote).not.toHaveBeenCalled();
  });

  it("a web pick on a show that is not on dLogos mints nobody and casts nothing", async () => {
    const WEB = { searchId: "00000000-0000-4000-8000-000000000009", personKey: "person-key-1" };
    expect(await castVoteAction({ ...VOTE, podcast: "no-such-show", guest: null, web: WEB })).toMatchObject({ success: false, error: "nominee_unresolvable" });
    expect(mint).not.toHaveBeenCalled();
    expect(castPublicVote).not.toHaveBeenCalled();
  });

  it("a web pick minted now votes on the new profile and captures its creation", async () => {
    const row = { id: "new-1", slug: "new-person", x_handle: null, first_name: "New", last_name: "Person" };
    mint.mockResolvedValueOnce({ kind: "person", person: { id: "new-1", slug: "new-person", xHandle: null, firstName: "New", lastName: "Person" }, created: true, row });
    castPublicVote.mockResolvedValueOnce({ id: "sig-3", inviteCode: "GHI789", signatureNumber: 1, comment: null, isNew: true });
    const web = { searchId: "6f9c1c55-7d0c-4c43-9a3c-5b7e0f2d4a11", personKey: "new-person-key" };
    const result = await castVoteAction({ ...VOTE, guest: null, web });
    expect(result).toMatchObject({ success: true, data: { votedFor: { slug: "new-person", handle: null, profileId: "new-1" } } });
    await Promise.all(afterQueue.map((task) => task()));
    expect(captureServerEvent).toHaveBeenCalledWith(ANALYTICS_EVENTS.webPeopleSearch.nomineeCreated, { surface: "spin", person_key: "new-person-key", has_x_handle: false });
    expect(indexPerson).toHaveBeenCalledWith(row);
  });

  it("a failed write is a message, never a thrown error", async () => {
    castPublicVote.mockRejectedValueOnce(new Error("connection lost"));
    expect(await castVoteAction(VOTE)).toEqual({ success: false, data: null, error: "internal", message: "We couldn't record your vote. Please try again." });
  });
});
