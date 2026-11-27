/**
 * Kairon (the live band), Spin and Swipe as podcast page sections: admins move and hide them in the Layout card like
 * any other section. Nearly every stored layout predates them, so the merge decides where they land on those pages.
 */

import { buildPodcastLayoutRows, podcastSectionHasHeading, podcastSectionLabel } from "@/lib/podcast/sections";

describe("the play modules are registered podcast sections", () => {
  it("are labelled", () => {
    expect(podcastSectionLabel("activity_chiron")).toBe("Kairon (live activity)");
    expect(podcastSectionLabel("spin")).toBe("Spin");
    expect(podcastSectionLabel("swipe")).toBe("Swipe");
  });

  it("Kairon has no heading to edit; Spin and Swipe do", () => {
    expect(podcastSectionHasHeading("activity_chiron")).toBe(false);
    expect(podcastSectionHasHeading("spin")).toBe(true);
    expect(podcastSectionHasHeading("swipe")).toBe(true);
    expect(podcastSectionHasHeading("guest_suggestions")).toBe(true);
  });

  it("open a page with no saved layout: Kairon, Spin, the board, then the Swipe", () => {
    const ids = buildPodcastLayoutRows(undefined).filter((r) => r.visible).map((r) => r.id);
    expect(ids.slice(0, 4)).toEqual(["activity_chiron", "spin", "guest_suggestions", "swipe"]);
  });

  it.each([
    ["counted from 0 (the Layout card)", 0],
    ["counted from 1 (the older layout modal)", 1],
  ])("still lead a layout saved before them, %s", (_label, base) => {
    const stored = ["guest_suggestions", "latest_episodes", "share"].map((id, i) => ({ id, visible: true, order: i + base }));
    const ids = buildPodcastLayoutRows(stored).filter((r) => r.visible).map((r) => r.id);
    expect(ids.slice(0, 2)).toEqual(["activity_chiron", "spin"]);
    expect(ids).toContain("swipe");
  });

  it("stay where an admin put them, and hidden when hidden", () => {
    const rows = buildPodcastLayoutRows([
      { id: "guest_suggestions", visible: true, order: 0 },
      { id: "spin", visible: true, order: 1 },
      { id: "activity_chiron", visible: false, order: 2 },
    ]);
    const visible = rows.filter((r) => r.visible).map((r) => r.id);
    expect(visible.indexOf("spin")).toBe(visible.indexOf("guest_suggestions") + 1);
    expect(visible).not.toContain("activity_chiron");
  });
});
