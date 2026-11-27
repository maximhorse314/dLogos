/**
 * The data /sponsors renders. Every image is render-ready (`renderableImage`), so no component
 * resolves a raw URL.
 */

/** A fan who voted in public and has a photo that still loads. */
export interface FanFace {
  name: string;
  initials: string;
  image: string;
}

/**
 * The real nomination the placement mockups are drawn with: its guest, its
 * show, its live vote count and some of the fans behind it. Sponsors appear
 * only as "Your brand" placeholders around it.
 */
export interface FeaturedNomination {
  guest: string;
  guestInitials: string;
  /** Answered a HEAD check when the page was built. */
  guestImage: string | null;
  show: string;
  showInitials: string;
  showImage: string | null;
  votes: number;
  /** Votes in the last 7 days. */
  votes7d: number;
  href: string;
  fans: FanFace[];
}

/** One live nomination the estimator can rank. */
export interface EstimatorNomination {
  id: string;
  guest: string;
  guestInitials: string;
  guestImage: string | null;
  show: string;
  showInitials: string;
  showImage: string | null;
  votes: number;
  votes7d: number;
  /** Registry domains of the nomination's categories (`resolveNominationCategories`). */
  domains: string[];
  href: string;
}

/** The platform's nominations and votes. */
export interface SponsorsTotals {
  nominations: number;
  votes: number;
}
