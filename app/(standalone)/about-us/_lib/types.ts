/** The platform-wide counts (`services/discovery` `getSiteTotals`). */
export interface AboutTotals {
  nominations: number;
  votes: number;
  speakers: number;
  podcasts: number;
}

/** Where a card's quote came from: a fan question, a fan topic, or a comment left with a vote. */
export type QuoteKind = "question" | "topic" | "comment";

/** The fan's words a card quotes (AI-seeded and staff rows excluded). `votes` is 0 for a comment. */
export interface LiveQuote {
  kind: QuoteKind;
  text: string;
  votes: number;
}

/** One live nomination: every count read from the source tables, as the nomination page shows it. */
export interface LiveNomination {
  key: string;
  guest: string;
  show: string;
  /** Render-ready photo (`renderableImage`), or null for initials. */
  guestImage: string | null;
  /** Render-ready artwork, or null for initials. */
  showImage: string | null;
  href: string;
  votes: number;
  votesThisWeek: number;
  quote: LiveQuote;
}
