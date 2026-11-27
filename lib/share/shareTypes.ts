/**
 * The data a share message is built from: what was voted for, suggested,
 * listened to or celebrated. Shared by `shareMessageUtils` and the share
 * dialogs of both routers (`components/podcast/v3/universal-share` re-exports
 * these from its `types.ts`).
 */

export type ToneType = "casual" | "hype" | "thoughtful" | "rally";
export type TopicAction = "submitted" | "upvoted";
export type TopicKind = "statement" | "question";

export interface ProfileSearchResult {
  id: string;
  first_name?: string;
  last_name?: string;
  x_handle: string;
  /** Canonical profile slug — preferred identity for share-image storage keys
   *  and page links (works for X-less nominees too, where x_handle is ""). */
  slug?: string | null;
  bio?: string;
  image_url?: string;
  fields?: string[];
}

export interface TopicItem {
  id: string;
  text: string;
  type: TopicKind;
  upvotes: number;
  hasVoted?: boolean;
  source?: string;
}

export interface VoteResult {
  nominee: ProfileSearchResult;
  votesCount: number;
  /** Admin-set heading override for the default share image. */
  customTitle?: string | null;
  /** BLD-2138: when set, share copy switches to "voted and boosted" tone. */
  boostedAmountCents?: number;
  /**
   * S5: when set, share copy switches to a "voted and pledged" tone.
   *
   * Beside `boostedAmountCents` and shaped the same way on purpose -- the two devices are not
   * exclusive, and boost already proved the pattern. Optional, so no existing caller breaks.
   *
   * The pledge step that used to feed this flow's pledge copy is retired (P5), so the fact now
   * arrives HERE from whoever cast the vote, rather than from a `pledgeResult` this component
   * had no way to populate.
   */
  pledgedAmountCents?: number;
}

export interface ShapeResultItem {
  topicText: string;
  topicType: TopicKind;
  topicAction: TopicAction;
  upvotes: number;
}

export interface ShapeResult {
  items: ShapeResultItem[];
  speakerXHandle?: string | null;
}

export interface EpisodeResult {
  title: string;
  guestName: string;
  date: string;
  duration: string;
}

export interface ContributorResult {
  name: string;
  handle: string;
  points: number;
  rank: number;
  badge?: string;
}

export interface HighlightResult {
  mediaType: string;
  title?: string;
}

/**
 * Used when jumping straight to the rally/share step to share a KOL/speaker profile.
 * Copy encourages voting for them to appear on a podcast.
 * The profileUrl overrides the default getShareUrl output so the link points to the
 * profile page rather than a podcast nomination page.
 */
export interface SpeakerResult {
  name: string;
  /** x_handle (without @) — when provided, renders the speaker_share canvas preview */
  xHandle?: string;
  /** Canonical profile slug — preferred identity key; every profile has one. */
  slug?: string | null;
  imageUrl?: string;
  /** The full URL to share (e.g. /profiles/[username]) */
  profileUrl: string;
}

/**
 * Used when jumping straight to the rally/share step to share a fan's profile.
 * Copy highlights the fan's engagement/curation activity rather than asking
 * people to vote for them to appear on a podcast.
 */
export interface FanResult {
  name: string;
  /** x_handle (without @) — when provided, renders the speaker_share canvas preview */
  xHandle?: string;
  /** Canonical profile slug — preferred identity key; every profile has one. */
  slug?: string | null;
  imageUrl?: string;
  /** The full URL to share (e.g. /profiles/[username]) */
  profileUrl: string;
}
