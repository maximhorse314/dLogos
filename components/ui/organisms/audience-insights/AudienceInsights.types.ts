import { MetricNode } from "@/components/ui/organisms/metric-hub-diagram/MetricHubDiagram.types";
import { FeedItem } from "@/components/ui/organisms/feed-list/FeedList.types";

export interface TopicData {
  topic: string;
  metrics: MetricNode[];
  feedItems: FeedItem[];
}

export interface AudienceInsightsProps {
  /**
   * Array of topic data objects, each containing topic name, metrics, and feed items
   */
  topics: TopicData[];
  
  /**
   * Default selected topic (by index or topic name)
   * If not provided, first topic will be selected
   */
  defaultTopic?: string;
  
  /**
   * Optional className for custom styling
   */
  className?: string;
}

