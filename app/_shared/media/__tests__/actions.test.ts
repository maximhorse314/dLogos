/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
let identity: { profile_id: string; email: string; x_handle: string | null } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => identity }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (...a: unknown[]) => captured(...a) }));
const media = { createMediaUpload: jest.fn(), confirmMediaUpload: jest.fn(), prepareTranscription: jest.fn(), transcribeVoice: jest.fn() };
jest.mock("@/services/media", () => ({
  createMediaUpload: (...a: unknown[]) => media.createMediaUpload(...a),
  confirmMediaUpload: (...a: unknown[]) => media.confirmMediaUpload(...a),
  prepareTranscription: (...a: unknown[]) => media.prepareTranscription(...a),
  transcribeVoice: (...a: unknown[]) => media.transcribeVoice(...a),
}));

import { AppError } from "@/lib/errors";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { SITE_URL } from "@/lib/seo";
import { confirmMediaUploadAction, createMediaUploadAction, prepareTranscriptionAction, transcribeVoiceAction } from "../actions";

const PODCAST = "10000000-0000-4000-8000-000000000001";
const SIG = "20000000-0000-4000-8000-000000000002";
const VIDEO = "30000000-0000-4000-8000-000000000003";
const FAY = { profile_id: "fay", email: "fay@example.com", x_handle: null };
const take = { podcastId: PODCAST, nominee: "gina-media-m1a011", signatureId: SIG, mediaType: "video" };

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  identity = null;
  afterQueue.length = 0;
  requestHeaders = new Headers({ "x-forwarded-for": `71.0.0.${++ipSeq}` });
});
const runAfter = () => Promise.all(afterQueue.map((task) => task()));

describe("createMediaUploadAction (the Mux upload URL for the viewer's own take)", () => {
  it("asks a signed-out fan to sign in, and mints nothing", async () => {
    expect(await createMediaUploadAction(take)).toMatchObject({ success: false, error: "sign_in", message: "Sign in to add your voice." });
    expect(media.createMediaUpload).not.toHaveBeenCalled();
  });

  it("mints for the signed-in viewer, as the actor, for the site's origin", async () => {
    identity = FAY;
    media.createMediaUpload.mockResolvedValue({ videoId: VIDEO, uploadUrl: "https://storage.mux.test/1" });
    expect(await createMediaUploadAction(take)).toEqual({ success: true, data: { videoId: VIDEO, uploadUrl: "https://storage.mux.test/1" }, message: undefined, error: null });
    expect(media.createMediaUpload).toHaveBeenCalledWith("db", {
      pair: { podcastId: PODCAST, nominee: "gina-media-m1a011" },
      signatureId: SIG,
      kind: "video",
      actor: { profileId: "fay", email: "fay@example.com" },
      origin: SITE_URL,
    });
  });

  it("words someone else's vote, the daily quota and a missing Mux", async () => {
    identity = FAY;
    media.createMediaUpload.mockRejectedValueOnce(new AppError("vote_not_yours"));
    expect(await createMediaUploadAction(take)).toMatchObject({ success: false, error: "vote_not_yours", message: expect.stringContaining("another account") });
    media.createMediaUpload.mockRejectedValueOnce(new AppError("media_quota"));
    expect(await createMediaUploadAction(take)).toMatchObject({ success: false, error: "media_quota" });
    media.createMediaUpload.mockRejectedValueOnce(new AppError("media_unavailable"));
    expect(await createMediaUploadAction(take)).toMatchObject({ success: false, error: "media_unavailable" });
  });

  it("refuses a malformed take before the service", async () => {
    identity = FAY;
    expect(await createMediaUploadAction({ ...take, signatureId: "nope" })).toMatchObject({ success: false, error: "invalid_input" });
    expect(media.createMediaUpload).not.toHaveBeenCalled();
  });
});

describe("confirmMediaUploadAction (the one place the upload is captured)", () => {
  it("captures nomination_video_v1:uploaded on the server once the take is the viewer's", async () => {
    identity = FAY;
    media.confirmMediaUpload.mockResolvedValue({ videoId: VIDEO, podcastId: PODCAST, mediaType: "video" });
    expect(await confirmMediaUploadAction({ videoId: VIDEO, surface: "spin" })).toMatchObject({ success: true, data: { videoId: VIDEO }, message: "Video uploaded." });
    await runAfter();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.nominationVideo.uploaded, { surface: "spin", media_type: "video", podcast_id: PODCAST });
  });

  it("captures nothing for a take that is not theirs", async () => {
    identity = FAY;
    media.confirmMediaUpload.mockRejectedValue(new AppError("not_found"));
    expect(await confirmMediaUploadAction({ videoId: VIDEO, surface: "nominate" })).toMatchObject({ success: false, error: "not_found" });
    await runAfter();
    expect(captured).not.toHaveBeenCalled();
  });
});

describe("transcription (an audio take straight to Storage, read once and deleted)", () => {
  it("signs an upload for anyone, owned by the viewer or anon", async () => {
    media.prepareTranscription.mockResolvedValue({ path: "transcribe/2026-10-16/anon.x.webm", token: "t", signedUrl: "https://s/1" });
    expect(await prepareTranscriptionAction({ size: 1000, type: "audio/webm" })).toMatchObject({ success: true, data: { path: "transcribe/2026-10-16/anon.x.webm" } });
    expect(media.prepareTranscription).toHaveBeenCalledWith("db", { owner: "anon", file: { size: 1000, type: "audio/webm" } });
    identity = FAY;
    await prepareTranscriptionAction({ size: 1000, type: "audio/webm" });
    expect(media.prepareTranscription.mock.calls[1][1]).toMatchObject({ owner: "fay" });
  });

  it("fails closed with the uploads message while the staging bucket is missing", async () => {
    media.prepareTranscription.mockRejectedValue(new AppError("uploads_unavailable"));
    expect(await prepareTranscriptionAction({ size: 1000, type: "audio/webm" })).toMatchObject({ success: false, error: "uploads_unavailable", message: "File uploads aren't available right now. Please try again later." });
  });

  it("answers the words, or a sentence the fan can act on", async () => {
    media.transcribeVoice.mockResolvedValueOnce({ text: "Get her on.", wordCount: 3 });
    expect(await transcribeVoiceAction({ path: "transcribe/2026-10-16/anon.x.webm" })).toMatchObject({ success: true, data: { text: "Get her on.", wordCount: 3 } });
    media.transcribeVoice.mockRejectedValueOnce(new AppError("transcription_failed"));
    expect(await transcribeVoiceAction({ path: "transcribe/2026-10-16/anon.x.webm" })).toMatchObject({ success: false, message: "We couldn't turn your recording into words. You can still type them." });
  });
});
