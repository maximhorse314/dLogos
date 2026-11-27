import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { EpisodeCommentsSection } from "../EpisodeCommentsSection";
import { EpisodeWaveformPlayer } from "../EpisodeWaveformPlayer";

jest.mock("next/router", () => ({
  useRouter: () => ({ isReady: true, query: {} }),
}));
let playing = true;
jest.mock("../playerContext", () => ({
  useEpisodePlayer: () => ({
    registerAudio: jest.fn(),
    getCurrentSeconds: () => 42,
    seekTo: jest.fn(),
    isPlaying: () => playing,
  }),
}));
jest.mock("@/hooks/useEpisodeComments", () => ({
  useEpisodeComments: () => ({ comments: { comments: [] }, isLoading: false, mutate: jest.fn() }),
}));
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userSignedIn: true }),
}));
jest.mock("@/hooks/episodeApi", () => ({
  episodeApiFetch: jest.fn(),
}));
jest.mock("@/components/auth/AuthenticationDialog", () => ({
  AuthenticationDialog: () => null,
}));

describe("auto-pin while playing (SoundCloud default)", () => {
  beforeEach(() => {
    playing = true;
  });

  test("focusing the composer while audio plays auto-checks pin-to-time", () => {
    render(<EpisodeCommentsSection episodeId="ep-1" />);
    const box = screen.getByRole("checkbox");
    expect(box).not.toBeChecked();
    fireEvent.focus(screen.getByPlaceholderText(/add to the conversation/i));
    expect(box).toBeChecked();
  });

  test("no auto-pin when audio is not playing", () => {
    playing = false;
    render(<EpisodeCommentsSection episodeId="ep-1" />);
    fireEvent.focus(screen.getByPlaceholderText(/add to the conversation/i));
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });

  test("a manual un-check is respected on later focus", () => {
    render(<EpisodeCommentsSection episodeId="ep-1" />);
    const box = screen.getByRole("checkbox");
    const textarea = screen.getByPlaceholderText(/add to the conversation/i);
    fireEvent.focus(textarea);
    expect(box).toBeChecked();
    fireEvent.click(box); // user opts out
    expect(box).not.toBeChecked();
    fireEvent.focus(textarea);
    expect(box).not.toBeChecked(); // stays off
  });
});

describe("hexagon comment markers on the waveform (SoundCloud-style)", () => {
  test("marker with avatarUrl renders the photo inside a mini teal hexagon", () => {
    render(
      <EpisodeWaveformPlayer
        audioUrl="https://a/x.mp3"
        title="Ep"
        episodeId="ep-1"
        durationSeconds={600}
        markers={[
          { timestamp_ms: 60_000, label: "Great point", avatarUrl: "https://img/x.jpg", initials: "MC" },
        ]}
      />
    );
    const marker = screen.getByRole("button", { name: /comment at 1:00/i });
    expect(marker.querySelector("img")).not.toBeNull();
    // hexagon clip container comes from HexagonVoterAvatar
    expect(marker.innerHTML).toMatch(/clip-path|polygon|hexagon/i);
  });

  test("marker without avatarUrl falls back to initials in the hexagon", () => {
    render(
      <EpisodeWaveformPlayer
        audioUrl="https://a/x.mp3"
        title="Ep"
        episodeId="ep-1"
        durationSeconds={600}
        markers={[{ timestamp_ms: 60_000, label: "Great point", initials: "MC" }]}
      />
    );
    const marker = screen.getByRole("button", { name: /comment at 1:00/i });
    expect(marker.querySelector("img")).toBeNull();
    expect(marker.textContent).toContain("MC");
  });
});
