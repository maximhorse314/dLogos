export interface FeedItem {
  id: string;
  text: string;
  count: number;
  label?: string; // Optional label (default: "UPVOTES")
  createdAt: string; // ISO timestamp
}

export interface FeedListProps {
  /**
   * Array of feed items to display
   */
  items: FeedItem[];
  
  /**
   * Optional title/header text (e.g., "FOUND 3 AUDIENCE SUBMISSIONS")
   * If not provided, no header will be shown
   */
  title?: string;
  
  /**
   * Optional className for custom styling
   */
  className?: string;
  
  /**
   * Optional className for the list container
   */
  listClassName?: string;

  /**
   * Optional display timestamp
   */
  displayTimestamp?: boolean;
}

