// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";

interface FieldCountsResponse {
  counts: Record<string, number>;
  total: number;
}

// SWR fetcher function
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch field counts");
  }
  const result = await response.json();
  return result;
};

interface UseNominationFieldCountsOptions {
  podcastId: string;
  /** Optional fallback total to render before the first fetch resolves (e.g. SSR-hydrated count). */
  fallbackTotal?: number;
}

/**
 * Custom hook to fetch nomination counts by field for a podcast
 * @param options - Configuration object
 * @param options.podcastId - The podcast UUID to get field counts for
 * @param options.fallbackTotal - Optional total to use while loading (default: 0)
 *
 * @returns {Object} Object containing:
 *   - fieldCounts: Record<string, number> mapping field names to nomination counts
 *   - total: Total number of nominations (all fields)
 *   - isLoading: Loading state
 *   - error: Error object if request failed
 *   - mutate: Function to manually revalidate the data
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const useNominationFieldCounts = (options: UseNominationFieldCountsOptions) => {
  const { podcastId, fallbackTotal } = options;

  const url = podcastId ? `/api/v2/podcasts/${podcastId}/nominations/field-counts` : null;

  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
    dedupingInterval: 30000, // 30 seconds
    focusThrottleInterval: 60000, // 1 minute
    errorRetryCount: 2,
    errorRetryInterval: 2000,
    fallbackData: fallbackTotal !== undefined ? {
      success: true,
      data: { counts: {}, total: fallbackTotal }
    } : undefined,
  });

  const fieldCounts: Record<string, number> = data?.data?.counts ?? {};
  const total: number = data?.data?.total ?? fallbackTotal ?? 0;

  return {
    fieldCounts,
    total,
    isLoading,
    error,
    mutate,
  };
};
