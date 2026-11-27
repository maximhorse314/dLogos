// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { guestPageKeys } from "@/lib/queryKeys";

interface UseNominationPageViewsCountOptions {
  podcastId?: string;
  /** Slug-first cache identity; see useNominationSharesCount for why this is
   *  separate from the profile id below. */
  nomineeKey?: string | null;
  nomineeProfileId?: string | null;
}

/**
 * Page views of one nomination, for the stats card.
 *
 * SSR seeds `guestPageKeys.pageViewsCount` from the core bundle's
 * `page_views_count`. The view TRACKER calls `refetch()` once it has recorded
 * this visit, which is why the count lives in the query cache rather than being
 * passed down as a fixed prop — the number changes during the page's own life.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const useNominationPageViewsCount = (
  options: UseNominationPageViewsCountOptions = {}
) => {
  const { podcastId, nomineeKey, nomineeProfileId } = options;
  const queryClient = useQueryClient();
  const queryKey = guestPageKeys.pageViewsCount(podcastId ?? "", nomineeKey ?? "");

  const query = useQuery<number>({
    queryKey,
    queryFn: async () => {
      const params = new URLSearchParams({ podcast_id: podcastId as string });
      if (nomineeProfileId) params.set("nominee_profile_id", nomineeProfileId);
      const res = await fetch(`/api/v2/nomination-page-views/count?${params}`);
      if (!res.ok) throw new Error("Failed to fetch page view count");
      const json = await res.json();
      return Number(json?.data?.count) || 0;
    },
    enabled: !!podcastId && !!nomineeKey && !!nomineeProfileId,
  });

  return {
    count: query.data ?? 0,
    isLoading: query.isLoading,
    error: (query.error as Error | null) ?? null,
    refetch: () => queryClient.invalidateQueries({ queryKey }),
  };
};
