import React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/utils/utils";

export interface SearchBoxMobileSkeletonProps {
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
 * Skeleton loader for SearchBoxMobile component
 * Displays multiple list item skeletons matching the search results layout
 */
export const SearchBoxMobileSkeleton: React.FC<SearchBoxMobileSkeletonProps> = ({
  count = 6,
  className,
  skeletonBg = "bg-dld-white/10",
}) => {
  return (
    <ul className={cn("mt-1", className)}>
      {Array.from({ length: count }).map((_, index) => (
        <li
          key={index}
          className="py-3 px-4"
        >
          {/* Text skeleton - matches Text variant="h6" */}
          <Skeleton
            className={cn(
              "h-6 rounded",
              // Varying widths for more natural look
              index % 3 === 0 ? "w-full" : index % 3 === 1 ? "w-5/6" : "w-4/5",
              skeletonBg
            )}
          />
        </li>
      ))}
    </ul>
  );
};

export default SearchBoxMobileSkeleton;

