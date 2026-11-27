/**
 * /for-hosts copy and illustration content.
 *
 * This page is MARKETING, not a data surface: the figures and the four feature
 * illustrations are deliberately illustrative, carried over verbatim from the
 * previous build (Ankit's ruling, 2026-08-10). Nothing here is read from the
 * database, and nothing here should be — a real counter belongs on /explore,
 * /podcasts or /speakers, which are the surfaces that report platform state.
 *
 * The one register rule applied on the way across is docs/german-copy.md (d7):
 * no em dashes, no exclamation marks. Every claim itself is unchanged.
 */

export interface PodcasterStat {
  value: string;
  label: string;
}

export interface PodcasterStep {
  number: string;
  title: string;
  body: string;
  glyph: "share" | "climb" | "pair";
}

export interface FeatureFace {
  src: string;
  alt: string;
}

export interface FeatureCard {
  id: string;
  title: string;
  body: string;
  /** Which illustration the card carries. One per card, never repeated. */
  figure: "growth" | "guest" | "feed" | "engagement";
}

export interface StageCard {
  title: string;
  caption: string;
  subtitle: string;
  glyph: "plant" | "lightning" | "crown";
  items: string[];
}

/** Hero proof row. Three, so it never wraps to a second line on a laptop. */
export const HERO_STATS: PodcasterStat[] = [
  { value: "250K+", label: "impressions, one campaign" },
  { value: "800+", label: "fan signatures in 72hr" },
  { value: "$0", label: "paid spend" },
];

/** The lower band. Four campaign-performance claims, unchanged. */
export const CAMPAIGN_STATS: PodcasterStat[] = [
  { value: "250K+", label: "Impressions generated" },
  { value: "40%+", label: "Vote-to-share rate" },
  { value: "72hr", label: "Launch to momentum" },
  { value: "$0", label: "Paid spend required" },
];

export const STEPS: PodcasterStep[] = [
  {
    number: "01",
    title: "Share your page",
    body: "Drop your dLogos link anywhere. Fans nominate guests, suggest topics, and vote.",
    glyph: "share",
  },
  {
    number: "02",
    title: "Demand builds itself",
    body: "Fan activity compounds. See which guests, topics, and questions have real pull.",
    glyph: "climb",
  },
  {
    number: "03",
    title: "Create with proof",
    body: "Book guests with audience demand behind you. Ship episodes your fans are already invested in.",
    glyph: "pair",
  },
];

export const FEATURE_CARDS: FeatureCard[] = [
  {
    id: "growth",
    title: "Build a community, not just an audience",
    body: "When listeners have a voice in your show, they stick around longer, engage deeper, and tell everyone they know.",
    figure: "growth",
  },
  {
    id: "guest",
    title: "Drive attention before you hit record",
    body: "Fans build interest around potential guests, reaching new listeners before the episode exists.",
    figure: "guest",
  },
  {
    id: "feed",
    title: "See fan feedback in one place",
    body: "Stop hunting across X, Discord, and Reddit. dLogos collects guest requests, questions, and topic suggestions from everywhere your fans are talking.",
    figure: "feed",
  },
  {
    id: "engagement",
    title: "Prove your audience is engaged",
    body: "Show sponsors and guests what download numbers cannot capture: thousands of votes, hundreds of questions, and verified community interest.",
    figure: "engagement",
  },
];

/** Community-growth figure. */
export const GROWTH_METRICS: PodcasterStat[] = [
  { value: "+15,475", label: "Shares" },
  { value: "+3M", label: "Views" },
];

/** Trending-guest figure. A real pairing's shape, illustrative numbers. */
export const GUEST_FIGURE = {
  speaker: "Pavel Durov",
  speakerImage: "/faces/pavel_durov.png",
  show: "Lex Fridman Podcast",
  showImage: "/podcasts/lex_fridman_podcast.webp",
  votes: "58,371",
  questions: "7,345",
} as const;

/** Aggregated-feedback figure. */
export const FEED_SOURCES = ["X", "TikTok", "Discord", "Instagram", "Reddit", "YouTube"] as const;

export const FEED_ITEMS: { id: string; text: string; count: string }[] = [
  { id: "1", text: "AI Tech Innovations", count: "1,342" },
  { id: "2", text: "Mental Health in Startups", count: "498" },
  { id: "3", text: "Future of Remote Work", count: "185" },
];

/** Engagement figure. */
export const ENGAGEMENT_FIGURE = {
  speaker: "Slavoj Žižek",
  speakerImage: "/faces/slavoj_zizek.jpg",
  metrics: [
    { key: "comment", value: "1,443", label: "questions" },
    { key: "share", value: "1,786", label: "shares" },
    { key: "heart", value: "1,545", label: "votes" },
  ],
} as const;

/** "From noise to signal" figure. */
export const SIGNAL_FIGURE = {
  speaker: "Michael Saylor",
  speakerImage: "/faces/michael_saylor.png",
  show: "The Joe Rogan Experience",
  showImage: "/podcasts/the_joe_rogan_experience.webp",
  votes: "1,032",
  questions: "1,443",
} as const;

export const STAGES: StageCard[] = [
  {
    title: "Growth",
    caption: "1K to 10K listeners",
    subtitle: "Your fans have the energy. Give it infrastructure.",
    glyph: "plant",
    items: [
      "Guest nominations driven by real demand",
      "Crowdsourced topics and questions",
      "Episodes build interest before you hit record",
      "Booking leverage beyond download counts",
    ],
  },
  {
    title: "Emerging",
    caption: "10K to 100K listeners",
    subtitle:
      "You are competing with shows that have full production teams. dLogos helps you scale.",
    glyph: "lightning",
    items: [
      "Real-time demand intelligence",
      "Ride cultural moments as they spike",
      "Content plans backed by real demand",
      "Engagement data sponsors actually want",
    ],
  },
  {
    title: "Producers and teams",
    caption: "Multi-show",
    subtitle: "Audience intelligence across your entire slate.",
    glyph: "crown",
    items: [
      "Cross-show demand analytics",
      "Team workflows and collaboration",
      "Trending demand across all your shows",
      "Marketing that starts before production does",
    ],
  },
];

/**
 * Why claim, in the register (docs/german-copy.md): the mechanism, no adjectives.
 * Ankit's sentence (2026-09-03). One source for the podcast page banner and the
 * top of the claim modal, so the two surfaces cannot argue about what claiming
 * is for.
 */
export const CLAIM_COPY = {
  why: "Claim the page to manage guests, topics, and questions your fans want, and book with that demand behind you.",
} as const;

export const TEAM_MEMBER = {
  name: "Brian Lowenstein",
  role: "Co-founder",
  imageUrl: "/brian.jpeg",
  calUrl: "https://cal.com/briandlogos/podcast-partner",
} as const;
