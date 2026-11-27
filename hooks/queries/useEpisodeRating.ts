// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { episodeApiFetch } from "@/hooks/episodeApi";
import { useAuthState } from "@/hooks/useAuthState";
import { episodeKeys } from "@/lib/queryKeys";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export type MyRating = { stars: number; review: string | null } | null;

/**
 * The signed-in user's own rating for an episode. One shared cache entry, so
 * the desktop rail, mobile rail, and any future mount stay in sync.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useMyEpisodeRating(episodeId: string | null) {
  const { userSignedIn } = useAuthState();
  return useQuery({
    queryKey: episodeKeys.myRating(episodeId ?? "none"),
    queryFn: async () => {
      const data = await episodeApiFetch<{ mine: MyRating }>(
        `/api/v2/episodes/${episodeId}/rating?mine=1`
      );
      return data.mine;
    },
    enabled: !!episodeId && userSignedIn,
    staleTime: 30_000,
  });
}

/**
 * Upsert the user's rating; the shared cache updates immediately on success.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useRateEpisode(episodeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { stars: number; review?: string }) =>
      episodeApiFetch(`/api/v2/episodes/${episodeId}/rating`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: (_data, input) => {
      queryClient.setQueryData<MyRating>(episodeKeys.myRating(episodeId), {
        stars: input.stars,
        review: input.review ?? null,
      });
    },
  });
}
