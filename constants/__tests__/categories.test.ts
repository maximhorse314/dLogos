import {
  normalizeToCategorySlugs,
  filterToValidCategorySlugs,
  resolveNominationCategories,
  sanitizeTopicTaxonomy,
  FEATURED_DOMAINS,
  categoryDomainOf,
  isValidCategorySlug,
} from "@/constants/categories";
import { NOMINATION_DISPLAY_MAX_CATEGORIES, TAXONOMY_CAPS } from "@/constants/taxonomy";

describe("normalizeToCategorySlugs", () => {
  it("keeps values that are already canonical slugs", () => {
    expect(normalizeToCategorySlugs(["ai", "startups"])).toEqual(["ai", "startups"]);
  });

  it("resolves legacy canonical LABELS (pre-slug seeding) back to their slug", () => {
    // pages/api/v2/admin/seed-page/category-similar.ts historically wrote
    // Title Case labels straight to podcasts.categories, never converted to
    // slugs — this is the exact drift that made the Manage-modal categories
    // section show empty while the live page (which renders raw values)
    // still showed the labels as tags.
    expect(normalizeToCategorySlugs(["Artificial Intelligence", "Startups"])).toEqual(["ai", "startups"]);
  });

  it("mixes slugs and labels in one list", () => {
    expect(normalizeToCategorySlugs(["ai", "Startups"])).toEqual(["ai", "startups"]);
  });

  it("dedupes when a slug and its own label both appear", () => {
    expect(normalizeToCategorySlugs(["ai", "Artificial Intelligence"])).toEqual(["ai"]);
  });

  it("drops values matching neither a slug nor a label", () => {
    expect(normalizeToCategorySlugs(["ai", "Not A Real Category", ""])).toEqual(["ai"]);
  });

  it("ignores non-string entries", () => {
    expect(normalizeToCategorySlugs(["ai", 42, null, undefined] as unknown[])).toEqual(["ai"]);
  });
});

describe("filterToValidCategorySlugs (unchanged sanitize-before-write behavior)", () => {
  it("still drops label-format values — it is not label-aware", () => {
    expect(filterToValidCategorySlugs(["ai", "Artificial Intelligence"])).toEqual(["ai"]);
  });
});

// One sanitizer, shared by the app's seedSectionRegistry and the worker's
// campaigns/seeding/sections.ts (6 call sites). Tested here so both inherit the
// guarantees rather than each registry proving them separately.
describe("sanitizeTopicTaxonomy", () => {
  it("drops invalid slugs BEFORE capping, so a bogus slug does not consume a slot", () => {
    // The reason the cap is applied here rather than in TopicItemSchema: raw count is
    // not real count.
    expect(sanitizeTopicTaxonomy({ categories: ["ai", "not-a-slug", "ml"] }).categories).toEqual(["ai", "ml"]);
  });

  it("caps categories at the TOPIC cap", () => {
    const out = sanitizeTopicTaxonomy({ categories: ["ai", "ml", "physics", "biology"] });
    expect(out.categories).toHaveLength(TAXONOMY_CAPS.topic.maxCategories);
    expect(out.categories).toEqual(["ai", "ml"]);
  });

  it("normalizes, dedupes and caps tags", () => {
    expect(
      sanitizeTopicTaxonomy({ tags: ["  AI  Safety ", "ai safety", "#Alignment", "Interpretability", "Compute"] }).tags,
    ).toEqual(["AI Safety", "Alignment", "Interpretability"]);
  });

  it("always returns both arrays, for an unclassified item or junk input", () => {
    // Every topic insert writes both columns, so neither may come back undefined.
    expect(sanitizeTopicTaxonomy({})).toEqual({ categories: [], tags: [] });
    expect(sanitizeTopicTaxonomy(null)).toEqual({ categories: [], tags: [] });
    expect(sanitizeTopicTaxonomy({ categories: "nope", tags: 7 } as never)).toEqual({ categories: [], tags: [] });
  });
});

// This function IS the definition of a nomination's categories — nothing is stored, so
// there is no other source to check it against. It drives the v3 leaderboard cards and
// the pinned nomination on the podcast page.
describe("resolveNominationCategories", () => {
  it("returns the shared ground when the two overlap", () => {
    expect(resolveNominationCategories(["ai", "startups", "crypto"], ["ai", "physics"])).toEqual(["ai"]);
  });

  it("preserves speaker order within the overlap", () => {
    expect(resolveNominationCategories(["crypto", "ai"], ["ai", "crypto"])).toEqual(["ai", "crypto"]);
  });

  it("falls back to the UNION when they share nothing, speaker first", () => {
    // The 2026-08 change. Previously this returned the speaker's categories alone and
    // dropped the show's side entirely; an off-topic guest is a conversation about both
    // worlds, so both are shown.
    expect(resolveNominationCategories(["crypto"], ["physics"])).toEqual(["physics", "crypto"]);
  });

  it("caps the result at NOMINATION_DISPLAY_MAX_CATEGORIES", () => {
    const result = resolveNominationCategories(["crypto", "startups"], ["physics", "biology"]);
    expect(result).toHaveLength(NOMINATION_DISPLAY_MAX_CATEGORIES);
    expect(result).toEqual(["physics", "biology"]);
  });

  it("does not use the SEEDING cap, which is zero for nominations", () => {
    // Guards the trap this constant exists for: TAXONOMY_CAPS.nomination.maxCategories
    // is 0 ("never STORE categories here"), and wiring that into the display path would
    // blank every nomination card.
    expect(TAXONOMY_CAPS.nomination.maxCategories).toBe(0);
    expect(resolveNominationCategories(["ai"], ["ai"])).toEqual(["ai"]);
  });

  it("dedupes across the union", () => {
    // Reachable when one side repeats a slug; a naive concat would show it twice.
    expect(resolveNominationCategories(["physics", "crypto"], ["physics"])).toEqual(["physics"]);
  });

  it("shows the podcast's categories when the guest has none", () => {
    // ALSO changed in 2026-08: this used to return [] whenever the speaker had no
    // categories, regardless of the show. An unclassified guest on a classified show
    // now inherits the show's framing rather than rendering blank.
    expect(resolveNominationCategories(["ai", "startups"], [])).toEqual(["ai", "startups"]);
    expect(resolveNominationCategories(["ai"], null)).toEqual(["ai"]);
  });

  it("returns empty only when both sides are empty", () => {
    expect(resolveNominationCategories([], [])).toEqual([]);
    expect(resolveNominationCategories(null, undefined)).toEqual([]);
  });

  it("drops empty-string entries from either side", () => {
    expect(resolveNominationCategories(["", "ai"], ["", "ai"])).toEqual(["ai"]);
  });
});

// /explore + /podcasts' toolbar pills — a fixed, hand-picked subset, not
// derived from loaded data. Guards against a domain being renamed/removed in
// CATEGORIES without updating the featured list.
describe("FEATURED_DOMAINS", () => {
  it("has no duplicates", () => {
    expect(new Set(FEATURED_DOMAINS).size).toBe(FEATURED_DOMAINS.length);
  });

  it("resolves back to categoryDomainOf for at least one real slug per domain", () => {
    // Spot-check one representative slug per featured domain rather than
    // scanning the whole registry — this just guards a domain typo/rename.
    expect(categoryDomainOf("ai")).toBe("Technology");
    expect(categoryDomainOf("neuroscience")).toBe("Science");
    expect(categoryDomainOf("entrepreneurship")).toBe("Business");
    expect(categoryDomainOf("finance")).toBe("Finance");
    expect(categoryDomainOf("politics")).toBe("Politics");
    expect(categoryDomainOf("film")).toBe("Entertainment");
    expect(categoryDomainOf("fitness")).toBe("Sports");
  });
});
