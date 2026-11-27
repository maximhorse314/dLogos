// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useEffect } from "react";
import useSWR from "swr";
import { useAuthState } from "@/hooks/useAuthState";
import { Podcast } from "@/interfaces/podcast";

// Custom event name for podcast favorites updates
import { PODCAST_FAVORITES_UPDATED_EVENT } from "@/constants/favoritesEvents";
export { PODCAST_FAVORITES_UPDATED_EVENT };

// Fetcher function for SWR GET requests
async function fetcher(url: string) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  const response = await fetch(url, { headers });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to fetch podcast favorites");
  }
  
  const result = await response.json();
  return result.success ? result.data : null;
}

interface UsePodcastFavoritesReturn {
  favorites: Podcast[];
  isLoading: boolean;
  error: Error | undefined;
  mutate: () => void;
}

/**
 * Hook to fetch all favorited podcasts for the current user
 * @param limit - Number of items per page (default: 10)
 * @param page - Page number (default: 1)
 * @param fanId - Optional fan ID to fetch favorites for (takes priority over userInfo.id)
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function usePodcastFavorites(limit: number = 10, page: number = 1, fanId?: string): UsePodcastFavoritesReturn {
  const { userInfo } = useAuthState();

  // Use fanId if provided, otherwise fall back to userInfo.id
  const targetUserId = fanId || userInfo?.id;

  // Construct SWR key for fetching all favorites
  const swrKey = targetUserId
    ? `/api/v2/podcast-favorites/${targetUserId}?page=${page}&limit=${limit}`
    : null;

  // SWR query for fetching all favorites
  const {
    data,
    error,
    mutate,
    isLoading
  } = useSWR(
    swrKey,
    (url) => fetcher(url),
    {
      revalidateOnFocus: true,        // Re-fetch when tab regains focus
      revalidateOnReconnect: true,    // Re-fetch when network reconnects
      revalidateIfStale: true,        // Revalidate stale data
      keepPreviousData: true,         // Keep showing old data while revalidating
      dedupingInterval: 5000,
      refreshInterval: 5 * 60 * 1000, // Refresh every 5 minutes to prevent staleness
    }
  );

  // Extract favorites array from response
  const favorites = data?.podcasts || [];

  // Listen for favorites update events and revalidate
  useEffect(() => {
    const handleFavoritesUpdate = () => {
      mutate(); // Revalidate the favorites list
    };

    window.addEventListener(PODCAST_FAVORITES_UPDATED_EVENT, handleFavoritesUpdate);

    return () => {
      window.removeEventListener(PODCAST_FAVORITES_UPDATED_EVENT, handleFavoritesUpdate);
    };
  }, [mutate]);

  return {
    favorites,
    isLoading,
    error,
    mutate,
  };
}

