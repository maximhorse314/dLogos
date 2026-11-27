import { WRITE_TABLE_POLICY } from "../services/writes/policy";
import { validateOperations } from "../services/writes/validate";
import { CAMPAIGN_SEED_SECTIONS } from "../campaigns/seeding/sections";

const EP1 = "11111111-1111-4111-8111-111111111111";
const EP2 = "22222222-2222-4222-8222-222222222222";

describe("write policy — episodes (per-episode taxonomy update)", () => {
  it("allows update only, matchable by id / podcast_id / guid", () => {
    const p = WRITE_TABLE_POLICY.episodes;
    expect(p).toBeDefined();
    // No insert/delete: episodes are created by the RSS sync, never by seeding.
    expect(p.actions).toEqual(["update"]);
    expect(p.matchableColumns).toEqual(expect.arrayContaining(["id", "podcast_id", "guid"]));
    expect(p.updatableColumns).toEqual(expect.arrayContaining(["categories", "tags"]));
  });

  it("validates MANY update ops in one batch — one per episode", () => {
    // The whole point of this table's entry. The failure mode is silent from the app's
    // side: without the policy the worker rejects every op and the section looks like it
    // produced nothing.
    const r = validateOperations([
      { table: "episodes", action: "update", values: { categories: ["ai"], tags: ["Alignment"] }, match: { id: EP1 } },
      { table: "episodes", action: "update", values: { categories: ["economics"], tags: [] }, match: { id: EP2 } },
    ]);
    expect(r.ok).toBe(true);
    expect(r.ok && r.operations).toHaveLength(2);
  });

  it("accepts clearing an episode's taxonomy — emptying it is a real edit", () => {
    const r = validateOperations([
      { table: "episodes", action: "update", values: { categories: [], tags: [] }, match: { id: EP1 } },
    ]);
    expect(r.ok).toBe(true);
  });

  it("rejects writing a column seeding does not own", () => {
    // episodes.title belongs to the RSS sync. The review row carries a title for display
    // only, so a formatter leaking it must be rejected rather than silently overwrite it.
    const r = validateOperations([
      { table: "episodes", action: "update", values: { title: "Rewritten by AI" }, match: { id: EP1 } },
    ]);
    expect(r.ok).toBe(false);
  });

  it("rejects insert and delete", () => {
    expect(validateOperations([{ table: "episodes", action: "insert", rows: [{ id: EP1 }] }]).ok).toBe(false);
    expect(validateOperations([{ table: "episodes", action: "delete", match: { id: EP1 } }]).ok).toBe(false);
  });
});

describe("episode_taxonomy formatRows (campaign path)", () => {
  const section = CAMPAIGN_SEED_SECTIONS.episode_taxonomy;
  const ctx = { podcast_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", attribution_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" };

  it("emits one row per episode, keyed by id, and its output validates against the policy", () => {
    const rows = section.formatRows(
      {
        episodes: [
          { episode_id: EP1, categories: ["ai"], tags: ["Alignment"] },
          { episode_id: EP2, categories: ["economics"], tags: ["Monetary Policy"] },
        ],
      },
      ctx,
    );
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.id)).toEqual([EP1, EP2]);
    // End-to-end: the rows a generation produces must survive the policy that guards the
    // write, mirroring how runCampaignSeeding maps each row to its own update op.
    const r = validateOperations(
      rows.map((row) => {
        const { id, ...values } = row;
        return { table: "episodes", action: "update" as const, values, match: { id } };
      }),
    );
    expect(r.ok).toBe(true);
  });

  it("DROPS an episode_id that is not a UUID instead of writing it", () => {
    // `id` is a match column, so an invented id must never reach the DB. Dropping it
    // loses one episode; trusting it could target a real row of another show.
    const rows = section.formatRows(
      {
        episodes: [
          { episode_id: "episode-3", categories: ["ai"], tags: [] },
          { episode_id: EP1, categories: ["ai"], tags: [] },
        ],
      },
      ctx,
    );
    expect(rows.map((r) => r.id)).toEqual([EP1]);
  });

  it("collapses a repeated episode_id to its first mention", () => {
    const rows = section.formatRows(
      {
        episodes: [
          { episode_id: EP1, categories: ["ai"], tags: [] },
          { episode_id: EP1, categories: ["economics"], tags: [] },
        ],
      },
      ctx,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].categories).toEqual(["ai"]);
  });

  it("caps and filters each episode independently at the topic caps (2 categories / 3 tags)", () => {
    // Per-item taxonomy is capped at the WRITE step, not in the schema — one over-eager
    // episode must not fail the batch. `not-a-real-slug` is dropped, not kept.
    const rows = section.formatRows(
      {
        episodes: [
          {
            episode_id: EP1,
            categories: ["ai", "economics", "philosophy", "not-a-real-slug"],
            tags: ["One", "Two", "Three", "Four"],
          },
        ],
      },
      ctx,
    );
    expect(rows[0].categories).toEqual(["ai", "economics"]);
    expect(rows[0].tags).toHaveLength(3);
  });

  it("never writes a nominee handle column", () => {
    const rows = section.formatRows({ episodes: [{ episode_id: EP1, categories: ["ai"], tags: [] }] }, ctx);
    expect(Object.keys(rows[0])).toEqual(expect.arrayContaining(["id", "categories", "tags"]));
    expect(Object.keys(rows[0])).not.toContain("x_handle");
  });
});
