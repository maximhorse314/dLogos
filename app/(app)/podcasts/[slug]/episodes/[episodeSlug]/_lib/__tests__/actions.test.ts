/** @jest-environment node */
// The episode page's Server Actions: guard (viewer, input), the service call, the envelope, and
// the effects off the response (capture, the reply notification, the moderation ping).
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
let viewer: { profile_id: string; email: string } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => viewer }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const captureServerEvent = jest.fn(async () => undefined);
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: (...a: unknown[]) => captureServerEvent(...(a as [])) }));
const svc = {
  likeComment: jest.fn(),
  unlikeComment: jest.fn(),
  rateEpisode: jest.fn(),
  postComment: jest.fn(),
  notifyCommentReply: jest.fn(),
  reportComment: jest.fn(),
  postCommentReport: jest.fn(),
  askEpisode: jest.fn(),
  readTranscriptPage: jest.fn(),
  saveEpisode: jest.fn(),
  unsaveEpisode: jest.fn(),
};
jest.mock("@/services/episodes", () => ({
  ...Object.fromEntries(
    ["likeComment", "unlikeComment", "rateEpisode", "postComment", "notifyCommentReply", "reportComment", "postCommentReport", "askEpisode", "readTranscriptPage", "saveEpisode", "unsaveEpisode"].map((k) => [
      k,
      (...a: unknown[]) => (svc as Record<string, jest.Mock>)[k](...a),
    ]),
  ),
  TRANSCRIPT_MAX_PAGE: 200,
}));

import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { AppError } from "@/lib/errors";
import { askEpisode, loadTranscriptPage, postComment, rateEpisode, reportComment, setCommentLike } from "../actions";
import { setEpisodeSave } from "@/app/_shared/episodes/actions";

const EP = "30000000-0000-4000-8000-000000000003";
const C1 = "30000000-0000-4000-8000-000000000004";
const FAN = { profile_id: "fan-1", email: "fan@example.com" };
const flush = () => Promise.all(afterQueue.map((task) => task()));

let ip = 0;
beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  viewer = FAN;
  requestHeaders = new Headers({ "x-forwarded-for": `30.0.0.${++ip}` });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("signed out", () => {
  it("every write answers sign_in with its surface's words, and writes nothing", async () => {
    viewer = null;
    expect(await postComment({ episodeId: EP, content: "Hi" })).toEqual({ success: false, data: null, error: "sign_in", message: "Please log in to post comments." });
    expect(await rateEpisode({ episodeId: EP, stars: 4 })).toMatchObject({ error: "sign_in", message: "Please log in to rate this episode." });
    expect(await setCommentLike({ commentId: C1, liked: false })).toMatchObject({ error: "sign_in" });
    expect(await reportComment({ commentId: C1 })).toMatchObject({ error: "sign_in" });
    expect(await askEpisode({ episodeId: EP, question: "What about AGI?" })).toMatchObject({ error: "sign_in" });
    expect(await setEpisodeSave({ episodeId: EP, kind: "favorite", saved: false })).toMatchObject({ error: "sign_in", message: "Please log in to save episodes." });
    for (const fn of Object.values(svc)) expect(fn).not.toHaveBeenCalled();
  });
});

describe("postComment", () => {
  it("posts as the viewer, answers the comment, then notifies a reply's parent and captures", async () => {
    const comment = { id: "c2", content: "Reply", timestamp_ms: null, parent_comment_id: C1, created_at: "now" };
    svc.postComment.mockResolvedValueOnce(comment);
    svc.notifyCommentReply.mockResolvedValueOnce(true);
    expect(await postComment({ episodeId: EP, content: " Reply ", timestamp_ms: null, parent_comment_id: C1 })).toEqual({ success: true, data: { comment }, message: "Comment posted.", error: null });
    expect(svc.postComment).toHaveBeenCalledWith("db", { episodeId: EP, profileId: "fan-1", content: "Reply", timestampMs: null, parentCommentId: C1 });
    expect(svc.notifyCommentReply).not.toHaveBeenCalled();
    await flush();
    expect(svc.notifyCommentReply).toHaveBeenCalledWith("db", { episodeId: EP, parentCommentId: C1, replierProfileId: "fan-1" });
    expect(captureServerEvent).toHaveBeenCalledWith(ANALYTICS_EVENTS.episode.commentPosted, { episode_id: EP, is_reply: true, has_timestamp: false });
  });

  it("refuses an empty comment and a reply to a reply", async () => {
    expect(await postComment({ episodeId: EP, content: "   " })).toMatchObject({ error: "invalid_input", message: "Write something first." });
    svc.postComment.mockRejectedValueOnce(new AppError("invalid_parent_comment"));
    expect(await postComment({ episodeId: EP, content: "x", parent_comment_id: C1 })).toMatchObject({ error: "invalid_parent_comment", message: "You can only reply to a top-level comment on this episode." });
  });
});

describe("rateEpisode", () => {
  it("rates on the half-star grid and captures", async () => {
    svc.rateEpisode.mockResolvedValueOnce({ id: "r1", stars: 4.5, review: "Good" });
    expect(await rateEpisode({ episodeId: EP, stars: 4.5, review: " Good " })).toEqual({ success: true, data: { stars: 4.5, review: "Good" }, message: "Rating saved.", error: null });
    expect(svc.rateEpisode).toHaveBeenCalledWith("db", { episodeId: EP, profileId: "fan-1", stars: 4.5, review: "Good" });
    await flush();
    expect(captureServerEvent).toHaveBeenCalledWith(ANALYTICS_EVENTS.episode.ratingSubmitted, { episode_id: EP, stars: 4.5, has_review: true });
    expect(await rateEpisode({ episodeId: EP, stars: 4.2 })).toMatchObject({ error: "invalid_input" });
  });
});

describe("setCommentLike", () => {
  it("likes, or takes the like back, and captures the new state", async () => {
    svc.likeComment.mockResolvedValueOnce({ liked: true });
    expect(await setCommentLike({ commentId: C1, liked: false })).toMatchObject({ success: true, data: { liked: true } });
    svc.unlikeComment.mockResolvedValueOnce({ liked: false });
    expect(await setCommentLike({ commentId: C1, liked: true })).toMatchObject({ success: true, data: { liked: false } });
    await flush();
    expect(captureServerEvent).toHaveBeenCalledWith(ANALYTICS_EVENTS.episode.commentLiked, { comment_id: C1, active: true });
    expect(captureServerEvent).toHaveBeenCalledWith(ANALYTICS_EVENTS.episode.commentLiked, { comment_id: C1, active: false });
  });
});

describe("reportComment", () => {
  const report = { isNew: true, commentId: C1, content: "Spam", authorName: "Ann", episodeTitle: "Ep", episodePath: "/podcasts/s/episodes/e" };

  it("pings moderation once, for a new report", async () => {
    svc.reportComment.mockResolvedValueOnce(report);
    expect(await reportComment({ commentId: C1, reason: " spam " })).toEqual({ success: true, data: { reported: true }, message: "Thanks. Our team will review this comment.", error: null });
    await flush();
    expect(svc.postCommentReport).toHaveBeenCalledWith(report, { reason: "spam", siteUrl: expect.any(String) });
    afterQueue.length = 0;
    svc.postCommentReport.mockClear();
    svc.reportComment.mockResolvedValueOnce({ ...report, isNew: false });
    await reportComment({ commentId: C1 });
    await flush();
    expect(svc.postCommentReport).not.toHaveBeenCalled();
  });

  it("a gone comment says so", async () => {
    svc.reportComment.mockRejectedValueOnce(new AppError("comment_not_found"));
    expect(await reportComment({ commentId: C1 })).toMatchObject({ error: "comment_not_found", message: "That comment no longer exists." });
  });
});

describe("askEpisode", () => {
  it("answers and captures on submit, answered or not", async () => {
    const answer = { answer: "He said [1:02]", citations: [{ hms: "1:02", seconds: 62 }], model: "deepseek-chat" };
    svc.askEpisode.mockResolvedValueOnce(answer);
    expect(await askEpisode({ episodeId: EP, question: "What about AGI?" })).toEqual({ success: true, data: answer, message: "Answer ready.", error: null });
    svc.askEpisode.mockRejectedValueOnce(new AppError("ask_failed", { cause: new Error("deepseek 500") }));
    expect(await askEpisode({ episodeId: EP, question: "What about AGI?" })).toMatchObject({ error: "ask_failed", message: "Couldn't get an answer right now. Please try again." });
    svc.askEpisode.mockRejectedValueOnce(new AppError("no_transcript"));
    expect(await askEpisode({ episodeId: EP, question: "What about AGI?" })).toMatchObject({ error: "no_transcript" });
    await flush();
    expect(captureServerEvent).toHaveBeenCalledTimes(3);
    expect(await askEpisode({ episodeId: EP, question: "x" })).toMatchObject({ error: "invalid_input", message: "Ask a question between 3 and 300 characters." });
  });
});

describe("loadTranscriptPage", () => {
  it("reads a page without a viewer; refuses a bad id or page", async () => {
    viewer = null;
    const page = { segments: [], total: 0, page: 2, page_size: 500, has_more: false };
    svc.readTranscriptPage.mockResolvedValueOnce(page);
    expect(await loadTranscriptPage({ episodeId: EP, page: 2 })).toEqual({ success: true, data: page, message: undefined, error: null });
    expect(svc.readTranscriptPage).toHaveBeenCalledWith("db", { episodeId: EP, page: 2 });
    expect(await loadTranscriptPage({ episodeId: "x", page: 0 })).toMatchObject({ error: "invalid_input" });
    expect(await loadTranscriptPage({ episodeId: EP, page: 201 })).toMatchObject({ error: "invalid_input" });
  });
});

describe("setEpisodeSave (shared)", () => {
  it("saves or removes as the viewer and captures with the surface (unknown surfaces count as the hero)", async () => {
    svc.saveEpisode.mockResolvedValueOnce({ saved: true, kind: "watchlist" });
    expect(await setEpisodeSave({ episodeId: EP, kind: "watchlist", saved: false, surface: "episode_card" })).toMatchObject({ success: true, data: { saved: true, kind: "watchlist" } });
    expect(svc.saveEpisode).toHaveBeenCalledWith("db", { episodeId: EP, profileId: "fan-1", kind: "watchlist" });
    svc.unsaveEpisode.mockResolvedValueOnce({ saved: false, kind: "favorite" });
    await setEpisodeSave({ episodeId: EP, kind: "favorite", saved: true, surface: "nope" });
    await flush();
    expect(captureServerEvent).toHaveBeenCalledWith(ANALYTICS_EVENTS.episode.saveToggled, { episode_id: EP, kind: "watchlist", active: true, surface: "episode_card" });
    expect(captureServerEvent).toHaveBeenCalledWith(ANALYTICS_EVENTS.episode.saveToggled, { episode_id: EP, kind: "favorite", active: false, surface: "episode_hero" });
    expect(await setEpisodeSave({ episodeId: EP, kind: "later", saved: false })).toMatchObject({ error: "invalid_input" });
  });
});
