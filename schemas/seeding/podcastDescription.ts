import { z } from "zod";

// Output of the podcast "description" seeding section: one rewritten/improved
// public description for the podcast. Single-item section — UPDATEs
// podcasts.description by id.
export const PodcastDescriptionSchema = z.object({
  description: z.string().min(1).max(2000),
});

export type PodcastDescription = z.infer<typeof PodcastDescriptionSchema>;
