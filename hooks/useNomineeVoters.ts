// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { useState, useCallback, useEffect } from "react";

const fetcher = (url: string) =>
  fetch(url)
    .then((r) => r.json())
    .then((d) => d.data);

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface NomineeVoter {
  id: string;
  podcast_id: string;
  x_handle: string;
  signer_id: string | null;
  first_name: string | null;
  last_name: string | null;
  display_name: string;
  comment: string | null;
  is_public: boolean;
  is_featured: boolean;
  signature_number: number;
  created_at: string;
  source: "app" | "x";
  content_url: string | null;
  signer?: {
    id: string;
    avatar_url?: string;
    x_handle?: string;
  };
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

interface UseNomineeVotersOptions {
  podcastId: string;
  xHandle: string; // with or without leading "@"
  limit?: number;
  enabled?: boolean;
}

/**
 * Paginated hook for fetching voters (nomination signatures) for a single nominee.
 * Matches the shape of usePaginatedActivity for drop-in use in a modal.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useNomineeVoters({
  podcastId,
  xHandle,
  limit = 30,
  enabled = true,
}: UseNomineeVotersOptions) {
  const [pages, setPages] = useState<NomineeVoter[][]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const normalizedHandle = xHandle.replace(/^@/, "");

  const buildUrl = useCallback(
    (page: number) => {
      const params = new URLSearchParams();
      params.set("page", page.toString());
      params.set("limit", limit.toString());
      params.set("public_only", "true");
      return `/api/v2/podcasts/${podcastId}/nominations/${normalizedHandle}/signatures?${params.toString()}`;
    },
    [podcastId, normalizedHandle, limit]
  );

  // Reset when nominee changes
  useEffect(() => {
    setPages([]);
    setHasMore(true);
    setTotalCount(0);
    setIsLoadingMore(false);
  }, [podcastId, normalizedHandle]);

  // Initial fetch
  const { data, error, isLoading } = useSWR<{ signatures: NomineeVoter[]; pagination: Pagination }>(
    enabled && podcastId && normalizedHandle ? buildUrl(1) : null,
    fetcher,
    {
      revalidateOnFocus: false,
      keepPreviousData: false,
      onSuccess: (d) => {
        setPages([d.signatures || []]);
        setHasMore(d.pagination?.hasMore ?? false);
        setTotalCount(d.pagination?.total ?? 0);
      },
    }
  );

  const loadMore = useCallback(async () => {
    if (!hasMore || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const nextPage = pages.length + 1;
      const res = (await fetcher(buildUrl(nextPage))) as
        | { signatures: NomineeVoter[]; pagination: Pagination }
        | undefined;
      if (res) {
        setPages((prev) => [...prev, res.signatures || []]);
        setHasMore(res.pagination?.hasMore ?? false);
        setTotalCount(res.pagination?.total ?? totalCount);
      }
    } finally {
      setIsLoadingMore(false);
    }
  }, [hasMore, isLoadingMore, pages, buildUrl, totalCount]);

  const voters = pages.flat();

  return {
    voters: isLoading ? [] : voters,
    hasMore,
    isLoading,
    isLoadingMore,
    loadMore,
    error,
    total: totalCount,
  };
}
