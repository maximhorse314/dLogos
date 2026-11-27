// constants/__tests__/seedSectionRegistry.episodeTaxonomy.test.ts
// The one MULTI-ROW update section: it emits one addressable UPDATE per episode rather
// than the single-row-per-section shape every other podcast section uses. These pin the
// two behaviours whose failure modes are silent — the UUID guard on the match key, and
// one-op-per-episode.
import { getSeedSection } from "../seedSectionRegistry";

const ctx = { podcast_id: "p1", x_handle: "", attribution_id: "admin-1" } as never;

const EP1 = "11111111-1111-4111-8111-111111111111";
const EP2 = "22222222-2222-4222-8222-222222222222";

describe("episode_taxonomy section", () => {
  it("is podcast-scoped and targets the episodes table via update", () => {
    const s = getSeedSection("episode_taxonomy")!;
    expect(s.scope).toBe("podcast");
    expect(s.table).toBe("episodes");
    expect(s.action).toBe("update");
  });

  it("buildWriteOps emits ONE update op per episode, each matched by its own id", () => {
    // The reason the episodes policy has to allow matching on `id`: matching by
    // podcast_id alone would apply one episode's answer to the whole show.
    const s = getSeedSection("episode_taxonomy")!;
    const ops = s.buildWriteOps(
      {
        inserts: [],
        updates: [
          { episode_id: EP1, title: "Ep 1", categories: ["ai"], tags: ["Alignment"] },
          { episode_id: EP2, title: "Ep 2", categories: ["economics"], tags: [] },
        ],
        deletes: [],
      },
      ctx,
    );
    expect(ops).toEqual([
      { table: "episodes", action: "update", values: { categories: ["ai"], tags: ["Alignment"] }, match: { id: EP1 } },
      { table: "episodes", action: "update", values: { categories: ["economics"], tags: [] }, match: { id: EP2 } },
    ]);
  });

  it("buildWriteOps never writes the review row's display-only title", () => {
    // The editor carries `title` so a human can tell rows apart; episodes.title belongs
    // to the RSS sync, and the write policy rejects it outright.
    const s = getSeedSection("episode_taxonomy")!;
    const ops = s.buildWriteOps(
      { inserts: [], updates: [{ episode_id: EP1, title: "Ep 1", categories: ["ai"], tags: [] }], deletes: [] },
      ctx,
    );
    expect(Object.keys((ops[0] as { values: Record<string, unknown> }).values)).toEqual(["categories", "tags"]);
  });

  it("buildWriteOps still writes a row an admin cleared to nothing", () => {
    // Emptying an episode's taxonomy is a real edit, not a no-op — unlike the
    // single-row podcast sections, this section must NOT skip an empty `values`.
    const s = getSeedSection("episode_taxonomy")!;
    const ops = s.buildWriteOps(
      { inserts: [], updates: [{ episode_id: EP1, categories: [], tags: [] }], deletes: [] },
      ctx,
    );
    expect(ops).toEqual([
      { table: "episodes", action: "update", values: { categories: [], tags: [] }, match: { id: EP1 } },
    ]);
  });

  it("DROPS a non-UUID episode id rather than writing it as a match", () => {
    const s = getSeedSection("episode_taxonomy")!;
    const ops = s.buildWriteOps(
      {
        inserts: [],
        updates: [
          { episode_id: "episode-3", categories: ["ai"], tags: [] },
          { episode_id: EP1, categories: ["ai"], tags: [] },
        ],
        deletes: [],
      },
      ctx,
    );
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ match: { id: EP1 } });
  });

  it("collapses a repeated episode id to its first mention", () => {
    const s = getSeedSection("episode_taxonomy")!;
    const ops = s.buildWriteOps(
      {
        inserts: [],
        updates: [
          { episode_id: EP1, categories: ["ai"], tags: [] },
          { episode_id: EP1, categories: ["economics"], tags: [] },
        ],
        deletes: [],
      },
      ctx,
    );
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ values: { categories: ["ai"] } });
  });

  it("caps each episode independently at the topic caps and drops invalid slugs", () => {
    const s = getSeedSection("episode_taxonomy")!;
    const ops = s.buildWriteOps(
      {
        inserts: [],
        updates: [
          {
            episode_id: EP1,
            categories: ["ai", "economics", "philosophy", "not-a-real-slug"],
            tags: ["One", "Two", "Three", "Four"],
          },
          { episode_id: EP2, categories: ["ai"], tags: [] },
        ],
        deletes: [],
      },
      ctx,
    ) as unknown as { values: { categories: string[]; tags: string[] }; match: { id: string } }[];
    // 2 categories / 3 tags per episode (TAXONOMY_CAPS.topic), and the fabricated slug
    // is dropped rather than counted.
    expect(ops[0].values.categories).toEqual(["ai", "economics"]);
    expect(ops[0].values.tags).toHaveLength(3);
    // The over-eager episode must not affect its neighbour — that is why per-item
    // taxonomy caps at the write step instead of failing in the schema.
    expect(ops[1]).toMatchObject({ values: { categories: ["ai"], tags: [] }, match: { id: EP2 } });
  });

  it("dedupes tags case-insensitively within one episode", () => {
    const s = getSeedSection("episode_taxonomy")!;
    const ops = s.buildWriteOps(
      { inserts: [], updates: [{ episode_id: EP1, categories: ["ai"], tags: ["AI Safety", "ai safety", "Alignment"] }], deletes: [] },
      ctx,
    ) as unknown as { values: { tags: string[] } }[];
    expect(ops[0].values.tags).toEqual(["AI Safety", "Alignment"]);
  });
});
