// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthState } from "@/hooks/useAuthState";
import { NominationFavorite } from "@/interfaces/petition";
import {
  nominationFavoriteHref,
  toNominationFavoriteItems,
  type NominationFavoriteItem,
} from "@/utils/favoriteItems";
import { NOMINATION_FAVORITES_UPDATED_EVENT } from "@/constants/favoritesEvents";
import { nominationFavoriteKeys } from "@/lib/queryKeys";
import { readQueryCache, writeQueryCache } from "@/utils/queryLocalCache";

// Fired by useNominationFavorite (star toggle) and any other writer so every
// mounted favorites list revalidates. Defined in constants/favoritesEvents;
// the pure helpers in utils/favoriteItems. Re-exported for existing callers.
export { NOMINATION_FAVORITES_UPDATED_EVENT, nominationFavoriteHref };
export type { NominationFavoriteItem };

const cacheKey = (userId: string) => `favorite-nominations:${userId}`;

async function fetchNominationFavorites(userId: string): Promise<NominationFavorite[]> {
  const response = await fetch(`/api/v2/nominations/favorites/${userId}?page=1&limit=50`, {
    headers: { "Content-Type": "application/json" },
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || "Failed to fetch nomination favorites");
  }
  const result = await response.json();
  if (!result.success) return [];
  const list = (result.data?.favorites ?? []) as NominationFavorite[];
  writeQueryCache<NominationFavorite[]>(cacheKey(userId), list);
  return list;
}

/**
 * A user's favorited nominations. Defaults to the signed-in user (sidebar);
 * pass `targetUserId` to view another profile's favorites (profile page).
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useNominationFavoritesQuery(targetUserId?: string): {
  favorites: NominationFavorite[];
  /** Sidebar-shaped items: nominee avatar/name, "on {podcast}", nomination href. */
  nominationItems: NominationFavoriteItem[];
  isLoading: boolean;
  error: Error | null;
} {
  const { userInfo } = useAuthState();
  const userId = targetUserId || userInfo?.id;
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: nominationFavoriteKeys.list(userId ?? ""),
    queryFn: () => fetchNominationFavorites(userId!),
    enabled: !!userId,
    gcTime: 30 * 60 * 1000,
    // Votes auto-favorite server-side, so a list cached before the vote looks
    // fresh but isn't. Always revalidate on mount — the seed below still paints
    // instantly, and this can't race the server's background favorite write the
    // way an immediate post-vote refetch can.
    refetchOnMount: "always",
    // Seed from localStorage so reloads render the previous session's list
    // instantly while the queryFn refetches in the background.
    initialData: () => {
      if (!userId) return undefined;
      return readQueryCache<NominationFavorite[]>(cacheKey(userId))?.data;
    },
    initialDataUpdatedAt: () => {
      if (!userId) return 0;
      return readQueryCache<NominationFavorite[]>(cacheKey(userId))?.updatedAt ?? 0;
    },
  });

  useEffect(() => {
    const handler = () =>
      queryClient.invalidateQueries({ queryKey: nominationFavoriteKeys.all });
    window.addEventListener(NOMINATION_FAVORITES_UPDATED_EVENT, handler);
    return () => window.removeEventListener(NOMINATION_FAVORITES_UPDATED_EVENT, handler);
  }, [queryClient]);

  const favorites = useMemo(() => query.data ?? [], [query.data]);

  const nominationItems = useMemo(() => toNominationFavoriteItems(favorites), [favorites]);

  return {
    favorites,
    nominationItems,
    isLoading: query.isLoading,
    error: query.error as Error | null,
  };
}
