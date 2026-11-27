import * as React from "react";
import { useState, useEffect, useMemo } from "react";
import { MediaGridBase, BaseGridProps } from "@/components/common/MediaGridBase";
import { PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { isNominationMedia, extractMediaType } from "@/utils/utils";
import type { MediaGridItem } from "@/types/media";
import Text from "@/components/ui/atoms/typography/Text";

export interface PodcastEmbeddedMediaGridProps extends BaseGridProps<PodcastEmbeddedMedia> {
  nominationId: string;
  media?: PodcastEmbeddedMedia[];
  showFilters?: boolean;
  title?: string; // Optional title for the grid
}

export const PodcastEmbeddedMediaGrid: React.FC<PodcastEmbeddedMediaGridProps> = (props) => {
  const {
    nominationId,
    media = [],
    onReorder,
    showFilters = false,
    title,
    ...baseProps
  } = props;

  const [activeFilter, setActiveFilter] = useState<"all" | "recent" | "youtube" | "twitter" | "tiktok" | "instagram">("all");

  // Filter and sort media
  const filteredAndSortedMedia = useMemo(() => {
    let filtered = [...media];

    // Determine if we're filtering by time or platform
    const isTimeFilter = activeFilter === "recent";
    const isPlatformFilter = activeFilter !== "all" && activeFilter !== "recent";

    // Filter by platform
    if (isPlatformFilter) {
      filtered = filtered.filter((item) => {
        const platform = extractMediaType(item.asset_url);
        return platform === activeFilter;
      });
    }

    // Filter by time (Recent = last 30 days)
    if (isTimeFilter) {
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      filtered = filtered.filter((item) => {
        const itemDate = new Date(item.created_at);
        return itemDate >= thirtyDaysAgo;
      });
    }

    // When "recent" is selected, sort ONLY by created_at, completely ignoring any other order
    if (isTimeFilter) {
      filtered.sort((a, b) => {
        const dateA = new Date(a.created_at).getTime();
        const dateB = new Date(b.created_at).getTime();
        
        // Handle invalid dates - put them at the end
        if (isNaN(dateA) && isNaN(dateB)) return 0;
        if (isNaN(dateA)) return 1;
        if (isNaN(dateB)) return -1;
        
        // Most recent first (larger timestamp = more recent)
        return dateB - dateA;
      });
    }

    return filtered;
  }, [media, activeFilter]);

  // Get available platforms from media
  const availablePlatforms = useMemo(() => {
    const platforms = new Set<string>();
    media.forEach((item) => {
      const platform = extractMediaType(item.asset_url);
      if (platform && platform !== "video" && platform !== "audio") {
        platforms.add(platform);
      }
    });
    return Array.from(platforms) as ("youtube" | "twitter" | "tiktok" | "instagram")[];
  }, [media]);

  const platformLabels: Record<string, string> = {
    youtube: "YouTube",
    twitter: "X",
    tiktok: "TikTok",
    instagram: "Instagram",
  };

  // Adapter to ensure only PodcastEmbeddedMedia[] is sent to onReorder
  const handleReorder =
    onReorder ?
      (items: MediaGridItem[]) => {
        onReorder(items.filter(isNominationMedia));
      }
    : undefined;

  return (
    <div className="w-full">
      {/* Header with title and filters */}
      {(title || showFilters) && (
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
          {title && (
            <Text variant="h4">
              {title}
            </Text>
          )}
          
          {showFilters && (
            <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 p-1 rounded-lg">
              <button
                onClick={() => setActiveFilter("all")}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  activeFilter === "all"
                    ? "bg-white dark:bg-gray-950 text-gray-900 dark:text-white shadow-sm"
                    : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
                }`}
              >
                All
              </button>
              <button
                onClick={() => setActiveFilter("recent")}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  activeFilter === "recent"
                    ? "bg-white dark:bg-gray-950 text-gray-900 dark:text-white shadow-sm"
                    : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
                }`}
              >
                Recent
              </button>
              {availablePlatforms.map((platform) => (
                <button
                  key={platform}
                  onClick={() => setActiveFilter(platform)}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    activeFilter === platform
                      ? "bg-white dark:bg-gray-950 text-gray-900 dark:text-white shadow-sm"
                      : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
                  }`}
                >
                  {platformLabels[platform] || platform}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Media Grid - Always preserve order since we handle sorting internally */}
      <MediaGridBase
        items={filteredAndSortedMedia}
        onReorder={handleReorder}
        preserveOrder={true}
        showDiveDeeper={false}
        {...baseProps}
      />
    </div>
  );
};


