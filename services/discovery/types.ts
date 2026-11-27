import type { SQL } from "drizzle-orm";
import type { NominationActivity } from "@/lib/nomination/activityTypes";

/** A show as every discovery list renders it. `imageUrl` is render-ready (`renderableImage`). */
export interface PodcastRef {
  id: string;
  slug: string;
  name: string;
  imageUrl: string | null;
}

/** A person (a nominee or a speaker). `xHandle` is bare and lowercase, "" for an X-less one. */
export interface PersonRef {
  id: string;
  slug: string | null;
  xHandle: string;
  name: string;
  imageUrl: string | null;
}

/** One nomination (a show and a nominee) ranked by its signatures. */
export interface RankedNomination {
  /** The show, with its stored category slugs (unnormalized). */
  podcast: PodcastRef & { categories: string[] };
  nominee: PersonRef;
  /** Signatures inside the query's window (all of them without one). */
  votes: number;
  /** Signatures inside the query's `recentDays` (0 without one). */
  recentVotes: number;
  firstVoteAt: string | null;
  lastVoteAt: string | null;
}

/** One row of a show's nominee leaderboard (`rankPodcastNominees`). */
export interface RankedNominee {
  nominee_profile_id: string;
  slug: string | null;
  /** Canonical `@handle`, or null for an X-less nominee. */
  x_handle: string | null;
  /** Every signature on the pair, public or not. */
  total_count: number;
}

export interface RankedNominees {
  rows: RankedNominee[];
  /** Nominees on the show (all of them, not the slice). */
  total: number;
}

export interface RankedPodcast extends PodcastRef {
  /** Stored category slugs, unnormalized. */
  categories: string[];
  /** Distinct nominees with a signature on the show. */
  nominations: number;
  votes: number;
  /** Signatures inside the query's window (0 without one). */
  votesWindow: number;
}

export interface RankedSpeaker extends PersonRef {
  followers: number;
  categories: string[];
  votes: number;
  /** Distinct shows they are nominated on. */
  podcasts: number;
  votes7d: number;
  votes30d: number;
}

export interface SiteTotals {
  podcasts: number;
  speakers: number;
  nominations: number;
  votes: number;
  profiles: number;
}

export interface TopQuestion {
  id: string;
  text: string;
  votes: number;
  podcast: PodcastRef;
  nominee: PersonRef;
}

/** The identity of a nomination for live reads: `${podcastId}:${nomineeProfileId}`. */
export interface NominationKey {
  podcastId: string;
  nomineeProfileId: string;
}

export interface NominationCounts {
  votes: number;
  votes7d: number;
  votes30d: number;
}

export interface PodcastCounts {
  nominations: number;
  votes: number;
  votes30d: number;
}

export interface SpeakerCounts {
  /** Distinct shows they are nominated on. */
  podcasts: number;
  votes: number;
  votes7d: number;
  votes30d: number;
}

export type ActivityBuckets = Map<string, NominationActivity[]>;

/** One line of the landing's activity band (votes and topics; pledges come from the frozen read). */
export interface SiteActivityRow {
  id: string;
  kind: "vote" | "topic" | "question";
  actorName: string;
  actorImage: string;
  target: string;
  podcastName: string;
  href: string;
  createdAt: string;
}

export interface LatestPost {
  slug: string;
  title: string;
  description: string;
  category: string | null;
  contentMd: string | null;
  coverImageUrl: string | null;
  publishedAt: string | null;
}

/** A nomination's public comments and its most upvoted topics (the landing's featured slides). */
export interface NominationHighlights {
  comments: { name: string; imageUrl: string; comment: string }[];
  topics: { title: string; votes: number; source: "ai" | "user"; kind: "question" | "topic" }[];
}

/** An admin-pinned nomination (the site footer's strip). Images are render-ready. */
export interface FeaturedNomination {
  position: number;
  /** Bare, lowercase. */
  xHandle: string;
  podcast: PodcastRef;
  nominee: { slug: string; name: string; imageUrl: string | null } | null;
  votes: number;
}

/** Every kind of row the activity core reads (`listActivity`). */
export type ActivityKind =
  | "vote"
  | "topic"
  | "question"
  | "video"
  | "topic_upvote"
  | "topic_comment"
  | "topic_share"
  | "nomination_share"
  | "podcast_favorite"
  | "speaker_favorite";

/** The subject's narrowing keys; each takes one id or a page's ids. */
export interface ActivityFilter {
  /** Ids, or one id its statement resolves (`IdRef`: a nomination page names its pair by slugs). */
  podcastId?: string | readonly string[] | SQL | ActivitySet;
  /** The person the activity is about (votes for them, topics on them, favorites of them). */
  nomineeProfileId?: string | readonly string[] | SQL | ActivitySet;
  /** The person who acted (a fan's own feed). */
  actorProfileId?: string | readonly string[] | SQL;
}

/** A set of ids a statement selects itself: `{ in: sql\`select id from …\` }` filters `column in (…)`. */
export interface ActivitySet {
  in: SQL;
}

export interface ActivityQuery {
  filter?: ActivityFilter;
  types: readonly ActivityKind[];
  /** Actors left out before the limit (the team's own seeding accounts): ids in hand, or a subquery selecting them. */
  excludeActorIds?: readonly string[] | SQL;
  /** Only the last N days. */
  sinceDays?: number;
  cursor?: string | null;
  /** The page size: a number, or an expression the statement computes (clamped the same way). */
  limit: number | SQL;
  /** Exactly `limit` rows, without the one past the page that tells whether another follows (no `nextCursor`). */
  exact?: boolean;
  /** At most this many rows of each kind before the merge (a card's ticker: each kind's newest few); the page is still `limit`. */
  perKind?: number;
  withCount?: boolean;
}

/** One row of any feed. Images are source URLs (`imageUrl`), the show's render-ready. */
export interface ActivityRow {
  /** The source row's id. */
  id: string;
  rawId: string;
  kind: ActivityKind;
  createdAt: string;
  /** `name` is null when nobody can be named (a feed shows "A supporter", a ticker drops the row). */
  actor: { id: string | null; name: string | null; username: string | null; xHandle: string | null; slug: string | null; imageUrl: string | null };
  podcast: PodcastRef | null;
  /** `name` is null when the person has no profile name (a feed shows the handle). `xHandle` is bare. */
  nominee: { id: string | null; slug: string | null; xHandle: string; name: string | null; imageUrl: string | null } | null;
  topic: { id: string; title: string; type: "question" | "topic" } | null;
  /** A vote's comment, a topic's title, a topic comment, a favorite's note. */
  detail: string | null;
  /** A share's platform. */
  platform: string | null;
  mediaType: "video" | "audio" | null;
}

export interface ActivityPage {
  rows: ActivityRow[];
  nextCursor: string | null;
  total?: number;
}
