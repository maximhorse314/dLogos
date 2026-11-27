import { getSeedSection } from "@/constants/seedSectionRegistry";

/**
 * page_layout's pledge write under the global default (`pledge_enabled_by_default`).
 *
 * The Manage page's Page Layout card loads a show with NO pledging switch of its own as
 * `pledge_enabled: false`. It used to write that `false` back on every save, so with the
 * default on, saving the layout for any reason (a section reorder) switched the show's
 * pledging OFF without anyone touching the pledge toggle. An unset switch now stays
 * unset unless the admin actually changes it.
 */
const PODCAST_ID = "00000000-0000-0000-0000-0000000000aa";
const ctx = { podcast_id: PODCAST_ID, x_handle: "", attribution_id: "00000000-0000-0000-0000-0000000000bb" };
const section = getSeedSection("page_layout")!;
const patchOf = (row: Record<string, unknown>) =>
  (section.buildWriteOps({ inserts: [], updates: [{ id: PODCAST_ID, ...row }], deletes: [] }, ctx)[0] as { patch: Record<string, unknown> } | undefined)?.patch ?? {};

describe("page_layout pledge_enabled write", () => {
  it("does not write an unset switch the admin left alone", () => {
    const patch = patchOf({ hidden: false, pledge_enabled: false, pledge_enabled_set: false, pledge_enabled_loaded: false });
    expect(patch).not.toHaveProperty("pledge_enabled");
    expect(patch).toHaveProperty("hidden", false);
  });

  it("writes an unset switch the admin turned on", () => {
    expect(patchOf({ pledge_enabled: true, pledge_enabled_set: false, pledge_enabled_loaded: false })).toEqual({ pledge_enabled: true });
  });

  it("keeps writing a switch the show already set", () => {
    expect(patchOf({ pledge_enabled: false, pledge_enabled_set: true, pledge_enabled_loaded: false })).toEqual({ pledge_enabled: false });
  });

  it("writes a row with no load record as before (the Admin Hub's own switch)", () => {
    expect(patchOf({ pledge_enabled: false })).toEqual({ pledge_enabled: false });
  });
});
