import { z } from "zod";

// Output of the speaker "bio" seeding section: one rewritten/improved public
// biography for the speaker (public-figure) profile. Single-item section —
// UPDATEs profiles.bio by id.
export const SpeakerBioSchema = z.object({
  bio: z.string().min(1).max(2000),
});

export type SpeakerBio = z.infer<typeof SpeakerBioSchema>;
