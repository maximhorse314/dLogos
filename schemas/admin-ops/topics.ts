import { z } from "zod";

// Speaker identity is `speaker_profile_id`; `speaker_x_handle` is a derived
// attribute the tg_sync_topic_speaker_profile trigger fills in from the profile,
// and is NULL for an X-less speaker. Prefer sending the profile id alone —
// sending both forces the trigger's "must agree" branch.
//
// Both are nullable: a PODCAST-LEVEL topic (no guest at all) legitimately carries
// neither, so there is no "at least one identity" refine here — unlike the
// nomination-content tables (schemas/admin-ops/nomineeIdentity.ts).
export const topicsInsertSchema = z
  .object({
    type: z.enum(["statement", "question"]),
    title: z.string().min(1),
    creator_id: z.string().uuid(),
    description: z.string().nullish(),
    podcast_id: z.string().uuid().nullish(),
    speaker_profile_id: z.string().uuid().nullish(),
    speaker_x_handle: z.string().nullish(),
    nomination_id: z.string().uuid().nullish(),
    source_url: z.string().url().nullish(),
    source: z.enum(["user", "ai"]).optional(),
    // Per-topic taxonomy. Categories are canonical slugs, tags are freeform display
    // names; both are capped/sanitized by formatRows before they reach here.
    categories: z.array(z.string()).nullish(),
    tags: z.array(z.string()).nullish(),
    // Admin "feature this topic" flag (surfaces it in the topics carousel).
    is_featured: z.boolean().nullish(),
  })
  .strict();

export const topicsUpdateSchema = topicsInsertSchema.partial();

export type TopicsInsert = z.infer<typeof topicsInsertSchema>;
export type TopicsUpdate = z.infer<typeof topicsUpdateSchema>;
