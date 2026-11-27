// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { useAuthState } from "@/hooks/useAuthState";
import { useMemo } from "react";

// SWR fetcher function for nominations
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    // For 404 errors, this means no nomination exists
    if (response.status === 404) {
      return { success: true, data: { nominations: [], pagination: { total: 0 } } };
    }
    throw new Error("Failed to fetch");
  }
  const result = await response.json();
  return result;
};

interface UsePodcastNominationsOptions {
  podcastId?: string;
  xHandle?: string;
  voterId?: string; // Kept for backwards compatibility but not used in new API
  field?: string; // Filter by field category (Bio, History, Econ, Math, Physics, AI, Other)
  checkVoter?: boolean; // Kept for backwards compatibility but not used in new API
  groupByPodcast?: boolean; // Kept for backwards compatibility (always true in new API)
  groupByXHandle?: boolean; // Kept for backwards compatibility (always true in new API)
  groupByVoter?: boolean; // Kept for backwards compatibility but not used in new API
  pageNominations?: number;
  limitNominations?: number;
  pageVotes?: number; // Maps to page_signatures in new API
  limitVotes?: number; // Maps to limit_signatures in new API
  includePodcast?: boolean;
  includeNominee?: boolean;
  includeVoter?: boolean; // Kept for backwards compatibility but not used in new API
  includeVotes?: boolean; // Maps to include_signatures in new API
  includeVotesPodcast?: boolean; // Kept for backwards compatibility but not used in new API
  includeVotesNominee?: boolean; // Kept for backwards compatibility but not used in new API
  includeVotesVoter?: boolean; // Kept for backwards compatibility but not used in new API
  days?: number; // Filter by created_at within last N days (1-365, omit for all time)
  sortVotesDesc?: boolean; // Maps to sort_desc in new API
  sortBy?: "votes" | "created_at"; // Sort field: 'votes' (default) or 'created_at'
}

/**
 * Enhanced custom hook to handle podcast nominations (signatures-based)
 * @param options - Configuration object with all optional parameters
 * @param options.podcastId - Filter by podcast UUID (required for new API)
 * @param options.xHandle - Filter by nominee's X handle
 * @param options.field - Filter by field category (Bio, History, Econ, Math, Physics, AI, Other)
 * @param options.pageNominations - Page number for nominations pagination
 * @param options.limitNominations - Items per page for nominations
 * @param options.pageVotes - Page number for signatures within nominations (maps to page_signatures)
 * @param options.limitVotes - Items per page for signatures (maps to limit_signatures)
 * @param options.includePodcast - Include podcast details in response
 * @param options.includeNominee - Include nominee details in response
 * @param options.includeVotes - Include signatures array in nominations (maps to include_signatures)
 * @param options.days - Filter by created_at within last N days (1-365, omit for all time)
 * @param options.sortVotesDesc - Sort direction: true = DESC (default), false = ASC
 * @param options.sortBy - Sort field: 'votes' (default) or 'created_at'
 * @returns Object with nominations array, loading state, error, and mutate function
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const usePodcastNominations = (
  options: UsePodcastNominationsOptions = {}
) => {
  const {
    podcastId,
    xHandle,
    field,
    pageNominations,
    limitNominations,
    pageVotes,
    limitVotes,
    includePodcast,
    includeNominee,
    includeVotes,
    days,
    sortVotesDesc,
    sortBy,
  } = options;

  // Memoize the SWR key - build query string for new signatures-based API
  const nominationsKey = useMemo(() => {
    // New API requires podcastId in the URL path
    if (!podcastId) return null;

    const params = new URLSearchParams();

    // Add filter parameters
    if (xHandle) params.append("x_handle", xHandle);
    if (field) params.append("field", field);

    // Add pagination options (mapped from old names)
    if (pageNominations) params.append("page", pageNominations.toString());
    if (limitNominations) params.append("limit", limitNominations.toString());
    if (pageVotes) params.append("page_signatures", pageVotes.toString());
    if (limitVotes) params.append("limit_signatures", limitVotes.toString());

    // Add include flags (mapped from old names)
    if (includePodcast !== undefined) params.append("include_podcast", includePodcast.toString());
    if (includeNominee !== undefined) params.append("include_nominee", includeNominee.toString());
    // Map includeVotes to include_signatures
    if (includeVotes !== undefined) params.append("include_signatures", includeVotes.toString());

    // Add time window filter
    if (days !== undefined) params.append("days", days.toString());

    // Add sort options (mapped from old names)
    if (sortVotesDesc !== undefined) params.append("sort_desc", sortVotesDesc.toString());
    if (sortBy !== undefined) params.append("sort_by", sortBy);

    const queryString = params.toString();
    return `/api/v2/podcasts/${podcastId}/nominations${queryString ? `?${queryString}` : ""}`;
  }, [
    podcastId,
    xHandle,
    field,
    pageNominations,
    limitNominations,
    pageVotes,
    limitVotes,
    includePodcast,
    includeNominee,
    includeVotes,
    days,
    sortVotesDesc,
    sortBy,
  ]);

  const { data: nominationsData, error, isLoading, mutate } = useSWR(
    nominationsKey,
    fetcher,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
      dedupingInterval: 60000,
      focusThrottleInterval: 120000,
      errorRetryCount: 2,
      errorRetryInterval: 3000,
      onError: (err) => {
        if (!err.message.includes("404")) {
          console.error("Unexpected error fetching nominations:", err);
        }
      }
    }
  );

  // Transform nominations to include backwards-compatible fields
  // Map signatures to votes for components expecting the old format
  const nominations = useMemo(() => {
    const rawNominations = nominationsData?.data?.nominations ?? [];
    return rawNominations.map((nom: any) => ({
      ...nom,
      // Ensure votes_count exists (API provides it for backwards compatibility)
      votes_count: nom.votes_count ?? nom.signatures_count ?? 0,
      votes_count_period: nom.votes_count_period ?? nom.signatures_count_period,
      // Map status from metadata
      status: nom.nomination_status || "accepted",
      status_url: nom.status_url || undefined,
      status_note: nom.status_note || undefined,
      // Map signatures array to votes array for backwards compatibility
      votes: (nom.signatures || nom.votes || []).map((sig: any) => ({
        ...sig,
        // Map signature fields to vote fields for backwards compatibility
        voter_id: sig.signer_id,
        voter: sig.signer || (sig.first_name || sig.last_name ? {
          first_name: sig.first_name,
          last_name: sig.last_name,
          image_url: null,
        } : null),
      })),
    }));
  }, [nominationsData]);

  return {
    nominations,
    pagination: nominationsData?.data?.pagination,
    /**
     * The show-level pledge aggregate (P6a U3), or `null`/`undefined` when the
     * show has no pledges and while the request is in flight.
     *
     * It comes from the ROUTE rather than from summing `nominations`, and that is
     * load-bearing: this list is paginated, so a client-side sum would state a
     * show-wide figure computed from page one. Consumers mount on its presence,
     * so an absent aggregate renders nothing rather than a zero.
     */
    pledgeSummary: nominationsData?.data?.pledge_summary as
      | { total_amount_cents: number; nomination_count: number }
      | null
      | undefined,
    isLoading,
    error,
    mutate,
  };
}; 
