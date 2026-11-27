import React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/utils/utils";

export interface ProfileSkeletonProps {
  /**
   * Avatar shape variant
   * @default "circle"
   */
  avatarVariant?: "circle" | "rounded";
  /**
   * Avatar size
   * @default "size-[120px]"
   */
  avatarSize?: string;
  /**
   * Name skeleton width
   * @default "w-32"
   */
  nameWidth?: string;
  /**
   * Subtitle skeleton width
   * @default "w-24"
   */
  subtitleWidth?: string;
  /**
   * Number of description/bio lines to show
   * @default 2
   */
  descriptionLines?: number;
  /**
   * Show X icon skeleton at bottom
   * @default true
   */
  showIcon?: boolean;
  /**
   * Additional className for the container
   */
  className?: string;
  /**
   * Background color for skeletons
   * @default "bg-dld-white/10"
   */
  skeletonBg?: string;
}

/**
 * Generic profile skeleton loader
 * Reusable skeleton component for profile-like layouts (speakers, podcasts, etc.)
 * 
 * @example
 * // Speaker skeleton (circular avatar, 2 lines)
 * <ProfileSkeleton avatarVariant="circle" nameWidth="w-32" descriptionLines={2} />
 * 
 * @example
 * // Podcast skeleton (rounded avatar, 3 lines)
 * <ProfileSkeleton avatarVariant="rounded" nameWidth="w-40" subtitleWidth="w-32" descriptionLines={3} />
 */
export const ProfileSkeleton: React.FC<ProfileSkeletonProps> = ({
  avatarVariant = "circle",
  avatarSize = "size-[120px]",
  nameWidth = "w-32",
  subtitleWidth = "w-24",
  descriptionLines = 2,
  showIcon = true,
  className,
  skeletonBg = "bg-dld-white/10",
}) => {
  const avatarRounded = avatarVariant === "circle" ? "rounded-full" : "rounded-[40px]";
  
  // Generate description line widths (decreasing widths for natural look)
  const descriptionWidths = [
    "w-full",
    "w-5/6",
    "w-4/5",
    "w-3/4",
    "w-2/3",
  ].slice(0, descriptionLines);

  return (
    <div className={cn("flex flex-col items-center h-full justify-center relative", className)}>
      <div className="relative">
        {/* Avatar skeleton */}
        <Skeleton className={cn(avatarSize, avatarRounded, skeletonBg)} />
      </div>
      
      {/* Name skeleton */}
      <Skeleton className={cn("h-6", nameWidth, skeletonBg, "rounded mt-6")} />
      
      {/* Subtitle skeleton */}
      <Skeleton className={cn("h-4", subtitleWidth, skeletonBg, "rounded mt-2")} />
      
      {/* Description/Bio skeleton */}
      {descriptionLines > 0 && (
        <div className="mt-4 space-y-2 max-w-md w-full">
          {descriptionWidths.map((width, index) => (
            <Skeleton
              key={index}
              className={cn("h-4", width, skeletonBg, "rounded")}
            />
          ))}
        </div>
      )}
      
      {/* X icon skeleton */}
      {showIcon && (
        <Skeleton className={cn("mt-6 w-6 h-6", skeletonBg, "rounded")} />
      )}
    </div>
  );
};

export default ProfileSkeleton;

