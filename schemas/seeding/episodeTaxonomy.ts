import { z } from "zod";

// Output of the episode-taxonomy seeding section: one entry per episode the prompt was
// shown, carrying that episode's own categories/tags (episodes.categories /
// episodes.tags).
//
// SHARED CONTRACT file (reached by the worker via ops-runner/src/shared.ts), so it may
// import only zod and its sibling contract files — never app code or the `@/` alias.
//
// `episode_id` is the episodes.id UUID, echoed back from the hydrated prompt variable.
// Keying on the id rather than on the title is what makes the write addressable: the
// write step matches rows by id, and two episodes of a long-running show can easily
// share a title ("Q&A", "Part 2"). Anything the model returns whose id was not in the
// batch we sent is dropped at the write step rather than trusted — see the section's
// buildWriteOps / formatRows.
export const EpisodeTaxonomyItemSchema = z.object({
  episode_id: z.string().min(1),
  // NEITHER list is capped here, matching TopicItemSchema and for the same two reasons,
  // both of which apply per-ITEM in a LIST:
  //  1. The raw count is not the real count — an invalid slug is dropped by
  //     filterToValidCategorySlugs at write time, so "3 returned, 2 valid" is ordinary
  //     model behavior rather than a contract violation.
  //  2. The blast radius is wrong — one over-eager episode would fail the WHOLE batch
  //     of six, discarding five good ones.
  // sanitizeTopicTaxonomy (constants/categories.ts) is the single authority on the
  // counts, filtering, deduping and slicing to TAXONOMY_CAPS.topic — the same helper
  // the topics sections use, so per-item taxonomy is capped one way everywhere.
  categories: z.array(z.string().min(1)).default([]),
  tags: z.array(z.string().min(1)).default([]),
});

export const EpisodeTaxonomySchema = z.object({
  episodes: z.array(EpisodeTaxonomyItemSchema).min(1),
});

export type EpisodeTaxonomyItem = z.infer<typeof EpisodeTaxonomyItemSchema>;
export type EpisodeTaxonomy = z.infer<typeof EpisodeTaxonomySchema>;
