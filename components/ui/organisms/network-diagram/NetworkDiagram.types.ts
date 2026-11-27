import { CardImage, CardMetric, CardBadge } from "@/types/ui/card";

export interface NetworkDiagramProps {
  // Speaker/Person info
  speakerName: string;
  speakerImage: CardImage;
  
  // Podcast/Show info
  podcastName: string;
  podcastImage: CardImage;
  
  // Metrics
  metrics?: CardMetric[];
  
  // Badge (Live/Status indicator)
  badge?: CardBadge;
  
  // Additional attendees for network nodes
  attendees?: Array<{
    id: string;
    avatarUrl: string;
  }>;
  
  className?: string;
}

export interface NetworkNodesProps {
  attendees: Array<{
    id: string;
    avatarUrl: string;
  }>;
}

