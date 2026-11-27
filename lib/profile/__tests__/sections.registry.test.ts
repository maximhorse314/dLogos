/**
 * The App Router profile page's speaker section registry
 * (SPEAKER_SECTION_REGISTRY) and its resolver. The registry is the one place a
 * section's identity lives, so these pin what would otherwise drift: a manifest
 * id with no entry, a seed key the tracker doesn't know, and the resolver
 * disagreeing with the Pages route's own merge.
 */

import { SEEDING_SECTIONS } from "@/components/admin/seedingTracker/sections";
import {
  SPEAKER_SECTION_MANIFEST,
  SPEAKER_SECTION_REGISTRY,
  buildSpeakerLayoutRows,
  resolveSpeakerSections,
} from "@/lib/profile/sections";

const ids = (stored: unknown) => resolveSpeakerSections(stored).map((s) => s.entry.configKey);

describe("SPEAKER_SECTION_REGISTRY", () => {
  it("has an entry for every manifest id, keyed by its own configKey", () => {
    expect(Object.keys(SPEAKER_SECTION_REGISTRY).sort()).toEqual(SPEAKER_SECTION_MANIFEST.map((e) => e.id).sort());
    for (const [key, entry] of Object.entries(SPEAKER_SECTION_REGISTRY)) expect(entry.configKey).toBe(key);
  });

  it("gives every section a distinct canonical id", () => {
    const canonical = Object.values(SPEAKER_SECTION_REGISTRY).map((e) => e.id);
    expect(new Set(canonical).size).toBe(canonical.length);
  });

  it("only names seed keys the admin Seeding Tracker knows", () => {
    const known = new Set(SEEDING_SECTIONS.speaker.map((s) => s.key));
    for (const entry of Object.values(SPEAKER_SECTION_REGISTRY)) {
      for (const key of entry.seedKeys) expect(known).toContain(key);
    }
  });

  it("shares the other pages' canonical ids for the shared sections", () => {
    expect(SPEAKER_SECTION_REGISTRY.media).toMatchObject({ id: "voices", shared: "voices", aliases: ["media"] });
    expect(SPEAKER_SECTION_REGISTRY.share).toMatchObject({ id: "share", shared: "share" });
    expect(SPEAKER_SECTION_REGISTRY.fans).toMatchObject({ id: "community", aliases: ["fans"] });
  });
});

describe("resolveSpeakerSections", () => {
  it("renders the Pages route's visible rows, in its order, minus the sections with no App render", () => {
    const pages = buildSpeakerLayoutRows(null).filter((r) => r.visible).map((r) => r.id);
    // dive-deeper is retired (its links render in the Voices section).
    expect(ids(null)).toEqual(pages.filter((id) => SPEAKER_SECTION_REGISTRY[id].rendered));
    // Kairon and Spin open the page; the Swipe follows the board.
    expect(ids(null).slice(0, 5)).toEqual(["activity_chiron", "spin", "topics", "nominations", "swipe"]);
  });

  it("puts Recent Appearances after the Swipe by default, shown, with its nav pill", () => {
    expect(ids(null).slice(4, 6)).toEqual(["swipe", "appearances"]);
    expect(SPEAKER_SECTION_REGISTRY.appearances).toMatchObject({ id: "appearances", configKey: "appearances", nav: "Appearances", rendered: true });
  });

  it("follows stored order and visibility (same merge as the Pages route)", () => {
    const saved = [
      { id: "fans", visible: true, order: 0 },
      { id: "nominations", visible: true, order: 1 },
      { id: "activity", visible: false, order: 2 },
      { id: "topics", visible: true, order: 3 },
      { id: "media", visible: true, order: 4 },
      { id: "dive-deeper", visible: true, order: 5 },
      { id: "share", visible: true, order: 6 },
    ];
    // Saved before the play modules existed: Kairon and Spin still lead, the Swipe lands at its default order.
    // Recent Appearances, newer than this layout, lands at its default order too, shown.
    expect(ids(saved)).toEqual(["activity_chiron", "spin", "fans", "nominations", "swipe", "topics", "appearances", "media", "share"]);
  });

  it("puts the play modules where an admin moved them, and drops them when hidden", () => {
    const saved = [
      { id: "nominations", visible: true, order: 0 },
      { id: "spin", visible: true, order: 1 },
      { id: "activity_chiron", visible: false, order: 2 },
      { id: "swipe", visible: false, order: 3 },
    ];
    expect(ids(saved).indexOf("spin")).toBe(ids(saved).indexOf("nominations") + 1);
    expect(ids(saved)).not.toContain("activity_chiron");
    expect(ids(saved)).not.toContain("swipe");
  });

  it("drops unknown ids and renders each id once", () => {
    const saved = [
      { id: "nope", visible: true, order: 0 },
      { id: "share", visible: true, order: 1 },
      { id: "share", visible: true, order: 2 },
    ];
    expect(ids(saved)).not.toContain("nope");
    expect(ids(saved).filter((id) => id === "share")).toHaveLength(1);
  });

  it("carries admin heading overrides", () => {
    const row = resolveSpeakerSections([{ id: "nominations", visible: true, order: 0, title: " Shows ", subtitle: "Vote" }]).find(
      (s) => s.entry.configKey === "nominations",
    );
    expect(row).toMatchObject({ title: "Shows", subtitle: "Vote" });
  });
});
