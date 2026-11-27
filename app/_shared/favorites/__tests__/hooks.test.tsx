import { act, renderHook, waitFor } from "@testing-library/react";
import { PODCAST_FAVORITES_UPDATED_EVENT, KOL_FAVORITES_UPDATED_EVENT } from "@/constants/favoritesEvents";
import { forgetJson } from "../../islands/useJson";
import { usePodcastFavorite, useSpeakerFavorite } from "../hooks";

/**
 * The App copies of `usePodcastFavorite` / `useKOLFavorite`: the same toasts and window events
 * over the favourites Server Actions; many rows share one favourites-list read.
 */

const mockToast = jest.fn();
jest.mock("@/components/ui/use-toast", () => ({ toast: (...a: unknown[]) => mockToast(...a) }));
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userSignedIn: true, userInfo: { id: "u1", email: "fan@x.io", x_handle: "@fan", username: "fan" } }),
}));
const actions = {
  loadFavoritePodcasts: jest.fn(),
  loadFavoriteSpeakers: jest.fn(),
  loadSpeakerFavorite: jest.fn(),
  setPodcastFavorite: jest.fn(),
  setSpeakerFavorite: jest.fn(),
};
jest.mock("../actions", () => ({
  loadFavoritePodcasts: (...a: unknown[]) => actions.loadFavoritePodcasts(...a),
  loadFavoriteSpeakers: (...a: unknown[]) => actions.loadFavoriteSpeakers(...a),
  loadSpeakerFavorite: (...a: unknown[]) => actions.loadSpeakerFavorite(...a),
  setPodcastFavorite: (...a: unknown[]) => actions.setPodcastFavorite(...a),
  setSpeakerFavorite: (...a: unknown[]) => actions.setSpeakerFavorite(...a),
}));

beforeEach(() => {
  jest.clearAllMocks();
  forgetJson(() => true);
});

test("podcast rows share one list read, and a toggle writes and announces", async () => {
  actions.loadFavoritePodcasts
    .mockResolvedValueOnce({ success: true, data: { podcasts: [{ id: "p1" }] } })
    .mockResolvedValueOnce({ success: true, data: { podcasts: [{ id: "p1" }, { id: "p2" }] } });
  actions.setPodcastFavorite.mockResolvedValueOnce({ success: true, data: { favorited: true }, message: "Podcast added to your favorites." });

  const one = renderHook(() => usePodcastFavorite("p1"));
  const two = renderHook(() => usePodcastFavorite("p2"));
  await waitFor(() => expect(one.result.current.isFavorited).toBe(true));
  expect(two.result.current.isFavorited).toBe(false);
  expect(actions.loadFavoritePodcasts).toHaveBeenCalledTimes(1);
  expect(actions.loadFavoritePodcasts).toHaveBeenCalledWith(20);

  const announced = jest.fn();
  window.addEventListener(PODCAST_FAVORITES_UPDATED_EVENT, announced);
  await act(() => two.result.current.toggleFavorite("Show Two"));
  window.removeEventListener(PODCAST_FAVORITES_UPDATED_EVENT, announced);

  expect(actions.setPodcastFavorite).toHaveBeenCalledWith({ podcastId: "p2", favorite: true, podcastName: "Show Two", source: "use_podcast_favorite" });
  expect(announced).toHaveBeenCalledTimes(1);
  expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: "Added to favorites!" }));
  // The event re-reads the list once for every row, and the new answer holds.
  await waitFor(() => expect(actions.loadFavoritePodcasts).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(two.result.current.isFavorited).toBe(true));
});

test("a failed podcast toggle rolls back and says so", async () => {
  actions.loadFavoritePodcasts.mockResolvedValue({ success: true, data: { podcasts: [] } });
  actions.setPodcastFavorite.mockResolvedValueOnce({ success: false, message: "Failed to update favorite status. Please try again.", error: "add_favorite_failed" });

  const hook = renderHook(() => usePodcastFavorite("p3"));
  await waitFor(() => expect(actions.loadFavoritePodcasts).toHaveBeenCalledTimes(1));
  await act(() => hook.result.current.toggleFavorite("Show Three"));

  expect(hook.result.current.isFavorited).toBe(false);
  expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: "Error", variant: "destructive" }));
});

test("a signed-out cookie gets the sign-in toast", async () => {
  actions.loadFavoritePodcasts.mockResolvedValue({ success: true, data: { podcasts: [] } });
  actions.setPodcastFavorite.mockResolvedValueOnce({ success: false, message: "Please log in to favorite podcasts.", error: "sign_in" });
  const hook = renderHook(() => usePodcastFavorite("p4"));
  await act(() => hook.result.current.toggleFavorite());
  expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: "Authentication required" }));
});

test("a speaker favourite reads by identifier, then adds by identifier", async () => {
  actions.loadSpeakerFavorite
    .mockResolvedValueOnce({ success: true, data: null })
    .mockResolvedValueOnce({ success: true, data: { id: "f1", x_handle: null } });
  actions.setSpeakerFavorite.mockResolvedValueOnce({ success: true, data: { id: "f1", x_handle: null }, message: "Added to your favorite speakers" });

  const announced = jest.fn();
  window.addEventListener(KOL_FAVORITES_UPDATED_EVENT, announced);
  const hook = renderHook(() => useSpeakerFavorite("ada-lovelace"));
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  expect(hook.result.current.isFavorited).toBe(false);

  await act(() => hook.result.current.toggleFavorite());
  window.removeEventListener(KOL_FAVORITES_UPDATED_EVENT, announced);

  expect(actions.setSpeakerFavorite).toHaveBeenCalledWith({ identifier: "ada-lovelace", favorite: true, comment: undefined, source: "use_kol_favorite:add" });
  expect(hook.result.current.isFavorited).toBe(true);
  expect(announced).toHaveBeenCalledTimes(1);
  expect(mockToast).toHaveBeenCalledWith({ title: "Speaker favorited!", description: "Added to your favorite speakers" });
});
