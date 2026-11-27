/**
 * The share section joining an existing page: every podcast page with a stored
 * `page_config.sections` predates it, so the merge is what decides whether the
 * section appears on those pages or silently never does.
 *
 * The admin card's rows and the rendered page both come from
 * buildPodcastLayoutRows over the stored list (V3PodcastPage filters it to the
 * visible rows), and the manifest derives from DEFAULT_V3_SECTIONS.
 */

import { DEFAULT_V3_SECTIONS } from "@/lib/podcast/defaults";
import { PODCAST_SECTION_MANIFEST, buildPodcastLayoutRows, podcastSectionLabel } from "@/lib/podcast/sections";

const STORED_BEFORE_SHARE_EXISTED = [
  { id: "guest_suggestions", visible: true, order: 1 },
  { id: "topics_questions", visible: true, order: 2 },
  { id: "community_highlights", visible: false, order: 3 },
  { id: "spotlight", visible: false, order: 4 },
  { id: "latest_episodes", visible: true, order: 5 },
  { id: "top_fans", visible: false, order: 6 },
  { id: "dive_deeper", visible: false, order: 7 },
];

describe("the share section is registered like every other podcast section", () => {
  it("is in the manifest, labelled, deriving its default from DEFAULT_V3_SECTIONS", () => {
    const entry = PODCAST_SECTION_MANIFEST.find((e) => e.id === "share");
    expect(entry).toMatchObject({ label: "Share", defaultVisible: true });
    expect(entry?.defaultOrder).toBe(DEFAULT_V3_SECTIONS.find((s) => s.id === "share")?.order);
    expect(podcastSectionLabel("share")).toBe("Share");
  });

  it("is last, so it closes the page above the pinned \"You Might Also Like\" block", () => {
    expect(PODCAST_SECTION_MANIFEST[PODCAST_SECTION_MANIFEST.length - 1].id).toBe("share");
  });
});

describe("a page_config saved before the share section existed", () => {
  it("gains the section at its default visibility in the admin's layout rows", () => {
    const rows = buildPodcastLayoutRows(STORED_BEFORE_SHARE_EXISTED);
    expect(rows.find((r) => r.id === "share")).toMatchObject({ visible: true });
    // and the admin's own stored choices are untouched.
    expect(rows.find((r) => r.id === "community_highlights")?.visible).toBe(false);
  });

  it("gains the section, last and visible, in the page's own render order", () => {
    // The page renders the same merged rows the admin card edits (V3PodcastPage's orderedSections).
    const rendered = buildPodcastLayoutRows(STORED_BEFORE_SHARE_EXISTED).filter((s) => s.visible);
    expect(rendered[rendered.length - 1].id).toBe("share");
  });

  it("stays hidden when an admin has deliberately hidden it", () => {
    const rows = buildPodcastLayoutRows([...STORED_BEFORE_SHARE_EXISTED, { id: "share", visible: false, order: 8 }]);
    expect(rows.find((r) => r.id === "share")?.visible).toBe(false);
  });
});
