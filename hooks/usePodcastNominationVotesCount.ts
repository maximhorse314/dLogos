// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { PodcastNominationVotesCountInput } from "@/schemas/podcast";

// SWR fetcher function for count
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch count");
  }
  const result = await response.json();
  return result;
};

/**
 * Custom hook to fetch podcast nomination votes count
 * @param options - Configuration object with filter and distinct counting parameters
 * @param options.podcast_id - Filter by podcast UUID
 * @param options.x_handle - Filter by nominee's X handle
 * @param options.voter_id - Filter by voter's profile UUID
 * @param options.distinct_podcast - Count distinct podcasts (default: true)
 * @param options.distinct_x_handle - Count distinct X handles (default: true)
 * @param options.distinct_voter - Count distinct voters (default: true)
 * @param options.days - Filter by created_at within last N days (1-365, omit for all time)
 * @param options.fallbackVotesCount - Optional fallback count to use while loading (default: 0)
 * 
 * @returns {Object} Object containing:
 *   - count: The count result
 *   - isLoading: Loading state
 *   - error: Error object if request failed
 *   - mutate: Function to manually revalidate the data
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const usePodcastNominationVotesCount = (
  options: Partial<PodcastNominationVotesCountInput & { fallbackVotesCount?: number }> = {}
) => {
  const {
    podcast_id,
    x_handle,
    voter_id,
    distinct_podcast,
    distinct_x_handle,
    distinct_voter,
    days,
    fallbackVotesCount = 0,
  } = options;

  // Build query parameters
  const params = new URLSearchParams();
  
  if (podcast_id) params.append("podcast_id", podcast_id);
  if (x_handle) params.append("x_handle", x_handle);
  if (voter_id) params.append("voter_id", voter_id);
  
  // Always append boolean distinct parameters (even if false)
  if (distinct_podcast !== undefined) params.append("distinct_podcast", distinct_podcast.toString());
  if (distinct_x_handle !== undefined) params.append("distinct_x_handle", distinct_x_handle.toString());
  if (distinct_voter !== undefined) params.append("distinct_voter", distinct_voter.toString());
  
  // Add time window filter
  if (days !== undefined) params.append("days", days.toString());

  const url = `/api/v2/podcast-nomination-votes/count?${params.toString()}`;

  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: true,        // Re-fetch when tab regains focus
    revalidateOnReconnect: true,    // Re-fetch when network reconnects
    revalidateIfStale: true,        // Revalidate stale data
    keepPreviousData: true,         // Keep showing old data while revalidating
    dedupingInterval: 30000,        // 30 seconds - counts change with votes but not too frequently
    focusThrottleInterval: 60000,   // 1 minute
    errorRetryCount: 2,
    errorRetryInterval: 2000,
    fallbackData: fallbackVotesCount !== undefined ? {
      success: true,
      data: { count: fallbackVotesCount }
    } : undefined,
  });

  return {
    count: data?.data?.count ?? fallbackVotesCount,
    isLoading,
    error,
    mutate,
  };
};

