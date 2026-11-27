import { z } from "zod";

// Update schema for the episodes table via the admin write path.
//
// Seeding and the admin Manage flow write three things on an episode, never anything
// the RSS sync owns:
//   * its taxonomy (categories / tags) — the episode-taxonomy section classifies the
//     show's latest episodes in one generation and emits one UPDATE per result;
//   * `is_featured_on_pod` — the featured-episode section (capped per podcast in its
//     buildWriteOps, MAX_FEATURED_EPISODES_PER_PODCAST);
//   * `ai_summary` — the admin editing the breakdown worker's "episode in 30 seconds".
//
// Strict — the field set matches the sections' formatRows / buildWriteOps exactly.
// `id` is accepted here so the same shape can describe the row, but it is NOT in
// EPISODE_UPDATABLE_COLUMNS: it travels in the op's `match`, never in `values`.
export const episodesInsertSchema = z
  .object({
    id: z.string().uuid(),
    categories: z.array(z.string()).nullish(),
    tags: z.array(z.string()).nullish(),
    is_featured_on_pod: z.boolean().optional(),
    ai_summary: z.string().nullish(),
  })
  .strict();

export const episodesUpdateSchema = episodesInsertSchema.partial();

export type EpisodesInsert = z.infer<typeof episodesInsertSchema>;
export type EpisodesUpdate = z.infer<typeof episodesUpdateSchema>;

// The columns the seeding/manage write path is allowed to UPDATE on episodes.
// Shared so the worker policy and any app-side guard agree.
//
// NOTE the policy deliberately allows only `update` for this table — episodes are
// created by the RSS sync, never by seeding, and are never deleted through it.
export const EPISODE_UPDATABLE_COLUMNS = ["categories", "tags", "is_featured_on_pod", "ai_summary"] as const;
