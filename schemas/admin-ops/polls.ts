import { z } from "zod";

/**
 * Write contracts for the `polls` / `poll_options` tables. `.strict()` on
 * purpose: the field set must match what `formatRows` produces exactly, so a
 * column that stops being written fails loudly instead of silently dropping
 * (the g87 class).
 *
 * Attribution and provenance (source, generation_id, evidence, model_meta) are
 * stamped server-side and are still declared here because the worker writes
 * them — but nothing client-supplied ever reaches them.
 */

const subjectFields = {
  subject_nomination_id: z.string().uuid().nullish(),
  subject_speaker_id: z.string().uuid().nullish(),
  subject_podcast_id: z.string().uuid().nullish(),
  subject_topic_id: z.string().uuid().nullish(),
};

export const pollsInsertSchema = z
  .object({
    ...subjectFields,
    slug: z.string().min(1),
    kind: z.enum(["guest", "format", "cause"]),
    archetype: z.string().min(1),
    question: z.string().min(1),
    stake: z.string().min(1),
    categories: z.array(z.string()).nullish(),
    status: z.enum(["open", "draft", "hidden", "decided", "archived"]).optional(),
    source: z.enum(["ai", "admin", "host"]).optional(),
    generation_id: z.string().uuid().nullish(),
    evidence: z.array(z.unknown()).nullish(),
    model_meta: z.record(z.unknown()).nullish(),
    needs_link: z.boolean().nullish(),
    opened_at: z.string().nullish(),
  })
  .strict()
  // Exactly one subject, mirroring the database CHECK. Catching it here means a
  // bad payload fails with a readable message instead of a constraint violation.
  .refine(
    (v) =>
      [v.subject_nomination_id, v.subject_speaker_id, v.subject_podcast_id, v.subject_topic_id].filter(
        (x) => x != null,
      ).length === 1,
    { message: "exactly one subject_* id must be set" },
  );

export const pollsUpdateSchema = z
  .object({
    question: z.string().min(1).optional(),
    stake: z.string().min(1).optional(),
    kind: z.enum(["guest", "format", "cause"]).optional(),
    categories: z.array(z.string()).nullish(),
    status: z.enum(["open", "draft", "hidden", "decided", "archived"]).optional(),
    outcome: z.string().nullish(),
    needs_link: z.boolean().nullish(),
    decided_at: z.string().nullish(),
    decided_by: z.string().uuid().nullish(),
    hidden_at: z.string().nullish(),
    hidden_by: z.string().uuid().nullish(),
    edited_at: z.string().nullish(),
    edited_by: z.string().uuid().nullish(),
    ...subjectFields,
  })
  .strict();

/** Slug is deliberately absent: a permalink is minted once and never rewritten. */
export const POLLS_UPDATABLE_COLUMNS = [
  "question",
  "stake",
  "kind",
  "categories",
  "status",
  "outcome",
  "needs_link",
  "decided_at",
  "decided_by",
  "hidden_at",
  "hidden_by",
  "edited_at",
  "edited_by",
  "subject_nomination_id",
  "subject_speaker_id",
  "subject_podcast_id",
  "subject_topic_id",
] as const;

export const pollOptionsInsertSchema = z
  .object({
    poll_id: z.string().uuid(),
    position: z.number().int().min(0),
    label: z.string().min(1),
    option_podcast_id: z.string().uuid().nullish(),
    option_profile_id: z.string().uuid().nullish(),
    option_cause_id: z.string().nullish(),
    is_winner: z.boolean().nullish(),
  })
  .strict();

export const pollOptionsUpdateSchema = pollOptionsInsertSchema.partial().strict();

export const POLL_OPTIONS_UPDATABLE_COLUMNS = [
  "label",
  "position",
  "option_podcast_id",
  "option_profile_id",
  "option_cause_id",
  "is_winner",
] as const;

export type PollsInsert = z.infer<typeof pollsInsertSchema>;
export type PollsUpdate = z.infer<typeof pollsUpdateSchema>;
export type PollOptionsInsert = z.infer<typeof pollOptionsInsertSchema>;
export type PollOptionsUpdate = z.infer<typeof pollOptionsUpdateSchema>;
