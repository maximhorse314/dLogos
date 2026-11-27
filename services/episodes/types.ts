import type { PledgeOfferInput } from "@/services/pledges/beneficiaryReads";
import type { Episode, EpisodeRatingSummary, EpisodeReview } from "@/interfaces/episode";
import type { FeaturedChapter, FeaturedClaim, FeaturedTakeaway } from "@/schemas/featuredEpisode";

/** The show behind an episode page: what its nav, hero and catalog sync need. */
export interface EpisodeGatePodcast {
  id: string;
  slug: string;
  name: string;
  image_url: string | null;
  feed_url: string | null;
  last_episodes_synced_at: string | null;
  episode_auto_process: boolean;
}

/**
 * The episode page's gate: the show by slug and its episode by `(podcast_id, slug)`, in one
 * round trip. `episode: null` is a show whose catalog has no such episode (yet).
 */
export interface EpisodeGate {
  podcast: EpisodeGatePodcast;
  episode: Episode | null;
}

export interface EpisodeSlugPair {
  podcastSlug: string;
  episodeSlug: string;
}

/** One episode by its id (the gate resolves it from the slugs). */
export interface EpisodeSubject {
  episodeId: string;
}

/** The live numbers the page reads per request (`getEpisodeCounts`). */
export interface EpisodeCounts {
  favorites: number;
  watchlist: number;
  /** Fan comments (`episode_comments`), replies included. */
  notes: number;
  rating: EpisodeRatingSummary;
}

// ─── The page's reads ───────────────────────────────────────────────────────

export interface EpisodeTakeaway {
  text: string;
  tags: string[];
  position: number;
  /** Moment anchor for jump-to-moment; null for legacy/ungrounded rows. */
  start_ms: number | null;
}

export interface EpisodeChapter {
  title: string;
  start_ms: number;
  position: number;
}

export type EpisodeClaimVerdict = "verified" | "context" | "disputed";

export interface EpisodeClaim {
  claim: string;
  verdict: EpisodeClaimVerdict;
  explanation: string;
  source_name: string;
  source_url: string;
  /** Moment anchor for jump-to-moment; null when the claim isn't grounded to a timestamp. */
  start_ms: number | null;
  position: number;
}

/** Takeaways, chapters and fact-checked claims, each in position order. */
export interface EpisodeBreakdown {
  takeaways: EpisodeTakeaway[];
  chapters: EpisodeChapter[];
  claims: EpisodeClaim[];
}

/** A top nominee surfaced under "Keep the conversation going". */
export interface EpisodeFollowUp {
  profileSlug: string;
  xHandle: string | null;
  name: string;
  imageUrl: string | null;
  pitch: string | null;
  votes: number;
}

export interface EpisodeRatings extends EpisodeRatingSummary {
  /** Written reviews, newest first (20). */
  reviews: EpisodeReview[];
}

export interface CampaignGuest {
  /** The guest's profile slug; null → no link. */
  slug: string | null;
  name: string | null;
  imageUrl: string | null;
}

/** One comment of the discussion as the service reads it (the page adds its "3h ago"). */
export interface EpisodeCommentRow {
  id: string;
  content: string;
  timestamp_ms: number | null;
  parent_comment_id: string | null;
  created_at: string;
  likes_count: number;
  author: {
    id: string;
    name: string | null;
    username: string | null;
    /** Linked by slug (the profile page is slug-only). */
    slug: string | null;
    image_url: string | null;
    /** The commenter's own star rating of this episode. */
    rating: number | null;
  };
}

export interface MoreEpisode {
  id: string;
  slug: string;
  title: string;
  image_url: string | null;
  duration_seconds: number | null;
}

/** The viewer's own state on one episode. */
export interface ViewerEpisodeState {
  favorite: boolean;
  watchlist: boolean;
  myRating: { stars: number; review: string | null } | null;
  /** The composer's avatar. */
  me: { name: string | null; username: string | null; imageUrl: string | null } | null;
}

/** The episode page's content statement (`getEpisodePageContent`). */
export interface EpisodePageContent {
  breakdown: EpisodeBreakdown;
  ratings: EpisodeRatings;
  comments: EpisodeCommentRow[];
  campaignGuest: CampaignGuest | null;
}

/** The episode page's onward statement (`getEpisodePageOnward`): its last two sections. */
export interface EpisodePageOnward {
  followUps: EpisodeFollowUp[];
  moreEpisodes: MoreEpisode[];
  /** The follow-ups' pledge offers' facts by the nominee's slug (their Nominate's step), read in the same statement. */
  followUpOffers: Record<string, PledgeOfferInput>;
}

/** The viewer's own on an episode page (`getEpisodeViewer`). */
export interface EpisodeViewerBundle {
  state: ViewerEpisodeState;
  /** Which of the show's latest episodes (the "More from this show" page) the viewer has favorited. */
  favoriteEpisodeIds: string[];
  /** Which comments on the discussion's page the viewer has liked. */
  likedCommentIds: string[];
  /** The discussion as of now (a signed-in viewer's own comment shows at once). */
  comments: EpisodeCommentRow[];
}

// ─── Writes ─────────────────────────────────────────────────────────────────

/** Who writes: the verified viewer's profile (the identity cookie, through `guard`). */
export interface EpisodeActor {
  profileId: string;
}

export type SaveKind = "watchlist" | "favorite";

export interface PostedComment {
  id: string;
  content: string;
  timestamp_ms: number | null;
  parent_comment_id: string | null;
  created_at: string;
}

/** A report: `isNew` false when this fan had already reported the comment (idempotent). */
export interface CommentReport {
  isNew: boolean;
  commentId: string;
  content: string;
  authorName: string;
  episodeTitle: string;
  /** `/podcasts/<slug>/episodes/<slug>`. */
  episodePath: string;
}

export interface AskAnswer {
  answer: string;
  citations: Array<{ hms: string; seconds: number }>;
  model: string;
}

// ─── Saves ──────────────────────────────────────────────────────────────────

/** One row of a profile's watchlist: when it was saved, and the episode with its podcast. */
export interface WatchlistItem {
  created_at: string;
  episode: {
    id: string;
    slug: string;
    title: string;
    image_url: string | null;
    podcast: { slug: string; name: string; image_url: string | null } | null;
  };
}

/** A profile's rating of an episode, as its public shelf lists it. */
export interface ProfileEpisodeRating {
  stars: number;
  review: string | null;
  created_at: string;
  episode: { id: string; slug: string; title: string; podcast: { slug: string; name: string } };
}

/** A profile's comment on an episode (a reply included), as its public shelf lists it. */
export interface ProfileEpisodeComment {
  content: string;
  timestamp_ms: number | null;
  created_at: string;
  episode: { id: string; slug: string; title: string; image_url: string | null; podcast: { slug: string; name: string; image_url: string | null } };
}

/** A profile's public episode activity: hearted episodes, ratings and comments, newest first. */
export interface ProfileEpisodeActivity {
  favorites: WatchlistItem[];
  ratings: ProfileEpisodeRating[];
  notes: ProfileEpisodeComment[];
}

// ─── Featured episodes ──────────────────────────────────────────────────────

/**
 * A featured episode as the admin Manage flow edits it: the picker's fields plus its
 * whole breakdown. `start_ms` values are milliseconds; `model` says who wrote a claim.
 */
export interface FeaturedEpisodeForEdit {
  id: string;
  title: string;
  slug: string;
  date_published: string | null;
  transcript_status: string;
  /** Any takeaway or chapter exists: the worker's breakdown has run. */
  has_breakdown: boolean;
  ai_summary: string;
  takeaways: FeaturedTakeaway[];
  chapters: FeaturedChapter[];
  claims: FeaturedClaim[];
}

export interface FeaturedEpisodesForEdit {
  episodes: FeaturedEpisodeForEdit[];
}

// ─── The worker pipeline ────────────────────────────────────────────────────

/**
 * One derived answer to "where is this episode in the pipeline?", shared by the partner submit
 * and poll and the admin's breakdown status, so they never disagree. The pipeline is the worker
 * chain: `transcript` → `breakdown` (takeaways + chapters) → `factcheck` (claims, best-effort).
 * "ready" is transcript + breakdown; claims never gate it.
 */
export type EpisodeProcessingStatus = "not_started" | "queued" | "processing" | "failed" | "ready";

export type TranscriptStatus = "none" | "queued" | "ready" | "failed";

/** The latest job of each type. `error` is the worker's own text: admins only, never a partner. */
export interface EpisodeJobSummary {
  job_type: string;
  status: string;
  error: string | null;
}

export interface EpisodeProcessingState {
  status: EpisodeProcessingStatus;
  transcript_status: TranscriptStatus;
  has_breakdown: boolean;
  has_claims: boolean;
  jobs: EpisodeJobSummary[];
}

/** A breakdown request: `already` when a live job made it a no-op. */
export interface BreakdownRequest {
  queued: true;
  already: boolean;
}

/** The `episode_jobs.job_type` values (its CHECK constraint). */
export type EpisodeJobType = "transcript" | "breakdown" | "factcheck" | "speakers";
