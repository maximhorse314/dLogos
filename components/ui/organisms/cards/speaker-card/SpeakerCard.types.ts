import * as React from "react";
import { CardImage, CardMetric, CardAction, CardBadge, CardAvatarGroup, CardProgress } from "@/types/ui/card";

/**
 * Base props for all speaker card variants
 * Use generic building blocks for flexibility
 */
export interface BaseSpeakerCardProps {
  // Primary entity (Speaker)
  title: string;
  subtitle?: string;
  description?: string;
  primaryImage: CardImage;
  
  // Secondary entity (Media/Podcast)
  secondaryTitle: string;
  secondaryImage: CardImage;
  
  // Optional elements (use as needed per variant)
  metric?: CardMetric;
  action?: CardAction;
  badge?: CardBadge;
  avatarGroup?: CardAvatarGroup;
  progress?: CardProgress;
  
  // Styling
  className?: string;
}

/**
 * Available speaker card variants
 */
export type SpeakerCardVariant = "hero" | "standard" | "simple" | "trending" | "live" | "topic" | "basic" | "fan";

/**
 * Props specific to "live" variant
 */
export interface SpeakerCardLiveProps extends Omit<BaseSpeakerCardProps, "secondaryTitle" | "secondaryImage"> {
  variant: "live";
  secondaryTitle?: string;
  secondaryImage?: CardImage;
  logo?: CardImage & { width?: number; height?: number };
  speakerPodcastSideBySide?: boolean;
  fansInfo?: {
    fans: Array<{
      src: string;
      alt: string;
      name?: string;
    }>;
    label: string;
  };
  renderMetric?: () => React.ReactNode;
}

/**
 * Props specific to "topic" variant
 */
export interface SpeakerCardTopicProps extends Omit<BaseSpeakerCardProps, "secondaryTitle" | "secondaryImage"> {
  variant: "topic";
  secondaryTitle?: string;
  secondaryImage?: CardImage;
  caption: string;
  badge?: {
    label: string;
    icon?: string;
  };
  metrics?: {
    favorites?: number;
    comments?: number;
    votes?: number;
  };
  renderMetric?: () => React.ReactNode;
}

/**
 * Props specific to "basic" variant
 */
export interface SpeakerCardBasicProps {
  variant: "basic";
  name: string;
  caption?: string;
  imageSrc: string;
  imageAlt: string;
  avatarSize?: "xs" | "sm" | "md" | "lg" | "xl" | string;
  className?: string;
  onClick?: () => void;
  enableHover?: boolean;
  captionClassName?: string;
  nameClassName?: string;
}

/**
 * Props for non-live, non-topic, non-basic, non-simple variants
 */
/**
 * Props specific to "fan" variant
 */
export interface SpeakerCardFanProps {
  variant: "fan";
  title: string;
  primaryImage: CardImage;
  fansInfo?: {
    fans: Array<{
      src: string;
      alt: string;
      name?: string;
    }>;
    label: string;
  };
  className?: string;
}

export interface SpeakerCardNonLiveProps extends BaseSpeakerCardProps {
  variant?: Exclude<SpeakerCardVariant, "live" | "topic" | "basic" | "fan">;
}

/**
 * Main speaker card props with variant selection
 * For "live" and "topic" variants, secondaryTitle and secondaryImage are optional
 * For "basic" variant, uses simplified props (name, caption, imageSrc, imageAlt)
 * For "simple" variant, only requires primaryImage, secondaryTitle, and secondaryImage
 */
export type SpeakerCardProps = SpeakerCardNonLiveProps | SpeakerCardLiveProps | SpeakerCardTopicProps | SpeakerCardBasicProps | SpeakerCardFanProps;

