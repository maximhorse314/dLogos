import type { ZodType } from "zod";
import { topicsInsertSchema, topicsUpdateSchema, catalystsInsertSchema, catalystsUpdateSchema, whyThisMattersInsertSchema, whyThisMattersUpdateSchema, podcastEmbeddedMediaInsertSchema, podcastEmbeddedMediaUpdateSchema, nominationUpdatesInsertSchema, nominationUpdatesUpdateSchema, podcastsInsertSchema, podcastsUpdateSchema, PODCAST_UPDATABLE_COLUMNS, PodcastPageConfigPatchSchema, podcastHostsInsertSchema, podcastHostsUpdateSchema, PODCAST_HOSTS_UPDATABLE_COLUMNS, profilesInsertSchema, profilesUpdateSchema, PROFILE_UPDATABLE_COLUMNS, ProfilePageConfigPatchSchema, episodesInsertSchema, episodesUpdateSchema, EPISODE_UPDATABLE_COLUMNS, episodeTakeawaysInsertSchema, episodeTakeawaysUpdateSchema, EPISODE_TAKEAWAY_UPDATABLE_COLUMNS, episodeChaptersInsertSchema, episodeChaptersUpdateSchema, EPISODE_CHAPTER_UPDATABLE_COLUMNS, episodeClaimsInsertSchema, episodeClaimsUpdateSchema, EPISODE_CLAIM_UPDATABLE_COLUMNS, pollsInsertSchema, pollsUpdateSchema, POLLS_UPDATABLE_COLUMNS, pollOptionsInsertSchema, pollOptionsUpdateSchema, POLL_OPTIONS_UPDATABLE_COLUMNS } from "@/schemas/admin-ops";

export type WriteAction = "insert" | "upsert" | "update" | "merge" | "delete";

export interface TablePolicy {
  actions: readonly WriteAction[];
  insertSchema: ZodType;
  updateSchema: ZodType;
  updatableColumns?: readonly string[];
  matchableColumns: readonly string[];
  /** Schema a `merge` action's `patch` is validated against (JSONB shallow-merge). */
  mergeSchema?: ZodType;
}

export const WRITE_TABLE_POLICY: Record<string, TablePolicy> = {
  // Polls are written by the generator and edited by an admin. `slug` is absent
  // from the updatable columns on purpose: a permalink is minted once, and an
  // edit that rewrote it would break every link already shared.
  polls: {
    actions: ["insert", "update"],
    insertSchema: pollsInsertSchema,
    updateSchema: pollsUpdateSchema,
    updatableColumns: POLLS_UPDATABLE_COLUMNS,
    matchableColumns: ["id", "slug", "generation_id"],
  },
  poll_options: {
    actions: ["insert", "update", "delete"],
    insertSchema: pollOptionsInsertSchema,
    updateSchema: pollOptionsUpdateSchema,
    updatableColumns: POLL_OPTIONS_UPDATABLE_COLUMNS,
    matchableColumns: ["id", "poll_id"],
  },
  // NOTE on the *_profile_id match columns below: nominee/speaker identity is the
  // profile id, and the handle is a trigger-derived attribute that is NULL for an
  // X-less nominee — so matching by handle silently misses those rows. Every
  // nominee-scoped table therefore allows matching by profile id; the handle
  // columns stay matchable for the app's not-yet-migrated save path
  // (see docs/tech-debt.md).
  topics: {
    actions: ["insert", "update", "delete"],
    insertSchema: topicsInsertSchema,
    updateSchema: topicsUpdateSchema,
    matchableColumns: ["id", "podcast_id", "speaker_profile_id", "speaker_x_handle", "creator_id", "source", "nomination_id"],
  },
  nomination_catalysts: {
    actions: ["insert", "upsert", "update", "delete"],
    insertSchema: catalystsInsertSchema,
    updateSchema: catalystsUpdateSchema,
    matchableColumns: ["id", "podcast_id", "nominee_profile_id", "x_handle", "created_by", "name"],
  },
  podcast_nomination_metadata: {
    actions: ["upsert", "update"],
    insertSchema: whyThisMattersInsertSchema,
    updateSchema: whyThisMattersUpdateSchema,
    // Listed inline rather than derived from a shared constant (unlike podcasts /
    // profiles), so a new writable column here must be added in BOTH this list and the
    // row schema above — omitting it makes the worker reject the op silently.
    updatableColumns: ["why_this_matters", "sources", "custom_title", "page_config", "tags"],
    matchableColumns: ["id", "podcast_id", "nominee_profile_id", "x_handle"],
  },
  podcast_embedded_media: {
    actions: ["insert", "update", "delete"],
    insertSchema: podcastEmbeddedMediaInsertSchema,
    updateSchema: podcastEmbeddedMediaUpdateSchema,
    matchableColumns: ["id", "podcast_id", "nominee_profile_id", "x_handle", "asset_url", "creator_id", "show_on_nomination"],
  },
  nomination_updates: {
    actions: ["insert", "update", "delete"],
    insertSchema: nominationUpdatesInsertSchema,
    updateSchema: nominationUpdatesUpdateSchema,
    matchableColumns: ["id", "podcast_id", "nominee_profile_id", "x_handle", "author_id"],
  },
  // Podcast-page content seeding/manage: single-row UPDATEs of the editable
  // content fields only, matched by id. No insert/delete (we never create or
  // remove podcast rows through seeding).
  podcasts: {
    // `update` writes top-level columns; `merge` shallow-merges a patch into the
    // page_config JSONB (distinct top-level keys per section → no clobber).
    actions: ["update", "merge"],
    insertSchema: podcastsInsertSchema,
    updateSchema: podcastsUpdateSchema,
    updatableColumns: PODCAST_UPDATABLE_COLUMNS,
    matchableColumns: ["id"],
    mergeSchema: PodcastPageConfigPatchSchema,
  },
  // A show's hosts (the podcast "Hosts" manage section): add, reorder and remove links
  // to profiles, one row at a time. Matched by `id`; `podcast_id` / `profile_id` are
  // matchable so a write can be scoped to one show or one person. podcasts.host is
  // derived from these rows by a DB trigger (tg_podcast_hosts_sync_host).
  podcast_hosts: {
    actions: ["insert", "update", "delete"],
    insertSchema: podcastHostsInsertSchema,
    updateSchema: podcastHostsUpdateSchema,
    updatableColumns: PODCAST_HOSTS_UPDATABLE_COLUMNS,
    matchableColumns: ["id", "podcast_id", "profile_id"],
  },
  // Speaker-page content seeding/manage: single-row UPDATEs of the editable
  // profile content fields only (bio / social_links), matched by id, plus a
  // `merge` shallow-merge into the page_config JSONB (the speaker page_layout
  // section's section visibility/order/title). No insert/delete (we never create
  // or remove profile rows through seeding). The "What People Are Saying" section
  // writes podcast_embedded_media (above), not this table.
  profiles: {
    actions: ["update", "merge"],
    insertSchema: profilesInsertSchema,
    updateSchema: profilesUpdateSchema,
    updatableColumns: PROFILE_UPDATABLE_COLUMNS,
    matchableColumns: ["id"],
    mergeSchema: ProfilePageConfigPatchSchema,
  },
  // Per-episode taxonomy seeding (categories/tags), the featured-episode flag and the
  // admin-edited AI summary. Unlike the podcasts/profiles entries above, a job may carry
  // MANY update ops (one per episode of the batch it classified), which is why `id` must
  // be matchable — podcast_id alone would rewrite every episode of the show with one
  // episode's answer. `podcast_id` is also how the featured-episode section clears the
  // show's flag before setting it on its pick (the ops of one job run in order).
  // `guid` stays matchable for callers addressing an episode by its feed identity. No
  // insert/delete: episodes are created by the RSS sync (syncPodcastEpisodes) and never
  // by seeding.
  episodes: {
    actions: ["update"],
    insertSchema: episodesInsertSchema,
    updateSchema: episodesUpdateSchema,
    updatableColumns: EPISODE_UPDATABLE_COLUMNS,
    matchableColumns: ["id", "podcast_id", "guid"],
  },
  // An episode's breakdown rows, as the admin Manage flow edits them (the featured
  // episode's takeaways / chapters / claims): insert, update and delete one row at a
  // time, matched by id. `episode_id` is matchable so an edit can be scoped to the
  // episode it belongs to. The worker's own breakdown/factcheck jobs write these tables
  // directly, not through this path.
  episode_takeaways: {
    actions: ["insert", "update", "delete"],
    insertSchema: episodeTakeawaysInsertSchema,
    updateSchema: episodeTakeawaysUpdateSchema,
    updatableColumns: EPISODE_TAKEAWAY_UPDATABLE_COLUMNS,
    matchableColumns: ["id", "episode_id"],
  },
  episode_chapters: {
    actions: ["insert", "update", "delete"],
    insertSchema: episodeChaptersInsertSchema,
    updateSchema: episodeChaptersUpdateSchema,
    updatableColumns: EPISODE_CHAPTER_UPDATABLE_COLUMNS,
    matchableColumns: ["id", "episode_id"],
  },
  episode_claims: {
    actions: ["insert", "update", "delete"],
    insertSchema: episodeClaimsInsertSchema,
    updateSchema: episodeClaimsUpdateSchema,
    updatableColumns: EPISODE_CLAIM_UPDATABLE_COLUMNS,
    matchableColumns: ["id", "episode_id"],
  },
};

export function getTablePolicy(table: string): TablePolicy | undefined {
  return WRITE_TABLE_POLICY[table];
}
