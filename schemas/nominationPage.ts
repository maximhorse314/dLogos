import { z } from "zod";
import { PageConfigSchema } from "@/schemas/admin-ops/podcastNominationMetadata";

/**
 * The editable details of a nomination page (`podcast_nomination_metadata`): what an admin or the
 * show's manager may change through `services/nominations` `updateNominationMetadata`. Every field
 * optional; an absent one is left as it is, a null clears it.
 */
export const NominationMetadataPatchSchema = z.object({
  why_this_matters: z.string().max(5000).nullable().optional(),
  hook: z.string().max(2000).nullable().optional(),
  custom_title: z.string().max(200).nullable().optional(),
  sources: z
    .array(z.object({ title: z.string().min(1).max(200), url: z.string().url(), source: z.string().max(100).optional() }))
    .max(10)
    .optional(),
  nomination_status: z.enum(["accepted", "contacted", "scheduled", "appeared"]).optional(),
  status_url: z.string().url().max(2000).nullable().optional(),
  status_note: z.string().max(1000).nullable().optional(),
  page_config: PageConfigSchema.optional(),
});
export type NominationMetadataPatch = z.infer<typeof NominationMetadataPatchSchema>;

/** A new update on a nomination page (the "Updates" section). */
export const NominationUpdateDraftSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().min(1).max(10000),
});
export type NominationUpdateDraft = z.infer<typeof NominationUpdateDraftSchema>;

/** An edit to an update: either field, or both. */
export const NominationUpdateEditSchema = NominationUpdateDraftSchema.partial().refine((e) => e.title !== undefined || e.content !== undefined, {
  message: "Change the title or the text.",
});
export type NominationUpdateEdit = z.infer<typeof NominationUpdateEditSchema>;
