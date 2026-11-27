// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { Podcast } from "@/interfaces/podcast";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export type SortByType = "popularity" | "votes_count" | "votes_count_period" | "created_at";

// Fetcher function for SWR GET requests
async function fetcher(url: string) {
  const response = await fetch(url);
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to fetch podcasts");
  }
  
  const result = await response.json();
  return result.success ? result.data : null;
}

interface UsePodcastsOptions {
  sortBy?: SortByType;
  limit?: number;
  page?: number;
  days?: number;
  fallbackPodcasts?: Podcast[];
  /** When false, suppresses the SWR request entirely. Default true. */
  enabled?: boolean;
}

interface UsePodcastsReturn {
  podcasts: Podcast[];
  isLoading: boolean;
  error: Error | undefined;
  pagination: {
    page: number;
    limit: number;
    total: number;
  } | null;
}

/**
 * Hook to fetch podcasts
 * @param options - Configuration options
 * @param options.sortBy - Sort criteria (default: "popularity", also supports "trending")
 * @param options.limit - Number of podcasts to fetch (default: 10)
 * @param options.page - Page number for pagination (default: 1)
 * @param options.days - Number of days for trending period (used with sortBy="trending")
 * @param options.fallbackPodcasts - Fallback data to use while loading
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function usePodcasts(options: UsePodcastsOptions = {}): UsePodcastsReturn {
  const {
    sortBy,
    limit,
    page,
    days,
    fallbackPodcasts,
    enabled = true,
  } = options;

  const params = new URLSearchParams();
  if (sortBy) params.set("sort_by", sortBy);

  if (limit !== undefined) {
    params.set("limit", String(limit));
  }
  if (page !== undefined) {
    params.set("page", String(page));
  }
  if (days !== undefined) {
    params.set("days", String(days));
  }

  const swrKey = enabled ? `/api/v2/podcasts?${params.toString()}` : null;

  // SWR query for fetching podcasts
  const {
    data,
    error,
    isLoading
  } = useSWR(
    swrKey,
    fetcher,
    {
      revalidateOnFocus: true,        // Re-fetch when tab regains focus
      revalidateOnReconnect: true,    // Re-fetch when network reconnects
      revalidateIfStale: true,        // Revalidate stale data
      keepPreviousData: true,         // Keep showing old data while revalidating
      dedupingInterval: 60000,
      fallbackData: fallbackPodcasts ? { podcasts: fallbackPodcasts, pagination: null } : undefined,
    }
  );

  // Extract podcasts array from response
  const podcasts = data?.podcasts || [];
  const pagination = data?.pagination || null;

  return {
    podcasts,
    isLoading,
    error,
    pagination,
  };
}

