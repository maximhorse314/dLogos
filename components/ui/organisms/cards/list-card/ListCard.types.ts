import { IconVariant } from "@/components/ui/atoms/icons/Icon";

export type ListCardVariant = "default" | "outlined" | "minimal";
export type ListCardItemSpacing = "tight" | "comfortable" | "relaxed";

/**
 * Props for ListCard component
 * Displays a titled list with icons
 */
export interface ListCardProps {
  // Content
  title: string;
  caption?: string;
  subtitle?: string;
  titleIcon?: IconVariant;
  titleIconClassName?: string;
  titleIconColorClassName?: string;
  items: string[];
  itemIcon?: IconVariant;
  titleContainerClassName?: string;
  // Styling
  variant?: ListCardVariant;
  className?: string;
  
  // Layout
  itemSpacing?: ListCardItemSpacing;
}

