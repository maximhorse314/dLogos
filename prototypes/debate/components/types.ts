export type Side = "A" | "B";

export interface Speaker {
  name: string;
  handle: string;            // includes leading "@"
  image: string;             // public-path image used in the prototype UI
  followers: number;
  stance: string;            // one-sentence stance line
  openingStatement: string;  // 2-4 short paragraphs, plain text
  openingTweetId?: string;   // optional X post id to embed alongside the statement
  /** Absolute https URL Stripe can fetch for the Checkout product image (Stripe can't reach localhost). */
  stripeImageUrl?: string;
}

export interface Beneficiary {
  name: string;
  logoEmoji: string;         // placeholder logo for the prototype
  blurb: string;             // one-line description
  /** 2-3 sentences shown in the beneficiary details modal. */
  mission?: string;
  /** Where the funds go, in plain English. */
  fundUse?: string;
  /** External link the modal CTA points at. */
  websiteUrl?: string;
}

export interface PodcastInConsideration {
  /** dLogos podcast id from the API. */
  id: string;
  /** Slug used to deep-link to /podcasts/<slug>. */
  slug?: string;
  name: string;
  host: string;
  /** Host's X handle (with leading "@") — used by the call-on-host share modal to tag them. */
  hostHandle?: string;
  /** Cover art URL — an absolute https:// URL. */
  image: string;
  listenersText: string;     // e.g., "3.2M listeners"
  callingCount: number;      // # of people who've "called on" this host
}

export interface PayoutSplit {
  winnersPct: number;
  beneficiaryPct: number;
  podcasterPct: number;
  platformPct: number;
}

export interface RecentBacker {
  id: string;
  name: string;              // full display name for the supporters table
  handle: string;            // X handle, includes leading "@"
  initials: string;          // hex-avatar fallback when avatar fails
  /** Absolute https URL for the fan's avatar (randomuser.me CDN — browser-cacheable). */
  avatar?: string;
  side: Side;
  amountCents: number;
  whenLabel: string;         // "just now", "3m ago", etc.
  /** Optional supporter comment shown under their row. */
  comment?: string;
  /** When true, the row shows a silhouette avatar + "Anonymous" instead of name/handle/photo. */
  anonymous?: boolean;
}

export interface StripeTestConfig {
  /**
   * When true, BoostStakePanel posts to the dedicated debate-stake-checkout
   * endpoint, which renders a Checkout session with the speaker's image and
   * the payout breakdown. When false, the fake ?staked= demo flow is used
   * (no Stripe roundtrip).
   */
  enabled: boolean;
}

export interface DebateData {
  id: string;
  motion: string;            // the question, 2 lines max
  motionContext: string;     // 2-3 sentence framing
  speakerA: Speaker;         // red corner
  speakerB: Speaker;         // blue corner
  potCentsA: number;
  potCentsB: number;
  backersCountA: number;
  backersCountB: number;
  beneficiary: Beneficiary;
  payout: PayoutSplit;
  podcastsInConsideration: PodcastInConsideration[];
  recentBackers: RecentBacker[];
  stripeTest: StripeTestConfig;
  status: "open"; // pre-debate state — only one supported in this prototype
}
