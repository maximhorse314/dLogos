import React from "react";
import { cn } from "@/utils/utils";
import { Avatar } from "../../atoms/avatars/Avatar";

export interface AvatarGroupProps {
  /**
   * Array of avatar data
   */
  avatars: {
    src: string;
    alt: string;
    name?: string;
  }[];
  /**
   * Maximum number of avatars to display
   */
  max?: number;
  /**
   * Size of each avatar
   */
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  /**
   * Shape variant
   */
  variant?: "circle" | "rounded" | "hexagon";
  /**
   * Spacing between avatars (negative margin)
   */
  spacing?: "tight" | "normal" | "loose";
  /**
   * Show remaining count when max is exceeded
   */
  showCount?: boolean;
  /**
   * Additional CSS classes
   */
  className?: string;
  /**
   * Click handler for individual avatars
   */
  onAvatarClick?: (index: number, avatar: { src: string; alt: string; name?: string }) => void;
}

const sizeClasses = {
  xs: "size-6",
  sm: "size-8", 
  md: "size-10",
  lg: "size-12",
  xl: "size-16"
};

const spacingClasses = {
  tight: "-space-x-1",
  normal: "-space-x-2", 
  loose: "-space-x-3"
};

export const AvatarGroup: React.FC<AvatarGroupProps> = ({
  avatars,
  max = 4,
  size = "md",
  variant = "circle",
  spacing = "normal",
  showCount = true,
  className,
  onAvatarClick
}) => {
  const displayAvatars = avatars.slice(0, max);
  const remainingCount = avatars.length - max;

  const handleAvatarClick = (index: number, avatar: { src: string; alt: string; name?: string }) => {
    if (onAvatarClick) {
      onAvatarClick(index, avatar);
    }
  };

  return (
      <div className={cn("flex items-center", spacingClasses[spacing], className)}>
        {displayAvatars.map((avatar, index) => (
          <Avatar
            key={`${avatar.src}-${index}`}
            src={avatar.src}
            alt={avatar.alt}
            name={avatar.name}
            size={size}
            variant={variant}
            clickable={!!onAvatarClick}
            onClick={() => handleAvatarClick(index, avatar)}
          />
        ))}
      
      {remainingCount > 0 && showCount && (
        <div
          className={cn(
            "relative inline-flex items-center justify-center bg-gray-500 text-white text-xs font-medium ring-2 ring-white",
            sizeClasses[size],
            variant === "circle" ? "rounded-full" : variant === "rounded" ? "rounded-lg" : "rounded-lg"
          )}
          style={variant === "hexagon" ? {
            WebkitMask: "url('/svgs/hexagon.svg') no-repeat center/contain",
            mask: "url('/svgs/hexagon.svg') no-repeat center/contain"
          } : undefined}
        >
          +{remainingCount}
        </div>
      )}
      </div>
  );
};

export default AvatarGroup;
