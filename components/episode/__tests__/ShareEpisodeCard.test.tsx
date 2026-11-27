import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { ShareEpisodeCard } from "../EpisodeRightRail";

const mockShare = jest.fn();
jest.mock("@/hooks/useShare", () => ({
  useShare: () => ({ share: mockShare, copied: false, canNativeShare: false }),
}));
const mockSpeakerAvatar = jest.fn((name: string | null | undefined) => null as string | null);
jest.mock("@/hooks/queries/useSpeakerAvatar", () => ({
  useSpeakerAvatar: (name: string | null | undefined) => mockSpeakerAvatar(name),
}));
jest.mock("@/components/v3", () => ({
  GlassCard: ({ children }: any) => <div>{children}</div>,
  GoldRingAvatar: ({ name, imageUrl }: any) => (
    <div data-testid="gold-avatar" data-name={name} data-image={imageUrl ?? ""} />
  ),
  PodcastGradientBorder: ({ children }: any) => (
    <div data-testid="podcast-border">{children}</div>
  ),
}));
jest.mock("@/hooks/queries/useEpisodeRating", () => ({
  useMyEpisodeRating: () => ({ data: null }),
  useRateEpisode: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock("@/hooks/useEpisodeRatings", () => ({
  useEpisodeRatings: () => ({ mutate: jest.fn() }),
}));
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userSignedIn: false }),
}));
jest.mock("@/components/auth/AuthenticationDialog", () => ({
  AuthenticationDialog: () => null,
}));
jest.mock("../EpisodeBreakdownSections", () => ({
  GenerateBreakdownCard: () => null,
}));

const base = {
  episodeId: "ep-1",
  episodeTitle: "Great Ep - Dario Amodei - #462",
  shareUrl: "https://d/x",
};

beforeEach(() => jest.clearAllMocks());

test("renders the guest » podcast pairing with brand borders", () => {
  render(
    <ShareEpisodeCard
      {...base}
      visual={{
        guestName: "Dario Amodei",
        guestImage: "https://img/dario.jpg",
        podcastName: "Lex Fridman Podcast",
        podcastImage: "https://img/lex.jpg",
        episodeImage: null,
      }}
    />
  );
  expect(screen.getByText(/share this episode/i)).toBeInTheDocument();
  expect(screen.getByTestId("gold-avatar")).toHaveAttribute("data-name", "Dario Amodei");
  expect(screen.getByTestId("podcast-border")).toBeInTheDocument();
  expect(screen.getByText(/Dario Amodei on Lex Fridman Podcast/)).toBeInTheDocument();
  // A supplied guest image disables the name lookup (hook called with null).
  expect(mockSpeakerAvatar).toHaveBeenCalledWith(null);
});

test("guest without an image resolves one from profiles search by name", () => {
  mockSpeakerAvatar.mockReturnValueOnce("https://img/resolved-senra.jpg");
  render(
    <ShareEpisodeCard
      {...base}
      visual={{
        guestName: "David Senra",
        guestImage: null,
        podcastName: "Modern Wisdom",
        podcastImage: "https://img/mw.jpg",
        episodeImage: null,
      }}
    />
  );
  expect(mockSpeakerAvatar).toHaveBeenCalledWith("David Senra");
  expect(screen.getByTestId("gold-avatar")).toHaveAttribute(
    "data-image",
    "https://img/resolved-senra.jpg"
  );
});

test("no guest → purple-bordered artwork only with the episode title", () => {
  render(
    <ShareEpisodeCard
      {...base}
      visual={{
        guestName: null,
        guestImage: null,
        podcastName: "Lex Fridman Podcast",
        podcastImage: "https://img/lex.jpg",
        episodeImage: "https://img/ep.jpg",
      }}
    />
  );
  expect(screen.queryByTestId("gold-avatar")).toBeNull();
  expect(screen.getByTestId("podcast-border")).toBeInTheDocument();
  expect(screen.getByText(base.episodeTitle)).toBeInTheDocument();
});

test("Post and Copy link route through useShare", () => {
  render(
    <ShareEpisodeCard
      {...base}
      visual={{ guestName: null, guestImage: null, podcastName: "P", podcastImage: null, episodeImage: null }}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: /post/i }));
  expect(mockShare).toHaveBeenCalledWith("x");
  fireEvent.click(screen.getByRole("button", { name: /copy link/i }));
  expect(mockShare).toHaveBeenCalledWith("copy_link");
});
