/**
 * Match — a daily deck of suggested nominations you swipe through.
 *
 * Two kinds of card share one shape: a `live` room that already has votes and
 * pledges behind it, and a `fresh` pairing nobody has opened yet. Keeping them
 * in one type is deliberate — the deck interleaves them, and every surface
 * (card, tally, recap) has to render both without branching on a union.
 */

/** What a swipe means. Mirrors the four gestures: → ← ↑ ↓ */
export type MatchAction = "vote" | "skip" | "allIn" | "save";

export type MatchKind = "live" | "fresh";

/** Drives the card's status chip. `new` belongs to fresh pairings only. */
export type RoomStatus = "surging" | "closingIn" | "open" | "new";

export interface MatchSpeaker {
  id: string;
  name: string;
  /** Raw external avatar URL — proxied at render time, never rendered directly. */
  imageUrl?: string;
  /** Two or three words that place them, e.g. ["Bitcoin", "Strategy"]. */
  tags: string[];
}

export interface MatchShow {
  id: string;
  name: string;
  host: string;
  slug: string;
  /** Raw external artwork URL — proxied at render time. */
  imageUrl?: string;
}

/** Someone the viewer follows who has already acted on this pairing. */
export interface MatchFriend {
  id: string;
  name: string;
  imageUrl?: string;
}

export interface MatchItem {
  id: string;
  kind: MatchKind;
  speaker: MatchSpeaker;
  show: MatchShow;
  status: RoomStatus;
  /** Signatures on the room. Always 0 for a fresh pairing. */
  votes: number;
  /** Signatures added today — the "↑12" delta next to the count. */
  votesToday: number;
  pledgedUsd: number;
  /** Eight points, oldest first. Feeds the card sparkline. */
  momentum: number[];
  /** The question the room most wants asked, or the opener for a fresh pairing. */
  question?: string;
  /** How many people backed that question. Live rooms only. */
  questionVotes?: number;
  /** Why this card is in *your* deck — the line under the pair. */
  reason: string;
  friends: MatchFriend[];
  /** Nomination page for a live room. Fresh pairings have nowhere to go yet. */
  href?: string;
}

export interface MatchDecision {
  itemId: string;
  action: MatchAction;
  /** Set from the deepen flow's pledge step. */
  pledgedUsd: number;
  commented: boolean;
  rallied: boolean;
}

export interface MatchTally {
  voted: number;
  saved: number;
  passed: number;
  pledgedUsd: number;
}

/** Which step of the post-vote flow is showing. */
export type DeepenStep = "comment" | "pledge" | "rally";

export interface DeepenState {
  itemId: string;
  /** An all-in swipe skips the comment step and pre-selects a pledge. */
  action: Extract<MatchAction, "vote" | "allIn">;
  step: DeepenStep;
  comment: string;
  /** null = untouched, 0 = explicitly declined. */
  pledgedUsd: number | null;
  rallied: string[];
}

export type DeckPhase = "deck" | "summary";
