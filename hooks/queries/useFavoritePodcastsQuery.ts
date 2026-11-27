// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthState } from "@/hooks/useAuthState";
import { Podcast } from "@/interfaces/podcast";
import { PODCAST_FAVORITES_UPDATED_EVENT } from "@/hooks/usePodcastFavorites";
import { readQueryCache, writeQueryCache } from "@/utils/queryLocalCache";

interface FavoritesPayload {
  podcasts: Podcast[];
}

const cacheKey = (userId: string) => `favorite-podcasts:${userId}`;

async function fetchFavoritePodcasts(userId: string): Promise<FavoritesPayload> {
  const response = await fetch(`/api/v2/podcast-favorites/${userId}?page=1&limit=10`, {
    headers: { "Content-Type": "application/json" },
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || err.error || "Failed to fetch podcast favorites");
  }
  const result = await response.json();
  const payload: FavoritesPayload = result.success ? result.data : { podcasts: [] };
  writeQueryCache<FavoritesPayload>(cacheKey(userId), payload);
  return payload;
}

// Sidebar-only: current user's first 10 favorite podcasts, cached across
// route changes. For viewing another user's favorites or pagination,
// keep using `usePodcastFavorites` from `hooks/usePodcastFavorites`.
//
// localStorage seeds initialData so reloads render the previous session's
// list instantly while the queryFn refetches in the background — TanStack's
// own cache is in-memory only and would otherwise show a loading state on
// every refresh.
/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useFavoritePodcastsQuery() {
  const { userInfo } = useAuthState();
  const userId = userInfo?.id;
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["favorite-podcasts", userId],
    queryFn: () => fetchFavoritePodcasts(userId!),
    enabled: !!userId,
    gcTime: 30 * 60 * 1000,
    // Lazy initializers so we don't touch localStorage on the server.
    initialData: () => {
      if (!userId) return undefined;
      return readQueryCache<FavoritesPayload>(cacheKey(userId))?.data;
    },
    initialDataUpdatedAt: () => {
      if (!userId) return 0;
      return readQueryCache<FavoritesPayload>(cacheKey(userId))?.updatedAt ?? 0;
    },
  });

  useEffect(() => {
    const handler = () =>
      queryClient.invalidateQueries({ queryKey: ["favorite-podcasts"] });
    window.addEventListener(PODCAST_FAVORITES_UPDATED_EVENT, handler);
    return () => window.removeEventListener(PODCAST_FAVORITES_UPDATED_EVENT, handler);
  }, [queryClient]);

  return {
    favorites: query.data?.podcasts ?? [],
    isLoading: query.isLoading,
    error: query.error as Error | null,
  };
}
