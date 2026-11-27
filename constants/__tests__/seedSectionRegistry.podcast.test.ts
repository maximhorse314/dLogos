// constants/__tests__/seedSectionRegistry.podcast.test.ts
// Podcast single-row UPDATE sections: buildWriteOps targets the
// podcasts table, matched by id, with server-stamped/sanitised values.
import { getSeedSection } from "../seedSectionRegistry";

const ctx = { podcast_id: "p1", x_handle: "", attribution_id: "admin-1" } as never;

describe("podcast.description section", () => {
  it("is podcast-scoped and targets the podcasts table via update", () => {
    const s = getSeedSection("description")!;
    expect(s.scope).toBe("podcast");
    expect(s.table).toBe("podcasts");
    expect(s.action).toBe("update");
  });

  it("buildWriteOps (seed flow: insert with no id) → update on podcasts by id", () => {
    const s = getSeedSection("description")!;
    const ops = s.buildWriteOps({ inserts: [{ description: "New blurb" }], updates: [], deletes: [] }, ctx);
    expect(ops).toEqual([
      { table: "podcasts", action: "update", values: { description: "New blurb" }, match: { id: "p1" } },
    ]);
  });

  it("buildWriteOps (manage flow: edited update row) → update on podcasts by id", () => {
    const s = getSeedSection("description")!;
    const ops = s.buildWriteOps({ inserts: [], updates: [{ description: "Edited" }], deletes: [] }, ctx);
    expect(ops[0]).toMatchObject({ table: "podcasts", action: "update", match: { id: "p1" }, values: { description: "Edited" } });
  });

  it("buildWriteOps on an empty queue → []", () => {
    const s = getSeedSection("description")!;
    expect(s.buildWriteOps({ inserts: [], updates: [], deletes: [] }, ctx)).toEqual([]);
  });
});

describe("podcast.categories section", () => {
  it("buildWriteOps normalizes and dedupes tags alongside the categories", () => {
    const s = getSeedSection("categories")!;
    const ops = s.buildWriteOps(
      { inserts: [{ categories: ["ai", "ai"], tags: ["  AI   Safety ", "ai safety", "#Alignment"] }], updates: [], deletes: [] },
      ctx,
    );
    expect(ops).toEqual([
      { table: "podcasts", action: "update", values: { categories: ["ai"], tags: ["AI Safety", "Alignment"] }, match: { id: "p1" } },
    ]);
  });

  it("buildWriteOps stamps the filtered slug array as a single update", () => {
    const s = getSeedSection("categories")!;
    const ops = s.buildWriteOps({ inserts: [{ categories: ["ai", "bogus", "philosophy"] }], updates: [], deletes: [] }, ctx);
    expect(ops).toEqual([
      { table: "podcasts", action: "update", values: { categories: ["ai", "philosophy"] }, match: { id: "p1" } },
    ]);
  });
});

describe("podcast embedded media (clips_highlights / deep_dives)", () => {
  it("clips_highlights stamps podcast-level media inserts (x_handle null, show_on_podcast)", () => {
    const s = getSeedSection("clips_highlights")!;
    const ops = s.buildWriteOps(
      { inserts: [{ url: "https://youtube.com/watch?v=a", description: "clip" }], updates: [], deletes: [] },
      ctx,
    );
    const insert = ops.find((o) => o.action === "insert") as { table: string; rows: Record<string, unknown>[] };
    expect(insert.table).toBe("podcast_embedded_media");
    expect(insert.rows[0]).toMatchObject({
      podcast_id: "p1",
      x_handle: null,
      asset_url: "https://youtube.com/watch?v=a",
      asset_type: "media",
      show_on_podcast: true,
      show_on_nomination: false,
      creator_id: "admin-1",
    });
  });

  it("deep_dives uses asset_type=link and supports update/delete by id", () => {
    const s = getSeedSection("deep_dives")!;
    const ops = s.buildWriteOps(
      { inserts: [], updates: [{ id: "m1", url: "https://e.com/x", description: "d" }], deletes: ["d1"] },
      ctx,
    );
    const upd = ops.find((o) => o.action === "update") as { table: string; values: Record<string, unknown>; match: Record<string, unknown> };
    expect(upd.match).toEqual({ id: "m1" });
    expect(upd.values).toMatchObject({ asset_url: "https://e.com/x", description: "d" });
    const del = ops.find((o) => o.action === "delete") as { match: Record<string, unknown> };
    expect(del.match).toEqual({ id: "d1" });
    // asset_type is fixed on insert, never sent on update.
    expect(upd.values).not.toHaveProperty("asset_type");
  });
});

describe("podcast.similar_podcasts section (page_config merge)", () => {
  it("buildWriteOps emits one merge op with the full similar_pods array (reason→description)", () => {
    const s = getSeedSection("similar_podcasts")!;
    const ops = s.buildWriteOps(
      {
        inserts: [
          {
            similar_pods: [
              { slug: "show-a", name: "Show A", reason: "overlapping topics" },
              { slug: "", name: "blank", reason: "dropped (no slug)" },
            ],
          },
        ],
        updates: [],
        deletes: [],
      },
      ctx,
    );
    expect(ops).toEqual([
      {
        table: "podcasts",
        action: "merge",
        patch: { similar_pods: [{ slug: "show-a", name: "Show A", description: "overlapping topics" }] },
        match: { id: "p1" },
      },
    ]);
  });

  it("preserves image_url + host on each pod (no blanking on save)", () => {
    const s = getSeedSection("similar_podcasts")!;
    const ops = s.buildWriteOps(
      { inserts: [{ similar_pods: [{ slug: "lex", name: "Lex", reason: "overlap", image_url: "https://img/x.png", host: "Lex F" }] }], updates: [], deletes: [] },
      ctx,
    );
    const merge = ops[0] as unknown as { patch: { similar_pods: Record<string, unknown>[] } };
    expect(merge.patch.similar_pods[0]).toEqual({
      slug: "lex",
      name: "Lex",
      description: "overlap",
      image_url: "https://img/x.png",
      host: "Lex F",
    });
  });
});

describe("podcast.host_and_socials section (socials only)", () => {
  it("writes only social_links — a generation's hosts are ignored", () => {
    const s = getSeedSection("host_and_socials")!;
    const ops = s.buildWriteOps(
      {
        inserts: [
          {
            hosts: [{ name: "Jane", x_handle: "@Jane" }],
            social_links: [
              { name: "X", url: "https://x.com/jane" },
              { name: "Bad", url: "nope" },
            ],
          },
        ],
        updates: [],
        deletes: [],
      },
      ctx,
    );
    expect(ops).toEqual([
      { table: "podcasts", action: "update", values: { social_links: [{ name: "X", url: "https://x.com/jane" }] }, match: { id: "p1" } },
    ]);
  });

  it("no longer writes page_config (no bundled merge)", () => {
    expect(getSeedSection("host_and_socials")!.writesPageConfig).toBeFalsy();
  });

  it("preserves social link platform + custom_icon_url (no blanking on save)", () => {
    const s = getSeedSection("host_and_socials")!;
    const ops = s.buildWriteOps(
      {
        inserts: [
          {
            social_links: [{ name: "Coffee", url: "https://buymeacoffee.com/jane", platform: "custom", custom_icon_url: "https://img/icon.png" }],
          },
        ],
        updates: [],
        deletes: [],
      },
      ctx,
    );
    const upd = ops.find((o) => o.action === "update") as unknown as { values: { social_links: Record<string, unknown>[] } };
    expect(upd.values.social_links[0]).toEqual({
      name: "Coffee",
      url: "https://buymeacoffee.com/jane",
      platform: "custom",
      custom_icon_url: "https://img/icon.png",
    });
  });

  it("a draft without social_links writes nothing", () => {
    const s = getSeedSection("host_and_socials")!;
    expect(s.buildWriteOps({ inserts: [], updates: [{ hosts: [] }], deletes: [] }, ctx)).toEqual([]);
  });
});

describe("podcast.podcast_hosts section (podcast_hosts rows)", () => {
  it("is manage-only and targets podcast_hosts", () => {
    const s = getSeedSection("podcast_hosts")!;
    expect(s.promptKey).toBeUndefined();
    expect(s.table).toBe("podcast_hosts");
  });

  it("deletes first, then reorders, then inserts with the context's podcast id", () => {
    const s = getSeedSection("podcast_hosts")!;
    const ops = s.buildWriteOps(
      {
        inserts: [{ profile_id: "prof-new", position: 1, name: "New", podcast_id: "spoofed" }],
        updates: [{ id: "h1", profile_id: "prof-1", position: 0, name: "Kept" }],
        deletes: ["h2"],
      },
      ctx,
    );
    expect(ops).toEqual([
      { table: "podcast_hosts", action: "delete", match: { id: "h2" } },
      { table: "podcast_hosts", action: "update", values: { position: 0 }, match: { id: "h1" } },
      { table: "podcast_hosts", action: "insert", rows: [{ podcast_id: "p1", profile_id: "prof-new", position: 1 }] },
    ]);
  });

  it("skips an insert row with no profile", () => {
    const s = getSeedSection("podcast_hosts")!;
    expect(s.buildWriteOps({ inserts: [{ name: "No profile" }], updates: [], deletes: [] }, ctx)).toEqual([]);
  });
});
