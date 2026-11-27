// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useState, useEffect, useMemo } from "react";
import useSWR from "swr";
import useSWRMutation from "swr/mutation";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";

import { getFEAccessToken } from "@/utils/auth";
import { useSWRConfig } from "swr";
import { SWR_KEYS } from "@/utils/swrKeys";
import { captureEvent } from "@/utils/analytics";
import { PODCAST_FAVORITES_UPDATED_EVENT } from "@/hooks/usePodcastFavorites";

// Utility function to get podcast data from cache
/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export const getPodcastFromCache = (cache: any, podcastId: string) => {
  try {
    for (const key of cache.keys()) {
      if (typeof key === "string" && key.startsWith("/api/v2/podcasts") && !key.includes("favorites") && !key.includes("nominations")) {
        const cacheData = cache.get(key).data;
        if (cacheData && cacheData?.success && cacheData?.data?.podcasts) {
          const podcast = cacheData.data.podcasts.find((p: any) => p.id === podcastId);
          if (podcast) {
            return podcast;
          }
        }
      }
    }    
  } catch (error) {
    console.warn("Could not access podcast data from cache:", error);
  }
  return { id: podcastId }; // Return minimal data if not found
};

// SWR fetcher function
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch");
  }
  const result = await response.json();
  return result;
};

// SWR mutation for adding/removing favorites
const favoriteAction = async (url: string, { arg }: { arg: { method: "POST" | "DELETE", accessToken: string } }) => {
  const { accessToken, method } = arg;
  const response = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(accessToken && { "Authorization": `Bearer ${accessToken}` })
    }
  });
  
  if (!response.ok) {
    throw new Error("Failed to update favorite");
  }
  
  return await response.json();
};

/**
 * Enhanced custom hook to get favorite status for a podcast and handle favorite operations
 * Uses local state for optimistic updates to prevent flickering
 * @param podcastId - The ID of the podcast
 * @param options - Configuration options including disableToasts
 * @returns Object with favorite state and toggle function
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const usePodcastFavorite = (podcastId: string, options: { disableToasts?: boolean } = {}) => {
  const { disableToasts = false } = options;
  const { mutate, cache } = useSWRConfig();
  const { userSignedIn, userInfo } = useAuthState();

  // Local state for optimistic updates
  const [optimisticFavorited, setOptimisticFavorited] = useState<boolean | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Memoize shouldFetch to prevent unnecessary changes
  const shouldFetch = useMemo(() => {
    return !!(userSignedIn && userInfo?.id && podcastId);
  }, [userSignedIn, userInfo?.id, podcastId]);

  // Memoize the SWR key to prevent recreation
  const favoritesKey = useMemo(() => {
    return shouldFetch ? SWR_KEYS.podcastFavoritesByUId(userInfo!.id) : null;
  }, [shouldFetch, userInfo?.id]);
  
  const { data: favoritesData, error, mutate: mutateFavorites } = useSWR(
    favoritesKey,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateIfStale: false,
      revalidateOnMount: true,
      errorRetryCount: 1,
      dedupingInterval: 2000, // Reduced from 30s to 2s for instant updates
      focusThrottleInterval: 5000, // Reduced from 60s to 5s for instant updates
      fallbackData: { success: true, data: { podcasts: [] } }, // Provide fallback to prevent loading states
      onError: (error) => {
        console.error("Error fetching favorites:", error);
      }
    }
  );

  const { trigger: updateFavorite } = useSWRMutation(
    `/api/v2/podcasts/${podcastId}/favorites`,
    favoriteAction,
    {
      populateCache: false,
      revalidate: false
    }
  );

  // Check if the podcast is in the user's favorites list from SWR data
  const isFavoritedFromData = useMemo(() => {
    return Boolean(
      favoritesData?.success && 
      favoritesData?.data?.podcasts?.some((podcast: any) => podcast.id === podcastId)
    );
  }, [favoritesData, podcastId]);
  
  // Use optimistic state if processing, otherwise use data state
  const isFavorited = useMemo(() => {
    // If we're processing and have an optimistic state, use it
    if (isProcessing && optimisticFavorited !== null) {
      return optimisticFavorited;
    }
    
    // Otherwise use the server data
    return isFavoritedFromData;
  }, [isProcessing, optimisticFavorited, isFavoritedFromData]);
  
  // Clear optimistic state when processing is done
  useEffect(() => {
    if (!isProcessing && optimisticFavorited !== null) {
      // Clear optimistic state after processing is complete
      const timer = setTimeout(() => {
        setOptimisticFavorited(null);
      }, 300); // Small delay to ensure smooth transition
      
      return () => clearTimeout(timer);
    }
  }, [isProcessing, optimisticFavorited]);
  
  // Simplified loading logic - only show loading if we're actually fetching and have no data
  const isLoading = useMemo(() => {
    // Don't show loading if user is not signed in or we don't need to fetch
    if (!shouldFetch) return false;
    
    // Don't show loading if we have any data (including fallback)
    if (favoritesData) return false;
    
    // Only show loading if we don't have data and no error
    return !error;
  }, [shouldFetch, favoritesData, error]);

  const toggleFavorite = async (podcastName?: string) => {
    if (!userSignedIn || !userInfo?.id) {
      if (!disableToasts) {
        toast({
          title: "Authentication required",
          description: "Please log in to favorite podcasts.",
          variant: "destructive"
        });
      }
      return;
    }

    if (isProcessing) return; // Prevent multiple clicks

    const wasFavorited = isFavorited;
    const newFavoriteState = !wasFavorited;
    
    try {
      // 1. Set processing state and optimistic update
      setIsProcessing(true);
      setOptimisticFavorited(newFavoriteState);

      // 2. Make API call
      const accessToken = await getFEAccessToken();
      await updateFavorite({ 
        method: wasFavorited ? "DELETE" : "POST", 
        accessToken 
      });

      // 3. Capture PostHog event for successful favorite toggle
      captureEvent("podcast_v1:favorite_toggle", {
        podcast_id: podcastId,
        podcast_name: podcastName,
        action: wasFavorited ? "remove" : "add",
        user_id: userInfo.id,
        user_email: userInfo.email,
        source: "use_podcast_favorite",
        timestamp: new Date().toISOString()
      });

      // 4. Show success toast
      if (!disableToasts) {
        toast({
          title: wasFavorited ? "Removed from favorites" : "Added to favorites!",
          description: wasFavorited 
            ? "Podcast removed from your favorites."
            : "Podcast added to your favorites."
        });
      }

      // 5. Emit event to notify usePodcastFavorites hook to revalidate
      window.dispatchEvent(new Event(PODCAST_FAVORITES_UPDATED_EVENT));

      // 6. Update all podcast-favorites caches with immediate revalidation
      const updateCacheForKey = (key: string) => {
        mutate(key, (currentData: any) => {
          if (!currentData?.success || !currentData?.data?.podcasts) {
            return currentData;
          }

          const podcasts = currentData.data.podcasts;
          const podcastExists = podcasts.some((podcast: any) => podcast.id === podcastId);

          if (newFavoriteState && !podcastExists) {
            // Adding to favorites - get podcast data from other caches
            const podcastData = getPodcastFromCache(cache, podcastId);
            return {
              ...currentData,
              data: {
                ...currentData.data,
                podcasts: [...podcasts, podcastData]
              }
            };
          } else if (!newFavoriteState && podcastExists) {
            // Removing from favorites
            return {
              ...currentData,
              data: {
                ...currentData.data,
                podcasts: podcasts.filter((podcast: any) => podcast.id !== podcastId)
              }
            };
          }

          return currentData;
        }, { revalidate: true }); // Force immediate revalidation
      };

      // Update all caches that contain podcast-favorites in their key
      for (const key of Array.from(cache.keys())) {
        if (typeof key === "string" && key.includes("api/v2/podcast-favorites/")) {
          updateCacheForKey(key);
        }
      }
      
    } catch (error) {
      console.error("Error updating favorite:", error);
      
      // Track favorite error
      captureEvent("podcast_v1:favorite_fail", {
        podcast_id: podcastId,
        action: wasFavorited ? "remove" : "add",
        user_id: userInfo.id,
        user_email: userInfo.email,
        error: error instanceof Error ? error.message : "Unknown error",
        source: "use_podcast_favorite",
        timestamp: new Date().toISOString()
      });
      
      // Revert optimistic update on error
      setOptimisticFavorited(wasFavorited);
      
      if (!disableToasts) {
        toast({
          title: "Error",
          description: "Failed to update favorite status. Please try again.",
          variant: "destructive"
        });
      }
    } finally {
      setIsProcessing(false);
    }
  };

  return {
    isFavorited,
    isLoading,
    toggleFavorite
  };
}; 
