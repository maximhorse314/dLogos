// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { guestPageKeys } from "@/lib/queryKeys";

interface UseNominationSharesCountOptions {
  podcastId?: string;
  /** Slug-first cache identity — the same `nomineeKey` every other
   *  guestPageKeys entry on this page is built from, so SSR's seed and this
   *  query land on one entry. */
  nomineeKey?: string | null;
  /** The nominee's profile id, which is what the endpoint actually filters on.
   *  Separate from `nomineeKey` on purpose: the key is the IDENTITY of the
   *  question, the id is the MECHANISM of the answer, and an X-less nominee has
   *  only this. */
  nomineeProfileId?: string | null;
}

/**
 * Total shares of one nomination, for the stats card.
 *
 * SSR seeds `guestPageKeys.sharesCount` from the core bundle's `shares_count`,
 * so first render is server data and this never touches the network until that
 * entry goes stale (the app-wide default in lib/queryConfig.ts) — or until
 * `refetch()` is called after the viewer shares, the one moment the number is
 * known to have moved.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const useNominationSharesCount = (
  options: UseNominationSharesCountOptions = {}
) => {
  const { podcastId, nomineeKey, nomineeProfileId } = options;
  const queryClient = useQueryClient();
  const queryKey = guestPageKeys.sharesCount(podcastId ?? "", nomineeKey ?? "");

  const query = useQuery<number>({
    queryKey,
    queryFn: async () => {
      const params = new URLSearchParams({ podcast_id: podcastId as string });
      if (nomineeProfileId) params.set("nominee_profile_id", nomineeProfileId);
      const res = await fetch(`/api/v2/nomination-shares/count?${params}`);
      if (!res.ok) throw new Error("Failed to fetch share count");
      const json = await res.json();
      return Number(json?.data?.count) || 0;
    },
    enabled: !!podcastId && !!nomineeKey && !!nomineeProfileId,
  });

  return {
    count: query.data ?? 0,
    isLoading: query.isLoading,
    error: (query.error as Error | null) ?? null,
    /** Named `refetch`, not SWR's `mutate`: it re-reads, it does not write, and
     *  the old name read like a mutation at every call site. */
    refetch: () => queryClient.invalidateQueries({ queryKey }),
  };
};
