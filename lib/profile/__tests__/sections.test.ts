import {
  SPEAKER_SECTION_MANIFEST,
  buildSpeakerLayoutRows,
  speakerSectionLabel,
  resetSpeakerSectionOrder,
  resetSpeakerSectionVisibility,
  resetSpeakerSectionTitles,
} from "../sections";

describe("speaker section manifest", () => {
  it("covers the 11 real page regions (hero excluded — pinned, not reorderable)", () => {
    expect(SPEAKER_SECTION_MANIFEST.map((e) => e.id)).toEqual([
      "activity_chiron",
      "spin",
      "topics",
      "nominations",
      "swipe",
      "appearances",
      "media",
      "dive-deeper",
      "activity",
      "fans",
      "share",
    ]);
  });

  it("labels resolve from the manifest, falling back to the raw id for unknowns", () => {
    expect(speakerSectionLabel("media")).toBe("Media");
    expect(speakerSectionLabel("not_a_real_id")).toBe("not_a_real_id");
  });
});

describe("buildSpeakerLayoutRows", () => {
  it("falls back to manifest defaults when nothing is stored", () => {
    const rows = buildSpeakerLayoutRows(undefined);
    expect(rows).toHaveLength(11);
    expect(rows.every((r) => r.visible)).toBe(true);
    expect(rows.map((r) => r.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("preserves stored visibility/order/title overrides", () => {
    const rows = buildSpeakerLayoutRows([
      { id: "fans", visible: false, order: 0, title: "Supporters" },
      { id: "media", visible: true, order: 1 },
    ]);
    expect(rows.find((r) => r.id === "fans")).toMatchObject({ visible: false, title: "Supporters" });
    expect(rows.find((r) => r.id === "media")).toMatchObject({ visible: true });
  });

  it("drops unknown ids and re-packs order to 0..n after sorting", () => {
    const rows = buildSpeakerLayoutRows([
      { id: "not_a_real_id", visible: true, order: 0 },
      { id: "fans", visible: true, order: 99 },
    ]);
    expect(rows.find((r) => r.id === ("not_a_real_id" as never))).toBeUndefined();
    expect(rows).toHaveLength(11);
    expect(rows[rows.length - 1].id).toBe("fans");
    expect(rows.map((r) => r.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("a config saved before the share section existed INHERITS its default, visible", () => {
    // Every speaker page with a stored layout predates this section. The merge
    // appends a manifest entry the stored list has never heard of, at its own
    // default visibility — the section must not vanish on those pages.
    const stored = [
      { id: "topics", visible: true, order: 0 },
      { id: "nominations", visible: false, order: 1 },
      { id: "media", visible: true, order: 2 },
      { id: "dive-deeper", visible: true, order: 3 },
      { id: "activity", visible: true, order: 4 },
      { id: "fans", visible: true, order: 5 },
    ];
    const rows = buildSpeakerLayoutRows(stored);
    expect(rows.find((r) => r.id === "share")).toMatchObject({ visible: true });
    // The play modules, newer still, open the page (Kairon, then Spin) and the Swipe follows the board.
    expect(rows.slice(0, 2).map((r) => r.id)).toEqual(["activity_chiron", "spin"]);
    const ids = rows.map((r) => r.id);
    expect(ids.indexOf("swipe")).toBe(ids.indexOf("nominations") + 1);
    // and it keeps the admin's own choices on the sections they did store.
    expect(rows.find((r) => r.id === "nominations")?.visible).toBe(false);
  });
});

describe("reset helpers", () => {
  const edited = [
    { id: "fans" as const, visible: false, order: 0, title: "Supporters" },
    { id: "topics" as const, visible: true, order: 1 },
  ];

  it("resetSpeakerSectionOrder restores manifest order, keeps visibility + titles", () => {
    const rows = resetSpeakerSectionOrder(edited);
    expect(rows.map((r) => r.id).slice(0, 3)).toEqual(["activity_chiron", "spin", "topics"]);
    expect(rows.find((r) => r.id === "activity_chiron")?.order).toBe(0);
    expect(rows.find((r) => r.id === "fans")?.visible).toBe(false);
    expect(rows.find((r) => r.id === "fans")?.title).toBe("Supporters");
  });

  it("resetSpeakerSectionVisibility restores manifest defaults, keeps order", () => {
    const rows = resetSpeakerSectionVisibility(edited);
    expect(rows.find((r) => r.id === "fans")?.visible).toBe(true);
    expect(rows.find((r) => r.id === "fans")?.order).toBe(0);
  });

  it("resetSpeakerSectionTitles clears title/subtitle, keeps id/visible/order", () => {
    const rows = resetSpeakerSectionTitles(edited);
    expect(rows.find((r) => r.id === "fans")).toEqual({ id: "fans", visible: false, order: 0 });
  });
});
