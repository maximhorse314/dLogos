import { z } from "zod";

// Output of the nomination "What People Are Saying" (embedded media) section.
// `description` is OPTIONAL — the DB column is nullable, so admins aren't forced
// to write a blurb for every post; only the URL is required. LLM output is still
// validated for structure + a valid URL.
export const EmbeddedMediaItemSchema = z.object({
  url: z.string().trim().url().max(500),
  description: z.string().trim().max(1000).optional().default(""),
});

export const EmbeddedMediaSchema = z.object({
  // Allow an empty list — the model can legitimately find no embeddable posts,
  // and a hard "must contain at least 1" failure (3 retries → error) is worse
  // than seeding nothing. The admin can still add posts by hand in review.
  items: z.array(EmbeddedMediaItemSchema),
});

export type EmbeddedMediaItem = z.infer<typeof EmbeddedMediaItemSchema>;
export type EmbeddedMedia = z.infer<typeof EmbeddedMediaSchema>;
