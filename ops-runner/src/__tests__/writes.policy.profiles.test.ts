import { WRITE_TABLE_POLICY } from "../services/writes/policy";
import { validateOperations } from "../services/writes/validate";

const PROFILE_ID = "00000000-0000-0000-0000-000000000001";

describe("write policy — profiles (speaker bio/socials, single-row update)", () => {
  it("allows update + merge, matchable by id, bio + social_links updatable", () => {
    const p = WRITE_TABLE_POLICY.profiles;
    expect(p).toBeDefined();
    expect(p.actions).toEqual(["update", "merge"]);
    expect(p.matchableColumns).toContain("id");
    expect(p.updatableColumns).toEqual(expect.arrayContaining(["bio", "categories", "tags", "social_links"]));
  });

  it("validates a categories + tags update — the shape the speaker taxonomy section writes", () => {
    // Pinned for the same reason as the podcasts equivalent: the policy derives its
    // columns from the shared PROFILE_UPDATABLE_COLUMNS, and a rejected op is silent
    // from the app's side — the section would look like it produced nothing.
    const r = validateOperations([
      {
        table: "profiles",
        action: "update",
        values: { categories: ["ai", "philosophy"], tags: ["Alignment Research"] },
        match: { id: PROFILE_ID },
      },
    ]);
    expect(r.ok).toBe(true);
  });

  it("validates a bio update matched by id", () => {
    const r = validateOperations([
      { table: "profiles", action: "update", values: { bio: "A rewritten bio." }, match: { id: PROFILE_ID } },
    ]);
    expect(r.ok).toBe(true);
  });

  it("validates a social_links update", () => {
    const r = validateOperations([
      {
        table: "profiles",
        action: "update",
        values: { social_links: [{ name: "X", url: "https://x.com/jane" }] },
        match: { id: PROFILE_ID },
      },
    ]);
    expect(r.ok).toBe(true);
  });

  it("rejects insert/delete actions on profiles", () => {
    const ins = validateOperations([{ table: "profiles", action: "insert", rows: [{ id: PROFILE_ID }] }]);
    expect(ins.ok).toBe(false);
    const del = validateOperations([{ table: "profiles", action: "delete", match: { id: PROFILE_ID } }]);
    expect(del.ok).toBe(false);
  });

  it("rejects updating a non-allowlisted column (e.g. slug)", () => {
    const r = validateOperations([
      { table: "profiles", action: "update", values: { slug: "hijack" }, match: { id: PROFILE_ID } },
    ]);
    expect(r.ok).toBe(false);
  });

  it("rejects a social link with a non-url", () => {
    const r = validateOperations([
      { table: "profiles", action: "update", values: { social_links: [{ name: "X", url: "nope" }] }, match: { id: PROFILE_ID } },
    ]);
    expect(r.ok).toBe(false);
  });

  // ── page_config shallow-merge (`merge` action) — speaker page_layout section ──
  it("validates a page_config layout merge patch (sections)", () => {
    const r = validateOperations([
      {
        table: "profiles",
        action: "merge",
        patch: { sections: [{ id: "topics", visible: true, order: 0 }] },
        match: { id: PROFILE_ID },
      },
    ]);
    expect(r.ok).toBe(true);
  });

  it("rejects a merge patch with an unknown top-level key", () => {
    const r = validateOperations([
      { table: "profiles", action: "merge", patch: { not_a_real_key: 1 }, match: { id: PROFILE_ID } },
    ]);
    expect(r.ok).toBe(false);
  });

  it("rejects a merge with a bad match column", () => {
    const r = validateOperations([
      { table: "profiles", action: "merge", patch: { sections: [] }, match: { slug: "x" } },
    ]);
    expect(r.ok).toBe(false);
  });

  // ── page_config view_override — the speaker/fan display override (Manage page
  // and Admin Hub both write it via this same merge) ──
  it("validates a view_override merge patch on its own", () => {
    const r = validateOperations([
      { table: "profiles", action: "merge", patch: { view_override: "speaker" }, match: { id: PROFILE_ID } },
    ]);
    expect(r.ok).toBe(true);
  });

  it("validates view_override: null — the 'back to auto' write", () => {
    const r = validateOperations([
      { table: "profiles", action: "merge", patch: { view_override: null }, match: { id: PROFILE_ID } },
    ]);
    expect(r.ok).toBe(true);
  });

  it("validates view_override alongside sections in one patch", () => {
    const r = validateOperations([
      {
        table: "profiles",
        action: "merge",
        patch: { sections: [{ id: "topics", visible: true, order: 0 }], view_override: "fan" },
        match: { id: PROFILE_ID },
      },
    ]);
    expect(r.ok).toBe(true);
  });

  it("rejects a view_override value outside speaker/fan/null", () => {
    const r = validateOperations([
      { table: "profiles", action: "merge", patch: { view_override: "kol" }, match: { id: PROFILE_ID } },
    ]);
    expect(r.ok).toBe(false);
  });
});

describe("write policy — speaker 'What People Are Saying' (podcast_embedded_media, no podcast_id)", () => {
  it("validates a speaker media insert with podcast_id NULL + show_on_speaker true", () => {
    const r = validateOperations([
      {
        table: "podcast_embedded_media",
        action: "insert",
        rows: [
          {
            podcast_id: null,
            x_handle: "@jane",
            asset_url: "https://x.com/jane/status/1",
            description: "A post about the speaker.",
            order: 0,
            status: "approved",
            asset_type: "media",
            show_on_podcast: false,
            show_on_speaker: true,
            show_on_nomination: false,
            creator_id: "00000000-0000-0000-0000-0000000000aa",
            approver_id: "00000000-0000-0000-0000-0000000000aa",
            approved_at: "2026-07-20T00:00:00.000Z",
          },
        ],
      },
    ]);
    expect(r.ok).toBe(true);
  });
});
