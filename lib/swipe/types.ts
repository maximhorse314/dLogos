/**
 * Swipe (/swipe): one real nomination at a time. Swipe right to vote, left to
 * skip. See docs/routes/swipe.md.
 */

/** One nomination: a real person on a real show, with its real count. */
export interface SwipeRoom {
  /** `${podcastId}:${nomineeSlug}`, the same key /explore uses. */
  id: string;
  podcastId: string;
  podcastSlug: string;
  show: string;
  /** Render-ready (proxied, or a trusted host passed through). */
  showImage: string | null;
  /** The full source URL, unproxied: the vote target and the canvas share cards proxy it themselves. */
  showImageRaw: string | null;
  guest: string;
  /** Render-ready, and the largest size the host serves, since it fills the card. */
  guestImage: string | null;
  /** The full source URL, unproxied (a bare storage filename already resolved). */
  guestImageRaw: string | null;
  nomineeSlug: string;
  nomineeProfileId: string | null;
  /** Bare and lowercase, "" for a nominee without X. */
  xHandle: string;
  /** All votes, from the nomination RPC. */
  votes: number;
  /** Votes in the last 7 days. 0 when the week was quiet. */
  votes7d: number;
  /** Category domains of the show, for the filter. */
  domains: string[];
  /** The nomination page. */
  href: string;
  /** Surfaced by the newest-first read rather than the vote ranking. */
  fresh: boolean;
  /** A new pairing for the page, nobody has asked for it yet: a thin page deck is topped up with these. 0 votes, no
   *  nomination page until the first vote creates it. */
  fill?: boolean;
  /** Matched to the fan's own picks (onboarding's deck), ranked from 0: these lead the deck in this order, whatever
   *  the sort says. */
  pick?: number;
}

/**
 * What the page ships per room. The render-ready image URLs and the link are derived in the browser
 * (`withImages`), which keeps the page's data under Next's 128 kB warning: they were a third of it.
 */
export type SwipeRoomData = Omit<SwipeRoom, "guestImage" | "showImage" | "href">;

export interface SwipeDeckData {
  rooms: SwipeRoomData[];
  /** When the deck was read. */
  asOf: string;
}

/**
 * Which nominations a deck holds. Empty is the whole site (/swipe). A podcast page scopes it to its show, a
 * speaker page to its person; a thin scoped deck is topped up with new pairings for that show or person, never
 * with cards from elsewhere on the site, since the page's heading names that show or person.
 */
export interface SwipeScope {
  podcastId?: string;
  nomineeProfileId?: string;
}

/** Where a deck is shown, for analytics and the vote's surface. */
export type SwipeSurface = "swipe" | "podcast_page" | "speaker_page" | "onboarding";

/** How the deck is ordered. */
export type SwipeSort = "for-you" | "top" | "new";

export interface SwipeFilter {
  sort: SwipeSort;
  /** A category domain, or null for all of them. */
  domain: string | null;
}

/**
 * A vote's life on this device.
 *
 *  pending     counted on screen, not sent yet: the fan can still undo it or add why
 *  needs-auth  waiting on sign-in
 *  saving      sent
 *  saved       written; `voterNumber` is the real one from the server
 *  already     this person had voted on it before
 *  prior       voted in an earlier visit (read from the server, never sent from here)
 *  failed      the write failed; the fan can try again
 */
export type VoteStatus = "pending" | "needs-auth" | "saving" | "saved" | "already" | "prior" | "failed";

export interface SwipeVote {
  status: VoteStatus;
  /** Their voter number: an estimate while pending, the server's once saved. */
  voterNumber: number | null;
  comment: string;
}

export type SwipeDir = "left" | "right";
