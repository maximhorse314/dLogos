import { WRITE_TABLE_POLICY } from "../services/writes/policy";
import { validateOperations } from "../services/writes/validate";

const EP = "11111111-1111-4111-8111-111111111111";
const POD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ROW = "33333333-3333-4333-8333-333333333333";

describe("write policy — episodes (featured flag + admin summary)", () => {
  it("clears the show's featured flag by podcast_id, then sets it on the pick, in one batch", () => {
    const r = validateOperations([
      { table: "episodes", action: "update", values: { is_featured_on_pod: false }, match: { podcast_id: POD } },
      { table: "episodes", action: "update", values: { is_featured_on_pod: true }, match: { id: EP, podcast_id: POD } },
    ]);
    expect(r.ok).toBe(true);
  });

  it("accepts an edited or cleared ai_summary", () => {
    expect(validateOperations([{ table: "episodes", action: "update", values: { ai_summary: "New summary." }, match: { id: EP } }]).ok).toBe(true);
    expect(validateOperations([{ table: "episodes", action: "update", values: { ai_summary: null }, match: { id: EP } }]).ok).toBe(true);
  });

  it("rejects a non-boolean featured flag", () => {
    const r = validateOperations([{ table: "episodes", action: "update", values: { is_featured_on_pod: "yes" }, match: { id: EP } }]);
    expect(r.ok).toBe(false);
  });
});

describe("write policy — episode breakdown rows (admin add / edit / delete)", () => {
  it.each(["episode_takeaways", "episode_chapters", "episode_claims"])("%s allows insert, update, delete matched by id", (table) => {
    const p = WRITE_TABLE_POLICY[table];
    expect(p).toBeDefined();
    expect([...p.actions].sort()).toEqual(["delete", "insert", "update"]);
    expect(p.matchableColumns).toEqual(["id", "episode_id"]);
    expect(validateOperations([{ table, action: "delete", match: { id: ROW } }]).ok).toBe(true);
    expect(validateOperations([{ table, action: "upsert", rows: [{ episode_id: EP }] }]).ok).toBe(false);
  });

  it("validates a takeaway insert and update", () => {
    const r = validateOperations([
      { table: "episode_takeaways", action: "insert", rows: [{ episode_id: EP, text: "A point.", tags: ["AI"], position: 0, start_ms: 295000 }] },
      { table: "episode_takeaways", action: "update", values: { text: "Edited.", position: 1 }, match: { id: ROW } },
    ]);
    expect(r.ok).toBe(true);
  });

  it("rejects an empty takeaway and moving a row to another episode", () => {
    expect(validateOperations([{ table: "episode_takeaways", action: "insert", rows: [{ episode_id: EP, text: "  ", position: 0 }] }]).ok).toBe(false);
    expect(validateOperations([{ table: "episode_takeaways", action: "update", values: { episode_id: EP }, match: { id: ROW } }]).ok).toBe(false);
  });

  it("requires a chapter's start time", () => {
    expect(validateOperations([{ table: "episode_chapters", action: "insert", rows: [{ episode_id: EP, title: "Intro", start_ms: 0, position: 0 }] }]).ok).toBe(true);
    expect(validateOperations([{ table: "episode_chapters", action: "insert", rows: [{ episode_id: EP, title: "Intro", position: 0 }] }]).ok).toBe(false);
  });

  it("validates a claim's verdict and source url, and requires the model stamp", () => {
    const claim = {
      episode_id: EP,
      claim: "Radar scans show structures under the pyramids.",
      verdict: "disputed",
      explanation: "The scans are unpublished.",
      source_name: null,
      source_url: null,
      start_ms: null,
      position: 0,
      model: "admin",
    };
    expect(validateOperations([{ table: "episode_claims", action: "insert", rows: [claim] }]).ok).toBe(true);
    expect(validateOperations([{ table: "episode_claims", action: "insert", rows: [{ ...claim, verdict: "false" }] }]).ok).toBe(false);
    expect(validateOperations([{ table: "episode_claims", action: "insert", rows: [{ ...claim, source_url: "not a url" }] }]).ok).toBe(false);
    const { model: _model, ...unstamped } = claim;
    expect(validateOperations([{ table: "episode_claims", action: "insert", rows: [unstamped] }]).ok).toBe(false);
  });
});
