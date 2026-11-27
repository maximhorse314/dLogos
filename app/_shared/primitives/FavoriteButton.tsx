"use client";

import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * The star toggle with its "Favorite" / "Unfavorite" tooltip — production's
 * `components/FavoriteButton`, copied (same markup and classes). Needs a
 * `TooltipProvider` above it. Pair it with `usePodcastFavorite` /
 * `useSpeakerFavorite` from `app/_shared/favorites/hooks`.
 */
export function FavoriteButton({
  handleClick,
  isLoading,
  isFavorited,
}: {
  handleClick: (e: React.MouseEvent) => void;
  isLoading: boolean;
  isFavorited: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="sm" onClick={handleClick} className="p-1 transition-all duration-200" disabled={isLoading}>
          <Star
            className={`w-4 h-4 transition-all duration-200 ${
              isFavorited ? "fill-yellow-400 text-yellow-400 scale-110" : "hover:text-yellow-400"
            }`}
          />
        </Button>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        sideOffset={5}
        className="z-[9999]"
        avoidCollisions={true}
        collisionBoundary={typeof window !== "undefined" ? window.document.body : undefined}
      >
        <p>{isFavorited ? "Unfavorite" : "Favorite"}</p>
      </TooltipContent>
    </Tooltip>
  );
}
