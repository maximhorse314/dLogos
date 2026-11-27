import { ReactNode } from "react";
import { Text } from "@/components/ui/atoms/typography/Text";
import { HexagonFanStack } from "@/components/ui/molecules/HexagonFanStack";
import { cn } from "@/utils/utils";

export interface Supporter {
  name: string;
  image: string;
  /** Fallback initials when image is unavailable */
  initials?: string;
}

export interface SupportersAvatarStackProps {
  /** Array of supporters to display */
  supporters: Supporter[];
  /** Maximum number of avatar images to show before the +more indicator */
  maxVisible?: number;
  /** Total count of supporters (used for the +more indicator) */
  totalCount: number;
  /** Size of each avatar */
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  /** Optional description text or element below the avatars */
  description?: ReactNode;
  /** Optional className for the container */
  className?: string;
  /** Layout variant: "stacked" (vertical, centered) or "inline" (horizontal) */
  variant?: "stacked" | "inline";
  /**
   * Separation stroke between overlapping hexes. Defaults to
   * `--fan-stack-gap` (paper / dark paper). Pass the surface colour when this
   * stack sits on a card that is not the page — e.g. white inside a dialog.
   */
  gapColor?: string;
}

/** The atom's square sizes, expressed as the hexagon widths HexagonFanStack takes. */
const HEX_WIDTHS: Record<NonNullable<SupportersAvatarStackProps["size"]>, number> = {
  xs: 22,
  sm: 29,
  md: 36,
  lg: 44,
  xl: 58,
};

/**
 * A stacked avatar group showing supporters, rendered by the house
 * `HexagonFanStack` — the default treatment for every stacked fan in the app.
 * This component is now just layout (centred vs inline) plus the description
 * line; the hexes, the gap stroke and the tooltips all come from the molecule.
 * 
 * Supports two variants:
 * - "stacked" (default): Avatars centered horizontally with description below
 * - "inline": Avatars on the left with description aligned to the right
 */
export function SupportersAvatarStack({
  supporters,
  maxVisible = 5,
  totalCount,
  size = "sm",
  description,
  className = "",
  variant = "stacked",
  gapColor,
}: SupportersAvatarStackProps) {
  const avatarStack = (
    <HexagonFanStack
      fans={supporters.slice(0, maxVisible).map((supporter, index) => ({
        id: index,
        name: supporter.name,
        imageUrl: supporter.image,
        initials: supporter.initials,
      }))}
      totalCount={totalCount}
      size={HEX_WIDTHS[size]}
      gapColor={gapColor}
      className="shrink-0"
      ariaLabel="Supporters"
    />
  );

  const descriptionElement = description && (
    <Text 
      variant="bodyS" 
      className={cn(
        "text-gray-500 dark:text-gray-400",
        variant === "inline" && "text-left"
      )}
    >
      {description}
    </Text>
  );

  if (variant === "inline") {
    return (
      <div className={cn("flex items-center gap-6", className)}>
        {avatarStack}
        {descriptionElement}
      </div>
    );
  }

  // Default "stacked" variant
  return (
    <div className={cn("flex flex-col items-center gap-2", className)}>
      {avatarStack}
      {descriptionElement}
    </div>
  );
}

