import { Profile, UserIdentity } from "./petition";
import type { NominationBadge } from "@/services/nominations";

export type NominationStatus = "accepted" | "contacted" | "scheduled" | "appeared";

export const SECTION_IDS = [
  "community_highlights",
  "guest_suggestions",
  "topics_questions",
  "latest_episodes",
  "dive_deeper",
  "spotlight",  // V3: featured episode section
  "top_fans",   // V3: top fans leaderboard (distinct from community_highlights activity feed)
  "share",      // V3: inline "Share this podcast" section (cards + platform buttons)
  "activity_chiron", // V3: Kairon, the show's live activity band
  "spin",       // V3: the show's own Spin (the show held, guests spinning)
  "swipe",      // V3: the show's own Swipe deck
] as const;

export type SectionId = typeof SECTION_IDS[number];

export interface PodcastPageSection {
  id: SectionId;
  visible: boolean;
  order: number;
}

export type SimilarPod = Required<Pick<Podcast, "slug" | "name" | "description" | "image_url" | "host">>;

export interface PodcastPageConfig {
  hero: {
    // V2 legacy (all stats on/off)
    show_stats: boolean;
    // V3 individual stat cells (default true when absent)
    show_stat_nominations?: boolean;
    show_stat_votes?: boolean;
    show_stat_questions?: boolean;
    show_stat_fans?: boolean;
    // Hero preview cards
    show_top_nominees: boolean;
    show_activity_feed: boolean;
    activity_feed_speed?: number; // px/s, default 30
    show_topics_questions?: boolean; // Topics & Questions preview card (V3)
    show_top_fans?: boolean;         // Top Fans preview card (V3)
    // Reorderable hero sub-sections (V3): controls order and section-level visibility
    hero_sections?: Array<{ id: "stats" | "activity_feed"; visible: boolean; order: number }>;
  };
  sections: PodcastPageSection[];
  featured_episode_guids?: string[];
  /** Snapshot of the featured episode's metadata — stored so we don't need to search a limited RSS list */
  featured_episode_snapshot?: RssEpisode;
  page_variant?: string | null; // Which page component to render (null = default V2, 'v3' = V3 prototype)
  spotlight_data?: {
    insights: Array<{ text: string; tags: string[] }>;
    unansweredQuestions: Array<{ text: string }>;
  };
  similar_pods?: SimilarPod[];
  /** Pledge flow configuration */
  pledge_enabled?: boolean;
  pledge_amounts?: number[];       // cents, default [500,1000,2500,5000,10000,25000]
  pledge_description?: string;
  /** BLD-2138: show the "Boost this campaign" widget on guest nomination pages */
  boost_enabled?: boolean;
}

/** One host of a show: a `podcast_hosts` row joined to its profile (BLD-2543). */
export interface PodcastHost {
  /** podcast_hosts.id */
  id: string;
  profile_id: string;
  /** 0 = primary host. */
  position: number;
  name: string;
  slug: string;
  x_handle: string | null;
  image_url: string | null;
}

export interface PodcastBase {
  id: string;
  name: string;
  slug: string;
  description?: string;
  image_url?: string;
  seo_image_url?: string;
}

export interface Podcast extends PodcastBase {
  total_episodes_count?: number;
  itunes_id?: number;
  created_at?: string;
  updated_at?: string;
  top_nominees?: PodcastNomination[];
  followers_count?: number;
  episodes?: PodcastEpisode[];
  relevance_score?: number;
  featured_index?: number;
  _highlight?: {
    name?: string[];
    description?: string[];
  };
  categories?: string[];
  /** Freeform taxonomy tags (constants/taxonomy.ts), written by the same admin section
   *  as `categories`. transformDbToPodcast whitelists fields, so this must stay listed
   *  there too or the column is silently dropped from every API response. */
  tags?: string[];
  spotify_rank?: number;
  nominations_count?: number; // total nominations for this podcast
  votes_count?: number; // total votes for this podcast
  nomination_comments_count?: number; // count of nominations with why_nominated (not null)
  vote_comments_count?: number; // count of votes with comment (not null)

  // Period-based counts (on-demand, based on API request)
  votes_count_period?: number; // votes within the requested period
  nominations_count_period?: number; // nominations within the requested period
  period_days?: number; // the period (in days) that was requested
  website_url?: string; // Official website URL
  source?: "manual" | "external" | "rss" | "api" | "batch_import"; // Source of how the podcast was added
  author?: {
    name?: string;
    email?: string;
  };
  feed_last_updated_time?: number; // The channel-level pubDate for the feed
  link?: string; // The channel-level link in the feed
  last_http_status?: number; // Last http status code when pulling this feed
  is_dead?: boolean; // Whether the feed is marked as dead after errors
  content_type?: string; // Content-Type header from last feed pull
  feed_url?: string; // Current feed URL
  original_feed_url?: string; // Original feed URL before changes
  owner?: {
    email?: string;
    name?: string;
  }; // Channel-level owner element
  newest_episode_pub_at?: string; // Time the most recent episode was published
  language?: string; // Channel-level language specification
  oldest_episode_pub_at?: string; // Time the oldest episode was published
  pi_popularity_score?: number; // Popularity score from podcast index (0-9)
  pi_priority_score?: number; // How often feed is checked (-1 to 5)
  pi_update_frequency?: number; // Update frequency based on episode intervals (1-9)
  pi_chash?: string; // MD5 hash of current feed content
  /** Display string of the hosts' names. Derived from `podcast_hosts` by a DB trigger
   *  once the show has linked hosts (else feed/legacy text); never write it. */
  host?: string;
  /** The show's hosts as dLogos profiles, primary first. Present where the read embeds
   *  `podcast_hosts` (lib/podcast/hosts.ts); absent elsewhere. */
  hosts?: PodcastHost[];
  social_links?: Array<{ name: string; url: string; platform?: string; custom_icon_url?: string }> | null; // Optional hero social links
  hero_title?: string | null; // Optional hero title override
  hero_description?: string | null; // Optional hero description override
  page_config?: PodcastPageConfig | null; // Per-podcast page layout configuration
}

export interface PodcastEpisode {
  id: string;
  podcast_id: string;
  name: string;
  description?: string;
  date_published?: number;
  duration?: number;
  audio_url?: string;
  image_url?: string;
  created_at: string;
  updated_at: string;
}

/** Episode parsed from a podcast's RSS/Atom feed (no database storage). */
export interface RssEpisode {
  guid: string;
  title: string;
  description?: string;
  date_published?: string;
  duration?: number;
  audio_url?: string;
  episode_url?: string;
  image_url?: string;
  /** Podcasting-2.0 <podcast:transcript> url, when present. */
  transcript_url?: string;
  /** MIME type of the transcript (e.g. "application/srt", "text/vtt"). */
  transcript_mime?: string;
  /** Canonical episode-page slug — only present once the episode is synced to the DB (episodes-rss table-first path). */
  slug?: string;
  /** Seeded per-episode categories (episodes.categories). Present only for DB-synced
   *  episodes; a purely-RSS episode has none. Rendered via TaxonomyChips. */
  categories?: string[];
  /** Seeded per-episode freeform tags (episodes.tags), written by the same section as
   *  `categories` and rendered in the same flattened chip row. The episodes-rss route
   *  assembles its response field-by-field, so this must stay listed in BOTH its select
   *  and both of its mapping sites. */
  tags?: string[];
  /** episodes.id (UUID) — only present once synced to the DB; enables card-level saves. */
  id?: string;
  /** True when the episode has an AI breakdown (transcript ready + takeaways rows). Only set on the table-synced path; false for live-RSS. */
  has_breakdown?: boolean;
  /** Resolved full-episode video. Null until the resolver has found one. */
  youtube_url?: string | null;
}

export interface PodcastNomination {
  podcast_id: string;
  x_handle: string;
  /** canonical profile slug (additive, from the consolidated identity model) */
  slug?: string | null;
  nominee_profile_id?: string | null;
  status: NominationStatus;
  status_url?: string;
  status_note?: string;
  /** What the status badge shows: the admin's status and the detected appearance (`nominationBadge`). */
  badge?: NominationBadge | null;
  /** Nomination-level freeform tags (podcast_nomination_metadata.tags). */
  nomination_tags?: string[];
  votes_count?: number;
  votes_count_period?: number; // Votes within a specified time period (e.g., last 7 days for trending)
  /**
   * This nomination's public pledge position, ABSENT when it has none (P6a U3).
   * Both figures or neither (D7). Snake_case because it is the wire shape
   * `GET /api/v2/podcasts/[id]/nominations` returns, counted through
   * `pledge_counts_publicly` -- a statement about money that names nobody.
   */
  pledge_total_cents?: number;
  pledge_backer_count?: number;
  /** The public boost position — same absent-at-zero, both-or-neither shape. */
  boost_total_cents?: number;
  boost_backer_count?: number;
  first_vote_at?: string; // Timestamp of the first vote for this nomination
  why_nominated?: string;
  image_url?: string;

  // voter details
  voter?: UserIdentity;

  // nominee details
  nominee?: UserIdentity;

  // podcast details
  podcast?: PodcastBase;

  // votes
  votes?: PodcastNominationVote[];
}

export interface PodcastNominationVote {
  id: string;
  podcast_id: string;
  x_handle: string;
  voter_id: string;
  comment?: string;
  field?: string;
  has_warm_connection?: boolean;
  warm_connection_details?: string;
  created_at: string;
  updated_at: string;
  source: "app" | "x";
  content_url?: string;
  image_url?: string;

  // voter details
  voter?: UserIdentity;

  // podcast details
  podcast?: PodcastBase;

  // nominee details
  nominee?: UserIdentity;
}

export interface PodcastFavorite {
  id: string;
  podcast_id: string;
  profile_id: string;
  created_at: string;
  updated_at: string;
  podcast?: {
    id: string;
    name: string;
    slug: string;
    image_url?: string;
  };
}

export interface PodcastMoment {
  id: string;
  podcast_id: string;
  fan_id: string;
  asset_url?: string;
  status: "pending" | "approved" | "rejected";
  why_submitted?: string;
  created_at: string;
  updated_at: string;
}

export interface PodcastEmbeddedMedia {
  id: string;
  podcast_id: string | null;
  x_handle: string | null;
  asset_url: string;
  description?: string | null;
  status: "pending" | "approved" | "rejected";
  order: number;
  creator_id?: string | null;
  approver_id?: string | null;
  approved_at?: string | null;
  show_on_podcast: boolean;
  show_on_speaker: boolean;
  show_on_nomination: boolean;
  asset_type: "media" | "link";
  created_at: string;
  updated_at: string;
  /**
   * Who submitted this clip/link — a LEFT JOIN on `creator_id`, present only
   * when it resolves to a real profile (admin/AI-seeded rows have none).
   * Shaped like nominations' `signatures[].signer` plus `slug`, so the
   * component can render a "submitted by" line without a client-side profile
   * fetch. Populated by `get_podcast_page_bundle` (SSR page 1) and by
   * GET /api/v2/embedded-media (page 2+ "Show more").
   */
  submitter?: {
    id: string;
    first_name: string | null;
    last_name: string | null;
    x_handle: string | null;
    image_url: string | null;
    slug: string | null;
  } | null;
}

// Topic interfaces (for podcast nomination topics/questions)
export interface Topic {
  id: string;
  type: "statement" | "question";
  title: string;
  description?: string;
  nomination_id?: string;
  podcast_id?: string;
  speaker_x_handle?: string;
  source_url?: string | null;
  creator_id: string;
  created_at: string;
  updated_at: string;
  is_featured?: boolean;
  /** Per-topic taxonomy. Merged in by the topics route (attachIsFeatured) because the
   *  get_topics_with_stats RPC does not return these columns. */
  categories?: string[];
  tags?: string[];
  source?: string; // 'ai' for AI-suggested/seeded, undefined for user-submitted
  // Computed fields from RPC
  votes_count?: number;
  votes_count_period?: number; // votes within trending period
  comments_count?: number;
  has_voted?: boolean;
  creator?: UserIdentity;
  voters?: UserIdentity[];
}

export interface TopicVote {
  id: string;
  topic_id: string;
  voter_id: string;
  created_at: string;
  updated_at: string;
  // Joined data
  voter?: UserIdentity;
}

export interface TopicComment {
  id: string;
  topic_id: string;
  parent_id?: string | null;
  author_id: string;
  content: string;
  created_at: string;
  updated_at: string;
  // Joined data
  author?: UserIdentity;
  replies?: TopicComment[];
}

// Nomination share tracking
export type SharePlatform = "x" | "facebook" | "whatsapp" | "telegram" | "text" | "native" | "copy_link";

export interface NominationShare {
  id: string;
  podcast_id: string;
  x_handle: string;
  sharer_id: string;
  platform: SharePlatform;
  created_at: string;
  updated_at: string;
  // Joined data
  sharer?: UserIdentity;
}

export interface TopicShare {
  id: string;
  topic_id: string;
  sharer_id: string;
  platform: SharePlatform;
  created_at: string;
  // Joined data
  sharer?: UserIdentity;
  topic?: Topic;
}

// Taddy API interfaces
export interface TaddyPodcast {
  uuid: string;
  name: string;
  description: string;
  imageUrl: string;
  totalEpisodesCount?: number;
  itunesId?: string;
  genres?: string[];
  hash?: string;
  childrenHash?: string;
  popularityRank?: string;
}

export interface TaddyEpisode {
  uuid: string;
  name: string;
  description?: string;
  datePublished?: number;
  duration?: number;
  audioUrl?: string;
  imageUrl?: string;
}

// Podchaser API interfaces
export interface PodchaserPodcast {
  id: string;
  title: string;
  description?: string;
  imageUrl?: string;
  numberOfEpisodes?: number;
  applePodcastsId?: number;
  webUrl?: string;
  categories?: PodchaserCategory[];
  author?: {
    name?: string;
    email?: string;
  };
  rssUrl?: string;
}

export interface PodchaserEpisode {
  id: string;
  title: string;
  description?: string;
  addedDate?: string;
  length?: number;
  audioUrl?: string;
  imageUrl?: string;
}

export interface PodchaserCategory {
  title: string;
  slug: string;
}

// Common provider response interfaces
export interface ProviderPodcastResponse {
  podcasts: Podcast[];
  total_count?: number;
  next_page?: string | number;
  has_more?: boolean;
}

export interface ProviderEpisodeResponse {
  episodes: PodcastEpisode[];
  total_count?: number;
  next_page?: string | number;
  has_more?: boolean;
}

// Provider configuration
export interface PodcastProviderConfig {
  name: string;
  enabled: boolean;
  priority: number; // Lower number = higher priority
  rate_limit?: {
    requests_per_minute?: number;
    requests_per_hour?: number;
    requests_per_day?: number;
  };
  cache_ttl?: number; // Cache time-to-live in seconds
}

// Search and filter interfaces
export interface PodcastSearchFilters {
  categories?: string[];
  min_episode_count?: number;
  max_episode_count?: number;
  language?: string;
  country?: string;
  date_range?: {
    start?: string;
    end?: string;
  };
  duration_range?: {
    min_minutes?: number;
    max_minutes?: number;
  };
}

export interface PodcastSortOptions {
  field: "popularity" | "recent" | "alphabetical" | "episode_count" | "rating";
  direction: "asc" | "desc";
}
