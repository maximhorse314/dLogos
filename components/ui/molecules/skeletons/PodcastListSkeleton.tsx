import React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/utils/utils";

export interface PodcastListSkeletonProps {
  /**
   * Number of skeleton items to display
   * @default 6
   */
  count?: number;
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
 * Skeleton loader for PodcastList component
 * Displays multiple podcast card skeletons in a grid layout matching PodcastList
 */
export const PodcastListSkeleton: React.FC<PodcastListSkeletonProps> = ({
  count = 6,
  className,
  skeletonBg = "bg-dld-white/10",
}) => {
  return (
    <div
      className={cn(
        "flex flex-wrap justify-center gap-8 overflow-y-auto custom-scrollbar pr-1",
        className
      )}
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="flex flex-col items-center justify-center w-[144px] min-w-[144px] min-h-[154px]"
        >
          {/* Image skeleton - rounded (not circular), matches PodcasterCard size */}
          <Skeleton
            className={cn(
              "size-[72px] sm:size-[64px] rounded-sm",
              skeletonBg
            )}
          />

          {/* Title skeleton */}
          <Skeleton
            className={cn(
              "h-5 w-28 mt-2 rounded",
              skeletonBg
            )}
          />

          {/* Caption/Categories skeleton */}
          <Skeleton
            className={cn(
              "h-4 w-24 mt-1 rounded",
              skeletonBg
            )}
          />
        </div>
      ))}
    </div>
  );
};

export default PodcastListSkeleton;

