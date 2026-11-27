import { z } from "zod";

// One host social link as stored in podcasts.social_links (JSONB). Mirrors the
// Podcast.social_links shape (name/url + optional platform/custom_icon_url).
export const podcastSocialLinkWriteSchema = z
  .object({
    name: z.string().min(1),
    url: z.string().url().max(500),
    platform: z.string().optional(),
    custom_icon_url: z.string().url().max(500).optional(),
  })
  .strict();

// Hosts are not podcasts columns any more: they are podcast_hosts rows
// (./podcastHosts.ts), and podcasts.host is derived from them by a DB trigger.
//
// Update schema for the podcasts table via the admin write path. The seeding
// pipeline only ever does single-row UPDATEs of the podcast page's editable
// content fields (description / categories / tags / social_links),
// matched by id. Strict — the field set matches seedSectionRegistry.formatRows
// for the podcast sections exactly. `id` is accepted here (so the same shape can
// describe the row) but is NOT in the policy's updatableColumns — it travels in
// the op's `match`, never `values`.
export const podcastsInsertSchema = z
  .object({
    id: z.string().uuid(),
    description: z.string().nullish(),
    categories: z.array(z.string()).nullish(),
    // Freeform display-name tags (see constants/taxonomy.ts). Written by the same
    // section as `categories`, hence no separate updatable-column group.
    tags: z.array(z.string()).nullish(),
    social_links: z.array(podcastSocialLinkWriteSchema).nullish(),
  })
  .strict();

export const podcastsUpdateSchema = podcastsInsertSchema.partial();

export type PodcastsInsert = z.infer<typeof podcastsInsertSchema>;
export type PodcastsUpdate = z.infer<typeof podcastsUpdateSchema>;

// The columns the seeding/manage write path is allowed to UPDATE on podcasts.
// `id` is intentionally excluded — it identifies the row (match), it is not a
// value to write. Shared so the worker policy and any app-side guard agree.
export const PODCAST_UPDATABLE_COLUMNS = [
  "description",
  "categories",
  "tags",
  "social_links",
] as const;
