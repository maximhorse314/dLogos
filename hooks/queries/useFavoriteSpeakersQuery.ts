// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthState } from "@/hooks/useAuthState";
import { KOLFavorite } from "@/interfaces/petition";
import { toSpeakerFavoriteItems, type SidebarFavoriteItem } from "@/utils/favoriteItems";
import { KOL_FAVORITES_UPDATED_EVENT } from "@/hooks/useKOLFavorites";
import { readQueryCache, writeQueryCache } from "@/utils/queryLocalCache";

interface KolFavoritesPayload {
  favorites: KOLFavorite[];
}

const cacheKey = (userId: string) => `favorite-speakers:${userId}`;

async function fetchKolFavorites(userId: string): Promise<KOLFavorite[]> {
  const response = await fetch(`/api/v2/kols/favorites/${userId}?page=1&limit=10`, {
    headers: { "Content-Type": "application/json" },
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || err.error || "Failed to fetch KOL favorites");
  }
  const result = await response.json();
  if (!result.success) return [];
  const data = result.data as KolFavoritesPayload | null;
  const list = data?.favorites ?? [];
  writeQueryCache<KOLFavorite[]>(cacheKey(userId), list);
  return list;
}

// Sidebar-only: current user's first 10 favorite speakers, cached across
// route changes. For viewing another user's favorites or pagination,
// keep using `useKOLFavorites` from `hooks/useKOLFavorites`.
/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useFavoriteSpeakersQuery(): {
  speakerItems: SidebarFavoriteItem[];
  /** The rows behind speakerItems, before the sidebar's display mapping
   *  throws away slug/x_handle/profile id. A caller that needs to vote or
   *  build a rail tile (identity, not a display card) reads this instead. */
  favorites: KOLFavorite[];
  isLoading: boolean;
  error: Error | null;
} {
  const { userInfo } = useAuthState();
  const userId = userInfo?.id;
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["favorite-speakers", userId],
    queryFn: () => fetchKolFavorites(userId!),
    enabled: !!userId,
    gcTime: 30 * 60 * 1000,
    // Seed from localStorage so reloads render the previous session's list
    // instantly while the queryFn refetches in the background.
    initialData: () => {
      if (!userId) return undefined;
      return readQueryCache<KOLFavorite[]>(cacheKey(userId))?.data;
    },
    initialDataUpdatedAt: () => {
      if (!userId) return 0;
      return readQueryCache<KOLFavorite[]>(cacheKey(userId))?.updatedAt ?? 0;
    },
  });

  useEffect(() => {
    const handler = () =>
      queryClient.invalidateQueries({ queryKey: ["favorite-speakers"] });
    window.addEventListener(KOL_FAVORITES_UPDATED_EVENT, handler);
    return () => window.removeEventListener(KOL_FAVORITES_UPDATED_EVENT, handler);
  }, [queryClient]);

  const speakerItems = useMemo(() => toSpeakerFavoriteItems(query.data ?? []), [query.data]);

  return {
    speakerItems,
    favorites: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error as Error | null,
  };
}
