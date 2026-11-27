// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuthState } from "@/hooks/useAuthState";
import { getFEAccessToken } from "@/utils/auth";
import { NominationFavorite } from "@/interfaces/petition";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { nominationFavoriteKeys } from "@/lib/queryKeys";
import { NOMINATION_FAVORITES_UPDATED_EVENT } from "@/hooks/queries/useNominationFavoritesQuery";

async function fetchFavoriteStatus(
  userId: string,
  podcastId: string,
  identifier: string,
): Promise<NominationFavorite | null> {
  const params = new URLSearchParams({ podcast_id: podcastId, identifier });
  const response = await fetch(`/api/v2/nominations/favorites/${userId}?${params.toString()}`, {
    headers: { "Content-Type": "application/json" },
  });
  if (response.status === 404) return null; // not favorited
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || "Failed to fetch nomination favorite");
  }
  const result = await response.json();
  return result.success ? (result.data as NominationFavorite) : null;
}

interface UseNominationFavoriteReturn {
  isFavorited: boolean;
  isLoading: boolean;
  toggleFavorite: () => void;
}

/**
 * Favorite-star state + toggle for one nomination, identified by
 * (podcastId, nominee slug-or-handle identifier) — X-less nominees work via
 * their slug. The analytics chokepoint for `nominations_v1:favorite_toggle`.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useNominationFavorite(
  podcastId?: string,
  identifier?: string,
): UseNominationFavoriteReturn {
  const { userSignedIn, userInfo } = useAuthState();
  const queryClient = useQueryClient();
  const userId = userInfo?.id;
  const enabled = !!(userSignedIn && userId && podcastId && identifier);
  const statusKey = nominationFavoriteKeys.status(
    userId ?? "",
    podcastId ?? "",
    identifier ?? "",
  );

  const statusQuery = useQuery({
    queryKey: statusKey,
    queryFn: () => fetchFavoriteStatus(userId!, podcastId!, identifier!),
    enabled,
    staleTime: 60 * 1000,
  });

  const isFavorited = !!statusQuery.data;

  const mutation = useMutation({
    mutationFn: async (action: "add" | "remove") => {
      const accessToken = await getFEAccessToken();
      const response = await fetch("/api/v2/nominations/favorites", {
        method: action === "add" ? "POST" : "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ podcast_id: podcastId, identifier }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || result.error || "Failed to update favorite");
      }
      return { action, favorite: (result.data ?? null) as NominationFavorite | null };
    },
    onMutate: async (action) => {
      await queryClient.cancelQueries({ queryKey: statusKey });
      const previous = queryClient.getQueryData<NominationFavorite | null>(statusKey);
      queryClient.setQueryData<NominationFavorite | null>(
        statusKey,
        action === "add" ? ({ id: "optimistic" } as NominationFavorite) : null,
      );
      return { previous };
    },
    onError: (error, _action, context) => {
      queryClient.setQueryData(statusKey, context?.previous ?? null);
      toast.error((error as Error).message || "Failed to update favorite");
    },
    onSuccess: ({ action, favorite }) => {
      queryClient.setQueryData<NominationFavorite | null>(
        statusKey,
        action === "add" ? favorite : null,
      );
      captureEvent(ANALYTICS_EVENTS.nominations.favoriteToggle, {
        action,
        podcast_id: podcastId,
        nominee_identifier: identifier,
        source: "nomination_section_nav",
      });
      toast.success(
        action === "add"
          ? "Nomination added to your favorites"
          : "Nomination removed from your favorites",
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: nominationFavoriteKeys.all });
      window.dispatchEvent(new Event(NOMINATION_FAVORITES_UPDATED_EVENT));
    },
  });

  const toggleFavorite = () => {
    if (!userSignedIn) {
      toast.error("Please log in to favorite nominations");
      return;
    }
    if (!enabled || mutation.isPending) return;
    mutation.mutate(isFavorited ? "remove" : "add");
  };

  return {
    isFavorited,
    isLoading: (enabled && statusQuery.isLoading) || mutation.isPending,
    toggleFavorite,
  };
}

/**
 * Remove an already-loaded favorite (profile "X's Favorites" list). Shares the
 * analytics event + cache invalidation with the star toggle above.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useRemoveNominationFavorite(source: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (favorite: NominationFavorite) => {
      const identifier = favorite.nominee?.slug || favorite.nominee?.x_handle;
      if (!identifier) throw new Error("Can't identify this nomination");
      const accessToken = await getFEAccessToken();
      const response = await fetch("/api/v2/nominations/favorites", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ podcast_id: favorite.podcast_id, identifier }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || result.error || "Failed to remove favorite");
      }
      return favorite;
    },
    onSuccess: (favorite) => {
      captureEvent(ANALYTICS_EVENTS.nominations.favoriteToggle, {
        action: "remove",
        podcast_id: favorite.podcast_id,
        nominee_identifier: favorite.nominee?.slug || favorite.nominee?.x_handle,
        source,
      });
      toast.success("Nomination removed from your favorites");
    },
    onError: (error) => {
      toast.error((error as Error).message || "Failed to remove favorite");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: nominationFavoriteKeys.all });
      window.dispatchEvent(new Event(NOMINATION_FAVORITES_UPDATED_EVENT));
    },
  });
}
