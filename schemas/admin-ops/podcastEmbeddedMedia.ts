import { z } from "zod";

// Insert schema for podcast_embedded_media rows. The field set matches
// seedSectionRegistry.formatRows for embedded_media exactly (.strict()).
//
// Nominee/speaker identity is `nominee_profile_id`; `x_handle` is a derived
// attribute the tg_sync_content_nominee_profile trigger fills in from the
// profile, and is NULL for an X-less nominee. Prefer sending the profile id
// alone — sending both forces the trigger's "must agree" branch.
//
// x_handle is NULLABLE: nomination/speaker media is nominee-scoped, but
// PODCAST-LEVEL media (clips_highlights / deep_dives, show_on_podcast=true) has
// no nominee at all. The DB allows it (CHECK requires x_handle only when
// show_on_nomination).
//
// nominee_profile_id is nullable for that same podcast-level case: a row with
// NEITHER identity is legitimate here (unlike the nomination-content tables, so
// no requireNomineeIdentity refine).
//
// podcast_id is ALSO nullable: SPEAKER-level media ("What People Are Saying" on a
// speaker page, show_on_speaker=true) is podcast-agnostic — it is keyed by the
// speaker profile with podcast_id NULL (the DB CHECK requires podcast_id only
// when show_on_podcast/show_on_nomination). Podcast/nomination callers always send
// a podcast_id, so this is purely additive for them.
export const podcastEmbeddedMediaInsertSchema = z
  .object({
    podcast_id: z.string().uuid().nullish(),
    nominee_profile_id: z.string().uuid().nullish(),
    x_handle: z.string().min(1).nullish(),
    asset_url: z.string().url().max(500),
    description: z.string().nullish(),
    order: z.number().int(),
    status: z.enum(["pending", "approved", "rejected"]),
    asset_type: z.enum(["media", "link"]),
    show_on_podcast: z.boolean(),
    show_on_speaker: z.boolean(),
    show_on_nomination: z.boolean(),
    creator_id: z.string().uuid().nullish(),
    approver_id: z.string().uuid().nullish(),
    approved_at: z.string().nullish(),
  })
  .strict();

export const podcastEmbeddedMediaUpdateSchema = podcastEmbeddedMediaInsertSchema.partial();

export type PodcastEmbeddedMediaInsert = z.infer<typeof podcastEmbeddedMediaInsertSchema>;
export type PodcastEmbeddedMediaUpdate = z.infer<typeof podcastEmbeddedMediaUpdateSchema>;
