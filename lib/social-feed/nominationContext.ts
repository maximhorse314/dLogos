/**
 * The campaign facts the social feed drafts from: the pair, its artwork and its
 * vote count. Images are already resolved and proxied the way the share-card
 * candidates expect (`lib/canvas-share/candidates/resolve.ts`), or null when
 * there is nothing usable, so a card draws initials rather than a stock image.
 */
export interface NominationContext {
  podcastSlug: string;
  /** Lowercase, no `@`. */
  xHandle: string;
  guestName: string;
  podcastName: string;
  guestImageUrl: string | null;
  podcastImageUrl: string | null;
  voteCount: number;
}
