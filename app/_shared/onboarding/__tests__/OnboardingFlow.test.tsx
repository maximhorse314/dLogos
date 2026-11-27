import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MotionGlobalConfig } from "framer-motion";

// Steps change on framer-motion's clock; jump it, so a loaded machine cannot outlast the waits.
MotionGlobalConfig.skipAnimations = true;

jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userInfo: { id: "u1", email: "fan@example.com" }, userSignedIn: true, isLoaded: true }),
}));
jest.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: jest.fn() }) }));
// However it ends, the flow refreshes the page it opened over; no App Router is mounted here.
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }) }));
jest.mock("@/lib/storage/avatarUpload", () => ({ uploadAvatar: jest.fn() }));
jest.mock("@/utils/userStorage", () => ({ updateUserInfo: jest.fn() }));
const mockUpdateOwnProfile = jest.fn();
jest.mock("../../profile/actions", () => ({ updateOwnProfile: (...a: unknown[]) => mockUpdateOwnProfile(...a) }));
const mockSetPodcastFavorite = jest.fn();
jest.mock("../../favorites/actions", () => ({
  setPodcastFavorite: (...a: unknown[]) => mockSetPodcastFavorite(...a),
  setSpeakerFavorite: jest.fn(async () => ({ success: true })),
}));
jest.mock("../../favorites/hooks", () => ({ useFavoritePodcasts: () => [], useFavoriteSpeakers: () => [] }));
// The search fields read the API; the steps are what is under test.
jest.mock("../../search/PodcastSearch", () => ({ PodcastSearch: require("react").forwardRef(() => null) }));
jest.mock("../../search/SpeakerSearch", () => ({ SpeakerSearch: require("react").forwardRef(() => null) }));
jest.mock("../OnboardingSwipe", () => ({ OnboardingSwipe: () => <p>The swipe deck</p> }));

const mockShows = ["Show One", "Show Two", "Show Three", "Show Four"].map((name, i) => ({
  id: `p${i + 1}`,
  name,
  slug: `show-${i + 1}`,
  image_url: null,
  votes_count: 10 - i,
  nominations_count: 1,
  categories: [],
}));
jest.mock("../actions", () => ({
  loadOnboardingPodcasts: jest.fn(async () => ({ success: true, data: { rows: mockShows, hasMore: false } })),
  loadOnboardingSpeakers: jest.fn(async () => ({
    success: true,
    data: { rows: [{ x_handle: "@ada", first_name: "Ada", last_name: "Lovelace", image_url: null, votes_count: 3 }], hasMore: false },
  })),
  loadPodcastTotals: jest.fn(),
  loadSpeakersFromShows: jest.fn(async () => ({ success: true, data: [] })),
}));

import { OnboardingFlow } from "../OnboardingFlow";

const picks = () => document.querySelector("[data-onboarding-picks]")?.textContent ?? "";

beforeEach(() => {
  jest.clearAllMocks();
  mockSetPodcastFavorite.mockResolvedValue({ success: true });
  mockUpdateOwnProfile.mockResolvedValue({ success: true, data: { first_name: "Mary Ann", last_name: null, username: null } });
});

describe("OnboardingFlow", () => {
  it("opened on the podcast step (Add favorites), it has no Back: nothing comes before it for this fan", async () => {
    render(<OnboardingFlow method={null} initialStep={2} onDone={jest.fn()} />);
    await screen.findByRole("button", { name: "Show One" });
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exit onboarding" })).toBeInTheDocument();
  });

  it("counts down to three podcasts, then Continue goes on to the speakers, where Back returns", async () => {
    render(<OnboardingFlow method={null} initialStep={2} onDone={jest.fn()} />);
    await screen.findByRole("button", { name: "Show One" });
    const go = () => screen.getByRole("button", { name: /Continue/ });
    expect(picks()).toBe("Pick 3");
    expect(go()).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Show One" }));
    expect(picks()).toBe("Pick 2 more");
    fireEvent.click(screen.getByRole("button", { name: "Show Two" }));
    fireEvent.click(screen.getByRole("button", { name: "Show Three" }));
    expect(picks()).toBe("3 picked");
    expect(screen.getByRole("button", { name: "Show Three" })).toHaveAttribute("aria-pressed", "true");
    expect(go()).toBeEnabled();
    await waitFor(() => expect(mockSetPodcastFavorite).toHaveBeenCalledTimes(3));

    fireEvent.click(go());
    await screen.findByText("Who do you want to hear on them?");
    // No speaker picked yet: the way on says so.
    expect(await screen.findByRole("button", { name: /Skip for now/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByText("Pick 3 podcasts you actually listen to.");
  });

  it("keeps what the fan types in the name field, spaces and all, and saves it trimmed", async () => {
    render(<OnboardingFlow method="email" initialStep={4} onDone={jest.fn()} />);
    const field = await screen.findByPlaceholderText("First name");
    fireEvent.change(field, { target: { value: " Mary Ann " } });
    expect(field).toHaveValue(" Mary Ann ");
    const form = field.closest("form") as HTMLFormElement;
    fireEvent.click(within(form).getByRole("button", { name: /Continue/ }));
    await waitFor(() => expect(mockUpdateOwnProfile).toHaveBeenCalled());
    expect(mockUpdateOwnProfile.mock.calls[0][0].patch.first_name).toBe("Mary Ann");
    await screen.findByText("Pick 3 podcasts you actually listen to.");
  });

  it("Skip on the name step goes on without saving it", async () => {
    render(<OnboardingFlow method="email" initialStep={4} onDone={jest.fn()} />);
    await screen.findByPlaceholderText("First name");
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    await screen.findByText("Pick 3 podcasts you actually listen to.");
    expect(mockUpdateOwnProfile).not.toHaveBeenCalled();
  });

  it("for favorites (the sidebar's +): the two pickers with no minimum and no step numbers, then Done, no vote deck", async () => {
    const onDone = jest.fn();
    render(<OnboardingFlow method={null} initialStep={2} purpose="favorites" onDone={onDone} />);
    await screen.findByRole("button", { name: "Show One" });
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Pick your favorites");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Pick your favorite podcasts.");
    expect(screen.queryByText("01")).not.toBeInTheDocument();
    expect(screen.getByText("Step 1 of 2")).toBeInTheDocument();
    // Nothing to reach: one pick, or none, goes on.
    expect(screen.getByRole("button", { name: /Continue/ })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Show Two" }));
    await waitFor(() => expect(mockSetPodcastFavorite).toHaveBeenCalledWith(expect.objectContaining({ podcastId: "p2", source: "favorites_picker" })));
    expect(picks()).toBe("1 picked");

    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    await screen.findByText("Pick your favorite speakers.");
    expect(screen.getByText("Step 2 of 2")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Skip for now/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("The swipe deck")).not.toBeInTheDocument();
  });

  it("the whole onboarding still ends on the vote deck", async () => {
    render(<OnboardingFlow method={null} initialStep={3} onDone={jest.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: /Skip for now/ }));
    expect(await screen.findByText("The swipe deck")).toBeInTheDocument();
  });

  it("the welcome greets, asks, and opens the podcaster door", async () => {
    render(<OnboardingFlow method="email" initialStep={0} onDone={jest.fn()} />);
    expect(await screen.findByText("Welcome to dLogos!")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Which conversation should be happening right now?");
    fireEvent.click(screen.getByRole("button", { name: "I'm a podcaster" }));
    await screen.findByText("Find your podcast");
    fireEvent.click(screen.getByRole("button", { name: "Book a call anyway" }));
    const call = await screen.findByRole("link", { name: /Book a call with Brian/ });
    expect(call.getAttribute("href")).toMatch(/^https:\/\/cal\.com\/briandlogos\/podcast-partner/);
  });
});
