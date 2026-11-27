import { getSeedSection } from "@/constants/seedSectionRegistry";

const PROFILE_ID = "00000000-0000-0000-0000-0000000000aa";
const ctx = { profile_id: PROFILE_ID, x_handle: "", attribution_id: "00000000-0000-0000-0000-0000000000bb" };

describe("speaker_page_layout.buildWriteOps — view_override merge patch", () => {
  const section = getSeedSection("speaker_page_layout")!;

  it("is registered", () => {
    expect(section).toBeDefined();
  });

  it("writes view_override alone when only it is present on the row", () => {
    const ops = section.buildWriteOps({ inserts: [], updates: [{ id: PROFILE_ID, view_override: "speaker" }], deletes: [] }, ctx);
    expect(ops).toEqual([
      { table: "profiles", action: "merge", patch: { view_override: "speaker" }, match: { id: PROFILE_ID } },
    ]);
  });

  it("writes view_override: null for the 'back to auto' save, not an absent key", () => {
    const ops = section.buildWriteOps({ inserts: [], updates: [{ id: PROFILE_ID, view_override: null }], deletes: [] }, ctx);
    expect(ops).toEqual([
      { table: "profiles", action: "merge", patch: { view_override: null }, match: { id: PROFILE_ID } },
    ]);
  });

  it("carries both sections and view_override in one patch when the row has both", () => {
    const ops = section.buildWriteOps(
      {
        inserts: [],
        updates: [{ id: PROFILE_ID, sections: [{ id: "topics", visible: true, order: 0 }], view_override: "fan" }],
        deletes: [],
      },
      ctx,
    );
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({
      table: "profiles",
      action: "merge",
      match: { id: PROFILE_ID },
      patch: { view_override: "fan", sections: [{ id: "topics", visible: true, order: 0 }] },
    });
  });

  it("omits view_override entirely when the row never declares the key (a sections-only save from before this feature)", () => {
    const ops = section.buildWriteOps(
      { inserts: [], updates: [{ id: PROFILE_ID, sections: [{ id: "topics", visible: true, order: 0 }] }], deletes: [] },
      ctx,
    );
    expect(ops[0].action).toBe("merge");
    expect((ops[0] as { patch: Record<string, unknown> }).patch).not.toHaveProperty("view_override");
  });

  it("returns no ops for an empty queue", () => {
    expect(section.buildWriteOps({ inserts: [], updates: [], deletes: [] }, ctx)).toEqual([]);
  });
});
