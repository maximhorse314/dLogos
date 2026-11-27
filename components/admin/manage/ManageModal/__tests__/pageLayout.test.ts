import { applyReorder, buildLayoutRows, moveSection, toggleVisibility } from "../pageLayout";

describe("pageLayout helpers", () => {
  it("buildLayoutRows puts pinned sections first and fills defaults", () => {
    const rows = buildLayoutRows({ sections: [{ id: "context", visible: false, order: 99 }] });
    expect(rows[0].id).toBe("topics_carousel"); // pinned
    expect(rows.find((r) => r.id === "context")?.visible).toBe(false); // saved value preserved
    expect(rows.some((r) => r.id === "share")).toBe(true); // default filled in
  });

  it("toggleVisibility flips one section", () => {
    const rows = buildLayoutRows(null);
    const next = toggleVisibility(rows, "updates", false);
    expect(next.find((r) => r.id === "updates")?.visible).toBe(false);
  });

  it("moveSection never reorders a pinned section", () => {
    const rows = buildLayoutRows(null);
    const idx = rows.findIndex((r) => r.id === "stats"); // pinned
    expect(moveSection(rows, idx, "down")).toEqual(rows);
  });

  it("applyReorder keeps pinned rows first, applies the dragged order, and preserves hidden rows", () => {
    const rows = buildLayoutRows(null);
    const reorderable = rows.filter(
      (r) => !["topics_carousel", "stats", "activity_chiron", "hero_speaker_overlay"].includes(r.id),
    ).filter((r) => r.id !== "saying"); // "saying" is hiddenFromLayout
    // Drag the last reorderable row to the front.
    const dragged = [reorderable[reorderable.length - 1], ...reorderable.slice(0, -1)];
    const next = applyReorder(rows, dragged);

    // Pinned rows still lead, in manifest order.
    expect(next.slice(0, 4).map((r) => r.id)).toEqual([
      "topics_carousel",
      "stats",
      "activity_chiron",
      "hero_speaker_overlay",
    ]);
    // The dragged row now leads the reorderable block.
    expect(next[4].id).toBe(dragged[0].id);
    // Hidden-from-layout row is preserved (not dropped).
    expect(next.some((r) => r.id === "saying")).toBe(true);
    // Orders are re-based 1..n with no gaps/dupes.
    expect(next.map((r) => r.order)).toEqual(next.map((_, i) => i + 1));
  });
});
