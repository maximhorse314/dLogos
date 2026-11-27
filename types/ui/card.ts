// ============================================
// GENERIC CARD BUILDING BLOCKS
// ============================================

/**
 * Generic image configuration for any card
 */
export interface CardImage {
  src: string;
  alt: string;
  /**
   * Size can be a predefined token or a custom Tailwind arbitrary value
   * Examples: "md", "xl", "size-[102px]", "w-[140px] h-[140px]"
   */
  size?: "xs" | "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" | string;
}

/**
 * Generic count/metric display
 * Use this for votes, nominees, fans, comments, etc.
 */
export interface CardMetric {
  value: number;
  label?: string;  // "VOTES", "NOMINEES", "FANS", etc.
  icon?: string;  // Icon variant name
  showIcon?: boolean;
  formatter?: (value: number) => string;
}

/**
 * Generic action button configuration
 */
export interface CardAction {
  label: string;
  url?: string;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "primaryDark";
  target?: "_blank" | "_self";
}

/**
 * Generic badge/status indicator
 */
export interface CardBadge {
  label: string;
  icon?: string;  // Icon variant name
  variant?: "primary" | "secondary" | "accent" | "warning";
}

/**
 * Generic avatar group configuration
 */
export interface CardAvatarGroup {
  avatars: Array<{
    src: string;
    alt: string;
    name?: string;
  }>;
  max?: number;
  label?: string;
}

/**
 * Generic progress indicator
 */
export interface CardProgress {
  current: number;
  max: number;
  variant?: "default" | "gold" | "purple" | "custom";
}

