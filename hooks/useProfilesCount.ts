// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";

// SWR fetcher function for count
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch profiles count");
  }
  return response.json();
};

/**
 * Custom hook to fetch total profiles (fans) count
 * @param options - Configuration object
 * @param options.fallbackCount - Optional fallback count to use while loading (default: 0)
 * 
 * @returns {Object} Object containing:
 *   - count: The count result
 *   - isLoading: Loading state
 *   - error: Error object if request failed
 *   - mutate: Function to manually revalidate the data
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const useProfilesCount = (
  options: { fallbackCount?: number } = {}
) => {
  const { fallbackCount = 0 } = options;

  const url = "/api/v2/profiles/count";

  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: true,        // Re-fetch when tab regains focus
    revalidateOnReconnect: true,    // Re-fetch when network reconnects
    revalidateIfStale: true,        // Revalidate stale data
    keepPreviousData: true,         // Keep showing old data while revalidating
    dedupingInterval: 60000,        // 1 minute - counts don't change frequently
    focusThrottleInterval: 120000,  // 2 minutes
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

