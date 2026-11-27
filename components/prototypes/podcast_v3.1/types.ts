export * from "@/components/podcast/v3/types";

export interface V3_1ShowcaseEpisode {
  id: string;
  title: string;
  guestName: string;
  guestImage: string;
  date: string;
  duration: string;
  description: string;
  thumbnailUrl: string;
  listenUrl?: string;
  shapedByFans: boolean;
  insights: Array<{ text: string; tags: string[] }>;
  unansweredQuestions: Array<{ text: string }>;
}

export interface V3_1EpisodePossibility {
  id: string;
  guest: {
    name: string;
    xHandle: string;
    image: string;
    field: string;
    rank: number;
    totalTopGuests: number;
  };
  topic: {
    id: string;
    title: string;
    category: string;
    voteCount: number;
  };
  hypotheticalTitle: string;
  /** Dominant accent colour derived from the guest image (hex). Drives card background tinting. */
  accentColor: string;
  questions: Array<{
    id: string;
    text: string;
    voteCount: number;
  }>;
  totalVotes: number;
  voteMilestone: number;
  podcastImage: string;
}

export interface V3_1Countdown {
  days: number;
  hours: number;
  minutes: number;
}

export interface V3_1Milestone {
  threshold: number;
  label: string;
  reached: boolean;
}

export interface V3_1MilestoneProgress {
  currentVotes: number;
  milestones: V3_1Milestone[];
}

export interface NominationCardData {
  id: string;
  guest: {
    name: string;
    xHandle: string;
    image: string;
    field: string;
    rank: number;
    voteCount: number;
    trendDirection: "up" | "down" | "stable";
    trendDelta: number;
  };
  featuredTopic: {
    id: string;
    title: string;
    category: string;
  };
  hypotheticalTitle: string;
  accentColor: string;
  podcastImage: string;
  communityTopics: Array<{
    id: string;
    text: string;
    upvotes: number;
  }>;
  totalTopicCount: number;
}

export interface TopicCardData {
  id: string;
  title: string;
  category: string;
  accentColor: string;
  topicUpvotes: number;
  tags: string[];
  type: "statement" | "question";
  guests: Array<{
    name: string;
    xHandle: string;
    image: string;
    field: string;
    rank: number;
    voteCount: number;
  }>;
  questions: Array<{
    id: string;
    text: string;
    voteCount: number;
  }>;
  totalQuestionCount: number;
}
