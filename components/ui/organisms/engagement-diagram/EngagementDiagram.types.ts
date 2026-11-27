import { CardImage } from "@/types/ui/card";

export interface EngagementMetric {
  icon: string;
  value: number;
  position: "top" | "bottom-left" | "bottom-right";
}

export interface EngagementDiagramProps {
  title: string;
  description: string;
  speakerName: string;
  speakerImage: CardImage;
  metrics: EngagementMetric[];
  attendees: Array<{
    id: string;
    avatarUrl: string;
  }>;
  className?: string;
}

