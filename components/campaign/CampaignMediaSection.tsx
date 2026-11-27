"use client";

import React, { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { ChevronDown, ChevronUp, Pencil, Plus, Settings } from "lucide-react";
import { MediaGrid } from "@/components/petition/MediaGrid";
import { CampaignMediaManager } from "./CampaignMediaManager";
import { CampaignAppearanceManager } from "./CampaignAppearanceManager";
import { CampaignAppearancesCarousel } from "./CampaignAppearancesCarousel";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import type { MediaItem } from "@/interfaces/petition";
import type { CampaignMediaItem } from "@/interfaces/campaign";

// Default hardcoded media for backward compatibility (until data is in DB)
const DEFAULT_MEDIA: CampaignMediaItem[] = [
  {
    id: "1",
    type: "twitter",
    url: "https://x.com/donwinslow/status/2009033704228966731",
    index: 0,
    title: "Don Winslow"
  },
  {
    id: "2",
    type: "twitter",
    url: "https://x.com/jeninyounesesq/status/2009096021008163003",
    index: 1,
    title: "Jenin Younes"
  },
  {
    id: "3",
    type: "twitter",
    url: "https://x.com/paulg/status/2008974484112314391",
    index: 2,
    title: "Paul Graham"
  },
  {
    id: "4",
    type: "twitter",
    url: "https://x.com/jason/status/2008994047017271702",
    index: 3,
    title: "Jason"
  },
  {
    id: "5",
    type: "twitter",
    url: "https://x.com/zlatti_71/status/2009131274426888488",
    index: 4,
    title: "Zlatti"
  },
  {
    id: "6",
    type: "youtube",
    url: "https://youtube.com/shorts/nN6iClxdGxk",
    index: 5,
    title: "Video"
  },
  {
    id: "7",
    type: "twitter",
    url: "https://x.com/cenkuygur/status/2009037707021037808",
    index: 6,
    title: "Cenk Uygur"
  },
];

// Platform labels for filter display
const platformLabels: Record<string, string> = {
  twitter: "X",
  youtube: "YouTube",
  tiktok: "TikTok",
  instagram: "Instagram",
  reddit: "Reddit",
  discord: "Discord",
};

interface CampaignMediaSectionProps {
  campaignSlug: string;
  media?: CampaignMediaItem[];
  onMediaUpdate?: () => void;
  className?: string;
}

export function CampaignMediaSection({
  campaignSlug,
  media: propMedia,
  onMediaUpdate,
  className = "",
}: CampaignMediaSectionProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [showManager, setShowManager] = useState(false);
  const [showAppearanceManager, setShowAppearanceManager] = useState(false);
  const { isAdmin } = useIsAdmin();

  // Use prop media if provided (from DB), otherwise use defaults for justice-for-renee
  const rawMedia = propMedia && propMedia.length > 0
    ? propMedia
    : campaignSlug === "justice-for-renee"
      ? DEFAULT_MEDIA
      : [];

  // Get available platforms from media
  const availablePlatforms = useMemo(() => {
    const platforms = new Set<string>();
    rawMedia.forEach((item) => {
      if (item.type) {
        platforms.add(item.type);
      }
    });
    return Array.from(platforms);
  }, [rawMedia]);

  // Filter media by platform
  const filteredMedia = useMemo(() => {
    if (activeFilter === "all") return rawMedia;
    return rawMedia.filter((item) => item.type === activeFilter);
  }, [rawMedia, activeFilter]);

  // Convert CampaignMediaItem to MediaItem for MediaGrid
  const mediaForGrid: MediaItem[] = filteredMedia.map((item) => ({
    type: item.type === "discord" ? "twitter" : item.type, // Discord fallback (reddit now supported)
    url: item.url,
    index: item.index,
    title: item.title,
  }));

  // Only hide for non-admins when empty
  if (rawMedia.length === 0 && !isAdmin) return null;

  // Admin empty state - show section with add button when no media
  if (rawMedia.length === 0 && isAdmin) {
    return (
      <section className={`space-y-8 ${className}`}>
        <div className="flex items-start justify-between p-6 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-900/50">
          <div>
            <h2 className="font-author text-3xl sm:text-4xl font-semibold text-gray-900 dark:text-white tracking-tight">
              What People Are Saying
            </h2>
            <p className="font-dm-sans mt-1 text-gray-500 dark:text-gray-400">
              No media added yet. Add tweets, videos, or other embeds to showcase public voices.
            </p>
          </div>
          <Button
            onClick={() => setShowManager(true)}
            className="flex-shrink-0"
          >
            <Plus className="w-4 h-4 mr-2" />
            Add Media
          </Button>
        </div>

        {/* Admin media manager modal */}
        <CampaignMediaManager
          open={showManager}
          onOpenChange={setShowManager}
          campaignSlug={campaignSlug}
          media={rawMedia}
          onSuccess={onMediaUpdate}
        />
      </section>
    );
  }

  return (
    <section className={`space-y-8 ${className}`}>
      {/* Section header */}
      <div className="flex items-start justify-between">
        <div>
          <h2 className="font-author text-3xl sm:text-4xl font-semibold text-gray-900 dark:text-white tracking-tight">
            What People Are Saying
          </h2>
          <p className="font-dm-sans mt-1 text-gray-500 dark:text-gray-400">
            These voices are already speaking out.{" "}
            <a
              href="#who-needs-to-talk"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById("who-needs-to-talk")?.scrollIntoView({
                  behavior: "smooth",
                  block: "start",
                });
              }}
              className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 underline underline-offset-2 cursor-pointer"
            >
              Nominate who should be next
            </a>
            .
          </p>
        </div>

        {/* Admin edit button */}
        {isAdmin && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowManager(true)}
            className="flex-shrink-0"
          >
            <Pencil className="w-4 h-4" />
          </Button>
        )}
      </div>

      {/* Recent Coverage Carousel */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-author text-sm font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
            Recent Coverage
          </h3>
          {isAdmin && (
            <button
              onClick={() => setShowAppearanceManager(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors"
            >
              <Settings className="w-3.5 h-3.5" />
              Manage
            </button>
          )}
        </div>
        <CampaignAppearancesCarousel campaignSlug={campaignSlug} />
      </div>

      {/* Platform filter pills */}
      {availablePlatforms.length > 1 && (
        <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 p-1 rounded-lg w-fit">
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

      {/* Media grid with expansion */}
      <div className="relative">
        <div
          className={`transition-all duration-500 ease-in-out ${
            !isExpanded ? "max-h-[700px] overflow-hidden" : ""
          }`}
        >
          <MediaGrid
            media={mediaForGrid}
            maxColumns={2}
            className="tweet-container"
            petitionSlug={campaignSlug}
            limitItems={isExpanded ? undefined : 4}
            showDiveDeeper={false}
          />
        </div>

        {/* Gradient overlay when collapsed */}
        {!isExpanded && filteredMedia.length > 4 && (
          <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-white dark:from-gray-950 to-transparent pointer-events-none" />
        )}

        {/* Expand/collapse button */}
        {filteredMedia.length > 4 && (
          <div className="relative z-20 mt-4">
            <div className="flex justify-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsExpanded(!isExpanded)}
                className="flex items-center gap-2 text-sm bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800"
              >
                {isExpanded ? (
                  <>
                    <ChevronUp className="w-4 h-4" />
                    Show less
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-4 h-4" />
                    Show {filteredMedia.length - 4} more
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Admin media manager modal */}
      {isAdmin && (
        <CampaignMediaManager
          open={showManager}
          onOpenChange={setShowManager}
          campaignSlug={campaignSlug}
          media={rawMedia}
          onSuccess={onMediaUpdate}
        />
      )}

      {/* Appearance Manager (Admin) */}
      {isAdmin && (
        <CampaignAppearanceManager
          isOpen={showAppearanceManager}
          onClose={() => setShowAppearanceManager(false)}
          campaignSlug={campaignSlug}
        />
      )}
    </section>
  );
}
