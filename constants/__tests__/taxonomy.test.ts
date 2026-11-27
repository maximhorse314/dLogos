import {
  TAXONOMY_CAPS,
  MAX_TAG_LENGTH,
  normalizeTagDisplay,
  tagDedupeKey,
  filterToValidTags,
  formatTaxonomyGuidanceForPrompt,
} from "../taxonomy";
import { isValidCategorySlug } from "../categories";

describe("TAXONOMY_CAPS", () => {
  // Pinned as literals on purpose. These numbers are the contract: they drive the zod
  // maxima, the prompt's cap wording, and the editor's chip limit at once, so a casual
  // edit here silently changes model behavior on four prompts. Changing them should
  // require changing this test too.
  it("carries the agreed per-surface caps", () => {
    expect(TAXONOMY_CAPS.podcast).toEqual({ maxCategories: 5, maxTags: 3 });
    expect(TAXONOMY_CAPS.speaker).toEqual({ maxCategories: 5, maxTags: 3 });
    expect(TAXONOMY_CAPS.nomination).toEqual({ maxCategories: 0, maxTags: 3 });
    expect(TAXONOMY_CAPS.topic).toEqual({ maxCategories: 2, maxTags: 3 });
  });

  it("gives nomination no categories at all, because they are derived on read", () => {
    expect(TAXONOMY_CAPS.nomination.maxCategories).toBe(0);
  });

  it("has no global categories+tags total", () => {
    // Guards the resolved reading of two conflicting instructions: caps are per-surface
    // pairs, so podcast/speaker legitimately exceed the 5 that nomination/topic total.
    const podcast = TAXONOMY_CAPS.podcast;
    expect(podcast.maxCategories + podcast.maxTags).toBeGreaterThan(5);
  });
});

describe("normalizeTagDisplay", () => {
  it("trims and collapses internal whitespace", () => {
    expect(normalizeTagDisplay("  Prison   Reform ")).toBe("Prison Reform");
    expect(normalizeTagDisplay("Murder\tInvestigations")).toBe("Murder Investigations");
  });

  it("strips a leading hashtag", () => {
    expect(normalizeTagDisplay("#PrisonReform")).toBe("PrisonReform");
    expect(normalizeTagDisplay("  # Prison Reform")).toBe("Prison Reform");
  });

  it("PRESERVES casing so acronyms survive", () => {
    // The whole reason casing is not normalized. A title-caser turns these into
    // "Ai Safety" / "Mrna Vaccines" / "Nato Expansion", which is visibly wrong on a chip.
    expect(normalizeTagDisplay("AI Safety")).toBe("AI Safety");
    expect(normalizeTagDisplay("mRNA Vaccines")).toBe("mRNA Vaccines");
    expect(normalizeTagDisplay("NATO Expansion")).toBe("NATO Expansion");
  });

  it("returns empty string for unusable input", () => {
    expect(normalizeTagDisplay("")).toBe("");
    expect(normalizeTagDisplay("   ")).toBe("");
    expect(normalizeTagDisplay("#")).toBe("");
    expect(normalizeTagDisplay(null)).toBe("");
    expect(normalizeTagDisplay(undefined)).toBe("");
    expect(normalizeTagDisplay(42)).toBe("");
    expect(normalizeTagDisplay(["AI Safety"])).toBe("");
  });
});

describe("tagDedupeKey", () => {
  it("folds case and punctuation to one key", () => {
    expect(tagDedupeKey("AI Safety")).toBe("ai-safety");
    expect(tagDedupeKey("ai safety")).toBe("ai-safety");
    expect(tagDedupeKey("AI-Safety")).toBe("ai-safety");
    expect(tagDedupeKey("A.I. Safety!")).toBe("a-i-safety");
  });

  it("does NOT conflate genuinely different tags", () => {
    // The documented limit of normalization-only dedupe: synonyms stay separate and
    // no later pass can reconcile them, since nothing records that they meant the same.
    expect(tagDedupeKey("AI Safety")).not.toBe(tagDedupeKey("AI Alignment"));
  });

  it("has no leading or trailing separators", () => {
    expect(tagDedupeKey("!!Crime!!")).toBe("crime");
  });
});

describe("filterToValidTags", () => {
  it("normalizes, drops empties, and caps", () => {
    expect(filterToValidTags(["  Murder  ", "", "Kidnapping", "Arson", "Fraud"], 3)).toEqual([
      "Murder",
      "Kidnapping",
      "Arson",
    ]);
  });

  it("dedupes by derived key, keeping the FIRST spelling", () => {
    // First-wins because the model returns tags most-relevant-first, so the first
    // spelling is the one it treated as primary.
    expect(filterToValidTags(["AI Safety", "ai safety", "AI-SAFETY"], 3)).toEqual(["AI Safety"]);
  });

  it("counts toward the cap only AFTER dedupe", () => {
    // A model that repeats itself should still yield three distinct tags, not one
    // plus two wasted slots.
    expect(filterToValidTags(["Crime", "crime", "Murder", "MURDER", "Arson"], 3)).toEqual([
      "Crime",
      "Murder",
      "Arson",
    ]);
  });

  it("drops over-long entries rather than truncating them", () => {
    const tooLong = "x".repeat(MAX_TAG_LENGTH + 1);
    const atLimit = "y".repeat(MAX_TAG_LENGTH);
    expect(filterToValidTags([tooLong, atLimit], 3)).toEqual([atLimit]);
  });

  it("returns an empty list when nothing is usable", () => {
    expect(filterToValidTags([], 3)).toEqual([]);
    expect(filterToValidTags([null, "", "  ", 7], 3)).toEqual([]);
  });

  it("respects a zero cap", () => {
    expect(filterToValidTags(["Murder"], 0)).toEqual([]);
  });
});

describe("formatTaxonomyGuidanceForPrompt", () => {
  it("interpolates the caps from TAXONOMY_CAPS rather than hard-coded numbers", () => {
    const podcast = formatTaxonomyGuidanceForPrompt("podcast");
    expect(podcast).toContain(`at most ${TAXONOMY_CAPS.podcast.maxCategories} categories`);
    expect(podcast).toContain(`at most ${TAXONOMY_CAPS.podcast.maxTags} tags`);

    // Different surface, different numbers, same source.
    const topic = formatTaxonomyGuidanceForPrompt("topic");
    expect(topic).toContain(`at most ${TAXONOMY_CAPS.topic.maxCategories} categories`);
  });

  // The limits are the one thing the model MUST get right, and for tags the prose is
  // the only signal it gets: generateStructured appends the output schema, which carries
  // no maxItems for tags, so nothing structural bounds them.
  it("states the tag limit as a hard number with the discard consequence", () => {
    for (const surface of ["podcast", "speaker", "nomination", "topic"] as const) {
      const g = formatTaxonomyGuidanceForPrompt(surface);
      expect(g).toContain(`at most ${TAXONOMY_CAPS[surface].maxTags} tags`);
      expect(g).toContain("DISCARDED");
    }
  });

  it("warns that near-duplicate tags collapse, so variants do not waste slots", () => {
    const g = formatTaxonomyGuidanceForPrompt("podcast");
    expect(g).toContain("collapse into one");
  });

  it("tells a SCHEMA-capped surface that exceeding categories is rejected outright", () => {
    for (const surface of ["podcast", "speaker"] as const) {
      const g = formatTaxonomyGuidanceForPrompt(surface);
      expect(g).toContain(`at most ${TAXONOMY_CAPS[surface].maxCategories} categories`);
      expect(g).toContain("INVALID");
    }
  });

  it("does NOT claim rejection for per-item topic categories, which are truncated", () => {
    // Saying "invalid" here would be a lie: TopicItemSchema caps neither list, precisely
    // so one over-eager item cannot fail a batch of six.
    const g = formatTaxonomyGuidanceForPrompt("topic");
    expect(g).toContain(`at most ${TAXONOMY_CAPS.topic.maxCategories} categories per item`);
    expect(g).not.toContain("INVALID");
  });

  it("tells the tags-only surface that returning any category is invalid", () => {
    const g = formatTaxonomyGuidanceForPrompt("nomination");
    expect(g).toContain("Do NOT return a categories list");
    expect(g).toContain("INVALID");
  });

  it("frames the caps as ceilings, not targets", () => {
    // The behavioral fix this block exists for: the previous live podcast prompt said
    // "Choose the 3-5 categories", a quota that beat its own "do not pad" line.
    const guidance = formatTaxonomyGuidanceForPrompt("podcast");
    expect(guidance).toContain("CEILINGS, not targets");
    expect(guidance).not.toMatch(/choose the \d+-\d+/i);
  });

  it("states that tags may be orthogonal to the chosen categories", () => {
    const guidance = formatTaxonomyGuidanceForPrompt("speaker");
    expect(guidance).toContain("does NOT have to sit underneath");
  });

  it("describes both directions tags can take", () => {
    const guidance = formatTaxonomyGuidanceForPrompt("podcast");
    expect(guidance).toContain("NARROW");
    expect(guidance).toContain("WIDEN");
  });

  it("only ever cites REAL registry slugs in its examples", () => {
    // An earlier draft used `crime`, which is not in the taxonomy (the registry has
    // `law`). Showing the model an invented slug in the very block that tells it to use
    // only registry slugs teaches precisely the wrong lesson, and nothing else would
    // have caught it — the schema does not validate slug membership.
    for (const surface of ["podcast", "speaker", "nomination", "topic"] as const) {
      // Array.from, not a spread: the app's tsc target rejects iterating the matchAll
      // iterator without downlevelIteration.
      const cited = Array.from(formatTaxonomyGuidanceForPrompt(surface).matchAll(/`([a-z][a-z-]+)`/g)).map((m) => m[1]);
      for (const slug of cited) {
        expect({ surface, slug, valid: isValidCategorySlug(slug) }).toEqual({ surface, slug, valid: true });
      }
    }
  });

  it("switches to a tags-only block for a surface with no categories", () => {
    const guidance = formatTaxonomyGuidanceForPrompt("nomination");
    expect(guidance).toContain("TAGS");
    expect(guidance).toContain(`at most ${TAXONOMY_CAPS.nomination.maxTags} tags`);
    // Must not invite category picking, and must say why none are asked for — an
    // unexplained omission reads as an oversight and the model returns some anyway.
    expect(guidance).not.toContain("registry above");
    expect(guidance).toContain("already determined elsewhere");
  });
});
