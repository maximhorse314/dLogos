import { z } from "zod";

// One card of the admin "Podcast Hosts" section: a link to a profile. Only the
// profile id is written; name / slug / handle / image are display copies (a speaker
// found through search can lack a slug). An unlinked card that was left empty is
// "blank" and dropped on save; one with a name typed but no speaker created yet fails
// here and blocks the save.
export const PodcastHostReviewRowSchema = z
  .object({
    profile_id: z.string().uuid({ message: "Pick a speaker from the search, or press “Create speaker”." }),
    name: z.string().min(1),
    slug: z.string().nullish(),
  })
  .passthrough();
