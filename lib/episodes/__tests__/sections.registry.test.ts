/**
 * The App Router episode page's section registry. It pins the DOM ids and the
 * nav order the Pages route renders (`pages/podcasts/[slug]/episodes/
 * [episodeSlug].tsx`), so deep links and the nav keep landing where they did.
 */

import { EPISODE_SECTION_REGISTRY, resolveEpisodeSections } from "@/lib/episodes/sections";

describe("EPISODE_SECTION_REGISTRY", () => {
  it("gives every section a distinct id", () => {
    const ids = EPISODE_SECTION_REGISTRY.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps the Pages route's nav order and labels", () => {
    const nav = resolveEpisodeSections({ hasTranscript: true }).flatMap((s) => (s.nav ? [[s.id, s.nav]] : []));
    expect(nav).toEqual([
      ["overview", "Overview"],
      ["takeaways", "Takeaways"],
      ["fact-check", "Fact check"],
      ["chapters", "Chapters"],
      ["transcript", "Transcript"],
      ["ask", "Ask"],
      ["reviews", "Reviews"],
      ["discussion", "Discussion"],
    ]);
  });

  it("drops the transcript and ask sections when there is no transcript", () => {
    const ids = resolveEpisodeSections({ hasTranscript: false }).map((s) => s.id);
    expect(ids).not.toContain("transcript");
    expect(ids).not.toContain("ask");
    expect(ids).toContain("discussion");
  });

  it("pins only the hero above the section column", () => {
    expect(EPISODE_SECTION_REGISTRY.filter((s) => s.pinned).map((s) => s.id)).toEqual(["overview"]);
  });
});
