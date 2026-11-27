import { z } from "zod";
import { TAXONOMY_CAPS, type TaxonomyCaps, type TaxonomySurface } from "../../constants/taxonomy";

// Output of a taxonomy seeding section: the categories and tags that describe one
// podcast / speaker / nomination. ONE generalized shape for every surface — the only
// thing that varies is the caps, which come from the TAXONOMY_CAPS registry so the
// zod maxima and the prompt's own cap wording can never disagree.
//
// SHARED CONTRACT file (reached by the worker via ops-runner/src/shared.ts), so it may
// import only zod and its sibling contract files — never app code or the `@/` alias.
//
// As with PodcastCategoriesSchema before it, slug VALIDITY is not checked here: this
// file cannot see the 75-slug taxonomy in constants/categories.ts. Membership is
// enforced at the edges — the prompt lists the legal slugs, the review picker only
// offers legal slugs, and the write step filters through filterToValidCategorySlugs.
// Here we only constrain shape and count.

export interface TaxonomyOutput {
  categories: string[];
  tags: string[];
}

/**
 * The PARSE-INPUT counterpart of TaxonomyOutput. Both fields are optional here because
 * `.default([])` lets a caller omit them; after parsing they are always present, which
 * is why the two types differ and why the schemas below are annotated with both.
 */
export interface TaxonomyInput {
  categories?: string[];
  tags?: string[];
}

type TaxonomySchema = z.ZodType<TaxonomyOutput, z.ZodTypeDef, TaxonomyInput>;

/**
 * Build the taxonomy schema for a given pair of caps.
 *
 * The maxima are enforced in the SCHEMA rather than silently truncated at the write
 * step (the looser convention used by cleanHosts/cleanSocialLinks/mapSimilarPods).
 * That is deliberate: the prompt states the exact same ceiling, generated from the
 * same TAXONOMY_CAPS entry, so an over-long list means the model ignored an explicit
 * instruction. Failing loudly surfaces a systematically over-generating prompt;
 * truncating would hide it behind plausible-looking output forever.
 *
 * `maxCategories: 0` produces a tags-only surface whose schema REJECTS any category,
 * so a nomination cannot acquire stored categories by model accident — its categories
 * are derived on read and must stay that way.
 */
export function makeTaxonomySchema(caps: TaxonomyCaps): TaxonomySchema {
  const categories =
    caps.maxCategories === 0
      ? z.array(z.string()).max(0).default([])
      : // min(1): a subject with no determinable category is a generation failure worth
        // seeing, not an empty array worth persisting. Empty categories also read as
        // "never seeded" to checkMissingSections, so a silent [] would be re-seeded on
        // every pass without anyone noticing it never succeeds.
        z.array(z.string().min(1)).min(1).max(caps.maxCategories);

  // Tags default to [] and have no minimum: restraint is the point, and "nothing here
  // genuinely enriches the picture" is a legitimate answer.
  //
  // They also have NO MAXIMUM, deliberately breaking symmetry with categories above.
  // A schema max counts RAW entries, but the meaningful count for tags is the count
  // AFTER dedupe — ["AI Safety", "ai safety", "Alignment", "Interpretability"] is four
  // raw and three distinct. Capping here would fail the whole section (losing the good
  // categories with it) because a model repeated itself, which is ordinary model
  // sloppiness rather than the prompt/schema disagreement the categories cap exists to
  // catch. filterToValidTags is the single authority on the tag count: it normalizes,
  // dedupes on the derived key, THEN caps. Categories need none of that — they are
  // registry-bound exact matches, so raw count is the real count.
  const tags = z.array(z.string().min(1)).default([]);

  return z.object({ categories, tags });
}

/** Prebuilt schema per surface — index this instead of calling the factory ad hoc, so
 *  every consumer of a surface shares one schema instance. */
export const TAXONOMY_SCHEMAS: Record<TaxonomySurface, TaxonomySchema> = {
  podcast: makeTaxonomySchema(TAXONOMY_CAPS.podcast),
  speaker: makeTaxonomySchema(TAXONOMY_CAPS.speaker),
  nomination: makeTaxonomySchema(TAXONOMY_CAPS.nomination),
  topic: makeTaxonomySchema(TAXONOMY_CAPS.topic),
};

export function taxonomySchemaFor(surface: TaxonomySurface): TaxonomySchema {
  return TAXONOMY_SCHEMAS[surface];
}
