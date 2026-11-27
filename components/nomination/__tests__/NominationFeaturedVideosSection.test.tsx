import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { NominationFeaturedVideosSection } from "../NominationFeaturedVideosSection";
import type { NominationVideo } from "@/hooks/useNominationVideos";

function makeVideo(overrides: Partial<NominationVideo>): NominationVideo {
  return {
    id: "v1",
    podcast_id: "p1",
    x_handle: "guest",
    signature_id: "s1",
    media_type: "video",
    mux_upload_id: null,
    mux_playback_id: "play1",
    mux_asset_id: null,
    status: "ready",
    moderation_status: "approved",
    rejection_reason: null,
    is_featured: false,
    created_at: "2026-06-01T00:00:00Z",
    signature: {
      id: "s1",
      first_name: "Ada",
      last_name: "Lovelace",
      display_name: "Ada Lovelace",
      signer: { id: "u1", avatar_url: null },
    },
    ...overrides,
  };
}

describe("NominationFeaturedVideosSection", () => {
  it("shows the encouraging empty card and fires onAddYourVoice when nothing is featured", () => {
    const onAddYourVoice = jest.fn();
    render(
      <NominationFeaturedVideosSection
        videos={[]}
        speaker={null}
        onAddYourVoice={onAddYourVoice}
      />,
    );
    expect(screen.getByText(/Be the first to add your voice/i)).toBeInTheDocument();
    const buttons = screen.getAllByRole("button", { name: /add your voice/i });
    fireEvent.click(buttons[buttons.length - 1]);
    expect(onAddYourVoice).toHaveBeenCalledTimes(1);
  });

  it("renders only featured videos and hides the empty card", () => {
    render(
      <NominationFeaturedVideosSection
        videos={[makeVideo({ id: "a", is_featured: true })]}
        speaker={null}
        onAddYourVoice={jest.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: /play video from Ada Lovelace/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Be the first to add your voice/i)).not.toBeInTheDocument();
  });

  it("shows an admin candidate tray and features a video on star click", () => {
    const onToggleVideoFeature = jest.fn();
    render(
      <NominationFeaturedVideosSection
        videos={[makeVideo({ id: "cand", is_featured: false })]}
        speaker={null}
        isAdmin
        onAddYourVoice={jest.fn()}
        onToggleVideoFeature={onToggleVideoFeature}
      />,
    );
    expect(screen.getByText(/Feature supporter videos/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /feature this video/i }));
    expect(onToggleVideoFeature).toHaveBeenCalledWith("cand");
  });
});
