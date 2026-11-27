import { z } from "zod";

// podcast_hosts rows as written by the admin write path (the podcast "Hosts" manage
// section). A host is a profiles row; `position` 0 is the primary host. The row's
// podcast_id is stamped server-side from the save context, never taken from the client.
// podcasts.host is derived from these rows by a DB trigger — nothing writes it directly.
export const podcastHostsInsertSchema = z
  .object({
    podcast_id: z.string().uuid(),
    profile_id: z.string().uuid(),
    position: z.number().int().min(0),
  })
  .strict();

// Reorder only: an existing link's podcast/profile never change (remove + add instead).
export const podcastHostsUpdateSchema = z
  .object({
    position: z.number().int().min(0),
  })
  .strict();

export const PODCAST_HOSTS_UPDATABLE_COLUMNS = ["position"] as const;

export type PodcastHostsInsert = z.infer<typeof podcastHostsInsertSchema>;
