/** @jest-environment node */
import { runNominationAction } from "../pageActions";

const setFavorite = jest.fn();
jest.mock("@/app/_shared/favorites/actions", () => ({ setNominationFavorite: (...a: unknown[]) => setFavorite(...a) }));
const topicVote = jest.fn();
jest.mock("@/app/_shared/lib/topicActions", () => ({ toggleTopicVote: (...a: unknown[]) => topicVote(...a) }));
const rally = jest.fn();
jest.mock("../actions", () => ({ rallyCatalyst: (...a: unknown[]) => rally(...a) }));

const PODCAST = "10000000-0000-4000-8000-000000000001";

beforeEach(() => jest.clearAllMocks());

describe("the nomination page's clicks", () => {
  it("the star runs the shared favourite action and passes its answer on", async () => {
    setFavorite.mockResolvedValueOnce({ success: true, data: { favorited: true }, message: "Nomination added to your favorites", error: null });
    expect(await runNominationAction("favorite", { podcastId: PODCAST, identifier: "ada-1a2b3c", favorited: "false" })).toEqual({ success: true, message: "Nomination added to your favorites", favoritesChanged: true });
    expect(setFavorite).toHaveBeenCalledWith({ podcastId: PODCAST, identifier: "ada-1a2b3c", favorite: true, source: "nomination_section_nav" });
    setFavorite.mockResolvedValueOnce({ success: false, data: null, message: "Please log in to favorite nominations.", error: "sign_in" });
    expect(await runNominationAction("favorite", { podcastId: PODCAST, identifier: "ada-1a2b3c", favorited: "true" })).toEqual({ success: false, message: "Please log in to favorite nominations.", error: "sign_in" });
    expect(await runNominationAction("favorite", { podcastId: PODCAST })).toMatchObject({ success: false, error: "missing_target" });
  });

  it("a rally is silent on success and words a refusal", async () => {
    rally.mockResolvedValueOnce({ success: true, data: { rallied: true }, error: null });
    expect(await runNominationAction("catalyst-rally", { podcastId: PODCAST, catalystId: "c1", browserId: "b1" })).toEqual({ success: true });
    expect(rally).toHaveBeenCalledWith({ podcastId: PODCAST, catalystId: "c1", browserId: "b1" });
    rally.mockResolvedValueOnce({ success: false, data: null, error: "catalyst_not_found", message: "Couldn't record your rally. Please try again." });
    expect(await runNominationAction("catalyst-rally", { podcastId: PODCAST })).toEqual({ success: false, error: "catalyst_not_found", message: "Couldn't record your rally. Please try again." });
  });

  it("a topic upvote runs the shared upvote", async () => {
    topicVote.mockResolvedValueOnce({ success: true });
    expect(await runNominationAction("topic-upvote", { topicId: "t1", voted: "true" })).toEqual({ success: true });
    expect(topicVote).toHaveBeenCalledWith("t1", true, "nomination_page");
  });
});
