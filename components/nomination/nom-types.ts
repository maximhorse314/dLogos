import type { ActivityItem } from "@/components/ui/organisms/carousels/ActivityCarousel.types";
import type { TaxonomyChip } from "@/constants/taxonomyDisplay";

// Speaker type
export interface Speaker {
  name: string;
  // Empty string for X-less nominees — never build a profile URL from the
  // handle alone; prefer `slug` (the canonical /profiles identifier).
  handle: string;
  slug?: string | null;
  image: string;
  bio: string;
  followers: number;
}

// Podcast type
export interface Podcast {
  name: string;
  slug: string;
  image: string;
  host: string;
  description?: string;
}

// Nomination stats
export interface NominationStats {
  votes: number;
  verifiedVotes: number;
  pledgeTotal: number;
  pageViews: number;
  shares: number;
  impressions: number;
  weeklyGain: number;
}

// Nominated by user
export interface NominatedBy {
  name: string;
  handle: string;
  image: string;
}

// Full nomination data
export interface NominationData {
  id: string;
  speaker: Speaker;
  speakers: Speaker[];
  podcast: Podcast;
  stats: NominationStats;
  nominatedBy: NominatedBy;
  whyNominated: string;
  createdAt: string;
  /**
   * Pre-flattened taxonomy chips for the hero row: the nomination's DERIVED
   * categories (podcast ∩ guest, per resolveNominationCategories) plus the
   * nomination's own tags.
   *
   * Carried as finished chips rather than as raw categories/tags because a
   * nomination's categories are derived on read from two sources and its tags come
   * from a third (podcast_nomination_metadata) — resolving that in the component
   * would put the derivation rule behind a render. Same shape and reason as
   * V3Nominee.taxonomy on the leaderboard.
   */
  taxonomy?: TaxonomyChip[];
}

// Rotating topic
export interface RotatingTopic {
  id?: string;
  topic: string;
  votes: number;
  href: string;
  type?: "statement" | "question"; // 'statement' for topics, 'question' for questions
  has_voted?: boolean;
}

// Beneficiary
export interface Beneficiary {
  id: number;
  name: string;
  image: string;
  amount: number;
}

// Key supporter
export interface KeySupporter {
  id: number;
  name: string;
  handle: string;
  image: string;
  votes: number;
  pledged: number;
  shares: number;
  category: "supporter" | "backer" | "friend" | "celebrity";
}

// Question asked by user
export interface QuestionAskedBy {
  name: string;
  handle: string;
  avatar: string;
  isCelebrity: boolean;
}

// Question
export interface Question {
  id: number;
  question: string;
  askedBy: QuestionAskedBy;
  votes: number;
  replies: number;
  time: string;
}

// Topic badge supporter
export interface TopicBadgeSupporter {
  name: string;
  avatar: string;
}

// Topic badge suggested by
export interface TopicBadgeSuggestedBy {
  name: string;
  handle: string;
  avatar: string;
  isCelebrity: boolean;
  time: string;
}

// Topic badge
export interface TopicBadge {
  id: number;
  label: string;
  color: "amber" | "blue" | "purple" | "rose";
  icon: "pulse" | "message" | "trending" | "users";
  votes: number;
  suggestedBy: TopicBadgeSuggestedBy;
  supporters: TopicBadgeSupporter[];
}

// Media item
export interface MediaItem {
  id: string;
  url: string;
  type: "image" | "video";
  title: string;
}

// Similar nomination
export interface SimilarNomination {
  id: number;
  nominee: string;
  nomineeImage: string;
  podcast: string;
  podcastImage: string;
  votes: number;
}

// Re-export ActivityItem
export type { ActivityItem };

