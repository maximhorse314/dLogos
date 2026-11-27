import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureEvent } from "@/utils/analytics";
import { trackWelcomeAction, trackWelcomeView } from "../welcomeAnalytics";

jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));

const capture = captureEvent as jest.Mock;

beforeEach(() => capture.mockClear());

describe("welcome analytics", () => {
  it("keeps the nomination welcome's events as they were, now naming the page", () => {
    trackWelcomeView({ source: "ref", stage: "active", variant: "mascot", podcastId: "pod-1", voteCount: 40, hasInviter: true });
    expect(capture).toHaveBeenCalledWith(ANALYTICS_EVENTS.nominations.welcomeView, {
      page: "nomination",
      source: "ref",
      stage: "active",
      variant: "mascot",
      podcast_id: "pod-1",
      vote_count: 40,
      has_inviter: true,
    });
  });

  it("counts a podcast page's welcome under the same event, told apart by page", () => {
    trackWelcomeView({ page: "podcast", source: "first_visit", stage: "early", variant: "classic", podcastId: "pod-1", voteCount: 3 });
    expect(capture).toHaveBeenCalledWith(ANALYTICS_EVENTS.nominations.welcomeView, {
      page: "podcast",
      source: "first_visit",
      stage: "early",
      variant: "classic",
      podcast_id: "pod-1",
      vote_count: 3,
    });
  });

  it("carries the speaker's profile id instead of a podcast id", () => {
    trackWelcomeAction({ page: "speaker", action: "board", source: "first_visit", stage: "active", variant: "classic", profileId: "prof-9" });
    expect(capture).toHaveBeenCalledWith(ANALYTICS_EVENTS.nominations.welcomeAction, {
      page: "speaker",
      action: "board",
      source: "first_visit",
      stage: "active",
      variant: "classic",
      profile_id: "prof-9",
    });
  });
});
