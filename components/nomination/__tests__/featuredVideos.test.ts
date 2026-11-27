import { splitVideosForFeaturedSection } from "../featuredVideos";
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
    ...overrides,
  };
}

describe("splitVideosForFeaturedSection", () => {
  it("puts featured playable videos in featured, not candidates", () => {
    const v = makeVideo({ id: "a", is_featured: true });
    const { featured, candidates } = splitVideosForFeaturedSection([v]);
    expect(featured.map((x) => x.id)).toEqual(["a"]);
    expect(candidates).toEqual([]);
  });

  it("puts unfeatured playable videos in candidates, not featured", () => {
    const v = makeVideo({ id: "b", is_featured: false });
    const { featured, candidates } = splitVideosForFeaturedSection([v]);
    expect(featured).toEqual([]);
    expect(candidates.map((x) => x.id)).toEqual(["b"]);
  });

  it("excludes videos without a mux_playback_id from both lists", () => {
    const a = makeVideo({ id: "a", is_featured: true, mux_playback_id: null });
    const b = makeVideo({ id: "b", is_featured: false, mux_playback_id: null });
    const { featured, candidates } = splitVideosForFeaturedSection([a, b]);
    expect(featured).toEqual([]);
    expect(candidates).toEqual([]);
  });
});
