/** @jest-environment node */

const SENDER = { profileId: null, pageUrl: "https://dlogos.xyz/explore", userAgent: "jest", ip: "1.2.3.4", user: null };
jest.mock("@/app/_shared/lib/inquiries", () => ({ requestSender: async () => SENDER }));
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const submitFeedback = jest.fn();
const prepareFeedbackUploads = jest.fn();
const postFeedback = jest.fn(async () => true);
jest.mock("@/services/feedback", () => ({
  submitFeedback: (...a: unknown[]) => submitFeedback(...a),
  prepareFeedbackUploads: (...a: unknown[]) => prepareFeedbackUploads(...a),
  postFeedback: (...a: unknown[]) => postFeedback(...(a as [])),
}));
jest.mock("@/services/uploads", () => jest.requireActual("@/services/uploads/policies"));
const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (...a: unknown[]) => captured(...a) }));
const listHottestNominations = jest.fn();
const rankSpeakers = jest.fn();
const rankPodcasts = jest.fn();
jest.mock("@/services/discovery", () => ({
  listHottestNominations: (...a: unknown[]) => listHottestNominations(...a),
  rankSpeakers: (...a: unknown[]) => rankSpeakers(...a),
  rankPodcasts: (...a: unknown[]) => rankPodcasts(...a),
}));
jest.mock("@/app/_shared/lib/deckNomination", () => ({ toDeckNomination: (row: { id: string }) => ({ nominee_profile_id: row.id }) }));
jest.mock("next/cache", () => ({ cacheLife: jest.fn() }));

import { AppError } from "@/lib/errors";
import { loadSearchPodcasts, loadSearchSpeakers, loadSearchTrending, prepareFeedbackAttachments, sendFeedback } from "../shellActions";

let ipSeq = 0;
beforeEach(() => {
  afterQueue.length = 0;
  requestHeaders = new Headers({ "x-forwarded-for": `40.0.0.${++ipSeq}` });
  jest.clearAllMocks();
});
const runAfter = () => Promise.all(afterQueue.map((task) => task()));

describe("sendFeedback", () => {
  it("stores the trimmed comment at the dialog's rating, then posts to Slack and captures", async () => {
    submitFeedback.mockResolvedValueOnce({ id: "f1", attachments: [] });
    expect(await sendFeedback({ comment: "  Love it  " })).toEqual({ success: true, data: { id: "f1" }, message: "Thanks for your feedback!", error: null });
    expect(submitFeedback).toHaveBeenCalledWith("db", { sender: SENDER, rating: 5, comment: "Love it", attachments: [] });
    expect(postFeedback).not.toHaveBeenCalled();
    await runAfter();
    expect(postFeedback).toHaveBeenCalledWith(5, "Love it", SENDER, []);
    expect(captured).toHaveBeenCalledWith("feedback_v1:submitted", { attachments: 0, signed_in: false });
  });

  it("passes the uploaded paths to the service and their count to the capture", async () => {
    const stored = [{ path: "feedback/2026-10-16/a.png", url: "https://s/a.png", mime: "image/png", bytes: 3 }];
    submitFeedback.mockResolvedValueOnce({ id: "f2", attachments: stored });
    await sendFeedback({ comment: "Bug", attachments: ["feedback/2026-10-16/anon.a.png"] });
    expect(submitFeedback).toHaveBeenCalledWith("db", expect.objectContaining({ attachments: ["feedback/2026-10-16/anon.a.png"] }));
    await runAfter();
    expect(postFeedback).toHaveBeenCalledWith(5, "Bug", SENDER, stored);
    expect(captured).toHaveBeenCalledWith("feedback_v1:submitted", { attachments: 1, signed_in: false });
  });

  it("refuses an empty or oversized comment with a message", async () => {
    expect(await sendFeedback({ comment: "   " })).toMatchObject({ success: false, error: "invalid_input", message: "Please provide feedback before submitting." });
    expect(await sendFeedback({ comment: "x".repeat(1001) })).toMatchObject({ success: false, error: "invalid_input" });
    expect(submitFeedback).not.toHaveBeenCalled();
  });

  it("answers a refused upload with the registry message and a failed write with its own (no silent failure)", async () => {
    submitFeedback.mockRejectedValueOnce(new AppError("unsupported_type"));
    expect(await sendFeedback({ comment: "hi", attachments: ["p"] })).toMatchObject({ success: false, error: "unsupported_type", message: "That file type isn't supported." });
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    submitFeedback.mockRejectedValueOnce(new Error("db down"));
    expect(await sendFeedback({ comment: "hi" })).toMatchObject({ success: false, error: "internal", message: "We couldn't send your feedback. Please try again." });
    expect(afterQueue).toHaveLength(0);
  });

  it("is rate limited (5 a minute per IP)", async () => {
    submitFeedback.mockResolvedValue({ id: "f", attachments: [] });
    for (let i = 0; i < 5; i++) await sendFeedback({ comment: "hi" });
    expect(await sendFeedback({ comment: "hi" })).toMatchObject({ success: false, error: "rate_limited" });
  });
});

describe("prepareFeedbackAttachments", () => {
  const files = [{ size: 10, type: "image/png" }];

  it("mints one signed upload per file for the visitor", async () => {
    prepareFeedbackUploads.mockResolvedValueOnce([{ path: "p", token: "t", signedUrl: "u" }]);
    expect(await prepareFeedbackAttachments({ files })).toMatchObject({ success: true, data: [{ path: "p", token: "t", signedUrl: "u" }] });
    expect(prepareFeedbackUploads).toHaveBeenCalledWith("db", { sender: { profileId: null }, files });
  });

  it("fails closed with a clear message while uploads are unavailable (no staging bucket, demo mode)", async () => {
    prepareFeedbackUploads.mockRejectedValueOnce(new AppError("uploads_unavailable"));
    expect(await prepareFeedbackAttachments({ files })).toMatchObject({
      success: false,
      error: "uploads_unavailable",
      message: "Attachments can't be uploaded right now. Remove them to send your feedback, or try again later.",
    });
  });

  it("refuses more than five files or a bad claim before minting", async () => {
    expect(await prepareFeedbackAttachments({ files: Array(6).fill(files[0]) })).toMatchObject({ success: false, error: "invalid_input", message: "Attach up to 5 files." });
    expect(await prepareFeedbackAttachments({ files: [{ size: 0, type: "image/png" }] })).toMatchObject({ success: false, error: "invalid_input" });
    expect(prepareFeedbackUploads).not.toHaveBeenCalled();
  });

  it("keeps a per-minute limit of 5", async () => {
    prepareFeedbackUploads.mockResolvedValue([]);
    for (let i = 0; i < 5; i++) await prepareFeedbackAttachments({ files });
    expect(await prepareFeedbackAttachments({ files })).toMatchObject({ success: false, error: "rate_limited" });
  });
});

describe("loadSearchTrending", () => {
  it("reads the six trending nominations of the 30-day window, as deck cards", async () => {
    listHottestNominations.mockResolvedValueOnce([{ id: "n1" }]);
    expect(await loadSearchTrending()).toMatchObject({ success: true, data: [{ nominee_profile_id: "n1" }] });
    expect(listHottestNominations).toHaveBeenCalledWith("db", { recentDays: 30, limit: 6 });
  });

  it("answers a failed read with a code and a message", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    listHottestNominations.mockRejectedValueOnce(new Error("trending → 500"));
    expect(await loadSearchTrending()).toMatchObject({ success: false, error: "search_unavailable", message: "Trending nominations aren't available right now." });
  });
});

describe("loadSearchSpeakers / loadSearchPodcasts", () => {
  it("read six of the discovery rankings over the 30-day window", async () => {
    rankSpeakers.mockResolvedValueOnce([{ id: "k1" }]);
    rankPodcasts.mockResolvedValueOnce([{ id: "p1" }]);
    expect(await loadSearchSpeakers()).toMatchObject({ success: true, data: [{ id: "k1" }] });
    expect(await loadSearchPodcasts()).toMatchObject({ success: true, data: [{ id: "p1" }] });
    expect(rankSpeakers).toHaveBeenCalledWith("db", { sort: "month", limit: 6 });
    expect(rankPodcasts).toHaveBeenCalledWith("db", { sort: "window", windowDays: 30, limit: 6 });
  });

  it("answer a failed read with a code and a message", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    rankSpeakers.mockRejectedValueOnce(new Error("down"));
    rankPodcasts.mockRejectedValueOnce(new Error("down"));
    expect(await loadSearchSpeakers()).toMatchObject({ success: false, error: "search_unavailable", message: "Speakers aren't available right now." });
    expect(await loadSearchPodcasts()).toMatchObject({ success: false, error: "search_unavailable", message: "Podcasts aren't available right now." });
  });

  it("keep their former routes' limit of 60 a minute", async () => {
    rankSpeakers.mockResolvedValue([]);
    for (let i = 0; i < 60; i++) await loadSearchSpeakers();
    expect(await loadSearchSpeakers()).toMatchObject({ success: false, error: "rate_limited" });
    expect(rankSpeakers).toHaveBeenCalledTimes(60);
  });
});
