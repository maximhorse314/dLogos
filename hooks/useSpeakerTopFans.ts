// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";

// SWR fetcher function
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch top fans");
  }
  const result = await response.json();
  return result;
};

interface TopFan {
  signer_id: string | null;
  email: string;
  display_name: string;
  first_name: string | null;
  last_name: string | null;
  is_public: boolean;
  signature_count: number;
  signer?: {
    id: string;
    image_url?: string;
    x_handle?: string;
    first_name?: string;
    last_name?: string;
  };
}

interface UseSpeakerTopFansOptions {
  xHandle?: string;
  limit?: number;
}

/**
 * Custom hook to fetch top fans for a speaker from nomination_signatures
 * @param options - Configuration object
 * @param options.xHandle - Speaker's X handle (required)
 * @param options.limit - Number of top fans to return (default: 10, max: 50)
 *
 * @returns {Object} Object containing:
 *   - fans: Array of top fan objects
 *   - total: Total number of unique fans
 *   - isLoading: Loading state
 *   - error: Error object if request failed
 *   - mutate: Function to manually revalidate the data
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const useSpeakerTopFans = (options: UseSpeakerTopFansOptions = {}) => {
  const { xHandle, limit = 10 } = options;

  // Normalize handle for URL
  const normalizedHandle = xHandle?.replace(/^@/, "");

  // Build query parameters
  const params = new URLSearchParams();
  if (limit) params.append("limit", limit.toString());

  const url = normalizedHandle
    ? `/api/v2/speakers/${encodeURIComponent(normalizedHandle)}/top-fans?${params.toString()}`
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

  return {
    fans: (data?.data?.fans || []) as TopFan[],
    total: data?.data?.total ?? 0,
    isLoading,
    error,
    mutate,
  };
};
