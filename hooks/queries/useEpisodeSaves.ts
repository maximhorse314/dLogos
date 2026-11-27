// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { episodeApiFetch } from "@/hooks/episodeApi";
import { useAuthState } from "@/hooks/useAuthState";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { episodeKeys } from "@/lib/queryKeys";
import type { WatchlistItem } from "@/services/episodes";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export type SavesData = { watchlist: boolean; favorite: boolean };
/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export type SaveKind = "watchlist" | "favorite";
/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export type SaveSurface = "episode_card" | "episode_hero" | "profile_shelf";

const EMPTY: SavesData = { watchlist: false, favorite: false };

/**
 * Current user's save state for one episode. Disabled when signed out (no 401 spam).
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useEpisodeSaves(episodeId: string | null) {
  const { userSignedIn } = useAuthState();
  return useQuery({
    queryKey: episodeKeys.saves(episodeId ?? "none"),
    queryFn: () => episodeApiFetch<SavesData>(`/api/v2/episodes/${episodeId}/saves`),
    enabled: !!episodeId && userSignedIn,
    staleTime: 30_000,
  });
}
/** One watchlist row — the service's own type (`services/episodes`). */
export type { WatchlistItem } from "@/services/episodes";

/**
 * The signed-in user's watchlist (owner-only route). Pass enabled=false for visitors.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useMyWatchlist(enabled: boolean) {
  const { userSignedIn } = useAuthState();
  return useQuery({
    queryKey: episodeKeys.myWatchlist(),
    queryFn: () => episodeApiFetch<{ items: WatchlistItem[] }>("/api/v2/episodes/my-watchlist"),
    enabled: enabled && userSignedIn,
    staleTime: 30_000,
  });
}

/**
 * Optimistic favorite/watchlist toggle. THE chokepoint: every surface mounts
 * this, so the `episode_v1:save_toggled` capture here covers all of them.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useToggleEpisodeSave(episodeId: string) {
  const queryClient = useQueryClient();
  const key = episodeKeys.saves(episodeId);
  return useMutation({
    mutationFn: async ({ kind }: { kind: SaveKind; surface: SaveSurface }) => {
      // onMutate has already flipped the cache; the flipped value IS the intent.
      const flipped = queryClient.getQueryData<SavesData>(key) ?? EMPTY;
      if (flipped[kind]) {
        await episodeApiFetch(`/api/v2/episodes/${episodeId}/saves`, {
          method: "POST",
          body: JSON.stringify({ kind }),
        });
      } else {
        await episodeApiFetch(`/api/v2/episodes/${episodeId}/saves?kind=${kind}`, {
          method: "DELETE",
        });
      }
    },
    onMutate: async ({ kind, surface }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<SavesData>(key) ?? EMPTY;
      const nextActive = !previous[kind];
      queryClient.setQueryData<SavesData>(key, { ...previous, [kind]: nextActive });
      captureEvent(ANALYTICS_EVENTS.episode.saveToggled, {
        episode_id: episodeId,
        kind,
        active: nextActive,
        surface,
      });
      return { previous, nextActive };
    },
    onError: (_err, _vars, context) => {
      if (context) queryClient.setQueryData<SavesData>(key, context.previous);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: key });
      // Sidebar "Episodes" favorites list reads episode-activity — refresh it.
      queryClient.invalidateQueries({ queryKey: episodeKeys.favoriteEpisodesAll });
    },
  });
}
