/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const list = jest.fn();
const vote = jest.fn();
const unvote = jest.fn();
jest.mock("@/services/campaigns", () => ({
  listSpeakerCampaigns: (...a: unknown[]) => list(...a),
  voteForCampaignSpeaker: (...a: unknown[]) => vote(...a),
  removeCampaignSpeakerVote: (...a: unknown[]) => unvote(...a),
}));
jest.mock("@/app/_shared/lib/viewerApi", () => ({ currentViewer: jest.fn() }));
jest.mock("@/app/_shared/favorites/actions", () => ({ setSpeakerFavorite: jest.fn(), setNominationFavorite: jest.fn() }));
const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (event: string, props: unknown) => captured(event, props) }));

import { AppError } from "@/lib/errors";
import { loadCampaignVoteState, voteForCampaignSpeaker } from "../actions";

const ANON = "40000000-0000-4000-8000-000000000004";
const SPEAKER = "50000000-0000-4000-8000-000000000005";
const flush = () => Promise.all(afterQueue.splice(0).map((task) => task()));

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  requestHeaders = new Headers({ "x-forwarded-for": `40.0.0.${++ipSeq}` });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("loadCampaignVoteState", () => {
  it("rejects a handle with @ and a voter that is not an anonymous id", async () => {
    expect(await loadCampaignVoteState({ profileKey: "@ada", anonymousId: ANON })).toMatchObject({ success: false, error: "invalid_input" });
    expect(await loadCampaignVoteState({ profileKey: "ada", anonymousId: "me" })).toMatchObject({ success: false, error: "invalid_input" });
    expect(list).not.toHaveBeenCalled();
  });

  it("returns only each campaign's id, count and this browser's vote", async () => {
    list.mockResolvedValueOnce([{ id: SPEAKER, has_voted: true, vote_count: 3, voters: [{ name: "x" }], campaign_title: "T" }]);
    expect(await loadCampaignVoteState({ profileKey: "ada", anonymousId: ANON })).toEqual({
      success: true,
      data: { campaigns: [{ id: SPEAKER, has_voted: true, vote_count: 3 }] },
      error: null,
    });
    expect(list).toHaveBeenCalledWith("db", { username: "ada", voter: { anonymousId: ANON } });
  });
});

describe("voteForCampaignSpeaker", () => {
  const input = { campaignSlug: "ai-safety", speakerId: SPEAKER, anonymousId: ANON, vote: true };

  it("rejects a bad speaker id", async () => {
    expect(await voteForCampaignSpeaker({ ...input, speakerId: "x" })).toMatchObject({ success: false, error: "invalid_input", message: expect.any(String) });
    expect(vote).not.toHaveBeenCalled();
  });

  it("votes, says so and then captures the upvote", async () => {
    vote.mockResolvedValueOnce({ speaker_id: SPEAKER, vote_count: 4, voted: true });
    expect(await voteForCampaignSpeaker(input)).toEqual({ success: true, data: { speaker_id: SPEAKER, vote_count: 4, voted: true }, message: "Vote recorded.", error: null });
    expect(vote).toHaveBeenCalledWith("db", { slug: "ai-safety", speakerId: SPEAKER, voter: { anonymousId: ANON } });
    await flush();
    expect(captured).toHaveBeenCalledWith("campaign_v1:speaker_upvoted", { campaign_slug: "ai-safety", speaker_id: SPEAKER, surface: "profile_page" });
  });

  it("takes a vote back without capturing an upvote", async () => {
    unvote.mockResolvedValueOnce({ speaker_id: SPEAKER, vote_count: 3, voted: false });
    expect(await voteForCampaignSpeaker({ ...input, vote: false })).toMatchObject({ success: true, message: "Vote removed." });
    expect(vote).not.toHaveBeenCalled();
    await flush();
    expect(captured).not.toHaveBeenCalled();
  });

  it("turns a refusal into the card's message", async () => {
    vote.mockRejectedValueOnce(new AppError("not_found"));
    expect(await voteForCampaignSpeaker(input)).toMatchObject({ success: false, error: "not_found", message: "Couldn't record your vote — please try again." });
  });
});
