import { getAdapter } from "@/components/admin/sections/sectionAdapters";

describe("sectionAdapters", () => {
  it("why_this_matters wraps a single object both ways", () => {
    const a = getAdapter("why_this_matters");
    const result = { why_this_matters: "because", sources: [{ title: "t", url: "https://e.com" }] };
    const rows = a.resultToRows(result);
    expect(rows).toEqual([result]);
    expect(a.rowsToData(rows)).toEqual(result);
  });

  it("topics_questions unwraps items and drops empty-titled rows on save", () => {
    const a = getAdapter("topics_questions");
    const rows = a.resultToRows({ items: [{ type: "question", title: "Why?", description: "d" }] });
    expect(rows).toEqual([{ type: "question", title: "Why?", description: "d" }]);
    const data = a.rowsToData([
      { id: "x", type: "question", title: "Why?", description: "d" },
      { type: "statement", title: "  ", description: "" },
    ]);
    expect(data).toEqual({ items: [{ type: "question", title: "Why?", description: "d" }] });
  });

  it("embedded_media unwraps items and strips ids on save", () => {
    const a = getAdapter("embedded_media");
    const rows = a.resultToRows({ items: [{ url: "https://x.com/1", description: "n" }] });
    expect(rows).toEqual([{ url: "https://x.com/1", description: "n" }]);
    const data = a.rowsToData([{ id: "row-1", url: "https://x.com/1", description: "n" }]);
    expect(data).toEqual({ items: [{ url: "https://x.com/1", description: "n" }] });
  });

  it("updates round-trips with a defaulted title", () => {
    const a = getAdapter("updates");
    const rows = a.resultToRows({ updates: [{ title: "", content: "c" }] });
    expect(rows).toEqual([{ title: "", content: "c" }]);
    expect(a.rowsToData([{ content: "c" }])).toEqual({ updates: [{ title: "", content: "c" }] });
  });

  it("catalysts unwraps and drops rows missing name or comment on save", () => {
    const a = getAdapter("catalysts");
    const rows = a.resultToRows({ catalysts: [{ name: "Jo", comment: "x", descriptor: "", social_url: "", image_url: "" }] });
    expect(rows).toHaveLength(1);
    const data = a.rowsToData([
      { name: "Jo", comment: "x", descriptor: "D", social_url: "", image_url: "" },
      { name: "", comment: "y" },
    ]) as { catalysts: unknown[] };
    // x_handle + catalyst_profile_id carry ops-runner's resolution through the review.
    expect(data.catalysts).toEqual([
      { name: "Jo", comment: "x", descriptor: "D", social_url: "", image_url: "", x_handle: "", catalyst_profile_id: null },
    ]);
  });

  it("description (single-item) wraps a single object both ways", () => {
    const a = getAdapter("description");
    const result = { description: "A great show" };
    const rows = a.resultToRows(result);
    expect(rows).toEqual([result]);
    expect(a.rowsToData([{ description: "Edited" }])).toEqual({ description: "Edited" });
  });

  it("categories (single-item) carries BOTH the slug array and the tags on items[0]", () => {
    // One prompt produces categories + tags and one UPDATE writes both, so the adapter
    // always emits both keys — [] for whichever the model left out, never omitted.
    const a = getAdapter("categories");
    const rows = a.resultToRows({ categories: ["ai", "startups"], tags: ["AI Safety"] });
    expect(rows).toEqual([{ categories: ["ai", "startups"], tags: ["AI Safety"] }]);
    expect(a.resultToRows({ categories: ["ai"] })).toEqual([{ categories: ["ai"], tags: [] }]);
    expect(a.rowsToData([{ categories: ["ai"], tags: ["AI Safety"] }])).toEqual({
      categories: ["ai"],
      tags: ["AI Safety"],
    });
  });

  it("speaker_categories and nomination_tags share the categories adapter shape", () => {
    // Same object by design — three surfaces, one adapter, so they cannot drift.
    for (const id of ["speaker_categories", "nomination_tags"]) {
      expect(getAdapter(id).resultToRows({ tags: ["Prison Reform"] })).toEqual([
        { categories: [], tags: ["Prison Reform"] },
      ]);
    }
  });

  it("host_and_socials (single-item) round-trips socials and drops generated hosts", () => {
    const a = getAdapter("host_and_socials");
    const social_links = [{ name: "X", url: "https://x.com/jane" }];
    const rows = a.resultToRows({ hosts: [{ name: "Jane", x_handle: "@jane" }], social_links });
    // Generated sub-rows are stamped AI-seeded (_tempId) so the shared RowListEditor
    // renders them in the gold "AI drafted" group, not the purple "New (unsaved)" one.
    const item = rows[0] as { hosts?: unknown; social_links: Array<{ _tempId?: unknown }> };
    expect(item.hosts).toBeUndefined();
    expect(item.social_links.every((s) => typeof s._tempId === "string")).toBe(true);
    // rowsToData strips the review markers, so the saved payload round-trips clean.
    expect(a.rowsToData(rows)).toEqual({ social_links });
  });

  it("throws on an unknown section id", () => {
    expect(() => getAdapter("nope")).toThrow();
  });
});
