/** @jest-environment jsdom */
// useShare's import chain constructs a Supabase client at module load.
jest.mock("@/hooks/useShare", () => ({ useShare: jest.fn() }));
import { getShareUrl } from "../V3ShareModal";

const episodeContext = {
  type: "episode",
  title: "Ep",
  guestName: "Guest",
  date: "1/1",
  duration: "1:00",
} as const;

test("episode share from the podcast page anchors to #episodes", () => {
  window.history.pushState({}, "", "/podcasts/my-pod");
  expect(getShareUrl(episodeContext)).toBe("http://localhost/podcasts/my-pod#episodes");
});

test("episode share from an episode page uses the page URL itself", () => {
  window.history.pushState({}, "", "/podcasts/my-pod/episodes/some-ep?t=754");
  expect(getShareUrl(episodeContext)).toBe("http://localhost/podcasts/my-pod/episodes/some-ep");
});
