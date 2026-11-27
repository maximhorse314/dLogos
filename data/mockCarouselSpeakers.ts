import { mockSpeakers } from "./mockSpeakers";

/**
 * Mock data for carousel speakers with trending information
 * Used in hero carousels and other speaker showcases
 */

export interface CarouselSpeakerData {
  speakerName: string;
  speakerDescription?: string;
  speakerImageSrc: string;
  speakerImageAlt?: string;
  mediaTitle: string;
  mediaLogoSrc: string;
  voteCount: number;
  onVoteClick: () => void;
  isTrending?: boolean;
  progressValue?: number;
  progressMax?: number;
  communityAvatars?: string[];
  communityCount?: number;
  // Optional fields for linking to nomination pages
  podcastSlug?: string;
  xHandle?: string;
}

/**
 * Trending speakers for hero carousel
 * Includes progress bars, badges, and community avatars
 */
export const trendingSpeakers: CarouselSpeakerData[] = [
  {
    ...mockSpeakers[0], // Jack Black
    isTrending: true,
    progressValue: 75,
    progressMax: 100,
    communityAvatars: [
      "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop&crop=faces"
    ],
    communityCount: 437,
  },
  {
    ...mockSpeakers[1], // Beyoncé
    isTrending: true,
    progressValue: 90,
    progressMax: 100,
    communityAvatars: [
      "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1488426862026-3ee34a7d66df?w=100&h=100&fit=crop&crop=faces",
    ],
    communityCount: 1193,
  },
  {
    ...mockSpeakers[2], // Marc Andreessen
    isTrending: true,
    progressValue: 60,
    progressMax: 100,
    communityAvatars: [
      "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&h=100&fit=crop&crop=faces",
    ],
    communityCount: 167,
  },
  {
    ...mockSpeakers[3], // Michael Jordan
    isTrending: true,
    progressValue: 85,
    progressMax: 100,
    communityAvatars: [
      "https://images.unsplash.com/photo-1507591064344-4c6ce005b128?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1506277886164-e25aa3f4ef7f?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1502823403499-6ccfcf4fb453?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=100&h=100&fit=crop&crop=faces",
    ],
    communityCount: 819,
  },
  {
    ...mockSpeakers[6], // AOC
    isTrending: true,
    progressValue: 85,
    progressMax: 100,
    communityAvatars: [
      "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1488426862026-3ee34a7d66df?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=100&h=100&fit=crop&crop=faces",
    ],
    communityCount: 853,
  },
  {
    ...mockSpeakers[8], // Jordan Peterson
    isTrending: true,
    progressValue: 85,
    progressMax: 100,
    communityAvatars: [
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100&h=100&fit=crop&crop=faces",
    ],
    communityCount: 812,
  },
  {
    ...mockSpeakers[11], // Mark Cuban
    isTrending: true,
    progressValue: 85,
    progressMax: 100,
    communityAvatars: [
      "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1506277886164-e25aa3f4ef7f?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1502823403499-6ccfcf4fb453?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=100&h=100&fit=crop&crop=faces",
      "https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=100&h=100&fit=crop&crop=faces",
    ],
    communityCount: 703,
  },
];

/**
 * Standard speakers for podcasters hero carousel
 * Simpler display without badges and progress bars
 */
export const standardSpeakers: CarouselSpeakerData[] = trendingSpeakers;

