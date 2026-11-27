import { CardImage, CardMetric } from "@/types/ui/card";

export type PodcasterCardVariant = "standard" | "simple" | "basic";

/**
 * Props for podcaster/podcast card
 * Uses generic building blocks for flexibility
 */
export interface PodcasterCardProps {
  title: string;
  image: CardImage;
  metric?: CardMetric;
  secondaryMetric?: CardMetric;
  className?: string;
  displayMetric?: boolean;
  variant?: PodcasterCardVariant;
  caption?: string;
  onClick?: () => void;
  enableHover?: boolean;
  captionClassName?: string;
  titleClassName?: string;
  imageClassName?: string;
}

