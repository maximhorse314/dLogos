/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
const refresh = jest.fn();
jest.mock("next/cache", () => ({ refresh: () => refresh() }));
let viewer: { profile_id: string; email: string; x_handle: string | null } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => viewer }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const castVote = jest.fn();
const getViewerVotes = jest.fn();
jest.mock("@/services/polls", () => ({
  isValidPollSlug: () => true,
  castVote: (...a: unknown[]) => castVote(...a),
  getViewerVotes: (...a: unknown[]) => getViewerVotes(...a),
}));
const POLL = { id: "11111111-1111-4111-8111-111111111111", slug: "who-next-aaaaaa", kind: "guest", archetype: "which_mic", votesCount: 3, subject: { type: "podcast" } };
let pollRead: { poll: typeof POLL | null } | null = { poll: POLL };
jest.mock("../reads", () => ({
  pollBySlugCached: async () => pollRead,
  livePollNumbers: async () => ({ counts: { [POLL.id]: { votes: 4, options: { o: 4 } } }, votes: {} }),
}));
const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (...a: unknown[]) => captured(...a) }));

import { AppError } from "@/lib/errors";
import { loadPollViewerVotes, votePoll } from "../actions";

const OPTION = "22222222-2222-4222-8222-222222222222";
const vote = (over: Record<string, unknown> = {}) => votePoll({ slug: POLL.slug, optionId: OPTION, anonId: "anon-key-0001", surface: "polls_index", ...over });

let ipSeq = 0;
beforeEach(() => {
  viewer = null;
  pollRead = { poll: POLL };
  afterQueue.length = 0;
  requestHeaders = new Headers({ "x-forwarded-for": `60.0.0.${++ipSeq}` });
  jest.clearAllMocks();
});

describe("votePoll", () => {
  it("records a signed-out vote by anon key, answers the settled counts and captures it", async () => {
    castVote.mockResolvedValueOnce({ recorded: true, optionId: OPTION });
    expect(await vote()).toEqual({ success: true, data: { recorded: true, optionId: OPTION, votes: 4, options: { o: 4 } }, message: "Your vote is in.", error: null });
    expect(castVote).toHaveBeenCalledWith("db", { pollId: POLL.id, optionId: OPTION, profileId: null, anonId: "anon-key-0001" });
    await Promise.all(afterQueue.map((t) => t()));
    expect(captured).toHaveBeenCalledWith("polls_v1:voted", expect.objectContaining({ poll_id: POLL.id, option_id: OPTION, surface: "polls_index", signed_in: false }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("votes as the signed-in fan's profile, and a repeat is no capture", async () => {
    viewer = { profile_id: "fan-1", email: "f@x.io", x_handle: null };
    castVote.mockResolvedValueOnce({ recorded: false, optionId: "first" });
    expect(await vote()).toMatchObject({ success: true, message: "You had already voted in this poll.", data: { recorded: false, optionId: "first" } });
    expect(castVote).toHaveBeenCalledWith("db", expect.objectContaining({ profileId: "fan-1", anonId: null }));
    expect(afterQueue).toHaveLength(0);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("answers a closed poll, a missing poll and a failed poll read with their messages", async () => {
    castVote.mockRejectedValueOnce(new AppError("poll_closed"));
    expect(await vote()).toMatchObject({ success: false, error: "poll_closed", message: "This poll has already been decided." });
    pollRead = { poll: null };
    expect(await vote()).toMatchObject({ success: false, error: "not_found", message: "That poll isn't available." });
    pollRead = null;
    expect(await vote()).toMatchObject({ success: false, error: "unavailable", message: "We couldn't record your vote right now. Please try again." });
  });

  it("keeps the vote route's limit (30 a minute per IP)", async () => {
    castVote.mockResolvedValue({ recorded: false, optionId: OPTION });
    for (let i = 0; i < 30; i++) await vote();
    expect(await vote()).toMatchObject({ success: false, error: "rate_limited" });
  });
});

describe("loadPollViewerVotes", () => {
  it("is empty signed out and the fan's own votes signed in", async () => {
    expect(await loadPollViewerVotes([POLL.id])).toEqual({});
    viewer = { profile_id: "fan-1", email: "f@x.io", x_handle: null };
    getViewerVotes.mockResolvedValueOnce(new Map([[POLL.id, OPTION]]));
    expect(await loadPollViewerVotes([POLL.id])).toEqual({ [POLL.id]: OPTION });
    expect(getViewerVotes).toHaveBeenCalledWith("db", [POLL.id], { profileId: "fan-1", anonId: null });
  });
});
