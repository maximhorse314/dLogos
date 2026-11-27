// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";

interface UseTopicEngagementCountOptions {
  user_id?: string;
  fallbackCount?: number;
}

const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch topic engagement count");
  }
  return response.json();
};

/**
 * Custom hook to fetch total topic engagement count for a user
 * (topics created + topic votes/upvotes)
 *
 * @param options - Configuration object
 * @param options.user_id - The user's profile UUID
 * @param options.fallbackCount - Optional fallback count (default: 0)
 *
 * @returns Object containing count, isLoading, error, and mutate function
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const useTopicEngagementCount = (
  options: UseTopicEngagementCountOptions = {}
) => {
  const { user_id, fallbackCount = 0 } = options;

  // Only fetch if we have a user_id
  const shouldFetch = !!user_id;
  const url = shouldFetch
    ? `/api/v2/topics/engagement-count?user_id=${user_id}`
    : null;

  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
    dedupingInterval: 60000, // 1 minute
    errorRetryCount: 2,
    errorRetryInterval: 2000,
    fallbackData:
      fallbackCount !== undefined
        ? { success: true, data: { count: fallbackCount } }
        : undefined,
  });

  return {
    count: data?.data?.count ?? fallbackCount,
    isLoading,
    error,
    mutate,
  };
};
