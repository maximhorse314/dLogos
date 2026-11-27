// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";

// SWR fetcher function
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch speaker nominations");
  }
  const result = await response.json();
  return result;
};

interface PodcastData {
  id: string;
  name: string;
  slug: string;
  image_url: string | null;
}

interface NominationSignature {
  id: string;
  signer_id: string | null;
  first_name: string | null;
  last_name: string | null;
  display_name: string;
  comment: string | null;
  is_public: boolean;
  is_featured: boolean;
  signature_number: number;
  created_at: string;
  signer?: {
    id: string;
    image_url?: string;
    x_handle?: string;
  };
}

interface SpeakerNomination {
  podcast_id: string;
  x_handle: string;
  signatures_count: number;
  votes_count: number;
  first_signed_at: string;
  latest_signed_at: string;
  /** This nomination's public pledge position, ABSENT when it has none (P6a U4).
   *  Both figures or neither (D7); the chip refuses a half pair. */
  pledge_total_cents?: number;
  pledge_backer_count?: number;
  podcast?: PodcastData;
  signatures?: NominationSignature[];
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

interface UseSpeakerNominationsOptions {
  xHandle?: string;
  page?: number;
  limit?: number;
  limitSignatures?: number;
  includeSignatures?: boolean;
  includePodcast?: boolean;
  sortBy?: "votes" | "created_at";
  sortDesc?: boolean;
}

/**
 * Custom hook to fetch nominations for a speaker across all podcasts
 * @param options - Configuration object
 * @param options.xHandle - Speaker's X handle (required)
 * @param options.page - Page number (default: 1)
 * @param options.limit - Items per page (default: 12, max: 50)
 * @param options.limitSignatures - Signatures per nomination (default: 5, max: 20)
 * @param options.includeSignatures - Include signature details (default: true)
 * @param options.includePodcast - Include podcast details (default: true)
 * @param options.sortBy - Sort field: "votes" or "created_at" (default: "votes")
 * @param options.sortDesc - Sort descending (default: true)
 *
 * @returns {Object} Object containing:
 *   - nominations: Array of nomination objects
 *   - pagination: Pagination info
 *   - isLoading: Loading state
 *   - error: Error object if request failed
 *   - mutate: Function to manually revalidate the data
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const useSpeakerNominations = (options: UseSpeakerNominationsOptions = {}) => {
  const {
    xHandle,
    page = 1,
    limit = 12,
    limitSignatures = 5,
    includeSignatures = true,
    includePodcast = true,
    sortBy = "votes",
    sortDesc = true,
  } = options;

  // Normalize handle for URL
  const normalizedHandle = xHandle?.replace(/^@/, "");

  // Build query parameters
  const params = new URLSearchParams();
  params.append("page", page.toString());
  params.append("limit", limit.toString());
  params.append("limit_signatures", limitSignatures.toString());
  params.append("include_signatures", includeSignatures.toString());
  params.append("include_podcast", includePodcast.toString());
  params.append("sort_by", sortBy);
  params.append("sort_desc", sortDesc.toString());

  const url = normalizedHandle
    ? `/api/v2/speakers/${encodeURIComponent(normalizedHandle)}/nominations?${params.toString()}`
    : null;

  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
    dedupingInterval: 30000,
    focusThrottleInterval: 60000,
    // Up the retry budget so transient Supabase / network blips on first load
    // don't strand the leaderboard until a full page refresh (BLD-2157).
    errorRetryCount: 5,
    errorRetryInterval: 2000,
    onErrorRetry: (err, key, config, revalidate, { retryCount }) => {
      // Skip 4xx — they won't fix themselves on retry.
      const status = (err as { status?: number; statusCode?: number })?.status
        ?? (err as { status?: number; statusCode?: number })?.statusCode;
      if (typeof status === "number" && status >= 400 && status < 500) return;
      if (retryCount >= (config.errorRetryCount ?? 5)) return;
      // Exponential backoff with jitter: 2s, 4s, 8s, 16s, 32s (capped).
      const base = config.errorRetryInterval ?? 2000;
      const delay = Math.min(base * 2 ** retryCount, 32000);
      const jitter = Math.random() * 500;
      setTimeout(() => revalidate({ retryCount }), delay + jitter);
    },
  });

  const pagination: Pagination = data?.data?.pagination ?? {
    page: 1,
    limit,
    total: 0,
    totalPages: 0,
    hasMore: false,
  };

  return {
    nominations: (data?.data?.nominations || []) as SpeakerNomination[],
    pagination,
    /**
     * Everything pledged behind this speaker, across every show (P6a U4), or
     * `null`/`undefined` when there is none and while the request is in flight.
     *
     * From the ROUTE rather than from summing `nominations`, and that is
     * load-bearing: this list paginates at twelve, so a client-side sum
     * presented as "pledged behind <name>" would understate them. Consumers
     * mount on its presence, so absent renders nothing rather than a zero.
     */
    pledgeSummary: data?.data?.pledge_summary as
      | { total_amount_cents: number; nomination_count: number }
      | null
      | undefined,
    isLoading,
    error,
    mutate,
  };
};
