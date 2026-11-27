/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
let identity: { profile_id: string; email: string; x_handle: null } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => identity }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const svc = {
  addPodcastFavorite: jest.fn(),
  removePodcastFavorite: jest.fn(),
  listFavoritePodcasts: jest.fn(),
  addSpeakerFavorite: jest.fn(),
  removeSpeakerFavorite: jest.fn(),
  getSpeakerFavorite: jest.fn(),
  listSpeakerFavorites: jest.fn(),
  addNominationFavorite: jest.fn(),
  removeNominationFavorite: jest.fn(),
};
jest.mock("@/services/favorites", () =>
  Object.fromEntries(
    ["addPodcastFavorite", "removePodcastFavorite", "listFavoritePodcasts", "addSpeakerFavorite", "removeSpeakerFavorite", "getSpeakerFavorite", "listSpeakerFavorites", "addNominationFavorite", "removeNominationFavorite"].map(
      (name) => [name, (...a: unknown[]) => svc[name as keyof typeof svc](...a)],
    ),
  ),
);

const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (event: string, props: unknown) => captured(event, props) }));

import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { AppError } from "@/lib/errors";
import { loadFavoritePodcasts, loadSpeakerFavorite, setNominationFavorite, setPodcastFavorite, setSpeakerFavorite } from "../actions";

const PODCAST = "10000000-0000-4000-8000-000000000001";
const flush = () => Promise.all(afterQueue.splice(0).map((task) => task()));

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  requestHeaders = new Headers({ "x-forwarded-for": `30.0.0.${++ipSeq}` });
  identity = { profile_id: "fan-1", email: "fan@x.io", x_handle: null };
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("reads", () => {
  it("reject a bad limit and a signed-out viewer, reading nothing", async () => {
    expect(await loadFavoritePodcasts(500)).toMatchObject({ success: false, error: "invalid_input" });
    identity = null;
    expect(await loadFavoritePodcasts(10)).toEqual({ success: false, data: null, error: "sign_in", message: "Please log in to see your favorites." });
    expect(svc.listFavoritePodcasts).not.toHaveBeenCalled();
  });

  it("list the viewer's own favourites (the cookie's profile, never the browser's)", async () => {
    svc.listFavoritePodcasts.mockResolvedValueOnce([{ id: PODCAST }]);
    expect(await loadFavoritePodcasts(20)).toEqual({ success: true, data: { podcasts: [{ id: PODCAST }] }, error: null });
    expect(svc.listFavoritePodcasts).toHaveBeenCalledWith("db", { profileId: "fan-1", limit: 20 });
  });

  it("one speaker's favourite: the row, or null when it is not one", async () => {
    svc.getSpeakerFavorite.mockResolvedValueOnce(null);
    expect(await loadSpeakerFavorite("ada-lovelace-1a2b3c")).toEqual({ success: true, data: null, error: null });
    expect(svc.getSpeakerFavorite).toHaveBeenCalledWith("db", { profileId: "fan-1", identifier: "ada-lovelace-1a2b3c" });
  });
});

describe("setPodcastFavorite", () => {
  const input = { podcastId: PODCAST, favorite: true, podcastName: "Show", source: "onboarding" };

  it("adds, answers with the message, then captures the toggle", async () => {
    svc.addPodcastFavorite.mockResolvedValueOnce({ isNew: true });
    expect(await setPodcastFavorite(input)).toEqual({ success: true, data: { favorited: true }, message: "Podcast added to your favorites.", error: null });
    expect(svc.addPodcastFavorite).toHaveBeenCalledWith("db", { profileId: "fan-1", podcastId: PODCAST });
    expect(captured).not.toHaveBeenCalled();
    await flush();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.podcasts.favoriteToggle, { podcast_id: PODCAST, podcast_name: "Show", action: "add", source: "onboarding" });
  });

  it("removes (already removed is success too)", async () => {
    svc.removePodcastFavorite.mockResolvedValueOnce({ removed: false });
    expect(await setPodcastFavorite({ ...input, favorite: false })).toMatchObject({ success: true, data: { favorited: false } });
  });

  it("a failed write: the fallback sentence and the failure event", async () => {
    svc.addPodcastFavorite.mockRejectedValueOnce(new AppError("not_found"));
    expect(await setPodcastFavorite(input)).toEqual({ success: false, data: null, error: "not_found", message: "Failed to update favorite status. Please try again." });
    await flush();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.podcasts.favoriteFail, { podcast_id: PODCAST, action: "add", error: "not_found", source: "onboarding" });
  });

  it("signed out: sign_in with the surface's sentence, no write", async () => {
    identity = null;
    expect(await setPodcastFavorite(input)).toMatchObject({ success: false, error: "sign_in", message: "Please log in to favorite podcasts." });
    expect(svc.addPodcastFavorite).not.toHaveBeenCalled();
  });
});

describe("setSpeakerFavorite", () => {
  it("adds by slug or handle and captures the speaker", async () => {
    const row = { id: "f1", speaker_profile_id: "sp-1", x_handle: "@ada" };
    svc.addSpeakerFavorite.mockResolvedValueOnce({ favorite: row, isNew: true });
    expect(await setSpeakerFavorite({ identifier: "ada", favorite: true, source: "onboarding" })).toEqual({ success: true, data: row, message: "Added to your favorite speakers", error: null });
    expect(svc.addSpeakerFavorite).toHaveBeenCalledWith("db", { profileId: "fan-1", identifier: "ada", comment: undefined });
    await flush();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.speakers.favoriteToggle, { action: "add", speaker_id: "sp-1", speaker_x_handle: "@ada", x_handle: "ada", source: "onboarding" });
  });

  it("an unknown speaker says so", async () => {
    svc.removeSpeakerFavorite.mockRejectedValueOnce(new AppError("not_found"));
    expect(await setSpeakerFavorite({ identifier: "nobody", favorite: false, source: "profile_page:remove" })).toMatchObject({ success: false, error: "not_found", message: "We couldn't find that speaker." });
    await flush();
    expect(captured).not.toHaveBeenCalled();
  });
});

describe("setNominationFavorite", () => {
  it("stars the pair and captures it", async () => {
    svc.addNominationFavorite.mockResolvedValueOnce({ isNew: true });
    expect(await setNominationFavorite({ podcastId: PODCAST, identifier: "ada", favorite: true, source: "nomination_section_nav" })).toEqual({
      success: true,
      data: { favorited: true },
      message: "Nomination added to your favorites",
      error: null,
    });
    expect(svc.addNominationFavorite).toHaveBeenCalledWith("db", { profileId: "fan-1", podcastId: PODCAST, identifier: "ada" });
    await flush();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.nominations.favoriteToggle, { action: "add", podcast_id: PODCAST, nominee_identifier: "ada", source: "nomination_section_nav" });
  });

  it("signed out: the star's sign-in sentence", async () => {
    identity = null;
    expect(await setNominationFavorite({ podcastId: PODCAST, identifier: "ada", favorite: false, source: "profile_favorites" })).toMatchObject({
      success: false,
      error: "sign_in",
      message: "Please log in to favorite nominations.",
    });
  });
});
