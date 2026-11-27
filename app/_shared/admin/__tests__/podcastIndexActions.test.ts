/** @jest-environment node */
// The /admin "Podcast index" tab's actions: dLogos admins only, each decision mapped to its service,
// its sentence and its capture; a refusal names no internals.
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => ({}) }));
const resolveActor = jest.fn();
jest.mock("@/services/admin/actor", () => ({ resolveActor: (_client: unknown, authorization: string) => resolveActor(authorization) }));
jest.mock("@/services/pledges/backer", () => ({ resolvePledgeBacker: jest.fn() }));
const svc = {
  listSpeakerReview: jest.fn(),
  listIdentityReview: jest.fn(),
  listHostSuggestions: jest.fn(),
  linkReviewGroup: jest.fn(),
  sendReviewGroupToIdentify: jest.fn(),
  markReviewGroup: jest.fn(),
  createFromReviewIdentity: jest.fn(),
  acceptHostSuggestion: jest.fn(),
};
jest.mock("@/services/podcastIndex", () => ({
  listSpeakerReview: (...a: unknown[]) => svc.listSpeakerReview(...a),
  listIdentityReview: (...a: unknown[]) => svc.listIdentityReview(...a),
  listHostSuggestions: (...a: unknown[]) => svc.listHostSuggestions(...a),
  linkReviewGroup: (...a: unknown[]) => svc.linkReviewGroup(...a),
  sendReviewGroupToIdentify: (...a: unknown[]) => svc.sendReviewGroupToIdentify(...a),
  markReviewGroup: (...a: unknown[]) => svc.markReviewGroup(...a),
  createFromReviewIdentity: (...a: unknown[]) => svc.createFromReviewIdentity(...a),
  acceptHostSuggestion: (...a: unknown[]) => svc.acceptHostSuggestion(...a),
}));
const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (...a: unknown[]) => captured(...a) }));

import { AppError } from "@/lib/errors";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import {
  acceptHostSuggestionAction,
  createSpeakerFromIdentityAction,
  linkSpeakerGroupAction,
  markSpeakerGroupAction,
  podcastIndexHostSuggestionsAction,
  podcastIndexIdentityReviewAction,
  podcastIndexSpeakerReviewAction,
  sendSpeakerToIdentifyAction,
} from "../podcastIndexActions";

const TOKEN = "t".repeat(40);
const ROW = "10000000-0000-4000-8000-000000000001";
const PODCAST = "20000000-0000-4000-8000-000000000002";
const PROFILE = "30000000-0000-4000-8000-000000000003";
const ADMIN = { profileId: "admin-1", email: "ops@dlogos.xyz" };
const input = (fn: jest.Mock) => fn.mock.calls[0][1];
const flush = async () => {
  for (const task of afterQueue.splice(0)) await task();
};

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  requestHeaders = new Headers({ "x-forwarded-for": `74.0.0.${++ipSeq}` });
  resolveActor.mockResolvedValue(ADMIN);
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("who may call", () => {
  it("refuses a caller with no token, and a signed-in account that is not a dLogos address, before any service runs", async () => {
    expect(await podcastIndexSpeakerReviewAction(null)).toMatchObject({ success: false, error: "sign_in" });
    resolveActor.mockResolvedValue({ profileId: "fan-1", email: "fan@example.com" });
    expect(await linkSpeakerGroupAction(TOKEN, { rowId: ROW, profile: "jamie-vernon", surface: "speakers" })).toMatchObject({ success: false, error: "forbidden" });
    expect(svc.listSpeakerReview).not.toHaveBeenCalled();
    expect(svc.linkReviewGroup).not.toHaveBeenCalled();
  });

  it("refuses a decision it cannot read, with a sentence", async () => {
    const out = await markSpeakerGroupAction(TOKEN, { rowId: ROW, mark: "delete" });
    expect(out).toMatchObject({ success: false, error: "invalid_input", message: "That decision is not valid. Reload and try again." });
    expect(await linkSpeakerGroupAction(TOKEN, { rowId: "not-a-uuid", profile: "x", surface: "speakers" })).toMatchObject({ success: false, error: "invalid_input" });
    expect(svc.markReviewGroup).not.toHaveBeenCalled();
  });
});

describe("the panes' reads", () => {
  it("answer the services' data", async () => {
    svc.listSpeakerReview.mockResolvedValue({ ambiguous: [], unmatched: [] });
    svc.listIdentityReview.mockResolvedValue([]);
    svc.listHostSuggestions.mockResolvedValue([{ podcast_id: PODCAST }]);
    expect(await podcastIndexSpeakerReviewAction(TOKEN)).toMatchObject({ success: true, data: { ambiguous: [], unmatched: [] } });
    expect(await podcastIndexIdentityReviewAction(TOKEN)).toMatchObject({ success: true, data: [] });
    expect(await podcastIndexHostSuggestionsAction(TOKEN)).toMatchObject({ success: true, data: [{ podcast_id: PODCAST }] });
    expect(input(svc.listHostSuggestions)).toEqual({ limit: 50 });
  });

  it("a failed read says so and never leaks the driver's text", async () => {
    svc.listSpeakerReview.mockRejectedValue(new Error("relation \"episode_speakers\" does not exist"));
    const out = await podcastIndexSpeakerReviewAction(TOKEN);
    expect(out).toMatchObject({ success: false, error: "internal", message: "Couldn't load the speaker queue. Try again." });
    expect(JSON.stringify(out)).not.toContain("relation");
  });
});

describe("the decisions", () => {
  it("links a group, says how many rows, and captures it once stored", async () => {
    svc.linkReviewGroup.mockResolvedValue({ linked: 2, name: "Jamie Vernon" });
    const out = await linkSpeakerGroupAction(TOKEN, { rowId: ROW, profile: " jamie-vernon ", surface: "identities" });
    expect(out).toMatchObject({ success: true, data: { linked: 2, name: "Jamie Vernon" }, message: "Linked 2 rows to Jamie Vernon." });
    expect(input(svc.linkReviewGroup)).toEqual({ rowId: ROW, profile: "jamie-vernon" });
    await flush();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.podcastIndex.speakerLinked, { surface: "identities", rows: 2 });
  });

  it("an unknown profile is the registry's sentence, and nothing is captured", async () => {
    svc.linkReviewGroup.mockRejectedValue(new AppError("speaker_profile_not_found"));
    const out = await linkSpeakerGroupAction(TOKEN, { rowId: ROW, profile: "@jamie", surface: "speakers" });
    expect(out).toMatchObject({ success: false, error: "speaker_profile_not_found", message: "No profile matches that slug, link or id." });
    await flush();
    expect(captured).not.toHaveBeenCalled();
  });

  it("sends a name to identification", async () => {
    svc.sendReviewGroupToIdentify.mockResolvedValue(3);
    expect(await sendSpeakerToIdentifyAction(TOKEN, { rowId: ROW })).toMatchObject({ success: true, data: { updated: 3 }, message: "Queued for identification." });
    expect(input(svc.sendReviewGroupToIdentify)).toEqual({ rowId: ROW });
    await flush();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.podcastIndex.speakerSentToIdentify, { rows: 3 });
  });

  it("marks a group not a person, or ignores it", async () => {
    svc.markReviewGroup.mockResolvedValue(2);
    expect(await markSpeakerGroupAction(TOKEN, { rowId: ROW, mark: "not_a_person" })).toMatchObject({ success: true, message: "Marked as not a person." });
    expect(await markSpeakerGroupAction(TOKEN, { rowId: ROW, mark: "ignore" })).toMatchObject({ success: true, message: "Removed from the queue." });
    expect(input(svc.markReviewGroup)).toEqual({ rowId: ROW, mark: "not_a_person" });
    await flush();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.podcastIndex.speakerMarked, { mark: "ignore", rows: 2 });
  });

  it("creates a profile from the identity, or says there is none", async () => {
    svc.createFromReviewIdentity.mockResolvedValueOnce({ linked: 1, name: "John Smith" }).mockRejectedValueOnce(new AppError("speaker_no_identity"));
    expect(await createSpeakerFromIdentityAction(TOKEN, { rowId: ROW })).toMatchObject({ success: true, message: "Created John Smith and linked 1 row." });
    expect(await createSpeakerFromIdentityAction(TOKEN, { rowId: ROW })).toMatchObject({ success: false, error: "speaker_no_identity" });
    await flush();
    expect(captured).toHaveBeenCalledTimes(1);
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.podcastIndex.speakerCreated, { rows: 1 });
  });

  it("accepts a host by the show's and the person's ids", async () => {
    svc.acceptHostSuggestion.mockResolvedValue({ name: "Jamie Vernon", show: "The Show" });
    const out = await acceptHostSuggestionAction(TOKEN, { podcast_id: PODCAST, profile_id: PROFILE });
    expect(out).toMatchObject({ success: true, message: "Added Jamie Vernon as a host of The Show." });
    expect(input(svc.acceptHostSuggestion)).toEqual({ podcastId: PODCAST, profileId: PROFILE });
    await flush();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.podcastIndex.hostAccepted, { podcast_id: PODCAST, profile_id: PROFILE });
  });

  it("a failed write keeps its own sentence", async () => {
    svc.acceptHostSuggestion.mockRejectedValue(new Error("connection reset"));
    expect(await acceptHostSuggestionAction(TOKEN, { podcast_id: PODCAST, profile_id: PROFILE })).toMatchObject({ success: false, error: "internal", message: "Couldn't add that host. Try again." });
  });
});
