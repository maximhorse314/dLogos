import type { Podcast, PodcastHost } from "@/interfaces/podcast";
import type { TopicWithStatsRow } from "@/services/topics";

/**
 * The podcast page's gate: the one `podcasts` row by slug that answers the 404, the `<head>` and
 * the hero, with its hosts. Column names match `podcasts`, so the page maps it to a `Podcast`
 * exactly as it maps the Supabase row.
 */
export interface PodcastGate {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  hero_title: string | null;
  hero_description: string | null;
  image_url: string | null;
  seo_image_url: string | null;
  categories: string[] | null;
  tags: string[] | null;
  host: string | null;
  social_links: Podcast["social_links"];
  page_config: Podcast["page_config"] | null;
  feed_url: string | null;
  updated_at: string;
  author: { name?: string } | null;
  /** Primary first (`podcast_hosts.position`, then `created_at`). */
  hosts: PodcastHost[];
}

export interface PodcastSlugQuery {
  slug: string;
}

/** One show by its id (the gate resolves it from the slug). */
export interface PodcastSubject {
  podcastId: string;
}

/** The live numbers a page reads per request (`getPodcastCounts`). */
export interface PodcastCounts {
  /** Distinct nominees with at least one signature. */
  nominees: number;
  /** Every signature on the show, public and private (counted, never named). */
  votes: number;
  topics: number;
}

/** `get_podcast_page_bundle`'s `p_limits`: each section's first-page size; omitted → its default. */
export interface PodcastBundleLimitsInput {
  nominations?: number;
  topics?: number;
  media?: number;
  episodes?: number;
  hero_topics?: number;
}

export interface PodcastBundleSigner {
  id: string;
  image_url: string | null;
  x_handle: string | null;
  first_name: string | null;
  last_name: string | null;
}

/** One of a nominee's latest signatures; names and signer only when public. */
export interface PodcastBundleSignature {
  id: string;
  signer_id: string | null;
  first_name: string | null;
  last_name: string | null;
  is_public: boolean | null;
  created_at: string | null;
  source: string;
  content_url: string | null;
  signer: PodcastBundleSigner | null;
}

export interface PodcastBundleNomination {
  nominee_profile_id: string;
  slug: string;
  x_handle: string | null;
  total_count: number;
  period_count: number;
  first_signed_at: string | null;
  latest_signed_at: string | null;
  signatures: PodcastBundleSignature[];
}

export interface PodcastBundleMedia {
  id: string;
  podcast_id: string | null;
  x_handle: string | null;
  asset_url: string;
  asset_type: string;
  description: string | null;
  status: string;
  order: number;
  show_on_podcast: boolean;
  show_on_speaker: boolean;
  show_on_nomination: boolean;
  creator_id: string | null;
  approver_id: string | null;
  approved_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  submitter: { id: string; first_name: string | null; last_name: string | null; x_handle: string | null; image_url: string | null; slug: string } | null;
}

export interface PodcastBundleTopFan {
  signer_id: string;
  points: number;
  first_name: string | null;
  last_name: string | null;
  x_handle: string | null;
  image_url: string | null;
}

export interface PodcastBundleEpisode {
  id: string;
  guid: string;
  title: string;
  description: string | null;
  date_published: string | null;
  duration_seconds: number | null;
  audio_url: string | null;
  episode_url: string | null;
  image_url: string | null;
  slug: string;
  categories: string[] | null;
  tags: string[] | null;
  youtube_url: string | null;
}

/**
 * `get_podcast_page_bundle`'s JSON, key for key: `podcast` is the whole row (`to_jsonb`); each
 * section's keys are present only when the section is visible in `page_config`.
 */
export interface PodcastPageBundle {
  podcast: Record<string, unknown>;
  field_counts: { field: string | null; nomination_count: number }[];
  nomination_signatures_count: number;
  topics_count: number;
  limits: Required<PodcastBundleLimitsInput>;
  hero_flags: {
    show_stats: boolean;
    show_stat_nominations: boolean;
    show_stat_votes: boolean;
    show_stat_questions: boolean;
    show_activity_feed: boolean;
    show_topics_questions: boolean;
  };
  hero_topics?: TopicWithStatsRow[];
  nominations?: PodcastBundleNomination[];
  total_nominees?: number;
  topics?: TopicWithStatsRow[];
  total_topics?: number;
  total_statements?: number;
  total_questions?: number;
  media?: PodcastBundleMedia[];
  total_media?: number;
  top_fans?: PodcastBundleTopFan[];
  episodes?: PodcastBundleEpisode[];
  total_episodes?: number;
}

/** A "You Might Also Like" card's facts for one show (`listPodcastCardsBySlug`). */
export interface PodcastCard {
  /** The stored artwork URL, as stored. */
  imageUrl: string | null;
  /** The display string of the show's hosts (trigger-derived). */
  host: string | null;
  /** Distinct nominees with at least one signature. */
  nominees: number;
  /** Every signature on the show, public and private (counted, never named). */
  votes: number;
}

/** One person with Admin Hub access to a podcast (a `podcast_managers` row). */
export interface PodcastManager {
  id: string;
  email: string;
  addedByEmail: string;
  createdAt: string;
}

/**
 * Who is looking at a podcast's hub. `admin` is a dLogos address (every page); `manager` is a
 * `podcast_managers` row for THIS podcast (its page and its nomination pages only).
 */
export type HubViewer = "admin" | "manager";

/** One submission to a podcast event's question form, as the host's list and CSV show it. */
export interface PanelFormResponse {
  id: string;
  name: string;
  email: string;
  occupation: string | null;
  involvement: string[];
  context: string | null;
  question: string | null;
  questionFor: string | null;
  source: "page" | "widget";
  createdAt: string;
}

/** A show a profile hosts (podcast_hosts → podcasts), for the speaker page's "Hosts …" line. */
export interface HostedPodcast {
  id: string;
  name: string;
  slug: string;
  image_url: string | null;
}
