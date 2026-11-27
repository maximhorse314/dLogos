import type { Podcast } from "@/interfaces/podcast";
import type { SignerStats } from "@/hooks/useNominationSignatures";

export type UniversalShareStep =
  | "vote"
  | "vote-share"
  | "shape"
  | "rally";
// The share-data types live in lib/share (shared with the App Router dialogs).
export type { ToneType, TopicAction, TopicKind, ProfileSearchResult, TopicItem, VoteResult, ShapeResultItem, ShapeResult, EpisodeResult, ContributorResult, HighlightResult, SpeakerResult, FanResult } from "@/lib/share/shareTypes";
import type { ProfileSearchResult, VoteResult, ShapeResult, EpisodeResult, ContributorResult, HighlightResult, SpeakerResult, FanResult } from "@/lib/share/shareTypes";

export interface PledgeResult {
  amount_cents: number;
  pledge_id: string;
  organization_name?: string;
  split_now_percent: number;
  split_later_percent: number;
  send_now_amount_cents: number;
  send_later_amount_cents: number;
  expires_at: string;
}

export interface UniversalShareProps {
  isOpen: boolean;
  onClose: () => void;
  /**
   * Required for the vote and shape steps. Optional when jumping straight to
   * rally via shareSpeaker (speaker/fan profile pages have no podcast context).
   */
  podcast?: Podcast;
  /** Start on a specific step. Defaults to "vote". */
  initialStep?: "vote" | "shape" | "rally";
  /** Pre-select a nominee in the vote step (full flow only). */
  initialNominee?: ProfileSearchResult;
  /**
   * Jump straight to the rally/share step pre-focused on a specific nominee.
   * Use when opening from a nomination card, leaderboard row, or guest page.
   */
  shareNominee?: VoteResult;
  /**
   * Jump straight to the rally/share step pre-focused on a specific topic.
   * Pair with shareNominee when the topic belongs to a specific guest.
   */
  shareTopic?: ShapeResult;
  /**
   * Jump straight to the rally/share step to share the podcast itself (no specific nominee).
   */
  sharePodcast?: boolean;
  /** Jump straight to rally to share a specific episode. */
  shareEpisode?: EpisodeResult;
  /** Jump straight to rally to celebrate a top contributor. */
  shareContributor?: ContributorResult;
  /** Jump straight to rally to share a community highlight. */
  shareHighlight?: HighlightResult;
  /**
   * Jump straight to the rally/share step for a KOL/speaker profile page.
   * Copy encourages voting for them to appear on a podcast.
   * Shows the speaker_share canvas preview when xHandle is provided.
   * Uses profileUrl as the share URL instead of a podcast nomination URL.
   */
  shareSpeaker?: SpeakerResult;
  /**
   * Jump straight to the rally/share step for a fan profile page.
   * Copy highlights the fan's curation/voting activity.
   * Shows the speaker_share canvas preview when xHandle is provided.
   * Uses profileUrl as the share URL instead of a podcast nomination URL.
   */
  shareFan?: FanResult;
  /**
   * Legacy support for callers that still think in the old "shape" step.
   *
   * P5: this used to be normalized into the PLEDGE step when the podcast had pledging
   * enabled, which is what removed topics and questions from the flow. It goes to shape.
   */
  initialVoteResult?: VoteResult;
  /**
   * Called after a vote is successfully cast in the vote step.
   * Use to pin the new nomination to the top of the leaderboard optimistically.
   */
  onVoteComplete?: (result: VoteResult) => void;
  /** Prompt a deep login when a non-deep user tries to upvote a topic in the shape step. */
  onAuthRequired?: () => void;
  /** The current user's nomination invite code; embedded as ?ref= in rally/share links so referred votes attribute back to them. */
  inviteCode?: string;
  /** The current user's signer stats, surfaced in the rally step ("N views from your shares"). */
  signerStats?: SignerStats | null;
  /**
   * Open the modal as a standalone "Add your voice" flow. Reuses the existing
   * vote step — we just re-theme the header copy, hide the stepper, and swap
   * the CTA/submit wiring so it PUTs to the signature's comment/media endpoints
   * instead of casting a new vote. Requires `commentContext` + a pre-seeded
   * `shareNominee` so the vote step can render without a handle search.
   */
  commentMode?: boolean;
  commentContext?: {
    signatureId: string;
    speakerName: string;
    initialComment?: string | null;
  };
  /**
   * Called after a comment submission (text / audio / video) succeeds.
   * Payload is the submitted comment text when the user entered one.
   */
  onCommentComplete?: (submittedComment?: string) => void;
}
