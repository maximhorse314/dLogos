// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuthState } from "@/hooks/useAuthState";
import {
  favoriteEpisodeHref,
  normalizeEpisodeRows,
  toEpisodeFavoriteItems,
  type FavoriteEpisodeRow,
  type SidebarFavoriteItem,
} from "@/utils/favoriteItems";
import { episodeKeys } from "@/lib/queryKeys";
import { readQueryCache, writeQueryCache } from "@/utils/queryLocalCache";

// Pure helpers live in utils/favoriteItems (shared with the App Router
// sidebar's server loader); re-exported for existing callers.
export { favoriteEpisodeHref, normalizeEpisodeRows };
export type { FavoriteEpisodeRow };

const cacheKey = (userId: string) => `favorite-episodes:${userId}`;

async function fetchFavoriteEpisodes(userId: string): Promise<FavoriteEpisodeRow[]> {
  const response = await fetch(`/api/v2/episode-activity/${userId}`, {
    headers: { "Content-Type": "application/json" },
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || "Failed to fetch favorite episodes");
  }
  const result = await response.json();
  if (!result.success) return [];
  const rows = normalizeEpisodeRows(result.data?.favorites ?? []);
  writeQueryCache<FavoriteEpisodeRow[]>(cacheKey(userId), rows);
  return rows;
}

/**
 * A user's favorited episodes (episode_saves, kind=favorite). Defaults to the
 * signed-in user (sidebar); pass `targetUserId` to view another profile's
 * favorites (profile page). Returns both raw rows and sidebar-shaped items
 * (EPISODE artwork as the icon). The toggle chokepoint
 * (`useToggleEpisodeSave`) invalidates this on change.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useFavoriteEpisodesQuery(targetUserId?: string): {
  favorites: FavoriteEpisodeRow[];
  episodeItems: SidebarFavoriteItem[];
  isLoading: boolean;
  error: Error | null;
} {
  const { userInfo } = useAuthState();
  const userId = targetUserId || userInfo?.id;

  const query = useQuery({
    queryKey: episodeKeys.favoriteEpisodes(userId ?? ""),
    queryFn: () => fetchFavoriteEpisodes(userId!),
    enabled: !!userId,
    gcTime: 30 * 60 * 1000,
    initialData: () => {
      if (!userId) return undefined;
      return readQueryCache<FavoriteEpisodeRow[]>(cacheKey(userId))?.data;
    },
    initialDataUpdatedAt: () => {
      if (!userId) return 0;
      return readQueryCache<FavoriteEpisodeRow[]>(cacheKey(userId))?.updatedAt ?? 0;
    },
  });

  const episodeItems = useMemo(() => toEpisodeFavoriteItems(query.data ?? []), [query.data]);

  return {
    favorites: query.data ?? [],
    episodeItems,
    isLoading: query.isLoading,
    error: query.error as Error | null,
  };
}
