/** @jest-environment node */
import { runPageAction } from "../pageActions";

jest.mock("@/app/_shared/episodes/actions", () => ({ setEpisodeSave: jest.fn() }));
const setSpeaker = jest.fn();
const setNomination = jest.fn();
jest.mock("@/app/_shared/favorites/actions", () => ({
  setSpeakerFavorite: (...a: unknown[]) => setSpeaker(...a),
  setNominationFavorite: (...a: unknown[]) => setNomination(...a),
}));

beforeEach(() => jest.clearAllMocks());

describe("the hero's speaker star", () => {
  it("asks a signed-out fan to sign in (the shared action's sign_in), then retries", async () => {
    setSpeaker.mockResolvedValueOnce({ success: false, data: null, message: "Please log in to favorite speakers.", error: "sign_in" });
    expect(await runPageAction("speaker-favorite", { identifier: "ada", favorited: "false" })).toEqual({
      success: false,
      message: "Please log in to favorite speakers.",
      error: "unauthenticated",
      authPrompt: { title: "Log in to vote", description: "Enter your email to receive a verification code", retry: true },
    });
  });

  it("runs the shared favourite action (captured there), with no browser capture", async () => {
    setSpeaker.mockResolvedValueOnce({ success: true, data: null });
    const result = await runPageAction("speaker-favorite", { identifier: "ada", favorited: "false" });
    expect(setSpeaker).toHaveBeenCalledWith({ identifier: "ada", favorite: true, source: "profile_page:add" });
    expect(result).toEqual({ success: true, message: "Added to your favorite speakers", favoritesChanged: true });
  });

  it("says so when the write fails", async () => {
    setSpeaker.mockResolvedValueOnce({ success: false, message: "Couldn't update your favorites. Please try again.", error: "status_500" });
    expect(await runPageAction("speaker-favorite", { identifier: "ada", favorited: "true" })).toEqual({
      success: false,
      message: "Couldn't update your favorites — please try again.",
      error: "status_500",
    });
    expect(setSpeaker).toHaveBeenCalledWith({ identifier: "ada", favorite: false, source: "profile_page:remove" });
  });
});

describe("the owner's remove on a favourite nomination", () => {
  it("runs the shared nomination favourite action (captured there)", async () => {
    setNomination.mockResolvedValueOnce({ success: true, data: { favorited: false }, message: "Nomination removed from your favorites", error: null });
    const result = await runPageAction("nomination-favorite-remove", { podcastId: "pod", identifier: "ada" });
    expect(result).toEqual({ success: true, message: "Nomination removed from your favorites", favoritesChanged: true });
    expect(setNomination).toHaveBeenCalledWith({ podcastId: "pod", identifier: "ada", favorite: false, source: "profile_favorites" });
  });

  it("passes a failure's message and code through", async () => {
    setNomination.mockResolvedValueOnce({ success: false, data: null, message: "Please log in to favorite nominations.", error: "sign_in" });
    expect(await runPageAction("nomination-favorite-remove", { podcastId: "pod", identifier: "ada" })).toEqual({
      success: false,
      message: "Please log in to favorite nominations.",
      error: "sign_in",
    });
  });

  it("refuses a click without its target", async () => {
    expect(await runPageAction("nomination-favorite-remove", { identifier: "ada" })).toMatchObject({ success: false, error: "missing_target" });
    expect(setNomination).not.toHaveBeenCalled();
  });
});
