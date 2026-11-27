import React from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Wand2, ChevronRight } from "lucide-react";
import type { CampaignSpeaker, CampaignPodcastNomination } from "@/interfaces/campaign";

interface CampaignItemTooltipProps {
  item: CampaignSpeaker | CampaignPodcastNomination;
  itemType: "speaker" | "podcast";
  isVisible: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  position?: { x: number; y: number };
  onViewClick?: () => void;
}

// Type guard to check if item is a speaker
function isSpeaker(item: CampaignSpeaker | CampaignPodcastNomination): item is CampaignSpeaker {
  return "display_name" in item && "x_handle" in item;
}

export const CampaignItemTooltip: React.FC<CampaignItemTooltipProps> = ({
  item,
  itemType,
  isVisible,
  onMouseEnter,
  onMouseLeave,
  position = { x: 0, y: 0 },
  onViewClick,
}) => {
  // Only render if visible and we're in the browser
  if (!isVisible || typeof window === "undefined") {
    return null;
  }

  const voteCount = item.vote_count || 0;

  // Get display info based on item type
  const getSpeakerInfo = (speaker: CampaignSpeaker) => {
    const truncatedBio = speaker.bio && speaker.bio.length > 100
      ? `${speaker.bio.substring(0, 100)}...`
      : speaker.bio;

    return {
      name: speaker.display_name,
      handle: speaker.x_handle,
      imageUrl: speaker.image_url,
      bio: truncatedBio,
      buttonText: "View Profile",
    };
  };

  const getPodcastInfo = (nomination: CampaignPodcastNomination) => {
    return {
      name: nomination.podcast_name,
      handle: undefined,
      imageUrl: nomination.podcast_image_url,
      bio: undefined, // Podcasts don't have descriptions in the campaign data
      buttonText: "View Podcast",
    };
  };

  const info = isSpeaker(item) ? getSpeakerInfo(item) : getPodcastInfo(item as CampaignPodcastNomination);

  const tooltipContent = (
    <div
      className="fixed z-[99999] transition-all duration-200 pointer-events-auto"
      style={{
        left: `${position.x}px`,
        top: `${position.y - 10}px`,
        transform: "translate(-50%, -100%)",
        width: "280px",
        paddingBottom: "8px",
      }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <Card className="shadow-2xl border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 transition-all duration-200 hover:shadow-3xl backdrop-blur-sm bg-opacity-95 dark:bg-opacity-95">
        <CardContent className="p-4 space-y-3">
          {/* Header with avatar and basic info */}
          <div className="flex items-start space-x-3">
            {/* Avatar with gold ring for speakers, regular for podcasts */}
            <div className={`relative flex-shrink-0 ${itemType === "speaker" ? "w-12 h-12" : "w-12 h-12"}`}>
              {itemType === "speaker" ? (
                <div className="absolute inset-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] shadow-md">
                  <div className="w-full h-full rounded-full bg-white dark:bg-gray-900 p-[2px]">
                    {info.imageUrl ? (
                      <Image
                        src={info.imageUrl}
                        alt={info.name}
                        width={44}
                        height={44}
                        className="w-full h-full object-cover rounded-full"
                      />
                    ) : (
                      <div className="w-full h-full rounded-full bg-amber-50 dark:bg-amber-900/30 flex items-center justify-center text-sm font-semibold text-amber-700 dark:text-amber-300">
                        {info.name?.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2) || "?"}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="absolute inset-0 rounded-xl bg-dld-violetMid p-[2px] shadow-md">
                  <div className="w-full h-full rounded-[10px] bg-white dark:bg-gray-900 p-[2px] overflow-hidden">
                    {info.imageUrl ? (
                      <Image
                        src={info.imageUrl}
                        alt={info.name}
                        width={44}
                        height={44}
                        className="w-full h-full object-cover rounded-lg"
                      />
                    ) : (
                      <div className="w-full h-full rounded-lg bg-purple-50 dark:bg-purple-900/30 flex items-center justify-center text-purple-500 text-lg">
                        🎙
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="font-semibold text-gray-900 dark:text-white text-sm leading-tight truncate">
                {info.name}
              </h4>
              {info.handle && (
                <p className="text-xs text-blue-600 dark:text-blue-400 mt-0.5 font-medium">
                  {info.handle}
                </p>
              )}
            </div>
          </div>

          {/* Bio section (speakers only) */}
          {info.bio && (
            <div className="space-y-2">
              <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                {info.bio}
              </p>
            </div>
          )}

          {/* Vote count */}
          <div className="flex items-center justify-center bg-amber-50 dark:bg-amber-900/20 rounded-lg py-2 px-3">
            <div className="flex items-center space-x-2">
              <Wand2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">
                {voteCount.toLocaleString()} vote{voteCount !== 1 ? "s" : ""}
              </span>
            </div>
          </div>

          {/* Bottom section with clickable button */}
          <div className="border-t border-gray-100 dark:border-gray-800 pt-3">
            <Button
              onClick={(e) => {
                e.stopPropagation();
                onViewClick?.();
              }}
              variant="outline"
              size="sm"
              className="w-full"
            >
              {info.buttonText}
              <ChevronRight className="w-3 h-3 ml-1.5" />
            </Button>
          </div>
        </CardContent>

        {/* Arrow pointing down */}
        <div className="absolute top-full left-1/2 transform -translate-x-1/2 -translate-y-px">
          <div className="w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent border-t-white dark:border-t-gray-900"></div>
        </div>
      </Card>
    </div>
  );

  return createPortal(tooltipContent, document.body);
};
