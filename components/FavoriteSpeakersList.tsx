import { useMemo } from "react";
import { useKOLFavorites } from "@/hooks/useKOLFavorites";
import { extractNameFromXHandle, generateDisplayName } from "@/utils/utils";
import { FavoriteItem } from "@/components/FavoritePodcastsList";
import { KOLFavorite } from "@/interfaces/petition";

/**
 * Custom hook to fetch and process favorite speakers for a user
 */
export function useFavoriteSpeakers(userId: string | undefined) {
  // Fetch favorite speakers using the shared hook
  const { favorites: speakerFavorites, isLoading, error } = useKOLFavorites();

  // Process speakers data
  const speakerItems = useMemo((): FavoriteItem[] => {
    const items: FavoriteItem[] = [];
    
    speakerFavorites.forEach((favorite: KOLFavorite) => {
      // Only add if favorite has required fields
      if (favorite.x_handle) {
        // Use the same display name generation as the speakers page
        const displayName = favorite.speaker 
          ? generateDisplayName(favorite.speaker)
          : favorite.x_handle;
        
        // Image URL is already transformed by the API, use it directly
        const imageUrl = favorite.speaker?.image_url || "";
        
        items.push({
          id: favorite.id,
          name: displayName,
          logo: imageUrl,
          creator: favorite.speaker?.bio?.split(".")[0] || "Speaker",
          verified: false,
          active: false,
          dateAdded: new Date(favorite.created_at),
          type: "speakers",
          href: `/${extractNameFromXHandle(favorite.x_handle)}`
        });
      }
    });
    
    return items;
  }, [speakerFavorites]);

  return speakerItems;
}

