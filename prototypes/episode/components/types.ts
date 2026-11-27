// Episode-page prototype data shapes. The whole page composes from a single
// EpisodeData object so transcript, asks, moments, and AI features stay in
// sync (e.g. a FanAsk points at the TranscriptSegment that answers it).

export interface EpisodeSpeaker {
  id: string;
  name: string;
  handle: string;            // includes leading "@"
  image: string;             // /faces/<file>
  role: "host" | "guest";
  roleLabel: string;         // "Host" / "CEO, Anthropic"
  /** dLogos deep-link (guest page / speaker profile). */
  href?: string;
  followers?: number;
}

export interface EpisodePodcast {
  id: string;
  slug: string;
  name: string;
  host: string;
  image: string;
}

/** An entity the AI detected in the transcript: another speaker, podcast,
 *  org, or paper. Rendered as an underlined token; hover shows a dLogos card. */
export interface EntityMention {
  id: string;
  label: string;             // the exact text token in the transcript
  type: "speaker" | "podcast" | "org" | "paper";
  blurb: string;             // one-line dLogos detail
  href?: string;             // dLogos link (profile / podcast / campaign)
  cta?: string;              // "Nominate" / "View podcast" / "Follow"
  image?: string;            // optional avatar/cover for the hover card
  meta?: string;             // "1.2M followers" / "342 episodes"
}

export interface TranscriptSegment {
  id: string;
  speakerId: string;
  timestamp: string;         // "00:04:12"
  seconds: number;           // numeric for the player seek + heatmap
  text: string;
  /** Entity tokens to underline within `text` (matched by label). */
  entities?: EntityMention[];
  /** When set, this segment is a fan-attributed shout-out / answer. */
  fanAttribution?: {
    handle: string;
    avatar?: string;
    note: string;            // "asked this question" / "funded this topic"
  };
  /** Marks a segment that a KeyMoment / FanAsk anchors to. */
  anchorId?: string;
}

export type AskStatus = "addressed" | "partial" | "none";

export interface FanAsk {
  id: string;
  fanHandle: string;
  fanName: string;
  fanAvatar?: string;
  question: string;
  topicLabel: string;        // "AI security" / "Interpretability"
  status: AskStatus;
  /** Timestamp + seconds where it was addressed (for jump-to-player). */
  timestamp?: string;
  seconds?: number;
  /** Short AI note on how it was handled. */
  resolutionNote?: string;
  backers: number;           // how many fans co-signed this ask pre-campaign
}

export interface KeyMoment {
  id: string;
  title: string;
  timestamp: string;
  seconds: number;
  blurb: string;
  /** Tailwind gradient classes for the thumb tint (over the image). */
  thumbGradient: string;
  /** Background photo for the thumbnail. */
  image?: string;
}

export interface Insight {
  id: string;
  text: string;
  speakerId?: string;
}

export type FactVerdict = "verified" | "context" | "disputed";

export interface FactCheck {
  id: string;
  claim: string;
  timestamp: string;
  seconds: number;
  verdict: FactVerdict;
  explanation: string;
  source: string;
  sourceUrl: string;
}

export interface FollowUp {
  id: string;
  guest: string;
  handle: string;
  image: string;
  pitch: string;
  interestedCount: number;   // fans already wanting it
}

export interface CrossLink {
  id: string;
  kind: "episode" | "debate" | "campaign";
  title: string;
  note: string;              // why it's connected
  href: string;
  thumbGradient: string;
}

export interface EpisodeFan {
  id: string;
  name: string;
  handle?: string;
  avatar?: string;
  initials: string;
  anonymous?: boolean;
}

export interface DiscussionComment {
  id: string;
  author: string;
  handle?: string;
  avatar?: string;
  initials: string;
  timestamp: string;
  body: string;
  likes: number;
  anonymous?: boolean;
  /** Star rating (1-5) this fan gave the episode alongside their comment. */
  rating?: number;
  /** Optional single-level replies (mirrors topic_comments threading). */
  replies?: DiscussionComment[];
  /** Optional timestamp reference into the episode. */
  atTimestamp?: string;
}

/** A fan reaction/comment pinned to a point on the episode timeline
 *  (SoundCloud-style markers on the scrubber). */
export interface TimelineComment {
  id: string;
  initials: string;
  avatar?: string;
  seconds: number;
  text: string;
}

/** Canned Q→A pairs powering the "Ask the episode" semantic-search mock. */
export interface AskAnswer {
  id: string;
  q: string;
  a: string;
  timestamp: string;
  seconds: number;
  speakerId: string;
}

import type { SponsorBrand } from "@/prototypes/sponsored-nomination/components";
export type { SponsorBrand };

export interface EpisodeData {
  id: string;
  episodeNumber: number;
  title: string;
  description: string;
  publishedLabel: string;    // "Released May 24, 2026"
  durationLabel: string;     // "2h 41m"
  durationSeconds: number;
  tags: string[];

  speakers: EpisodeSpeaker[]; // [host, guest]
  podcast: EpisodePodcast;

  // How fans SHAPED this episode (not funding: votes, nominations, the
  // questions + topics they submitted that the conversation was built from).
  shapedBy: {
    fansCount: number;         // distinct fans who shaped it
    votesCount: number;        // votes that nominated the guest
    questionsSubmitted: number;// questions fans submitted
    topicsCount: number;       // topics fans voted up
    campaignHref: string;      // link back to the originating nomination
  };

  // Native reaction stats (not a critic score).
  reactions: {
    plays: number;
    fanReactions: number;
    wouldRecommendPct: number;
  };

  // Fan star rating for the episode.
  rating: {
    average: number; // e.g. 4.8
    count: number;   // number of ratings
  };

  // Fan reactions/comments pinned to the timeline (SoundCloud-style scrubber).
  timelineComments: TimelineComment[];

  // The simulated logged-in backer for the "your question made it in" payoff.
  personalAsk: {
    fanHandle: string;
    fanName: string;
    question: string;
    timestamp: string;
    seconds: number;
    answerExcerpt: string;
  };

  tldr: string;
  insights: Insight[];
  askAnswers: AskAnswer[];
  keyMoments: KeyMoment[];
  fanAsks: FanAsk[];
  transcript: TranscriptSegment[];
  factChecks: FactCheck[];
  crossLinks: CrossLink[];
  followUps: FollowUp[];
  discussion: DiscussionComment[];
  recentFans: EpisodeFan[];
  sponsors: SponsorBrand[];

  /** 0..1 engagement samples across the episode for the heatmap. */
  heatmap: number[];
}
