/**
 * The App Router podcast page's section registry (PODCAST_SECTION_REGISTRY) and
 * its resolver. The registry is the one place a section's identity lives, so
 * these pin what would otherwise drift silently: a config id with no entry, a
 * seed key the tracker doesn't know, and the resolver disagreeing with the
 * Pages route's own merge.
 */

import { SEEDING_SECTIONS } from "@/components/admin/seedingTracker/sections";
import { SECTION_IDS } from "@/interfaces/podcast";
import { PODCAST_SECTION_REGISTRY, buildPodcastLayoutRows, resolvePodcastSections } from "@/lib/podcast/sections";

const ids = (stored: unknown) => resolvePodcastSections(stored).map((s) => s.entry.configKey);

/**
 * The Pages route's merge (V3PodcastPage `orderedSections`: the admin Layout card's rows, visible ones), for
 * comparison, minus the retired dive_deeper render.
 */
function pagesRouteOrder(saved: { id: string; visible: boolean; order: number }[] | null) {
  return buildPodcastLayoutRows(saved)
    .filter((s) => s.visible && PODCAST_SECTION_REGISTRY[s.id].rendered)
    .map((s) => s.id);
}

describe("PODCAST_SECTION_REGISTRY", () => {
  it("has an entry for every page_config section id, keyed by its own configKey", () => {
    expect(Object.keys(PODCAST_SECTION_REGISTRY).sort()).toEqual([...SECTION_IDS].sort());
    for (const [key, entry] of Object.entries(PODCAST_SECTION_REGISTRY)) expect(entry.configKey).toBe(key);
  });

  it("gives every section a distinct canonical id", () => {
    const canonical = Object.values(PODCAST_SECTION_REGISTRY).map((e) => e.id);
    expect(new Set(canonical).size).toBe(canonical.length);
  });

  it("only names seed keys the admin Seeding Tracker knows", () => {
    const known = new Set(SEEDING_SECTIONS.podcast.map((s) => s.key));
    for (const entry of Object.values(PODCAST_SECTION_REGISTRY)) {
      for (const key of entry.seedKeys) expect(known).toContain(key);
    }
  });

  it("shares the nomination page's canonical ids for the shared sections", () => {
    expect(PODCAST_SECTION_REGISTRY.topics_questions).toMatchObject({ id: "shape", shared: "shape" });
    expect(PODCAST_SECTION_REGISTRY.community_highlights).toMatchObject({ id: "voices", shared: "voices" });
    expect(PODCAST_SECTION_REGISTRY.share).toMatchObject({ id: "share", shared: "share" });
  });
});

describe("resolvePodcastSections", () => {
  it("renders the defaults when nothing is stored", () => {
    expect(ids(null)).toEqual(pagesRouteOrder(null));
    expect(ids([])).toEqual(pagesRouteOrder(null));
  });

  it("opens with Kairon and Spin, and the Swipe follows the board", () => {
    expect(ids(null).slice(0, 4)).toEqual(["activity_chiron", "spin", "guest_suggestions", "swipe"]);
    expect(resolvePodcastSections(null)[0].entry.id).toBe("kairon");
  });

  it("puts the play modules where an admin moved them, and drops them when hidden", () => {
    const saved = [
      { id: "guest_suggestions", visible: true, order: 0 },
      { id: "spin", visible: true, order: 1 },
      { id: "activity_chiron", visible: false, order: 2 },
      { id: "swipe", visible: false, order: 3 },
    ];
    expect(ids(saved)).toEqual(pagesRouteOrder(saved));
    expect(ids(saved).slice(0, 2)).toEqual(["guest_suggestions", "spin"]);
    expect(ids(saved)).not.toContain("activity_chiron");
    expect(ids(saved)).not.toContain("swipe");
  });

  it("matches the Pages route's merge: stored order and visibility, missing defaults appended", () => {
    const saved = [
      { id: "latest_episodes", visible: true, order: 1 },
      { id: "guest_suggestions", visible: true, order: 2 },
      { id: "topics_questions", visible: true, order: 3 },
      { id: "top_fans", visible: false, order: 4 },
    ];
    expect(ids(saved)).toEqual(pagesRouteOrder(saved));
  });

  it("counts an id stored twice once (first wins)", () => {
    const saved = [
      { id: "guest_suggestions", visible: true, order: 1, title: "First" },
      { id: "guest_suggestions", visible: true, order: 9, title: "Second" },
    ];
    const resolved = resolvePodcastSections(saved).filter((s) => s.entry.configKey === "guest_suggestions");
    expect(resolved).toHaveLength(1);
    expect(resolved[0]).toMatchObject({ title: "First" });
  });

  it("drops unknown ids and the retired dive_deeper render", () => {
    const saved = [
      { id: "not_a_section", visible: true, order: 1 },
      { id: "dive_deeper", visible: true, order: 2 },
      { id: "share", visible: true, order: 3 },
    ];
    expect(ids(saved)).not.toContain("dive_deeper");
    expect(ids(saved)).not.toContain("not_a_section");
  });

  it("carries admin heading overrides", () => {
    const board = resolvePodcastSections([{ id: "guest_suggestions", visible: true, order: 1, title: " Guests ", subtitle: "Vote" }]).find(
      (s) => s.entry.configKey === "guest_suggestions",
    );
    expect(board).toMatchObject({ title: "Guests", subtitle: "Vote" });
  });

  it("alsoRender keeps a hidden section at its layout position, marked hiddenByLayout", () => {
    // spotlight is hidden by default (between community_highlights and latest_episodes).
    const resolved = resolvePodcastSections(null, { alsoRender: ["spotlight"] });
    const keys = resolved.map((s) => s.entry.configKey);
    expect(keys.indexOf("spotlight")).toBe(keys.indexOf("latest_episodes") - 1);
    expect(resolved.find((s) => s.entry.configKey === "spotlight")?.hiddenByLayout).toBe(true);
    expect(resolved.find((s) => s.entry.configKey === "latest_episodes")?.hiddenByLayout).toBeUndefined();
    // A layout that shows it: rendered as usual, not marked.
    const shown = resolvePodcastSections([{ id: "spotlight", visible: true, order: 1 }], { alsoRender: ["spotlight"] });
    expect(shown.find((s) => s.entry.configKey === "spotlight")?.hiddenByLayout).toBeUndefined();
  });
});
