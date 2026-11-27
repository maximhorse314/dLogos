export type ActivityType =
  | "pledge"
  | "question"
  | "vote"
  | "comment"
  | "share"
  | "topic";

export interface ActivityItem {
  id: string;
  name: string;
  action: string;
  type: ActivityType;
  time: string;
  avatar?: string;
  /** Optional link to user profile */
  profileUrl?: string;
  /** Whether this is a celebrity/famous person (shows golden ring) */
  isCelebrity?: boolean;
  /** Additional context shown on hover (e.g., the question asked, comment made) */
  detail?: string;
}

export interface ActivityCarouselProps {
  /** Array of activity items to display */
  activities: ActivityItem[];
  /** Scroll speed in pixels per second (default: 30) */
  autoPlayInterval?: number;
  /** Additional className for the container */
  className?: string;
}

