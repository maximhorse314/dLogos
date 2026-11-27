// V3 Dwarkesh Podcast Page Prototype — Type Definitions
import type { NominationStatus } from "@/interfaces/podcast";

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
  host: string;
  hostHandle: string;
  hostImage: string;
  image: string;
  description: string;
  zeitgeistBio: string;
  genreTags: string[];
  /** Freeform taxonomy tags (podcasts.tags), rendered alongside genreTags via TaxonomyChips. */
  tags?: string[];
  socialLinks: V3SocialLink[];
  additionalHosts?: Array<{ name: string; handle: string }>;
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
export interface V3Nominee {
  rank: number;
  name: string;
  /** Display handle ("@name"); empty string for X-less nominees. */
  xHandle: string;
  /** Canonical profile slug — preferred identifier for guest links/keys. */
  slug?: string | null;
  image: string;
  field: string;
  voteCount: number;
  topicCount: number;
  trendDirection: "up" | "down" | "stable";
  trendDelta: number;
  nominationStatus?: NominationStatus;
  statusUrl?: string | null;
  statusNote?: string | null;
  /**
   * This nomination's public pledge position, ABSENT when it has none (P6a U3).
   *
   * DECLARED IN BOTH COPIES OF THIS INTERFACE, and that is not redundancy: the
   * live mapper (`components/podcast/v3/v3DataMappers.ts`) returns THIS copy
   * while the leaderboard that renders the field is typed against
   * `components/podcast/v3/types.ts`'s copy. The split predates P6a and is
   * already tracked in docs/tech-debt.md; a field added to only one of them
   * typechecks at the mapper and fails at the renderer, or vice versa.
   *
   * Both or neither (D7) -- `PledgeTotalChip` refuses a half pair.
   */
  pledgeTotalCents?: number;
  pledgeBackerCount?: number;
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
}

// --- Activity ---
export interface V3Activity {
  id: string;
  type: "vote" | "topic" | "question" | "share" | "pledge" | "comment" | "video_testimonial";
  actor: V3FanUser;
  target?: string;
  detail?: string;
  createdAt: string;
  /**
   * A REAL pledge's total, in cents (P6a U5, P6-R1).
   *
   * DECLARED IN BOTH COPIES OF THIS INTERFACE. The live mapper returns this copy
   * while `V3ActivityFeed` is typed against `components/podcast/v3/types.ts`'s;
   * the split predates P6a and is tracked in docs/tech-debt.md. This copy has no
   * `boosted` field at all, which is why the guest page's boost injection builds
   * rows against the app copy.
   */
  pledgeAmountCents?: number;
}

// --- Episodes ---
export interface V3Episode {
  id: string;
  title: string;
  guestName: string;
  guestImage: string;       // speaker avatar / profile image
  artworkUrl?: string;      // episode artwork (e.g. RSS / YouTube thumbnail)
  date: string;
  duration: string;
  description: string;
  listenUrl?: string;
  isFeatured?: boolean;
  topics?: string[];        // topics discussed in this episode
  questions?: string[];     // fan questions covered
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
