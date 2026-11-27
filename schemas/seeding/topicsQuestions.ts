import { z } from "zod";

// Output of the topics/questions seeding section: a list of items, each a
// statement or a question, optionally with a short description, and each carrying
// its own categories/tags (topics.categories / topics.tags).
//
// The taxonomy fields are OPTIONAL here, unlike the standalone taxonomy sections
// (schemas/seeding/taxonomy.ts) where `categories` requires at least one entry. Two
// reasons: every already-seeded ai_prompts row and every debug fixture predates these
// fields and must stay valid, and one unclassifiable item should not fail a whole
// batch of six topics. The counts are enforced at the write step instead, from the same
// TAXONOMY_CAPS entry the prompt's stated ceiling is generated from.
export const TopicItemSchema = z.object({
  type: z.enum(["statement", "question"]),
  title: z.string().min(1),
  description: z.string().optional(),
  // NEITHER list is capped here, unlike the standalone taxonomy sections where
  // `categories` has a hard max. Two reasons specific to per-item taxonomy in a LIST:
  //  1. The raw count is not the real count. An invalid slug is dropped by
  //     filterToValidCategorySlugs at write time, so "4 returned, 2 valid" is normal
  //     model behavior rather than a contract violation.
  //  2. The blast radius is wrong. One over-eager item would fail the WHOLE batch of
  //     ~6 topics, discarding five good ones.
  // The write step (topicTaxonomy in both section registries) filters, dedupes and
  // slices to TAXONOMY_CAPS.topic, and is the single authority on the counts.
  categories: z.array(z.string().min(1)).default([]),
  tags: z.array(z.string().min(1)).default([]),
});

export const TopicsQuestionsSchema = z.object({
  items: z.array(TopicItemSchema).min(1),
});

export type TopicItem = z.infer<typeof TopicItemSchema>;
export type TopicsQuestions = z.infer<typeof TopicsQuestionsSchema>;
