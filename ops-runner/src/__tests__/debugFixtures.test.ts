import { promptRegistry, isPromptKey, type PromptKey } from "@/constants/ai_prompt_registry";
import { DEBUG_FIXTURES, debugFixtureFor } from "../services/structured/debugFixtures";

// The debug fixture for every prompt key MUST satisfy that key's output schema —
// otherwise debug mode would produce data the review/save path can't consume.
describe("debug seeding fixtures", () => {
  const keys = Object.keys(promptRegistry) as PromptKey[];

  it("covers every prompt key in the registry", () => {
    for (const key of keys) {
      expect(Object.prototype.hasOwnProperty.call(DEBUG_FIXTURES, key)).toBe(true);
    }
    // And no stray fixtures for keys that don't exist.
    for (const key of Object.keys(DEBUG_FIXTURES)) {
      expect(isPromptKey(key)).toBe(true);
    }
  });

  it.each(Object.keys(promptRegistry) as PromptKey[])(
    "fixture for %s parses against its output schema",
    (key) => {
      const parsed = promptRegistry[key].outputSchema.safeParse(debugFixtureFor(key));
      if (!parsed.success) {
        throw new Error(`fixture for ${key} failed schema: ${JSON.stringify(parsed.error.issues)}`);
      }
      expect(parsed.success).toBe(true);
    },
  );
});

/**
 * The fixture said `categories: ["technology"]`, which is a DOMAIN, not a slug.
 * normalizeCategorySlugs correctly dropped it, so every debug-generated poll
 * shipped with an empty taxonomy and the category filter had nothing to filter.
 * Schema-valid was not enough; the value has to be real.
 */
describe("fixture categories are real registry slugs", () => {
  it("every categories array survives normalization intact", () => {
    const { normalizeCategorySlugs } = require("@/constants/categories");
    const fixtures = require("../services/structured/debugFixtures");
    const all = fixtures.DEBUG_FIXTURES ?? fixtures.default ?? {};
    for (const [key, value] of Object.entries(all as Record<string, { categories?: string[] }>)) {
      const cats = value?.categories;
      if (!Array.isArray(cats) || cats.length === 0) continue;
      expect({ key, cats: normalizeCategorySlugs(cats) }).toEqual({ key, cats });
    }
  });
});
