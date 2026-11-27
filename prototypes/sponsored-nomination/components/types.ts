// Sponsored-nomination prototype data shapes. The whole page composes
// from a single SponsoredNominationData object so we keep visual,
// editorial, and sponsor state in one place.

export type SponsorTier = "presenting" | "premier" | "supporting";

export interface SponsorBrand {
  id: string;
  name: string;
  /** Optional tagline shown on the detailed sponsors row. */
  tagline?: string;
  /** What "this sponsor" pledged in exchange for placement. */
  pledge?: string;
  /** External site URL. */
  url: string;
  /** Path to the sponsor's logo (under /public). When present, the chip renders
   *  the logo image; when absent, it falls back to a colored wordmark. */
  logoUrl?: string;
  /** Hex background used for the wordmark / logo chip. */
  bgColor: string;
  /** Hex foreground / text color used by the wordmark fallback. */
  fgColor: string;
  /** Optional accent (used as a border or chip color). */
  accentColor?: string;
  /** "Presenting" sponsors get top-of-page real estate and the share-card etch. */
  tier: SponsorTier;
}

export interface NominationSpeaker {
  name: string;
  handle: string;             // includes leading "@"
  image: string;              // /faces/<file>
  tagline: string;            // one-line stance / role
  /** Optional follower count for the supporter wall ribbon. */
  followers?: number;
}

export interface NominationPodcast {
  id: string;
  slug?: string;
  name: string;
  host: string;
  hostHandle: string;
  image: string;
  listenersText: string;
}

export interface NominationBacker {
  id: string;
  name: string;
  handle?: string;
  avatar?: string;
  initials: string;
  /** How much they pledged toward the appearance fee (in cents). */
  amountCents: number;
  whenLabel: string;
  comment?: string;
  anonymous?: boolean;
}

export interface QuoteCard {
  id: string;
  source: string;       // "Joe Rogan, JRE #2068"
  body: string;         // pull quote
  imageUrl?: string;    // optional thumbnail
}

export interface SponsoredNominationData {
  id: string;
  /** Headline that frames the nomination. */
  title: string;
  /** 1-2 sentence support copy under the headline. */
  subtitle: string;
  /** Currency-format pledge total in cents (already raised). */
  pledgedCents: number;
  /** Goal target in cents. */
  goalCents: number;
  /** Total number of backers so far. */
  backersCount: number;
  /** "Closes in 12 days" / "Live now" label. */
  countdownLabel: string;
  speaker: NominationSpeaker;
  podcast: NominationPodcast;
  sponsors: SponsorBrand[];
  why: {
    heading: string;
    blurb: string;
    quotes: QuoteCard[];
  };
  recentBackers: NominationBacker[];
}
