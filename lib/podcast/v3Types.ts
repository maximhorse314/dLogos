// V3 Podcast Page — Type Definitions
import type { NominationStatus, PodcastHost } from "@/interfaces/podcast";
import type { TaxonomyChip } from "@/constants/taxonomyDisplay";
import type { NominationBadge } from "@/services/nominations";

// --- Hero & Identity ---
export type V3PlatformKey =
  | "website"
  | "x"
  | "youtube"
  | "apple"
  | "spotify"
  | "substack"
  | "rss"
  | "instagram"
  | "tiktok"
  | "linkedin"
  | "facebook"
  | "discord"
  | "twitch"
  | "pinterest"
  | "patreon"
  | "github"
  | "threads"
  | "bluesky"
  | "reddit"
  | "linktree"
  | "custom";

export interface V3SocialLink {
  name: string;
  url: string;
  platform: V3PlatformKey;
  /** For platform === "custom": a data URL or hosted URL for the icon image */
  customIconUrl?: string;
}

export interface V3PodcastMeta {
  name: string;
  /** Display string of the hosts (podcasts.host, else the feed author). */
  host: string;
  /** The linked hosts (podcast_hosts), primary first. Empty when none are linked. */
  hosts: PodcastHost[];
  hostImage: string;
  image: string;
  description: string;
  zeitgeistBio: string;
  heroTitle?: string | null;
  genreTags: string[];
  /** Freeform taxonomy tags (podcasts.tags), rendered alongside genreTags via TaxonomyChips. */
  tags?: string[];
  socialLinks: V3SocialLink[];
}

export interface V3Stats {
  guestNominations: number;
  totalVotes: number;
  totalPledged: number;
  questionsCovered: number;
  activeFans: number;
  ranking: number;
}

// --- Nominations ---
export interface V3NomineeVoter {
  name: string;
  handle: string;
  avatar: string;
  source: "app" | "x";
  contentUrl?: string | null;
}

export interface V3Nominee {
  rank: number;
  name: string;
  /** Display handle ("@name"); empty string for X-less nominees. NOT an identity —
   *  every X-less nominee shares the same "" value, so keying selection or filters
   *  on this collapses them all into one. */
  xHandle: string;
  /** Canonical profile slug — preferred identifier for guest links/keys. */
  slug?: string | null;
  /** Canonical identity (profiles.id). The only stable key for an X-less nominee,
   *  and what the topics API filters on (`speaker_profile_id`). */
  profileId?: string | null;
  image: string;
  /**
   * @deprecated No longer the displayed category source. Retained for the share
   * payload only (set to the first resolved category label). Use `categories`.
   */
  field: string;
  /**
   * Resolved category slugs shown in the leaderboard — podcasts.categories ∩
   * profiles.categories, falling back to their UNION when they share none, capped at
   * NOMINATION_DISPLAY_MAX_CATEGORIES. Derived on read via
   * resolveNominationCategories(); empty only when BOTH sides have no categories.
   * Optional only so legacy/mock V3Nominee constructors stay valid — the live
   * mappers always set it.
   */
  categories?: string[];
  /**
   * The chip row actually rendered: the derived categories AND the nomination tags,
   * flattened into one undifferentiated list (categories first) by
   * resolveDisplayTaxonomy. `categories` above is retained separately because the
   * leaderboard FILTER is category-only — tags are unbounded free text and would bloat
   * the filter dropdown, so display and filtering deliberately read different fields.
   */
  taxonomy?: TaxonomyChip[];
  voteCount: number;
  topicCount: number;
  trendDirection: "up" | "down" | "stable";
  trendDelta: number;
  nominationStatus?: NominationStatus;
  statusUrl?: string | null;
  statusNote?: string | null;
  /** The status badge (`NominationStatusBadge`): the admin's status and the detected appearance. */
  badge?: NominationBadge | null;
  isNew?: boolean;
  voters?: V3NomineeVoter[];
  /**
   * This nomination's public pledge position, ABSENT when it has none (P6a U3).
   *
   * Two optional scalars, not a nested object, for g87's reason: a read path
   * that re-assembles field by field drops an object silently, and the row then
   * renders empty forever while looking wired. BOTH OR NEITHER (D7) --
   * The money badges render from the amount alone; the count still rides for any surface that wants it.
   *
   * Counted through `pledge_counts_publicly`: a statement about MONEY, naming
   * nobody. The board's ROWS still name people, and they read a different
   * source with a different predicate.
   */
  pledgeTotalCents?: number;
  pledgeBackerCount?: number;
  /** The public boost position — same absent-at-zero, both-or-neither shape. */
  boostTotalCents?: number;
  boostBackerCount?: number;
}

// --- Topics & Questions ---
export interface V3FanUser {
  name: string;
  handle: string;
  avatar: string;
}

export interface V3Topic {
  id: string;
  text: string;
  type: "statement" | "question";
  upvotes: number;
  submitter: V3FanUser;
  guestContext?: string;
  tags: string[];
  createdAt: string;
  coveredIn?: { episodeTitle: string; guest: string; date: string };
  isNew?: boolean;
  isAiSuggested?: boolean;
  /** Flattened category+tag chips for this topic, rendered by TaxonomyChips. Distinct
   *  from `tags` above, which is a legacy free-string list. */
  taxonomy?: TaxonomyChip[];
}

// --- Activity ---
export interface V3Activity {
  id: string;
  type: "vote" | "topic" | "question" | "share" | "pledge" | "comment" | "video_testimonial";
  actor: V3FanUser;
  target?: string;
  detail?: string;
  createdAt: string;
  /** Client-injected boost activity — renders a blue ring + "Boosted" pill and
   *  a "boosted" verb. Kept as a flag (not a `type`) so the shared V3Activity
   *  union stays compatible with other surfaces' V3Activity types. */
  boosted?: boolean;
  /**
   * A boost's amount, in cents — the value the feed states on hover.
   *
   * The twin of `pledgeAmountCents` and deliberately NOT the same field: a boost
   * row is `{ type: "pledge", boosted: true }`, so one shared amount would make a
   * boost and a pledge indistinguishable to any reader of the row. Only ever set
   * alongside `boosted: true`.
   */
  boostAmountCents?: number;
  /**
   * A REAL pledge's total, in cents (P6a U5, P6-R1).
   *
   * Deliberately NOT `boostAmountCents`: the guest page injects boosts as
   * `{ type: "pledge", boosted: true }` and has done since before pledges
   * existed, so the discriminator is `boosted` and the two amounts must stay
   * separate fields. A row carrying both would be a boost and a pledge at once.
   *
   * `V3ActivityFeed` already resolves `item.boosted ? BOOST_CONFIG :
   * ACTIVITY_CONFIG[item.type]`, and `ACTIVITY_CONFIG.pledge` is the gold
   * "pledged" entry that was waiting for a producer. P6a is that producer.
   */
  pledgeAmountCents?: number;
}

// --- Episodes ---
export interface V3Episode {
  id: string;
  title: string;
  guestName: string;
  guestImage: string;
  artworkUrl?: string;
  date: string;
  duration: string;
  description: string;
  listenUrl?: string;
  isFeatured?: boolean;
  topics?: string[];
  questions?: string[];
  /** Seeded per-episode categories, shown as the same chip row as every other surface. */
  categories?: string[];
  /** Seeded per-episode freeform tags, rendered in that same row. Passed to
   *  TaxonomyChips alongside `categories` rather than pre-flattened into a `taxonomy`
   *  field: unlike a nomination's (derived) or a topic's (RPC-supplemented) taxonomy,
   *  an episode's is a straight pass-through, so there is nothing to resolve upstream. */
  tags?: string[];
  /** Canonical episode-page slug (null until the episode is DB-synced). */
  slug?: string | null;
  /** episodes.id UUID when DB-synced (null for live-parsed) — needed for saves. */
  dbId?: string | null;
}

// --- Episode DNA (Key Claims) ---
export interface V3EpisodeClaim {
  id: string;
  claim: string;
  agreeCount: number;
  disagreeCount: number;
  isContrarian?: boolean;
  tags: string[];
}

// --- Hot Clips ---
export interface V3Clip {
  id: string;
  title: string;
  episodeTitle: string;
  guestName: string;
  duration: string;
  playCount: number;
}

// --- Fan Commentary ---
export interface V3Commentary {
  id: string;
  author: V3FanUser;
  text: string;
  upvotes: number;
  isAI?: boolean;
  source?: "x" | "dlogos" | "instagram";
  tags: string[];
  createdAt: string;
}

// --- Fan Dialogues ---
export interface V3Dialogue {
  id: string;
  title: string;
  tags: { label: string; color: "amber" | "blue" | "purple" | "rose" | "green" }[];
  participants: V3FanUser[];
  replyCount: number;
  lastActivity: string;
}

// --- Community Leaderboard ---
export interface V3Contributor {
  rank: number;
  user: V3FanUser;
  points: number;
  badge?: "gold" | "silver" | "bronze";
}

// --- Data Insights ---
export interface V3ChartDataPoint {
  label: string;
  value: number;
  category?: string;
}

export interface V3InsightChart {
  title: string;
  description: string;
  type: "pie" | "bar" | "line" | "area";
  data: V3ChartDataPoint[];
}

// --- Section Navigation ---
export interface V3Section {
  id: string;
  label: string;
}

// --- Your Questions ---
export interface V3Question {
  id: string;
  text: string;
  upvotes: number;
  submitter: V3FanUser;
  tags: string[];
  createdAt: string;
}

// --- Spotlight episode (rendered by components/podcast/v3/V3SpotlightEpisode) ---
export interface SpotlightInsight {
  text: string;
  tags: string[];
}

export interface SpotlightQuestion {
  text: string;
}

export interface SpotlightActivity {
  icon: "listened" | "question" | "favorited" | "bookmarked" | "highlight";
  user: string;
  action: string;
  time: string;
}

export interface SpotlightEpisodeData {
  title: string;
  guestName: string;
  guestImage?: string;
  date: string;
  duration: string;
  youtubeUrl?: string;
  audioUrl?: string;
  insights: SpotlightInsight[];
  unansweredQuestions: SpotlightQuestion[];
  recentActivity?: SpotlightActivity[];
}
