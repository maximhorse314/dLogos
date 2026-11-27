// NOTE: The `author` shape uses `name` (display name, composed from first_name + last_name
// in API layer), `username`, and `image_url` — matching the actual `profiles` table columns
// (first_name, last_name, username, image_url) as confirmed by grep on pages/api/v2/*.

export interface Episode {
  id: string;
  podcast_id: string;
  guid: string;
  slug: string;
  title: string;
  description: string | null;
  /** AI-generated summary written by the worker; primary hero copy when present. */
  ai_summary?: string | null;
  date_published: string | null;
  duration_seconds: number | null;
  audio_url: string | null;
  episode_url: string | null;
  image_url: string | null;
  youtube_url: string | null;
  transcript_status: "none" | "queued" | "ready" | "failed";
  campaign_guest_profile_id: string | null;
  /** Seeded canonical category slugs (episodes.categories) — the per-episode
   *  taxonomy section writes these. Rendered via TaxonomyChips on the episode
   *  hero and on the podcast page's episode cards. NOTE the RSS-shaped episode
   *  type in interfaces/podcast.ts carries its own `categories`; this one is the
   *  DB row that loadEpisodePage returns whole. */
  categories?: string[];
  /** Freeform taxonomy tags (episodes.tags), written by the same section. */
  tags?: string[];
  /** Shown in the podcast page's Featured Episode section (the admin's pick; capped per podcast). */
  is_featured_on_pod?: boolean;
}

export interface EpisodeRatingSummary {
  average: number | null;
  count: number;
}

export interface EpisodeReview {
  id: string;
  stars: number;
  review: string | null;
  created_at: string;
  author: { id: string; name: string | null; username: string | null; image_url: string | null };
}

/** A fan comment on an episode (single-level threads), optionally anchored to a playback timestamp — distinct from TopicComment. */
export interface EpisodeComment {
  id: string;
  content: string;
  timestamp_ms: number | null;
  parent_comment_id: string | null;
  created_at: string;
  likes_count: number;
  liked_by_me: boolean;
  author: {
    id: string;
    name: string | null;
    username: string | null;
    image_url: string | null;
    /** The commenter's star rating of this episode, when they rated it. */
    rating: number | null;
  };
}
