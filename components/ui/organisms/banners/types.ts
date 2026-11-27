// Banner component types
export type BannerVariant = "vote" | "shape" | "share";

export interface BaseBannerProps {
  className?: string;
  variant: BannerVariant;
}

export interface VoteBannerProps extends BaseBannerProps {
  variant: "vote";
  voteTitle: string;
  voteDescription: string;
  nomineesCount: number;
  votesCount: number;
  speakerName: string;
  podcastName: string;
  voteCount: number;
  speakerImage: string;
  podcastLogo: string;
  liveNominationsTitle: string;
}

export interface ShapeBannerProps extends BaseBannerProps {
  variant: "shape";
  title: string;
  description: string;
  checklist: string[];
  featuredQuestion: {
    question: string;
    askedBy: string;
    views: string;
    comments: string;
    shares: string;
    communityResponses: number;
    communityAvatars: string[];
  };
}

export interface ShareBannerProps extends BaseBannerProps {
  variant: "share";
  title: string;
  description: string;
  userProfile: {
    username: string;
    title: string;
    since: string;
    avatar: string;
    stats: {
      medals: string;
      rating: string;
      views: string;
    };
    badges: string[];
    latestSuccess: {
      title: string;
      timeAgo: string;
    };
  };
}

export type HowItBannerProps = VoteBannerProps | ShapeBannerProps | ShareBannerProps;

// Legacy interface for backward compatibility
export interface HowItBannerPropsLegacy {
  className?: string;
  voteTitle: string;
  voteDescription: string;
  nomineesCount: number;
  votesCount: number;
  speakerName: string;
  podcastName: string;
  voteCount: number;
  speakerImage: string;
  podcastLogo: string;
  liveNominationsTitle: string;
}
