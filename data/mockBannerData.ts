/**
 * Mock data for banner components
 * Used in landing pages and Storybook stories
 */

import type { VoteBannerContentProps } from "@/components/ui/organisms/banners/how-it-works/variants/VoteBannerContent";
import type { ShareBannerContentProps } from "@/components/ui/organisms/banners/how-it-works/variants/ShareBannerContent";
import type { ShapeBannerContentProps } from "@/components/ui/organisms/banners/how-it-works/variants/ShapeBannerContent";

/**
 * Vote Banner Data
 */
export const voteBannerContent: VoteBannerContentProps = {
  speakerName: "Vitalik Buterin",
  podcastName: "Bankless",
  voteCount: 39516,
  speakerImage: "/faces/vitalik.png",
  podcastLogo: "/podcasts/bankless.png",
  liveNominationsTitle: "Live Nominations",
};

export const voteBannerText = {
  label: "VOTE",
  title: "Vote for podcast guests",
  description: "Vote for speakers you'd like to see on your favorite podcasts especially during powerful cultural moments",
};

/**
 * Shape Banner Data
 */
export const shapeBannerContent: ShapeBannerContentProps = {
  featuredQuestion: {
    question: "What framework do you use to evaluate risk when everyone else sees only opportunity?",
    askedBy: "Tim Ferriss",
    views: "2.3M",
    comments: "847",
    shares: "12K",
    communityResponses: 430,
    communityAvatars: [
      "/faces/fans_1.png",
      "/faces/fans_2.png",
      "/faces/fans_3.png",
      "/faces/fans_4.png",
      "/faces/fans_5.png",
    ],
  },
};

export const shapeBannerText = {
  label: "SHAPE",
  title: "Suggest topics and questions",
  description: "Submit bold questions, suggest timely topics, and comment why the episode would be awesome",
};

/**
 * Share Banner Data
 */
export const shareBannerContent: ShareBannerContentProps = {
  userProfile: {
    username: "culturecurator",
    title: "Dialogue Champion",
    since: "2025",
    avatar: {
      src: "/faces/random.jpg",
      alt: "culturecurator",
    },
    stats: {
      medals: "847",
      rating: "92%",
      views: "12K",
    },
    badges: [
      "Tastemaker Elite",
      "100+ Successful",
      "Early Adopter",
      "Viral Nominator",
    ],
    latestSuccess: {
      title: "Melinda Gates appeared on Call Her Daddy!",
      timeAgo: "2 days ago",
    },
  },
};

export const shareBannerText = {
  label: "SHARE",
  title: "Rally support from fellow fans",
  description: "Share your vote on social media to gain more supporters and build your reputation as someone who catalyzes important dialogue",
};

/**
 * Alternative Vote Banner Data (for variety in Storybook)
 */
export const alternateVoteBannerContent: VoteBannerContentProps = {
  speakerName: "Elon Musk",
  podcastName: "The Joe Rogan Experience",
  voteCount: 15420,
  speakerImage: "/faces/elon_musk.jpg",
  podcastLogo: "/podcasts/jre.webp",
  liveNominationsTitle: "Trending Now",
};

