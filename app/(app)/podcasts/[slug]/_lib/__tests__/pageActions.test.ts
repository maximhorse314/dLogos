/** @jest-environment node */
import { runPodcastAction } from "../pageActions";

const setFavorite = jest.fn();
jest.mock("@/app/_shared/favorites/actions", () => ({ setPodcastFavorite: (...a: unknown[]) => setFavorite(...a) }));
const setSave = jest.fn();
jest.mock("@/app/_shared/episodes/actions", () => ({ setEpisodeSave: (...a: unknown[]) => setSave(...a) }));
const topicVote = jest.fn();
jest.mock("@/app/_shared/lib/topicActions", () => ({ toggleTopicVote: (...a: unknown[]) => topicVote(...a) }));

const PODCAST = "10000000-0000-4000-8000-000000000001";
const signedOut = { success: false, data: null, error: "sign_in", message: "Please log in." };

beforeEach(() => jest.clearAllMocks());

describe("the section nav's favourite", () => {
  const data = { podcastId: PODCAST, podcastName: "The Show", favorited: "false" };

  it("asks a signed-out fan to sign in, then retries", async () => {
    setFavorite.mockResolvedValueOnce(signedOut);
    expect(await runPodcastAction("podcast-favorite", data)).toMatchObject({
      success: false,
      error: "unauthenticated",
      authPrompt: { title: "Sign in to favorite", description: expect.stringContaining("The Show"), retry: true },
    });
  });

  it("runs the shared favourite action and passes its answer on, marked for the sidebar", async () => {
    setFavorite.mockResolvedValueOnce({ success: true, data: { favorited: true }, message: "Podcast added to your favorites.", error: null });
    expect(await runPodcastAction("podcast-favorite", data)).toEqual({ success: true, message: "Podcast added to your favorites.", favoritesChanged: true });
    expect(setFavorite).toHaveBeenCalledWith({ podcastId: PODCAST, favorite: true, podcastName: "The Show", source: "podcast_section_nav" });
  });

  it("says so when the write fails", async () => {
    setFavorite.mockResolvedValueOnce({ success: false, data: null, message: "Couldn't update your favorites.", error: "internal" });
    expect(await runPodcastAction("podcast-favorite", { ...data, favorited: "true" })).toEqual({ success: false, message: "Couldn't update your favorites.", error: "internal" });
    expect(setFavorite).toHaveBeenCalledWith(expect.objectContaining({ favorite: false }));
  });

  it("refuses a star with no podcast", async () => {
    expect(await runPodcastAction("podcast-favorite", { favorited: "false" })).toMatchObject({ success: false, error: "missing_podcast" });
    expect(setFavorite).not.toHaveBeenCalled();
  });
});

describe("an episode save", () => {
  it("is silent on success and asks a signed-out fan to sign in in the control's words", async () => {
    setSave.mockResolvedValueOnce({ success: true, data: { saved: true, kind: "favorite" }, message: "Saved.", error: null });
    expect(await runPodcastAction("episode-save", { episodeId: "e1", kind: "favorite", saved: "false", surface: "episode_card" })).toEqual({ success: true, favoritesChanged: true });
    setSave.mockResolvedValueOnce({ success: true, data: { saved: true, kind: "watchlist" }, message: "Saved.", error: null });
    expect(await runPodcastAction("episode-save", { episodeId: "e1", kind: "watchlist", saved: "false", surface: "podcast_featured_episode" })).toEqual({ success: true });
    expect(setSave).toHaveBeenCalledWith({ episodeId: "e1", kind: "favorite", saved: false, surface: "episode_card" });
    setSave.mockResolvedValueOnce(signedOut);
    expect(await runPodcastAction("episode-save", { episodeId: "e1", kind: "favorite", saved: "false", surface: "podcast_featured_episode" })).toMatchObject({
      error: "unauthenticated",
      authPrompt: { description: expect.stringContaining("favorite episodes") },
    });
  });
});

describe("a topic upvote", () => {
  it("opens the share sheet for the item just upvoted", async () => {
    topicVote.mockResolvedValueOnce({ success: true });
    expect(await runPodcastAction("topic-upvote", { topicId: "t1", voted: "false", shareContext: "{}" })).toEqual({ success: true, openDialog: { name: "share", data: { context: "{}" } } });
    expect(topicVote).toHaveBeenCalledWith("t1", false, "podcast_page");
  });
});
