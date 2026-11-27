import { z } from "zod";

/**
 * Generation output for polls. Two prompt keys, two schemas:
 *
 *   polls.trending_probe — "what actually happened to this subject this week?"
 *   polls.generate       — "write a poll from those sources"
 *
 * Shared contract file: imports `zod` and nothing else, so the worker can reach
 * it through ops-runner/src/shared.ts.
 */

/** One grounded source behind a poll. */
export const PollEvidenceItemSchema = z.object({
  title: z.string().min(1),
  url: z.string().url(),
  publisher: z.string().optional(),
  published_at: z.string().optional(),
});
export type PollEvidenceItem = z.infer<typeof PollEvidenceItemSchema>;

/**
 * Stage 1. `has_news: false` is a first-class answer, not a failure — a subject
 * nothing happened to is SKIPPED rather than written up, which is the whole
 * reason the word "trending" is true on this surface.
 */
export const PollProbeSchema = z.object({
  has_news: z.boolean(),
  summary: z.string(),
  items: z.array(PollEvidenceItemSchema),
});
export type PollProbe = z.infer<typeof PollProbeSchema>;

/** An option. `entity` is a hint the writer tries to resolve to a real row. */
export const PollOptionDraftSchema = z.object({
  label: z.string().min(1).max(80),
  entity: z
    .object({
      type: z.enum(["speaker", "podcast", "cause"]),
      name: z.string().min(1),
    })
    .optional(),
});
export type PollOptionDraft = z.infer<typeof PollOptionDraftSchema>;

/** Stage 2. */
export const PollGenerateSchema = z.object({
  question: z.string().min(8).max(120),
  stake: z.string().min(4),
  kind: z.enum(["guest", "format", "cause"]),
  options: z.array(PollOptionDraftSchema).min(2).max(4),
  categories: z.array(z.string()),
  evidence: z.array(PollEvidenceItemSchema).min(1),
});
export type PollGenerate = z.infer<typeof PollGenerateSchema>;
