import { TAXONOMY_CAPS } from "../../../constants/taxonomy";
import { makeTaxonomySchema, TAXONOMY_SCHEMAS, taxonomySchemaFor } from "../taxonomy";
import { TopicItemSchema, TopicsQuestionsSchema } from "../topicsQuestions";

describe("makeTaxonomySchema", () => {
  const schema = makeTaxonomySchema({ maxCategories: 5, maxTags: 3 });

  it("accepts a valid pair", () => {
    const parsed = schema.parse({ categories: ["crime", "law"], tags: ["Murder Investigations"] });
    expect(parsed).toEqual({ categories: ["crime", "law"], tags: ["Murder Investigations"] });
  });

  it("defaults tags to an empty list, since returning none is legitimate restraint", () => {
    expect(schema.parse({ categories: ["crime"] })).toEqual({ categories: ["crime"], tags: [] });
  });

  it("requires at least one category", () => {
    // An empty array must NOT pass: it would persist as "seeded but empty", which
    // checkMissingSections reads as never-seeded, so it would silently re-seed forever.
    expect(schema.safeParse({ categories: [], tags: [] }).success).toBe(false);
    expect(schema.safeParse({ tags: [] }).success).toBe(false);
  });

  it("rejects more categories than the cap", () => {
    const six = ["a", "b", "c", "d", "e", "f"];
    expect(schema.safeParse({ categories: six, tags: [] }).success).toBe(false);
    expect(schema.safeParse({ categories: six.slice(0, 5), tags: [] }).success).toBe(true);
  });

  it("does NOT cap tags — the write step does, AFTER dedupe", () => {
    // Asymmetry with categories, and the reason for it: a schema max counts RAW
    // entries, but four tags that dedupe to three are fine. Capping here would fail
    // the whole section (losing its categories too) over ordinary model repetition.
    // filterToValidTags is the authority; see constants/taxonomy.ts.
    expect(schema.safeParse({ categories: ["crime"], tags: ["a", "b", "c", "d", "e"] }).success).toBe(true);
  });

  it("rejects empty strings inside either list", () => {
    expect(schema.safeParse({ categories: [""], tags: [] }).success).toBe(false);
    expect(schema.safeParse({ categories: ["crime"], tags: [""] }).success).toBe(false);
  });

  describe("maxCategories: 0 (a tags-only surface)", () => {
    const tagsOnly = makeTaxonomySchema({ maxCategories: 0, maxTags: 3 });

    it("accepts tags with categories absent", () => {
      expect(tagsOnly.parse({ tags: ["Prison Reform"] })).toEqual({
        categories: [],
        tags: ["Prison Reform"],
      });
    });

    it("REJECTS any category, so a derived-category surface cannot acquire stored ones", () => {
      expect(tagsOnly.safeParse({ categories: ["crime"], tags: [] }).success).toBe(false);
    });

    it("tolerates an explicitly empty category list", () => {
      expect(tagsOnly.safeParse({ categories: [], tags: [] }).success).toBe(true);
    });
  });
});

describe("TAXONOMY_SCHEMAS", () => {
  it("covers every surface in TAXONOMY_CAPS", () => {
    // Build-enforces the pairing: adding a surface to the caps registry without a
    // schema would otherwise fail only at the call site that happens to index it.
    expect(Object.keys(TAXONOMY_SCHEMAS).sort()).toEqual(Object.keys(TAXONOMY_CAPS).sort());
  });

  it("enforces each surface's own caps", () => {
    // podcast allows 5, topic only 2 — same factory, different registry entry.
    expect(TAXONOMY_SCHEMAS.podcast.safeParse({ categories: ["a", "b", "c", "d", "e"], tags: [] }).success).toBe(true);
    expect(TAXONOMY_SCHEMAS.topic.safeParse({ categories: ["a", "b", "c"], tags: [] }).success).toBe(false);
    expect(TAXONOMY_SCHEMAS.topic.safeParse({ categories: ["a", "b"], tags: [] }).success).toBe(true);
  });

  it("returns the same instance from taxonomySchemaFor", () => {
    expect(taxonomySchemaFor("podcast")).toBe(TAXONOMY_SCHEMAS.podcast);
  });

  it("makes nomination the tags-only surface", () => {
    expect(TAXONOMY_SCHEMAS.nomination.safeParse({ categories: ["crime"], tags: [] }).success).toBe(false);
    expect(TAXONOMY_SCHEMAS.nomination.safeParse({ tags: ["Prison Reform"] }).success).toBe(true);
  });
});

describe("TopicItemSchema taxonomy fields", () => {
  it("stays valid for items that predate the fields", () => {
    // The backward-compat guarantee: every already-seeded prompt row and every debug
    // fixture was written before categories/tags existed on a topic item.
    expect(TopicItemSchema.parse({ type: "question", title: "Is X true?" })).toEqual({
      type: "question",
      title: "Is X true?",
      categories: [],
      tags: [],
    });
  });

  it("accepts categories and tags within the topic caps", () => {
    const parsed = TopicItemSchema.parse({
      type: "statement",
      title: "Sentencing reform has stalled",
      categories: ["law", "policy"],
      tags: ["Sentencing Reform"],
    });
    expect(parsed.categories).toEqual(["law", "policy"]);
    expect(parsed.tags).toEqual(["Sentencing Reform"]);
  });

  it("caps NEITHER list — the write step is the authority for per-item taxonomy", () => {
    // Deliberately looser than the standalone taxonomy sections, which DO hard-fail on
    // an over-long category list. Inside a list of ~6 topics, one over-eager item would
    // otherwise discard five good ones; and an invalid slug that gets filtered at write
    // time means the raw count is not the real count. topicTaxonomy() in both section
    // registries filters, dedupes and slices to TAXONOMY_CAPS.topic.
    expect(
      TopicItemSchema.safeParse({ type: "question", title: "q", categories: ["a", "b", "c", "d"] }).success,
    ).toBe(true);
    expect(
      TopicItemSchema.safeParse({ type: "question", title: "q", tags: ["a", "b", "c", "d"] }).success,
    ).toBe(true);
  });

  it("accepts tag overshoot, leaving the cap to the write step", () => {
    expect(
      TopicItemSchema.safeParse({ type: "question", title: "q", tags: ["a", "b", "c", "d"] }).success,
    ).toBe(true);
  });

  it("does NOT require categories, unlike the standalone taxonomy sections", () => {
    // Deliberate asymmetry: one unclassifiable item must not fail a whole batch.
    expect(TopicItemSchema.safeParse({ type: "question", title: "q", categories: [] }).success).toBe(true);
  });

  it("still parses a full topics list", () => {
    const parsed = TopicsQuestionsSchema.parse({
      items: [
        { type: "question", title: "Old shape, no taxonomy" },
        { type: "statement", title: "New shape", categories: ["crime"], tags: ["Arson"] },
      ],
    });
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0].categories).toEqual([]);
    expect(parsed.items[1].tags).toEqual(["Arson"]);
  });
});
