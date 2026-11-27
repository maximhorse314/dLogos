// Hand-written FK map powering embedded selects in the query builder, e.g.
// from("nomination_signatures").select("*, signer:profiles!signer_id(...)").
// Postgrest resolves these from the real schema; we declare only what demo
// journeys use. When a table has TWO FKs to the same target (signatures point
// at profiles twice), selects must use the !fk hint, same as postgrest.
export interface ForeignKey {
  /** Target table. */
  references: string;
  /** Target column (almost always "id"). */
  column: string;
}

/** table -> { fkColumn -> target }. Extend as fixtures grow. */
export type RelationsMap = Record<string, Record<string, ForeignKey>>;

export const RELATIONS: RelationsMap = {
  // The /d/<alias> resolver embeds the target's current slugs.
  url_aliases: {
    podcast_id: { references: "podcasts", column: "id" },
    profile_id: { references: "profiles", column: "id" },
  },
  // Powers the podcast reads' `hosts:podcast_hosts(..., profile:profiles(...))` embed
  // (lib/podcast/hosts.ts) — a reverse embed from podcasts, then forward to profiles.
  podcast_hosts: {
    podcast_id: { references: "podcasts", column: "id" },
    profile_id: { references: "profiles", column: "id" },
  },
  nomination_catalysts: {
    // Powers the catalysts GET's catalyst_profile:profiles!catalyst_profile_id(...) embed.
    catalyst_profile_id: { references: "profiles", column: "id" },
    nominee_profile_id: { references: "profiles", column: "id" },
    podcast_id: { references: "podcasts", column: "id" },
  },
  nomination_signatures: {
    signer_id: { references: "profiles", column: "id" },
    nominee_profile_id: { references: "profiles", column: "id" },
    podcast_id: { references: "podcasts", column: "id" },
  },
  topics: {
    creator_id: { references: "profiles", column: "id" },
    speaker_profile_id: { references: "profiles", column: "id" },
    podcast_id: { references: "podcasts", column: "id" },
  },
  topic_votes: {
    topic_id: { references: "topics", column: "id" },
    voter_id: { references: "profiles", column: "id" },
  },
  topic_comments: {
    topic_id: { references: "topics", column: "id" },
    author_id: { references: "profiles", column: "id" },
  },
  podcast_embedded_media: {
    podcast_id: { references: "podcasts", column: "id" },
    nominee_profile_id: { references: "profiles", column: "id" },
    // Powers `.select("*, submitter:profiles!creator_id(...)")` — the
    // Community Highlights submitter-attribution join (GET /api/v2/
    // embedded-media and get_podcast_page_bundle's "media" key).
    creator_id: { references: "profiles", column: "id" },
  },
  podcast_nomination_metadata: {
    podcast_id: { references: "podcasts", column: "id" },
    nominee_profile_id: { references: "profiles", column: "id" },
  },
  nomination_boosts: {
    podcast_id: { references: "podcasts", column: "id" },
    nominee_profile_id: { references: "profiles", column: "id" },
    profile_id: { references: "profiles", column: "id" },
  },
  nomination_videos: {
    signature_id: { references: "nomination_signatures", column: "id" },
    podcast_id: { references: "podcasts", column: "id" },
  },
  campaign_signatures: {
    campaign_id: { references: "campaigns", column: "id" },
    signer_id: { references: "profiles", column: "id" },
  },
  campaign_videos: {
    campaign_id: { references: "campaigns", column: "id" },
    signature_id: { references: "campaign_signatures", column: "id" },
  },
  // The App Router sidebar's favorites loader (app/(app)/_lib/
  // sidebarFavorites.ts): `podcasts(...)` from a favorite, and
  // `episode:episodes(..., podcast:podcasts(...))` from an episode save —
  // the same embeds the podcast-favorites / episode-activity routes select
  // (GET /api/v2/podcast-favorites/[userId] also feeds the nominate flow's Favorites tab).
  podcast_favorites: {
    podcast_id: { references: "podcasts", column: "id" },
    profile_id: { references: "profiles", column: "id" },
  },
  episode_saves: {
    episode_id: { references: "episodes", column: "id" },
    profile_id: { references: "profiles", column: "id" },
  },
  episodes: {
    podcast_id: { references: "podcasts", column: "id" },
  },
  blog_posts: {
    category_id: { references: "blog_categories", column: "id" },
  },
  blog_post_tags: {
    post_id: { references: "blog_posts", column: "id" },
    tag_id: { references: "blog_tags", column: "id" },
  },
};
