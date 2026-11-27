/** @jest-environment node */
/**
 * The Admin Hub's Server Actions: each runs `guard` (the deep token, the former route's rate-limit
 * key, the schema) and hands the verified caller to its service through `callService`; the per-page
 * grant is the service's (services/admin `requireHubRole`, tested on PGlite). The services are
 * mocked here; their own cases are in services/__tests__/pglite/{adminHub,milestones,appConfig} and
 * services/seeding/__tests__.
 */
const requestHeaders = new Headers({ "x-forwarded-for": "203.0.113.9" });
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/app/_shared/lib/actionGuards", () => ({ overLimit: jest.fn(async () => false), RATE_LIMITED: "Too many requests." }));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => ({}) }));
jest.mock("@/services/pledges/backer", () => ({ resolvePledgeBacker: jest.fn() }));
jest.mock("@/services/admin/actor", () => ({ resolveActor: jest.fn() }));
jest.mock("@/services/admin", () => ({
  ANY_PODCAST: Symbol.for("any podcast"),
  resolveActor: jest.requireMock("@/services/admin/actor").resolveActor,
  hubRole: jest.fn(),
  managedPodcastId: (ref: { kind: string; podcastId?: string }) => (ref.kind !== "speaker" ? ref.podcastId ?? null : null),
  hubOverview: jest.fn(async () => ({ stats: [] })),
  hubSeedingStatus: jest.fn(),
  listHubNotes: jest.fn(async () => []),
  addHubNote: jest.fn(async () => ({ id: "n" })),
  listHubManagers: jest.fn(async () => []),
  addHubManager: jest.fn(async () => ({ email: "new@show.fm" })),
  removeHubManager: jest.fn(),
  hubCards: jest.fn(),
  saveHubCarousel: jest.fn(async () => ({ slots: [1] })),
  saveHubShareOverrides: jest.fn(async () => ({ share_overrides: null })),
  hubLinks: jest.fn(async () => []),
  hubCheckAlias: jest.fn(),
  hubCreateAlias: jest.fn(async () => ({ alias: "my-link" })),
  hubSetAliasDisabled: jest.fn(),
  hubRemoveAlias: jest.fn(),
  hubFeaturedEpisodes: jest.fn(async () => ({ episodes: [] })),
  hubTopics: jest.fn(async () => []),
  hubKeyCatalysts: jest.fn(async () => ({ catalysts: [], total: 0 })),
  hubEmbeddedMedia: jest.fn(async () => ({ rows: [], total: 0 })),
  createHubHost: jest.fn(),
  hubPerson: jest.fn(),
  hubPodcast: jest.fn(),
  hubNominationMetadata: jest.fn(async () => ({ tags: ["ai"] })),
  hubNominationUpdates: jest.fn(async () => ({ updates: [], total: 0 })),
  prepareHubImage: jest.fn(),
  confirmHubImage: jest.fn(),
  clearHubImage: jest.fn(),
}));
const indexSpeaker = jest.fn(async () => ({ success: true }));
jest.mock("@/services/elasticsearchService", () => ({ indexSpeaker: (...a: unknown[]) => indexSpeaker(...(a as [])) }));
jest.mock("@/services/elasticsearchClient", () => ({ getElasticsearchClient: async () => "es" }));
const submitEffect = jest.fn(async (..._a: unknown[]) => undefined);
jest.mock("@/services/opsRunner", () => ({ submitEffect: (...a: unknown[]) => submitEffect(...a) }));
const afterQueue: Array<() => unknown> = [];
jest.mock("next/server", () => ({ after: (fn: () => unknown) => afterQueue.push(fn) }));
jest.mock("@/services/appConfig", () => ({ getShareCardCta: jest.fn(async () => ({ defaults: {}, templates: {} })), saveShareCardCta: jest.fn() }));
jest.mock("@/app/_shared/share/draws", () => ({ redrawStoredShareImages: jest.fn() }));
jest.mock("@/services/milestones", () => ({
  getHubMilestoneView: jest.fn(),
  saveMilestoneOverride: jest.fn(),
  submitHubPost: jest.fn(async () => ({ jobId: "j", deduped: false, test: true })),
  markHubPostPosted: jest.fn(),
  retryHubPost: jest.fn(),
}));
jest.mock("@/services/seeding", () => ({
  candidatePodcasts: jest.fn(),
  formatCandidatePodcasts: jest.fn(),
  getPrompt: jest.fn(),
  listPrompts: jest.fn(),
  parseJobIds: (raw: unknown) => (Array.isArray(raw) ? raw : []),
  pollManageJobs: jest.fn(async () => ({})),
  pollSeedJob: jest.fn(async () => ({ status: "running" })),
  PromptPatchSchema: jest.requireActual("@/services/seeding/types").PromptPatchSchema,
  savePrompt: jest.fn(),
  submitGenerate: jest.fn(async () => ({ jobId: "g", deduped: false })),
  submitManageSave: jest.fn(async () => ({ jobId: "m" })),
}));
jest.mock("@/services/spin", () => ({ generateSpinRound: jest.fn(), SPIN_ROUND_MAX_LANES: 3 }));

import { AppError } from "@/lib/errors";
import {
  addHubManagerAction,
  addHubNoteAction,
  createHubAliasAction,
  saveHubCarouselAction,
  createHostProfileAction,
  hubPersonAction,
  hubPodcastAction,
  hubNominationMetadataAction,
  hubNominationUpdatesAction,
  generateSpinPairingsAction,
  hubAccessAction,
  hubNotesAction,
  hubTopicsAction,
  prepareHubImageAction,
  hubOverviewAction,
  saveHubShareOverridesAction,
  saveShareCardCtaAction,
} from "@/app/_shared/admin/hubActions";
import { hubMilestonesAction, markHubPostPostedAction, submitHubPostAction } from "@/app/_shared/admin/milestoneActions";
import { featuredEpisodesForEditAction, manageJobStatusesAction, submitGenerateAction, submitManageSaveAction } from "@/app/_shared/admin/seedingActions";
import { hubKeyCatalystsAction } from "@/app/_shared/admin/catalystActions";
import { hubEmbeddedMediaAction } from "@/app/_shared/admin/mediaActions";
import { resolveActor } from "@/services/admin/actor";
import { addHubManager, addHubNote, createHubHost, hubCreateAlias, hubEmbeddedMedia, hubKeyCatalysts, hubNominationMetadata, hubNominationUpdates, hubPerson, hubPodcast, saveHubCarousel, saveHubShareOverrides, hubFeaturedEpisodes, hubOverview, hubRole, hubTopics, listHubNotes, prepareHubImage } from "@/services/admin";
import { redrawStoredShareImages } from "@/app/_shared/share/draws";
import { markHubPostPosted, submitHubPost } from "@/services/milestones";
import { saveShareCardCta } from "@/services/appConfig";
import { submitGenerate, submitManageSave } from "@/services/seeding";
import { generateSpinRound } from "@/services/spin";

const TOKEN = "t".repeat(40);
const PODCAST = "10000000-0000-4000-8000-000000000001";
const ref = { kind: "podcast", podcastId: PODCAST };
const ADMIN = { email: "a@dlogos.xyz", userId: "u-admin" };
const HOST = { email: "host@show.fm", userId: "u-host" };
const as = (who: typeof ADMIN | null) => (resolveActor as jest.Mock).mockResolvedValue(who);

let ip = 0;
beforeEach(() => {
  jest.clearAllMocks();
  // A fresh client address per test, so the shared in-memory rate-limit store never carries over.
  requestHeaders.set("x-forwarded-for", `203.0.113.${++ip}`);
  (hubRole as jest.Mock).mockResolvedValue("admin");
});

describe("hub actions on guard + callService", () => {
  it("refuse a missing or unverified token as an expired session, before the service", async () => {
    expect(await hubNotesAction(undefined, ref)).toMatchObject({ success: false, error: "sign_in", message: "Your session has expired. Sign out and sign in again." });
    as(null);
    expect(await hubNotesAction(TOKEN, ref)).toMatchObject({ success: false, error: "sign_in" });
    expect(listHubNotes).not.toHaveBeenCalled();
  });

  it("refuse a page ref that does not match its kind", async () => {
    as(ADMIN);
    expect(await hubOverviewAction(TOKEN, { kind: "nomination", podcastId: PODCAST })).toMatchObject({ success: false, error: "invalid_input" });
    expect(hubOverview).not.toHaveBeenCalled();
  });

  it("hand the service the page and the verified caller; a refusal keeps its code", async () => {
    as(HOST);
    expect(await hubOverviewAction(TOKEN, ref)).toMatchObject({ success: true, data: { stats: [] } });
    expect(hubOverview).toHaveBeenCalledWith("db", { ref, actor: HOST });
    (hubOverview as jest.Mock).mockRejectedValueOnce(new AppError("forbidden"));
    expect(await hubOverviewAction(TOKEN, ref)).toMatchObject({ success: false, error: "forbidden" });
  });

  it("sign a note with the verified caller, never an input", async () => {
    as(ADMIN);
    expect(await addHubNoteAction(TOKEN, ref, { body: "hello" })).toMatchObject({ success: true, message: "Note added." });
    expect(addHubNote).toHaveBeenCalledWith("db", { ref, body: "hello", actor: ADMIN });
    expect(await addHubNoteAction(TOKEN, ref, { body: "" })).toMatchObject({ success: false, error: "invalid_input", message: "A note needs some text, and no more than 4000 characters." });
  });

  it("add a manager as the caller, and word a duplicate", async () => {
    as(HOST);
    expect(await addHubManagerAction(TOKEN, ref, "new@show.fm")).toMatchObject({ success: true, message: "new@show.fm can now manage this podcast." });
    expect(addHubManager).toHaveBeenCalledWith("db", { ref, email: "new@show.fm", actor: HOST });
    (addHubManager as jest.Mock).mockRejectedValueOnce(new AppError("already_manager"));
    expect(await addHubManagerAction(TOKEN, ref, "new@show.fm")).toMatchObject({ success: false, error: "already_manager", message: "new@show.fm already manages this podcast." });
  });

  it("keep the former route's rate limit (60 a minute per address)", async () => {
    as(ADMIN);
    for (let i = 0; i < 60; i++) await hubNotesAction(TOKEN, ref);
    expect(await hubNotesAction(TOKEN, ref)).toMatchObject({ success: false, error: "rate_limited" });
  });

  it("topics: the filter and the caller go to the hub's topics read; a bad podcast id never reaches it", async () => {
    as(HOST);
    expect(await hubTopicsAction(TOKEN, { podcastId: PODCAST, speakerProfileId: PODCAST })).toMatchObject({ success: true, data: [] });
    expect(hubTopics).toHaveBeenCalledWith("db", { podcastId: PODCAST, speakerProfileId: PODCAST, actor: HOST });
    expect(await hubTopicsAction(TOKEN, { podcastId: "nope" })).toMatchObject({ success: false, error: "invalid_input" });
    expect(hubTopics).toHaveBeenCalledTimes(1);
  });

  it("Key Catalysts and embedded media: the pair or page and the caller go to the hub's grant-checking reads", async () => {
    const PROFILE = "20000000-0000-4000-8000-000000000002";
    as(HOST);
    expect(await hubKeyCatalystsAction(TOKEN, { podcastId: PODCAST, profileId: PROFILE })).toMatchObject({ success: true, data: { catalysts: [] } });
    expect(hubKeyCatalysts).toHaveBeenCalledWith("db", { podcastId: PODCAST, profileId: PROFILE, actor: HOST });
    const media = { surface: "nomination", podcastId: PODCAST, nomineeProfileId: PROFILE, assetTypes: ["media"], allStatuses: true };
    expect(await hubEmbeddedMediaAction(TOKEN, media)).toMatchObject({ success: true, data: [] });
    expect(hubEmbeddedMedia).toHaveBeenCalledWith("db", {
      surface: "nomination",
      podcastId: PODCAST,
      nomineeProfileId: PROFILE,
      assetTypes: ["media"],
      statuses: ["pending", "approved", "rejected"],
      limit: 200,
      actor: HOST,
    });
    (hubKeyCatalysts as jest.Mock).mockRejectedValueOnce(new AppError("forbidden"));
    expect(await hubKeyCatalystsAction(TOKEN, { podcastId: PODCAST, profileId: PROFILE })).toMatchObject({ success: false, error: "forbidden", message: "This account can't manage this page." });
    as(null);
    expect(await hubEmbeddedMediaAction(TOKEN, media)).toMatchObject({ success: false, error: "sign_in" });
    expect(hubEmbeddedMedia).toHaveBeenCalledTimes(1);
  });

  it("custom images: the slot and the claimed file go to the service; storage not set up says so", async () => {
    as(ADMIN);
    const ref = { kind: "nomination", podcastId: PODCAST, profileId: PODCAST };
    (prepareHubImage as jest.Mock).mockResolvedValueOnce({ path: "hub/x", token: "t", signedUrl: "u" });
    expect(await prepareHubImageAction(TOKEN, ref, 2, { size: 10, type: "image/png" })).toMatchObject({ success: true, data: { signedUrl: "u" } });
    expect(prepareHubImage).toHaveBeenCalledWith("db", { ref, slot: 2, file: { size: 10, type: "image/png" }, actor: ADMIN });
    (prepareHubImage as jest.Mock).mockRejectedValueOnce(new AppError("uploads_unavailable"));
    expect(await prepareHubImageAction(TOKEN, ref, 2, { size: 10, type: "image/png" })).toMatchObject({ success: false, error: "uploads_unavailable", message: expect.stringMatching(/until storage is set up/) });
    expect(await prepareHubImageAction(TOKEN, ref, 12, { size: 10, type: "image/png" })).toMatchObject({ success: false, error: "invalid_input" });
  });

  it("host profile: the cleaned form and the caller go to the service; a new person is indexed after", async () => {
    as(HOST);
    const profile = { id: "p1", slug: "ada", first_name: "Ada", last_name: null, x_handle: "ada", image_url: null };
    (createHubHost as jest.Mock).mockResolvedValueOnce({ created: true, profile });
    afterQueue.length = 0;
    expect(await createHostProfileAction(TOKEN, PODCAST, { name: "  Ada  ", x_handle: "@Ada", image_url: "" })).toMatchObject({ success: true, data: { created: true, profile }, message: "Speaker created." });
    expect(createHubHost).toHaveBeenCalledWith("db", { podcastId: PODCAST, name: "Ada", xHandle: "ada", imageUrl: null, actor: HOST });
    await Promise.all(afterQueue.map((fn) => fn()));
    expect(indexSpeaker).toHaveBeenCalledWith("es", profile);
    // A new person with a handle is filled from X by ops-runner (no trigger calls X any more).
    expect(submitEffect).toHaveBeenCalledWith("profile.xHandleSet", { profileId: "p1" });
    submitEffect.mockClear();
    (createHubHost as jest.Mock).mockResolvedValueOnce({ created: true, profile: { ...profile, x_handle: null } });
    afterQueue.length = 0;
    await createHostProfileAction(TOKEN, PODCAST, { name: "Ada" });
    await Promise.all(afterQueue.map((fn) => fn()));
    expect(submitEffect).not.toHaveBeenCalled();

    (createHubHost as jest.Mock).mockResolvedValueOnce({ created: false, profile });
    afterQueue.length = 0;
    expect(await createHostProfileAction(TOKEN, PODCAST, { name: "Ada", x_handle: "ada" })).toMatchObject({ success: true, message: "That speaker is already on dLogos. Linked them." });
    expect(afterQueue).toHaveLength(0);

    expect(await createHostProfileAction(TOKEN, PODCAST, { name: "Ada", x_handle: "not a handle" })).toMatchObject({ success: false, error: "invalid_input", message: "That X handle isn't valid. Use letters, numbers and _ only." });
    expect(await createHostProfileAction(TOKEN, PODCAST, { name: "Ada", image_url: "http://x" })).toMatchObject({ success: false, error: "invalid_input", message: "The image URL must start with https://." });
    expect(await createHostProfileAction(TOKEN, PODCAST, { name: " " })).toMatchObject({ success: false, error: "invalid_input", message: "Enter the host's name." });
    expect(createHubHost).toHaveBeenCalledTimes(3);
  });

  it("speaker profile: the identifier and the caller go to the service; a missing person says so", async () => {
    as(ADMIN);
    (hubPerson as jest.Mock).mockResolvedValueOnce({ id: "p1", bio: "hi" });
    expect(await hubPersonAction(TOKEN, " ada ")).toMatchObject({ success: true, data: { id: "p1", bio: "hi" } });
    expect(hubPerson).toHaveBeenCalledWith("db", { identifier: "ada", actor: ADMIN });
    (hubPerson as jest.Mock).mockRejectedValueOnce(new AppError("not_found"));
    expect(await hubPersonAction(TOKEN, "gone")).toMatchObject({ success: false, error: "not_found", message: "That profile no longer exists." });
    expect(await hubPersonAction(TOKEN, "")).toMatchObject({ success: false, error: "invalid_input" });
  });

  it("podcast row: the slug and the caller go to the service; a missing show says so", async () => {
    as(HOST);
    (hubPodcast as jest.Mock).mockResolvedValueOnce({ id: PODCAST, hosts: [] });
    expect(await hubPodcastAction(TOKEN, " the-show ")).toMatchObject({ success: true, data: { id: PODCAST, hosts: [] } });
    expect(hubPodcast).toHaveBeenCalledWith("db", { slug: "the-show", actor: HOST });
    (hubPodcast as jest.Mock).mockRejectedValueOnce(new AppError("not_found"));
    expect(await hubPodcastAction(TOKEN, "gone")).toMatchObject({ success: false, error: "not_found", message: "That podcast no longer exists." });
    expect(await hubPodcastAction(TOKEN, "")).toMatchObject({ success: false, error: "invalid_input" });
  });

  it("nomination rows: the page ref and the caller go to the service; a podcast ref never reaches it", async () => {
    as(HOST);
    const page = { kind: "nomination", podcastId: PODCAST, profileId: PODCAST };
    expect(await hubNominationMetadataAction(TOKEN, page)).toMatchObject({ success: true, data: { tags: ["ai"] } });
    expect(hubNominationMetadata).toHaveBeenCalledWith("db", { ref: page, actor: HOST });
    expect(await hubNominationUpdatesAction(TOKEN, page)).toMatchObject({ success: true, data: { total: 0 } });
    expect(hubNominationUpdates).toHaveBeenCalledWith("db", { ref: page, actor: HOST });
    expect(await hubNominationMetadataAction(TOKEN, { kind: "nomination", podcastId: PODCAST })).toMatchObject({ success: false, error: "invalid_input" });
  });

  it("answer access with null for a signed-in reader without a grant (not an error)", async () => {
    as(HOST);
    (hubRole as jest.Mock).mockResolvedValueOnce(null);
    expect(await hubAccessAction(TOKEN, ref)).toMatchObject({ success: true, data: { viewer: null }, error: null });
  });
});

describe("admin-only actions", () => {
  it("refuse a podcast manager with the admin sentence, and never reach the service", async () => {
    as(HOST);
    for (const result of [await hubMilestonesAction(TOKEN, ref), await submitHubPostAction(TOKEN, ref, { text: "hi", test: true }), await saveShareCardCtaAction(TOKEN, {})]) {
      expect(result).toMatchObject({ success: false, error: "forbidden", message: "This account is not an admin. Sign in with a dLogos address." });
    }
    expect(submitHubPost).not.toHaveBeenCalled();
    expect(saveShareCardCta).not.toHaveBeenCalled();
  });

  it("hand the service the admin as the actor; the outcome is the message", async () => {
    as(ADMIN);
    expect(await submitHubPostAction(TOKEN, ref, { text: "hi", test: true, ruleKey: null })).toMatchObject({ success: true, message: "Queued as a test. Nothing goes to X." });
    expect(submitHubPost).toHaveBeenCalledWith("db", expect.objectContaining({ ref, ruleKey: null, text: "hi", test: true, actor: ADMIN }));
    (markHubPostPosted as jest.Mock).mockRejectedValueOnce(new AppError("milestone_post_unresolvable", { details: { status: "sent" } }));
    expect(await markHubPostPostedAction(TOKEN, PODCAST, "https://x.com/i/status/1234567890123456789")).toMatchObject({ success: false, message: "That post already has its tweet." });
  });

  it("word a CTA refusal by its reason", async () => {
    as(ADMIN);
    (saveShareCardCta as jest.Mock).mockRejectedValueOnce(new AppError("invalid_input", { details: { reason: "unknown_template" } }));
    expect(await saveShareCardCtaAction(TOKEN, { templates: { nope: {} } })).toMatchObject({ success: false, error: "invalid_input", message: "That template doesn't exist." });
  });
});

describe("seed and manage actions", () => {
  it("generate: the section, context and provider go to the service with the caller", async () => {
    as(HOST);
    expect(await submitGenerateAction(TOKEN, { section_id: "topics_questions", context: { podcast_id: PODCAST } })).toMatchObject({ success: true, data: { jobId: "g" } });
    expect(submitGenerate).toHaveBeenCalledWith("db", { sectionId: "topics_questions", context: { podcast_id: PODCAST }, providerOverride: undefined, actor: HOST });
  });

  it("manage save: says whether a custom title was sent, and words the service's refusals", async () => {
    as(ADMIN);
    await submitManageSaveAction(TOKEN, { section_id: "page_config", context: { podcast_id: PODCAST }, custom_title: null });
    expect(submitManageSave).toHaveBeenCalledWith("db", expect.objectContaining({ sectionId: "page_config", customTitle: null, hasCustomTitle: true, actor: ADMIN }));
    (submitManageSave as jest.Mock).mockRejectedValueOnce(new AppError("unavailable"));
    expect(await submitManageSaveAction(TOKEN, { section_id: "page_config", context: {} })).toMatchObject({ success: false, error: "unavailable", message: "The save service is unavailable. Please try again." });
  });

  it("refuse a batch poll with no ids", async () => {
    as(ADMIN);
    expect(await manageJobStatusesAction(TOKEN, [])).toMatchObject({ success: false, error: "invalid_input", message: "jobId is required" });
  });
});

describe("cards, share overrides, links, Spin and featured episodes", () => {
  it("share overrides: the page, the parsed block and the caller go to the service; the redraw follows a save only", async () => {
    as(HOST);
    expect(await saveHubShareOverridesAction(TOKEN, ref, { nope: 1 })).toMatchObject({ success: false, error: "invalid_input" });
    (saveHubShareOverrides as jest.Mock).mockRejectedValueOnce(new Error("db down"));
    jest.spyOn(console, "error").mockImplementation(() => {});
    expect(await saveHubShareOverridesAction(TOKEN, ref, {})).toMatchObject({ success: false, error: "internal", message: "That did not go through. Try again." });
    expect(redrawStoredShareImages).not.toHaveBeenCalled();
    expect(await saveHubShareOverridesAction(TOKEN, ref, {})).toMatchObject({ success: true, data: { share_overrides: null } });
    expect(saveHubShareOverrides).toHaveBeenLastCalledWith("db", { ref, overrides: {}, actor: HOST });
    expect(redrawStoredShareImages).toHaveBeenCalledWith(ref);
  });

  it("carousel: a repeated or empty slot is worded; the order and the caller go to the service", async () => {
    as(ADMIN);
    expect(await saveHubCarouselAction(TOKEN, ref, [1, 2])).toMatchObject({ success: true, message: "Carousel order saved." });
    expect(saveHubCarousel).toHaveBeenCalledWith("db", { ref, slots: [1, 2], actor: ADMIN });
    (saveHubCarousel as jest.Mock).mockRejectedValueOnce(new AppError("invalid_input", { details: { reason: "carousel_slot_missing", slot: 4 } }));
    expect(await saveHubCarouselAction(TOKEN, ref, [4])).toMatchObject({ success: false, message: "Slot 4 has no image yet." });
    expect(await saveHubCarouselAction(TOKEN, ref, [12])).toMatchObject({ success: false, error: "invalid_input" });
  });

  it("links: a new link goes to the service with the verified caller; a taken one is worded", async () => {
    as(ADMIN);
    await createHubAliasAction(TOKEN, ref, "my-link");
    expect(hubCreateAlias).toHaveBeenCalledWith("db", { ref, alias: "my-link", actor: ADMIN });
    (hubCreateAlias as jest.Mock).mockRejectedValueOnce(new AppError("alias_taken"));
    expect(await createHubAliasAction(TOKEN, ref, "my-link")).toMatchObject({ success: false, error: "alias_taken", message: "That link is taken." });
    expect(await createHubAliasAction(TOKEN, ref, "No Spaces")).toMatchObject({ success: false, error: "invalid_input" });
  });

  it("Spin: dLogos admins only; the lanes go to the service and the count is the message", async () => {
    as(HOST);
    expect(await generateSpinPairingsAction(TOKEN, ["tech"])).toMatchObject({ success: false, error: "forbidden", message: "Only dLogos admins can add Spin pairings." });
    expect(generateSpinRound).not.toHaveBeenCalled();
    as(ADMIN);
    expect(await generateSpinPairingsAction(TOKEN, [])).toMatchObject({ success: false, error: "invalid_input", message: "Pick one to three lanes to generate for." });
    (generateSpinRound as jest.Mock).mockResolvedValueOnce({ added: 3 });
    expect(await generateSpinPairingsAction(TOKEN, ["tech"])).toMatchObject({ success: true, data: { added: 3 }, message: "Added 3 pairings to Spin." });
    expect(generateSpinRound).toHaveBeenCalledWith("db", { lanes: ["tech"] });
    (generateSpinRound as jest.Mock).mockRejectedValueOnce(new AppError("spin_not_configured"));
    expect(await generateSpinPairingsAction(TOKEN, ["tech"])).toMatchObject({ success: false, error: "spin_not_configured" });
  });

  it("featured episodes: a uuid only", async () => {
    as(ADMIN);
    expect(await featuredEpisodesForEditAction(TOKEN, "nope")).toMatchObject({ success: false, error: "invalid_input", message: "That podcast couldn't be found." });
    expect(hubFeaturedEpisodes).not.toHaveBeenCalled();
    expect(await featuredEpisodesForEditAction(TOKEN, PODCAST)).toMatchObject({ success: true, data: { episodes: [] } });
    expect(hubFeaturedEpisodes).toHaveBeenCalledWith("db", { podcastId: PODCAST, actor: ADMIN });
  });
});
