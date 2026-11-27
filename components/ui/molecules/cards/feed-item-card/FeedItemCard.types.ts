export interface FeedItemCardProps {
  /**
   * The main content/text of the feed item
   */
  text: string;
  
  /**
   * Count value to display
   */
  count: number;
  
  /**
   * Label for the count (default: "UPVOTES")
   */
  label?: string;
  
  /**
   * Time ago text (e.g., "1 DAY AGO", "4 DAYS AGO")
   */
  timeAgo: string;
  
  /**
   * Optional className for custom styling
   */
  className?: string;

  /**
   * Optional display timestamp
   */
  displayTimestamp?: boolean;
}

