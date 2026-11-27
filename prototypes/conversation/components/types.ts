export type Duo = "A" | "B";

/** Which speaker a topic or question is aimed at. */
export type TopicTarget = Duo | "both";

export interface ConversationSpeaker {
  name: string;
  /** First name, used in CTAs and pills ("For Sam"). */
  shortName: string;
  handle: string; // includes leading "@"
  image: string; // public-path image used in the prototype UI
  followers: number;
  /** One-sentence stance line shown under the hero avatar. */
  stance: string;
  /** Kicker over the perspective card, e.g. "Where Sam stands". */
  perspectiveKicker: string;
  /** 2-3 short paragraphs laying out their side of the conversation. */
  perspective: string[];
}

export interface ConversationTopic {
  id: string;
  type: "topic" | "question";
  text: string;
  votes: number;
  target: TopicTarget;
}

export interface ConversationVenue {
  /** dLogos podcast id from the API. */
  id: string;
  /** Slug used to deep-link to /podcasts/<slug>. */
  slug?: string;
  name: string;
  host: string;
  /** Cover art URL — an absolute https:// URL. */
  image: string;
  listenersText: string;
  /** # of supporters who want the conversation in this room. */
  votes: number;
  /** One line on why this room fits the pairing. */
  fit: string;
}

/** A post-style quote card in "What People Are Saying" (fictional personas). */
export interface ConversationVoice {
  id: string;
  name: string;
  handle: string; // includes leading "@"
  initials: string;
  avatar?: string;
  text: string;
  whenLabel: string;
}

/** A featured YouTube video (real, verified ids). */
export interface ConversationVideo {
  id: string;
  youtubeId: string;
  title: string;
  meta: string;
}

export interface ConversationSupporter {
  id: string;
  name: string;
  handle: string; // includes leading "@"
  initials: string;
  /** Absolute https URL for the fan's avatar (randomuser.me CDN — browser-cacheable). */
  avatar?: string;
  whenLabel: string; // "just now", "3m ago", …
  comment?: string;
  /** Venue the supporter called for, shown as a chip ("Wants it on Dwarkesh"). */
  wantsVenue?: string;
  /** Early supporters get the gold hex treatment, mirroring boosters on the real page. */
  early?: boolean;
}

/** A "You Might Also Enjoy" card: another conversation pairing. */
export interface RelatedConversation {
  id: string;
  nameA: string;
  imageA: string;
  nameB: string;
  imageB: string;
  /** One-line framing of the matchup. */
  topicLine: string;
  votes: number;
  lastVoter: { name: string; whenLabel: string; avatar?: string; initials: string };
}

export interface ConversationData {
  id: string;
  /** Page h1 — the pairing itself, "Sam Altman × Yann LeCun" style. */
  title: string;
  /** One-line context under the h1. */
  context: string;
  /** Purple hook callout in "The Case for This Conversation". */
  hook: string;
  /** Why-now prose paragraphs. */
  whyNow: string[];
  speakerA: ConversationSpeaker;
  speakerB: ConversationSpeaker;
  votesCount: number;
  topics: ConversationTopic[];
  venues: ConversationVenue[];
  supporters: ConversationSupporter[];
  voices: ConversationVoice[];
  videos: ConversationVideo[];
  related: RelatedConversation[];
}
