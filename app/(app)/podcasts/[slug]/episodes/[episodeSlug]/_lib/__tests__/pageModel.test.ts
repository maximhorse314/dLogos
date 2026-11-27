const loadEpisodeGate = jest.fn();
const startPageReads = jest.fn();

jest.mock("../pageData", () => ({ createEpisodeData: () => ({}) }));
jest.mock("../firstWave", () => ({ startPageReads: (...args: unknown[]) => startPageReads(...args) }));
jest.mock("../loaders", () => ({ loadEpisodeGate: (...args: unknown[]) => loadEpisodeGate(...args) }));
jest.mock("@/app/(standalone)/nominate/_lib/state", () => ({
  nominateFlowHref: ({ entry, guest, returnTo }: { entry: string; guest?: string | null; returnTo: string }) =>
    `/nominate?entry=${entry}${guest ? `&guest=${guest}` : ""}&returnTo=${encodeURIComponent(returnTo)}`,
}));

import { buildEpisodePageModel, decodeSegment, loadEpisodePage, loadEpisodePageModel } from "../pageModel";

const PODCAST = { id: "pod-1", slug: "jre", name: "The Joe Rogan Experience", image_url: null };
const EPISODE = {
  id: "ep-1",
  podcast_id: "pod-1",
  guid: "g",
  slug: "2521-aravind",
  title: "#2521 - Aravind Srinivas",
  description: null,
  date_published: "2026-05-01T12:00:00Z",
  duration_seconds: 9000,
  audio_url: null,
  episode_url: null,
  image_url: null,
  youtube_url: null,
  transcript_status: "ready" as const,
  campaign_guest_profile_id: null,
};
const build = (episode = EPISODE) =>
  buildEpisodePageModel({ podcast: PODCAST, episode, catalog: null, routeSlug: "jre", routeEpisodeSlug: "2521-aravind" });

describe("the episode page model", () => {
  it("is request-free: no viewer, query or device state", () => {
    const model = build() as unknown as Record<string, unknown>;
    for (const key of ["isSignedIn", "profileId", "searchParams", "momentSeconds", "autoPlay", "descriptionOpen"]) {
      expect(model).not.toHaveProperty(key);
    }
    expect(model.canonicalUrl).toMatch(/\/podcasts\/jre\/episodes\/2521-aravind$/);
    expect(model.durationLabel).toBe("2:30:00");
  });

  it("shows the transcript and Ask only for a ready transcript", () => {
    expect(build().sections.map((s) => s.id)).toContain("transcript");
    const none = build({ ...EPISODE, transcript_status: "none" as never });
    expect(none.sections.map((s) => s.id)).not.toContain("ask");
    expect(none.navPills.map((p) => p.id)).toEqual(["overview", "takeaways", "fact-check", "chapters", "reviews", "discussion"]);
  });

  it("opens the nominate flow on this show and returns here", () => {
    const model = build();
    expect(model.nominateHref("ada")).toBe(`/nominate?entry=quick&guest=ada&returnTo=${encodeURIComponent("/podcasts/jre/episodes/2521-aravind")}`);
    expect(model.nominateHref()).toContain("entry=nominate");
  });

  it("starts the first wave by the slugs; a missing episode is null; a failed gate is never a 404", async () => {
    loadEpisodeGate.mockResolvedValueOnce({ kind: "ok", podcast: PODCAST, episode: EPISODE, catalog: null });
    const model = await loadEpisodePageModel("jre", "2521-aravind");
    expect(model?.episode.id).toBe("ep-1");
    expect(model?.route).toEqual({ slug: "jre", episodeSlug: "2521-aravind" });
    expect(startPageReads).toHaveBeenCalledWith("jre", "2521-aravind");
    loadEpisodeGate.mockResolvedValueOnce({ kind: "missing" });
    await expect(loadEpisodePage("jre", "nope")).resolves.toEqual({ kind: "missing" });
    loadEpisodeGate.mockResolvedValueOnce({ kind: "unavailable" });
    await expect(loadEpisodePage("jre", "down")).resolves.toEqual({ kind: "unavailable" });
    loadEpisodeGate.mockResolvedValueOnce({ kind: "unavailable" });
    await expect(loadEpisodePageModel("jre", "down-2")).resolves.toBeNull();
  });

  it("decodes a URL segment, keeping a malformed one as typed", () => {
    expect(decodeSegment("caf%C3%A9")).toBe("café");
    expect(decodeSegment("%E0%A4%A")).toBe("%E0%A4%A");
  });
});
