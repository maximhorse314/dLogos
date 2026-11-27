/**
 * URL building for the podcast activity fetch. The X-less guest-page bug:
 * with only a handle option, an X-less nominee produced an UNSCOPED podcast-wide
 * URL, so the client replaced the guest-scoped SSR feed with the whole podcast's
 * activity. Profile-id scoping must win whenever it's available.
 */
import { buildPodcastActivityUrl } from "@/hooks/usePodcastActivity";

describe("buildPodcastActivityUrl", () => {
  it("scopes by speaker_profile_id when given", () => {
    const url = buildPodcastActivityUrl({
      podcastId: "pod-1",
      limit: 50,
      speakerProfileId: "prof-omar",
    });
    expect(url).toContain("/api/v2/podcasts/pod-1/activity?");
    expect(url).toContain("speaker_profile_id=prof-omar");
    expect(url).not.toContain("speaker_x_handle");
  });

  it("prefers profile id over handle when both are given", () => {
    const url = buildPodcastActivityUrl({
      podcastId: "pod-1",
      limit: 50,
      speakerProfileId: "prof-omar",
      speakerXHandle: "@saylor",
    });
    expect(url).toContain("speaker_profile_id=prof-omar");
    expect(url).not.toContain("speaker_x_handle");
  });

  it("falls back to handle scoping when no profile id (legacy)", () => {
    const url = buildPodcastActivityUrl({
      podcastId: "pod-1",
      limit: 30,
      speakerXHandle: "@Saylor",
    });
    expect(url).toContain("speaker_x_handle=saylor");
    expect(url).not.toContain("speaker_profile_id");
  });

  it("returns null without a podcast id", () => {
    expect(buildPodcastActivityUrl({ podcastId: "", limit: 30 })).toBeNull();
  });
});
