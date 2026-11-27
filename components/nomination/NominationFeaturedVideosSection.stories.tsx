import type { Meta, StoryObj } from "@storybook/nextjs";
import { NominationFeaturedVideosSection } from "./NominationFeaturedVideosSection";
import type { NominationVideo } from "@/hooks/useNominationVideos";

// Mock tiles use media_type "audio" so they render the deterministic
// gradient/mic fallback (no external Mux image fetch in Storybook).
function mockVideo(id: string, name: string, is_featured: boolean): NominationVideo {
  const [first_name, ...rest] = name.split(" ");
  return {
    id,
    podcast_id: "p1",
    x_handle: "guest",
    signature_id: `sig-${id}`,
    media_type: "audio",
    mux_upload_id: null,
    mux_playback_id: `play-${id}`,
    mux_asset_id: null,
    status: "ready",
    moderation_status: "approved",
    rejection_reason: null,
    is_featured,
    created_at: "2026-06-01T00:00:00Z",
    signature: {
      id: `sig-${id}`,
      first_name,
      last_name: rest.join(" "),
      display_name: name,
      signer: { id: `u-${id}`, avatar_url: null },
    },
  };
}

const meta: Meta<typeof NominationFeaturedVideosSection> = {
  title: "Nomination/FeaturedVideosSection",
  component: NominationFeaturedVideosSection,
  tags: ["autodocs"],
  args: {
    speaker: null,
    onAddYourVoice: () => {},
    onToggleVideoFeature: () => {},
  },
};
export default meta;

type Story = StoryObj<typeof NominationFeaturedVideosSection>;

export const EmptyVisitor: Story = {
  args: { videos: [] },
};

export const FeaturedVisitor: Story = {
  args: {
    videos: [
      mockVideo("a", "Ada Lovelace", true),
      mockVideo("b", "Alan Turing", true),
      mockVideo("c", "Grace Hopper", true),
    ],
  },
};

export const AdminCuration: Story = {
  args: {
    isAdmin: true,
    videos: [
      mockVideo("a", "Ada Lovelace", true),
      mockVideo("b", "Alan Turing", false),
      mockVideo("c", "Grace Hopper", false),
    ],
  },
};
