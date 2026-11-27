/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
let identity: { profile_id: string; email: string; x_handle: string | null } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => identity }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const listSiteActivity = jest.fn();
const listPodcastActivity = jest.fn();
jest.mock("@/services/discovery", () => ({
  listSiteActivity: (...a: unknown[]) => listSiteActivity(...a),
  listPodcastActivity: (...a: unknown[]) => listPodcastActivity(...a),
}));
const listPublicPledgeActivity = jest.fn(async (_db: unknown, _input: unknown) => [] as Record<string, unknown>[]);
jest.mock("@/services/pledges", () => ({
  listPublicPledgeActivity: (db: unknown, input: unknown) => listPublicPledgeActivity(db, input),
}));
let hidden: { podcastId: string; podcastSlug: string; nomineeProfileId: string; nomineeSlug: string }[] = [];
jest.mock("@/app/_shared/lib/hiddenNominations", () => ({
  ...jest.requireActual("@/app/_shared/lib/hiddenNominations"),
  loadHiddenNominations: async () => hidden,
}));

import { loadActivityFeed, submitHighlight } from "../dialogActions";
const submitEmbeddedMedia = jest.fn();
jest.mock("@/services/media", () => ({ submitEmbeddedMedia: (...a: unknown[]) => submitEmbeddedMedia(...a) }));
const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (...a: unknown[]) => captured(...a) }));

const PODCAST = "10000000-0000-4000-8000-000000000001";

let ipSeq = 0;
beforeEach(() => {
  identity = null;
  afterQueue.length = 0;
  hidden = [];
  jest.clearAllMocks();
  requestHeaders = new Headers({ "x-forwarded-for": `70.0.0.${++ipSeq}` });
});

const feedRow = (id: string, createdAt: string, podcastId = "s2") => ({
  id,
  rawId: id,
  kind: "vote",
  createdAt,
  actor: { id: "a", name: "Fan", username: null, xHandle: null, slug: null, imageUrl: null },
  podcast: { id: podcastId, slug: "big-show", name: "Big Show", imageUrl: null },
  nominee: { id: "n", slug: "ada", xHandle: "ada", name: "Ada", imageUrl: null },
  topic: null,
  detail: null,
  platform: null,
  mediaType: null,
});

describe("loadActivityFeed", () => {
  it("rejects an unknown type", async () => {
    expect(await loadActivityFeed({ cursor: null, type: "pledged" })).toMatchObject({ success: false, error: "invalid_input" });
    expect(listSiteActivity).not.toHaveBeenCalled();
  });

  it("reads a show's feed by a real id, the site's otherwise, a page at a time", async () => {
    listPodcastActivity.mockResolvedValue({ rows: [feedRow("a", "2026-10-02T00:00:00.000Z")], nextCursor: "c1" });
    const page = await loadActivityFeed({ cursor: null, limit: 30, type: "vote", podcastId: PODCAST });
    expect(listPodcastActivity).toHaveBeenLastCalledWith("db", { podcastId: PODCAST, types: ["vote"], cursor: null, limit: 30 });
    expect(page).toMatchObject({ success: true, data: { has_more: true, next_cursor: "c1", activities: [{ id: "a", type: "vote", target: "Ada", podcast_slug: "big-show" }] } });
    listSiteActivity.mockResolvedValue({ rows: [], nextCursor: null });
    await loadActivityFeed({ cursor: null, podcastId: "pod-1" });
    expect(listSiteActivity).toHaveBeenLastCalledWith("db", { types: undefined, cursor: null, limit: 30 });
  });

  it("the site's All tab shows the publishable pledges inside the page", async () => {
    listSiteActivity.mockResolvedValue({ rows: [feedRow("new", "2026-10-03T00:00:00.000Z"), feedRow("old", "2026-10-01T00:00:00.000Z")], nextCursor: "c2" });
    listPublicPledgeActivity.mockResolvedValue([
      { pledge_id: "inside", created_at: "2026-10-02T00:00:00.000Z", display_name: "Backer", total_amount_cents: 500 },
      { pledge_id: "older", created_at: "2026-09-01T00:00:00.000Z", display_name: "Backer", total_amount_cents: 500 },
    ]);
    const page = await loadActivityFeed({ cursor: null });
    expect(page.success && page.data.activities.map((a) => a.id)).toEqual(["new", "pledge-inside", "old"]);
    expect(listPublicPledgeActivity).toHaveBeenLastCalledWith("db", { limit: 50, podcastId: undefined });
  });

  it("a show's All tab shows that show's pledges, never a hidden pair's; a typed tab shows none", async () => {
    hidden = [{ podcastId: PODCAST, podcastSlug: "big-show", nomineeProfileId: "id-top", nomineeSlug: "top" }];
    listPodcastActivity.mockResolvedValue({ rows: [feedRow("new", "2026-10-03T00:00:00.000Z", PODCAST), feedRow("old", "2026-10-01T00:00:00.000Z", PODCAST)], nextCursor: null });
    listPublicPledgeActivity.mockResolvedValue([
      { pledge_id: "ada", created_at: "2026-10-02T00:00:00.000Z", podcast_slug: "big-show", nominee_profile_id: "id-ada", nominee_x_handle: "@ada", total_amount_cents: 500 },
      { pledge_id: "top", created_at: "2026-10-02T01:00:00.000Z", podcast_slug: "big-show", nominee_profile_id: "id-top", nominee_x_handle: "@Top", total_amount_cents: 900 },
    ]);
    const page = await loadActivityFeed({ cursor: null, podcastId: PODCAST });
    expect(listPublicPledgeActivity).toHaveBeenLastCalledWith("db", { limit: 50, podcastId: PODCAST });
    expect(page.success && page.data.activities.map((a) => a.id)).toEqual(["new", "pledge-ada", "old"]);
    listPublicPledgeActivity.mockClear();
    await loadActivityFeed({ cursor: null, podcastId: PODCAST, type: "vote" });
    expect(listPublicPledgeActivity).not.toHaveBeenCalled();
  });

  it("a failed read is a message, not a throw", async () => {
    const quiet = jest.spyOn(console, "error").mockImplementation(() => undefined);
    listSiteActivity.mockRejectedValue(new Error("db down"));
    expect(await loadActivityFeed({ cursor: null })).toMatchObject({ success: false, error: "internal", message: expect.any(String) });
    quiet.mockRestore();
  });
});

describe("submitHighlight", () => {
  const body = { podcast_id: PODCAST, asset_url: "https://youtu.be/abc", description: "Great bit" };
  const runAfter = () => Promise.all(afterQueue.map((task) => task()));

  it("rejects a link that is not a URL", async () => {
    expect(await submitHighlight({ ...body, asset_url: "nope" })).toMatchObject({ success: false, error: "invalid_input", message: "Please enter a valid link." });
    expect(submitEmbeddedMedia).not.toHaveBeenCalled();
  });

  it("keeps the submit route's limit (5 a minute per address)", async () => {
    submitEmbeddedMedia.mockResolvedValue({ id: "m0" });
    for (let i = 0; i < 5; i++) expect((await submitHighlight(body)).success).toBe(true);
    expect(await submitHighlight(body)).toMatchObject({ success: false, error: "rate_limited" });
  });

  it("submits without a sign-in and captures the moment after the response", async () => {
    submitEmbeddedMedia.mockResolvedValueOnce({ id: "m1" });
    const result = await submitHighlight(body);
    expect(result).toMatchObject({ success: true, data: { id: "m1" }, message: "Your highlight has been added successfully." });
    expect(submitEmbeddedMedia).toHaveBeenCalledWith("db", expect.objectContaining({ podcastId: PODCAST, url: body.asset_url, description: "Great bit", showOnPodcast: true, speaker: null, creatorId: null }));
    await runAfter();
    expect(captured).toHaveBeenCalledWith("podcast_v1:moment_submit_success", { podcast_id: PODCAST, has_message: true, surface: "podcast_page", source: "submit_highlight" });
  });

  it("credits a signed-in fan from the identity cookie and names the speaker by slug", async () => {
    identity = { profile_id: "fan-1", email: "fan@x.io", x_handle: null };
    submitEmbeddedMedia.mockResolvedValueOnce({ id: "m2" });
    await submitHighlight({ ...body, creator_id: "someone-else", speaker: "guest-1a2b3c", show_on_nomination: true });
    expect(submitEmbeddedMedia.mock.calls[0][1]).toMatchObject({ creatorId: "fan-1", speaker: "guest-1a2b3c", showOnNomination: true });
  });

  it("says so when the service refuses, and captures nothing", async () => {
    const { AppError } = await import("@/lib/errors");
    submitEmbeddedMedia.mockRejectedValueOnce(new AppError("media_duplicate"));
    expect(await submitHighlight(body)).toMatchObject({ success: false, error: "media_duplicate", message: "This link has already been added here." });
    submitEmbeddedMedia.mockRejectedValueOnce(new AppError("not_found"));
    expect(await submitHighlight(body)).toMatchObject({ success: false, message: "Failed to submit highlight. Please try again." });
    await runAfter();
    expect(captured).not.toHaveBeenCalled();
  });
});
