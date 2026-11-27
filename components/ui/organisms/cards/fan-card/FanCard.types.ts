import { CardImage } from "@/types/ui/card";

/**
 * Stats section for fan card
 */
export interface FanStats {
  medals: string;
  rating: string;
  views: string;
}

/**
 * Latest success/achievement section
 */
export interface FanSuccess {
  title: string;
  timeAgo: string;
}

/**
 * Props for fan/user profile card
 * Uses generic building blocks for flexibility
 */
export interface FanCardProps {
  // User Info
  username: string;
  title: string;
  since: string;
  avatar: CardImage;
  
  // Stats
  stats: FanStats;
  
  // Badges
  badges: string[];
  
  // Latest Success
  latestSuccess: FanSuccess;
  
  // Styling
  className?: string;
}

