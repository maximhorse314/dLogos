// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";

// SWR fetcher function
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch speaker stats");
  }
  const result = await response.json();
  return result;
};

interface SpeakerStats {
  x_handle: string;
  active_nominations: number;
  total_signatures: number;
  fan_count: number;
}

interface UseSpeakerStatsOptions {
  xHandle?: string;
}

/**
 * Custom hook to fetch speaker stats from nomination_signatures
 * @param options - Configuration object
 * @param options.xHandle - Speaker's X handle (required)
 *
 * @returns {Object} Object containing:
 *   - stats: The speaker stats object
 *   - activeNominations: Count of distinct podcasts where speaker is nominated
 *   - totalSignatures: Total signature count for this speaker
 *   - fanCount: Count of distinct signers
 *   - isLoading: Loading state
 *   - error: Error object if request failed
 *   - mutate: Function to manually revalidate the data
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const useSpeakerStats = (options: UseSpeakerStatsOptions = {}) => {
  const { xHandle } = options;

  // Normalize handle for URL
  const normalizedHandle = xHandle?.replace(/^@/, "");
  const url = normalizedHandle
    ? `/api/v2/speakers/${encodeURIComponent(normalizedHandle)}/stats`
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
  });

  const stats: SpeakerStats | undefined = data?.data;

  return {
    stats,
    activeNominations: stats?.active_nominations ?? 0,
    totalSignatures: stats?.total_signatures ?? 0,
    fanCount: stats?.fan_count ?? 0,
    isLoading,
    error,
    mutate,
  };
};
