import type { ActivityItem } from "@/components/ui/organisms/carousels/ActivityCarousel.types";

// Platform types
export type Platform = "x" | "reddit" | "youtube";

// Source thread information
export interface SignalThread {
  id: string;
  platform: Platform;
  authorName: string;
  authorHandle: string;
  authorAvatar: string;
  authorVerified: boolean;
  tweetPreview: string;
  tweetUrl: string;
  engagementStats: {
    replies: number;
    likes: number;
    reposts: number;
  };
  startedAt: string;
  podcast: {
    name: string;
    slug: string;
    image: string;
    host: string;
  };
}

// Guest momentum status
export type MomentumStatus = "rising" | "stable" | "new";

// Platform breakdown percentages
export interface PlatformBreakdown {
  x: number;
  reddit: number;
  youtube: number;
}

// Question for a guest
export interface SignalQuestion {
  id: string;
  text: string;
  submitterName: string;
  submitterHandle: string;
  submitterAvatar: string;
  platform: Platform;
  upvotes: number;
  topic: string;
  createdAt: string;
  isUpvoted?: boolean;
}

// Guest requested by the community
export interface SignalGuest {
  id: string;
  rank: number;
  name: string;
  xHandle: string;
  image: string;
  bio: string;
  whyNow: string;
  topics: string[];
  mentionCount: number;
  voteCount: number;
  platformBreakdown: PlatformBreakdown;
  momentum: MomentumStatus;
  questions: SignalQuestion[];
  isVoted?: boolean;
}

// Activity types for the ticker
export type SignalActivityType = "endorse" | "share" | "question" | "milestone";

// Activity item for the ticker
export interface SignalActivity {
  id: string;
  type: SignalActivityType;
  userName: string;
  userAvatar?: string;
  userLocation?: string;
  targetGuest?: string;
  detail?: string;
  createdAt: string;
}

// Milestone progress state
export interface SignalMilestone {
  current: number;
  goal: number;
  hostSeen: boolean;
  nextMilestone: number;
  milestoneMessage: string;
}

// Supporter for recognition
export interface SignalSupporter {
  id: string;
  name: string;
  avatar: string;
  supporterNumber: number;
  isEarly: boolean;
  endorsedAt: string;
}

// Share platform options
export type SharePlatform = "x" | "reddit" | "facebook" | "copy";

// Share tone options
export type ShareTone = "thoughtful" | "excited" | "professional";

// Pre-populated share message
export interface ShareMessage {
  id: string;
  tone: ShareTone;
  template: string;
}

// Current user state
export interface UserState {
  hasEndorsed: boolean;
  supporterNumber: number | null;
  endorsedGuestIds: string[];
  upvotedQuestionIds: string[];
}

// Filter options for leaderboard
export type LeaderboardFilter = "all" | "most-mentioned" | "most-voted" | "rising";

// Sort options
export type LeaderboardSort = "top" | "new" | "trending";

// Re-export ActivityItem for consistency
export type { ActivityItem };
