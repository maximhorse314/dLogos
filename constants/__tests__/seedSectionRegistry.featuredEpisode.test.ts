// The podcast page's featured episode: the cap on the featured set is enforced HERE (the
// API layer), and a breakdown save replaces the episode's rows wholesale. These pin both.
import { getSeedSection } from "../seedSectionRegistry";
import { MAX_FEATURED_EPISODES_PER_PODCAST } from "../featuredEpisodes";
import { AppError } from "@/lib/errors";

const POD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EP1 = "11111111-1111-4111-8111-111111111111";
const EP2 = "22222222-2222-4222-8222-222222222222";
const ctx = { podcast_id: POD, x_handle: "", attribution_id: "admin-1" } as never;
const queue = (row: unknown) => ({ inserts: [], updates: [row as Record<string, unknown>], deletes: [] });

describe("featured_episode section", () => {
  const s = getSeedSection("featured_episode")!;

  it("is podcast-scoped with no prompt (the episode worker generates, not ops-runner)", () => {
    expect(s.scope).toBe("podcast");
    expect(s.promptKey).toBeUndefined();
  });

  it("clears the show's flag, then sets it on the pick — scoped to this podcast", () => {
    const ops = s.buildWriteOps(queue({ episodes: [{ id: EP1, title: "#2521" }] }), ctx);
    expect(ops).toEqual([
      { table: "episodes", action: "update", values: { is_featured_on_pod: false }, match: { podcast_id: POD } },
      { table: "episodes", action: "update", values: { is_featured_on_pod: true }, match: { id: EP1, podcast_id: POD } },
    ]);
  });

  it("an empty set un-features everything", () => {
    const ops = s.buildWriteOps(queue({ episodes: [] }), ctx);
    expect(ops).toEqual([{ table: "episodes", action: "update", values: { is_featured_on_pod: false }, match: { podcast_id: POD } }]);
  });

  it(`refuses more than ${MAX_FEATURED_EPISODES_PER_PODCAST} featured episode(s)`, () => {
    const over = Array.from({ length: MAX_FEATURED_EPISODES_PER_PODCAST + 1 }, (_, i) => ({
      id: `${i}1111111-1111-4111-8111-111111111111`,
      title: `Episode ${i}`,
    }));
    expect(() => s.buildWriteOps(queue({ episodes: over }), ctx)).toThrow(AppError);
    try {
      s.buildWriteOps(queue({ episodes: over }), ctx);
    } catch (e) {
      expect((e as AppError).code).toBe("featured_episode_limit_exceeded");
    }
  });

  it("counts a repeated pick once", () => {
    const ops = s.buildWriteOps(queue({ episodes: [{ id: EP1, title: "a" }, { id: EP1, title: "a" }] }), ctx);
    expect(ops.filter((o) => o.action === "update" && (o.values as { is_featured_on_pod?: boolean }).is_featured_on_pod)).toHaveLength(1);
  });

  it("refuses an id that isn't an episode uuid", () => {
    expect(() => s.buildWriteOps(queue({ episodes: [{ id: "ep-1", title: "x" }] }), ctx)).toThrow(AppError);
  });

  it("an untouched section writes nothing", () => {
    expect(s.buildWriteOps({ inserts: [], updates: [], deletes: [] }, ctx)).toEqual([]);
  });
});

describe("featured_episode section — the picks' breakdowns", () => {
  const s = getSeedSection("featured_episode")!;
  const FLAG_OPS = 2; // clear the show's flag, set it on the pick
  const row = {
    id: EP2,
    title: "#2521 - Aravind Srinivas",
    ai_summary: "  An episode about AI.  ",
    takeaways: [
      { text: "Local AI hardware decentralizes power.", tags: ["Artificial Intelligence"], start_ms: 6363000 },
      { text: "Trust erodes online.", tags: [], start_ms: null },
    ],
    chapters: [{ title: "Intro", start_ms: 0 }],
    claims: [
      {
        claim: "Radar found structures under the pyramids.",
        verdict: "disputed",
        explanation: "Unpublished.",
        source_name: " ",
        source_url: null,
        start_ms: 1909000,
        model: "admin",
      },
    ],
  };

  // Features EP2 with the breakdown as the editor left it (edited), returning the breakdown's ops.
  const saveBreakdown = (b: unknown) =>
    s.buildWriteOps(queue({ episodes: [{ id: EP2, title: row.title }], breakdowns: [{ ...(b as object), edited: true }] }), ctx).slice(FLAG_OPS);

  it("writes nothing for a breakdown the admin didn't edit — a pick-only save never overwrites the worker's", () => {
    const ops = s.buildWriteOps(queue({ episodes: [{ id: EP2, title: row.title }], breakdowns: [row] }), ctx);
    expect(ops).toHaveLength(FLAG_OPS);
  });

  it("skips an edited breakdown of an episode no longer featured", () => {
    const ops = s.buildWriteOps(queue({ episodes: [{ id: EP1, title: "a" }], breakdowns: [{ ...row, edited: true }] }), ctx);
    expect(ops).toHaveLength(FLAG_OPS);
  });

  it("an untouched but invalid breakdown doesn't block a pick change", () => {
    const ops = s.buildWriteOps(queue({ episodes: [{ id: EP2, title: row.title }], breakdowns: [{ ...row, chapters: [{ title: "", start_ms: 0 }] }] }), ctx);
    expect(ops).toHaveLength(FLAG_OPS);
  });

  it("replaces the episode's summary, takeaways, chapters and claims, in order", () => {
    const ops = saveBreakdown(row);
    expect(ops.map((o) => `${o.table}:${o.action}`)).toEqual([
      "episodes:update",
      "episode_takeaways:delete",
      "episode_takeaways:insert",
      "episode_chapters:delete",
      "episode_chapters:insert",
      "episode_claims:delete",
      "episode_claims:insert",
    ]);
    expect(ops[0]).toEqual({ table: "episodes", action: "update", values: { ai_summary: "An episode about AI." }, match: { id: EP2, podcast_id: POD } });
    expect(ops[1]).toEqual({ table: "episode_takeaways", action: "delete", match: { episode_id: EP2 } });
    const takeaways = (ops[2] as { rows: Record<string, unknown>[] }).rows;
    expect(takeaways.map((t) => t.position)).toEqual([0, 1]);
    expect(takeaways[0]).toEqual({ episode_id: EP2, text: "Local AI hardware decentralizes power.", tags: ["Artificial Intelligence"], start_ms: 6363000, position: 0 });
    const claim = (ops[6] as { rows: Record<string, unknown>[] }).rows[0];
    expect(claim.source_name).toBeNull();
    expect(claim.model).toBe("admin");
  });

  it("clears a list the admin emptied (delete, no insert) and nulls a blank summary", () => {
    const ops = saveBreakdown({ ...row, ai_summary: " ", takeaways: [], chapters: [], claims: [] });
    expect(ops.map((o) => `${o.table}:${o.action}`)).toEqual([
      "episodes:update",
      "episode_takeaways:delete",
      "episode_chapters:delete",
      "episode_claims:delete",
    ]);
    expect((ops[0] as { values: Record<string, unknown> }).values.ai_summary).toBeNull();
  });

  it("refuses an incomplete row instead of wiping the episode's breakdown", () => {
    expect(() => saveBreakdown({ ...row, chapters: [{ title: "", start_ms: 0 }] })).toThrow(AppError);
    // A new chapter whose time was never set (the editor's -1) is incomplete too.
    expect(() => saveBreakdown({ ...row, chapters: [{ title: "Outro", start_ms: -1 }] })).toThrow(AppError);
    try {
      saveBreakdown({ ...row, chapters: [{ title: "", start_ms: 0 }] });
    } catch (e) {
      expect((e as AppError).code).toBe("featured_breakdown_invalid");
    }
  });

  it("drops rows the admin removed (still in the editor, marked _deleted) and ignores the editor's local ids", () => {
    const ops = saveBreakdown({
      ...row,
      takeaways: [
        { id: "t0", text: "Kept.", tags: [], start_ms: null },
        { id: "t1", text: "", tags: [], start_ms: null, _deleted: true },
      ],
    });
    const takeaways = (ops[2] as { rows: Record<string, unknown>[] }).rows;
    expect(takeaways).toEqual([{ episode_id: EP2, text: "Kept.", tags: [], start_ms: null, position: 0 }]);
  });

  it("writes chapters in time order, wherever the admin added them", () => {
    const ops = saveBreakdown({ ...row, chapters: [{ title: "Pyramids", start_ms: 1_909_000 }, { title: "Intro", start_ms: 0 }] });
    const chapters = (ops[4] as { rows: Record<string, unknown>[] }).rows;
    expect(chapters.map((c) => [c.title, c.position])).toEqual([["Intro", 0], ["Pyramids", 1]]);
  });
});
