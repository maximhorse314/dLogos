// Topic prototype data shapes. Mirrors the debate prototype's "one big
// object per page" pattern so the page composes purely from a single
// TopicData and we keep light + dark + counts isolated.

export interface TopicSpeaker {
  id: string;
  name: string;
  handle: string;          // X handle, with leading "@"
  image: string;           // absolute https URL — feeds GoldRingAvatar
  /** Short tagline shown under the name on speaker cards. */
  tagline?: string;
}

export interface TopicSpeakerInConvo extends TopicSpeaker {
  /** How many times this speaker has been heard on this topic recently. */
  recentMentionsCount: number;
  /** Most recent podcast they discussed it on. */
  lastPodcastName?: string;
  /** "2d ago" — when they last weighed in. */
  lastSeenLabel?: string;
}

export interface TopicSpeakerNomination extends TopicSpeaker {
  /** Fan-driven vote count to bring this speaker on the topic. */
  votesCount: number;
  /** "1m ago" — when they were last nominated. */
  recentNominationLabel?: string;
}

export interface TopicPodcastInConvo {
  id: string;
  slug?: string;
  name: string;
  host: string;
  image: string;           // absolute https URL
  /** Most recent episode title that hit on this topic. */
  recentEpisodeTitle?: string;
  /** "3d ago" — last episode covering this topic. */
  lastEpisodeLabel?: string;
  /** How many episodes touched this topic recently. */
  episodesOnTopicCount: number;
}

export interface TopicPodcastVote {
  id: string;
  slug?: string;
  name: string;
  host: string;
  image: string;
  /** Fan vote count for "I want this podcast to cover this topic". */
  votesCount: number;
  /** "5h ago" — when the last vote was cast. */
  recentVoteLabel?: string;
}

export interface TopicFan {
  id: string;
  name: string;             // display name; "Anonymous" when anonymous
  handle?: string;          // @handle when known
  initials: string;
  avatar?: string;          // randomuser.me CDN URL
  anonymous?: boolean;
}

export interface TopicActivityHint {
  id: string;
  type: "nomination" | "vote" | "comment" | "episode_drop" | "share";
  actorName: string;
  actorHandle?: string;
  actorAvatar?: string;
  target?: string;         // speaker / podcast name
  detail?: string;
  whenLabel: string;       // "just now" / "5m ago"
}

export interface TopicFAQItem {
  q: string;
  a: string;
}

export interface TopicSource {
  id: string;
  outlet: string;          // "Associated Press", "Reuters", "NYT", etc.
  outletShort: string;     // "AP", "Reuters", "NYT", "Bloomberg", "WSJ", etc. (badge label)
  headline: string;
  snippet?: string;
  url: string;
  publishedLabel: string;  // "2h ago" / "May 21"
}

/** Featured campaign card (speaker → podcast pairing), e.g. Saylor → JRE. */
export interface TopicFeaturedCampaign {
  eyebrow?: string;            // defaults to "Featured campaign"
  speakerName: string;
  speakerImage: string;       // absolute or host-relative URL
  speakerInitials: string;    // fallback when the image fails, e.g. "MS"
  podcastName: string;
  podcastImage: string;
  podcastInitials: string;    // e.g. "JRE"
  href: string;               // deep-link to the real nomination page
  votesCount: number;
  caption: string;            // one-line pitch under the title
  ctaLabel?: string;          // defaults to "View nomination"
}

export type TopicSponsorTier = "gold" | "silver" | "bronze";

export interface TopicSponsor {
  id: string;
  name: string;
  tier: TopicSponsorTier;
  logoUrl?: string;           // host-relative /logos/sponsors/*.png
  link?: string;
  tagline?: string;           // short descriptor
  comment?: string;           // what they're backing (gold/silver cards show this)
  accentColor?: string;       // wordmark fallback color when no logo
}

export interface TopicData {
  id: string;
  /** The topic phrased as a question (or statement). */
  question: string;
  /** 1-2 sentences explaining why this topic matters right now. */
  summary: string;
  /** Tag chips shown in the hero. */
  tags: string[];
  /** Total weekly mentions across podcasts/speakers/conversations. */
  conversationsCountThisWeek: number;
  /** Sum of all fan votes across nominations + podcast votes. */
  totalFanSignalCount: number;
  /** Total times speakers have been requested (sum of nomination votes). */
  speakersRequestedCount: number;
  /** Total times podcasts have been requested to cover this topic. */
  podcastsRequestedCount: number;
  speakersInConvo: TopicSpeakerInConvo[];
  podcastsInConvo: TopicPodcastInConvo[];
  nominatedSpeakers: TopicSpeakerNomination[];
  votedPodcasts: TopicPodcastVote[];
  recentFans: TopicFan[];
  activity: TopicActivityHint[];
  faq: TopicFAQItem[];
  /** Real-news outlets covering this topic — grounds the prototype in actual reporting. */
  sources: TopicSource[];
  /** When the topic was first surfaced (for "trending since" labels). */
  surfacedAt: string;        // ISO string
  /** Optional featured campaign card (e.g. Saylor → JRE). Renders only when present. */
  featuredCampaign?: TopicFeaturedCampaign;
  /** Optional tiered sponsor list. Renders the sponsors section only when present. */
  sponsors?: TopicSponsor[];
}
