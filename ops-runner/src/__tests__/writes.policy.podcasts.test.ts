import { WRITE_TABLE_POLICY } from "../services/writes/policy";
import { validateOperations } from "../services/writes/validate";

describe("write policy — podcasts (single-row update via seeding)", () => {
  it("allows update + merge, matchable by id, no insert/delete", () => {
    const p = WRITE_TABLE_POLICY.podcasts;
    expect(p).toBeDefined();
    expect(p.actions).toEqual(["update", "merge"]);
    expect(p.matchableColumns).toContain("id");
    expect(p.updatableColumns).toEqual(
      expect.arrayContaining(["description", "categories", "tags", "social_links"]),
    );
    // Hosts are podcast_hosts rows now; podcasts.host is trigger-derived.
    expect(p.updatableColumns).not.toContain("host");
    expect(p.updatableColumns).not.toContain("host_x_handle");
  });

  it("validates a categories + tags update — the shape the taxonomy section writes", () => {
    // The policy derives updatableColumns from the shared PODCAST_UPDATABLE_COLUMNS, so
    // `tags` became writable the moment it was added there. Pinned because the failure
    // mode is silent from the app's side: the worker would reject the op and the
    // section would look like it simply produced nothing.
    const r = validateOperations([
      {
        table: "podcasts",
        action: "update",
        values: { categories: ["ai", "startups"], tags: ["AI Safety", "Chip Supply"] },
        match: { id: "00000000-0000-0000-0000-000000000001" },
      },
    ]);
    expect(r.ok).toBe(true);
  });

  it("validates a description update matched by id", () => {
    const r = validateOperations([
      { table: "podcasts", action: "update", values: { description: "A new blurb" }, match: { id: "00000000-0000-0000-0000-000000000001" } },
    ]);
    expect(r.ok).toBe(true);
  });

  it("validates a categories + social_links update", () => {
    const r = validateOperations([
      {
        table: "podcasts",
        action: "update",
        values: {
          categories: ["ai", "startups"],
          social_links: [{ name: "X", url: "https://x.com/jane" }],
        },
        match: { id: "00000000-0000-0000-0000-000000000001" },
      },
    ]);
    expect(r.ok).toBe(true);
  });

  it("rejects a write of the derived host / legacy host_x_handle columns", () => {
    for (const values of [{ host: "Jane Doe" }, { host_x_handle: "@jane" }]) {
      const r = validateOperations([
        { table: "podcasts", action: "update", values, match: { id: "00000000-0000-0000-0000-000000000001" } },
      ]);
      expect(r.ok).toBe(false);
    }
  });

  it("rejects insert/delete actions on podcasts", () => {
    const ins = validateOperations([{ table: "podcasts", action: "insert", rows: [{ id: "x" }] }]);
    expect(ins.ok).toBe(false);
    const del = validateOperations([{ table: "podcasts", action: "delete", match: { id: "x" } }]);
    expect(del.ok).toBe(false);
  });

  it("rejects updating a non-allowlisted column (e.g. name)", () => {
    const r = validateOperations([
      { table: "podcasts", action: "update", values: { name: "hijack" }, match: { id: "00000000-0000-0000-0000-000000000001" } },
    ]);
    expect(r.ok).toBe(false);
  });

  it("rejects a social link with a non-url", () => {
    const r = validateOperations([
      { table: "podcasts", action: "update", values: { social_links: [{ name: "X", url: "nope" }] }, match: { id: "00000000-0000-0000-0000-000000000001" } },
    ]);
    expect(r.ok).toBe(false);
  });

  // ── page_config shallow-merge (`merge` action) ────────────────────────────
  it("allows the merge action for podcasts (page_config shallow-merge)", () => {
    expect(WRITE_TABLE_POLICY.podcasts.actions).toContain("merge");
  });

  it("validates a page_config merge patch (distinct top-level keys)", () => {
    const r = validateOperations([
      {
        table: "podcasts",
        action: "merge",
        patch: { similar_pods: [{ slug: "lex", name: "Lex" }] },
        match: { id: "00000000-0000-0000-0000-000000000001" },
      },
    ]);
    expect(r.ok).toBe(true);
  });

  it("rejects the retired additional_hosts page_config key (hosts are podcast_hosts rows)", () => {
    const r = validateOperations([
      {
        table: "podcasts",
        action: "merge",
        patch: { additional_hosts: [{ name: "Co Host", handle: "@co" }] },
        match: { id: "00000000-0000-0000-0000-000000000001" },
      },
    ]);
    expect(r.ok).toBe(false);
  });

  it("validates a layout merge patch (sections + hero + hidden)", () => {
    const r = validateOperations([
      {
        table: "podcasts",
        action: "merge",
        patch: {
          sections: [{ id: "topics_questions", visible: true, order: 0 }],
          hero: { show_stat_votes: false },
          hidden: true,
        },
        match: { id: "00000000-0000-0000-0000-000000000001" },
      },
    ]);
    expect(r.ok).toBe(true);
  });

  it("rejects a merge patch with an unknown top-level key", () => {
    const r = validateOperations([
      { table: "podcasts", action: "merge", patch: { not_a_real_key: 1 }, match: { id: "00000000-0000-0000-0000-000000000001" } },
    ]);
    expect(r.ok).toBe(false);
  });

  it("rejects a merge with a bad match column", () => {
    const r = validateOperations([
      { table: "podcasts", action: "merge", patch: { hidden: true }, match: { slug: "x" } },
    ]);
    expect(r.ok).toBe(false);
  });
});

describe("write policy — podcast_hosts (the Hosts manage section)", () => {
  const POD = "00000000-0000-0000-0000-000000000001";
  const PROFILE = "00000000-0000-0000-0000-00000000000a";

  it("allows insert / reorder / delete of host links", () => {
    const r = validateOperations([
      { table: "podcast_hosts", action: "delete", match: { id: "00000000-0000-0000-0000-0000000000f1" } },
      { table: "podcast_hosts", action: "update", values: { position: 1 }, match: { id: "00000000-0000-0000-0000-0000000000f2" } },
      { table: "podcast_hosts", action: "insert", rows: [{ podcast_id: POD, profile_id: PROFILE, position: 0 }] },
    ]);
    expect(r.ok).toBe(true);
  });

  it("rejects an update that re-points a link to another podcast or profile", () => {
    for (const values of [{ podcast_id: POD }, { profile_id: PROFILE }]) {
      const r = validateOperations([
        { table: "podcast_hosts", action: "update", values, match: { id: "00000000-0000-0000-0000-0000000000f2" } },
      ]);
      expect(r.ok).toBe(false);
    }
  });

  it("rejects an insert missing the profile or carrying unknown columns", () => {
    expect(validateOperations([{ table: "podcast_hosts", action: "insert", rows: [{ podcast_id: POD, position: 0 }] }]).ok).toBe(false);
    expect(
      validateOperations([
        { table: "podcast_hosts", action: "insert", rows: [{ podcast_id: POD, profile_id: PROFILE, position: 0, name: "Jane" }] },
      ]).ok,
    ).toBe(false);
  });
});
