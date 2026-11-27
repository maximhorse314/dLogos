// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";

// SWR fetcher function for count
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch count");
  }
  const result = await response.json();
  return result;
};

interface UsePodcastSignaturesCountOptions {
  podcastId?: string;
  xHandle?: string;
  fallbackCount?: number;
}

/**
 * Custom hook to fetch podcast nomination signatures count
 * @param options - Configuration object with filter parameters
 * @param options.podcastId - Filter by podcast UUID (required)
 * @param options.xHandle - Filter by nominee's X handle (optional)
 * @param options.fallbackCount - Optional fallback count to use while loading (default: 0)
 *
 * @returns {Object} Object containing:
 *   - count: The count result
 *   - isLoading: Loading state
 *   - error: Error object if request failed
 *   - mutate: Function to manually revalidate the data
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const usePodcastSignaturesCount = (
  options: UsePodcastSignaturesCountOptions = {}
) => {
  const {
    podcastId,
    xHandle,
    fallbackCount = 0,
  } = options;

  // Build query parameters
  const params = new URLSearchParams();
  if (xHandle) params.append("x_handle", xHandle);

  const url = podcastId
    ? `/api/v2/podcasts/${podcastId}/signatures/count?${params.toString()}`
    : null;

  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
    dedupingInterval: 30000,
    focusThrottleInterval: 60000,
    errorRetryCount: 2,
    errorRetryInterval: 2000,
    fallbackData: fallbackCount !== undefined ? {
      success: true,
      data: { count: fallbackCount }
    } : undefined,
  });

  return {
    count: data?.data?.count ?? fallbackCount,
    isLoading,
    error,
    mutate,
  };
};
