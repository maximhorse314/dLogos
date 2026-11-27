// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { useMemo, useState, useCallback, useEffect, useRef } from "react";

const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch hottest nominees");
  }
  return response.json();
};

/** The retired `/api/v2/nominations/hottest` route's row shape, kept with this deprecated hook (its service is gone). */
export interface NomineeProfile {
  id: string;
  slug: string | null;
  x_handle: string | null;
  first_name: string | null;
  last_name: string | null;
  image_url: string | null;
  bio: string | null;
}

export interface HottestPodcastData {
  id: string;
  name: string;
  slug: string;
  image_url: string | null;
}

export interface HottestNomination {
  nominee_profile_id: string;
  x_handle: string | null;
  signatures_count: number;
  signatures_count_period: number;
  votes_count: number;
  votes_count_period: number;
  podcast_count: number;
  first_signed_at: string;
  latest_signed_at: string;
  top_podcast_id: string;
  nominee?: NomineeProfile;
  podcast?: HottestPodcastData;
}

interface UseHottestNomineesOptions {
  limit?: number;
  days?: number;
  includeNominee?: boolean;
  includePodcast?: boolean;
  enabled?: boolean;
  sortBy?: "trending" | "top" | "new";
}

/**
 * Hook to fetch hottest nominees across all podcasts
 * @param options Configuration options
 * @param options.limit Number of nominees to fetch (default: 10)
 * @param options.days Time period in days (default: 7)
 * @param options.includeNominee Include nominee profile data (default: true)
 * @param options.includePodcast Include podcast data (default: true)
 * @param options.enabled Enable/disable the query (default: true)
 * @param options.sortBy Sort mode: "trending" (default), "top", or "new"
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useHottestNominees(options: UseHottestNomineesOptions = {}) {
  const {
    limit = 10,
    days = 7,
    includeNominee = true,
    includePodcast = true,
    enabled = true,
    sortBy = "trending",
  } = options;

  const key = useMemo(() => {
    if (!enabled) return null;

    const params = new URLSearchParams();
    params.append("limit", limit.toString());
    params.append("days", days.toString());
    params.append("include_nominee", includeNominee.toString());
    params.append("include_podcast", includePodcast.toString());
    params.append("sort_by", sortBy);

    return `/api/v2/nominations/hottest?${params.toString()}`;
  }, [limit, days, includeNominee, includePodcast, enabled, sortBy]);

  const { data, error, isLoading, mutate } = useSWR(
    key,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      dedupingInterval: 60000,
      errorRetryCount: 2,
    }
  );

  const nominations: HottestNomination[] = useMemo(() => {
    return data?.data?.nominations ?? [];
  }, [data]);

  return {
    nominations,
    isLoading,
    error,
    mutate,
  };
}

// ─── Paginated version for the explore grid ─────────────────────────────────

interface UsePaginatedNomineesOptions {
  pageSize?: number;
  days?: number;
  sortBy?: "trending" | "top" | "new";
  maxPerPodcast?: number;
  enabled?: boolean;
  /** `${handle_lower_no_at}::${podcast_id}` keys to omit server-side. */
  excludeKeys?: string[];
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function usePaginatedNominees({
  pageSize = 12,
  days = 30,
  sortBy = "trending",
  maxPerPodcast = 3,
  enabled = true,
  excludeKeys,
}: UsePaginatedNomineesOptions = {}) {
  const [pages, setPages] = useState<HottestNomination[][]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // Sort to keep the key stable regardless of caller order.
  const excludeParam = (excludeKeys ?? []).slice().sort().join(",");

  // Track params to detect changes and reset
  const paramsKey = `${sortBy}-${days}-${maxPerPodcast}-${pageSize}-${excludeParam}`;
  const prevParamsKey = useRef(paramsKey);

  // Reset pages when sort/filter params change
  useEffect(() => {
    if (prevParamsKey.current !== paramsKey) {
      setPages([]);
      setHasMore(true);
      prevParamsKey.current = paramsKey;
    }
  }, [paramsKey]);

  const buildUrl = useCallback(
    (offset: number) => {
      const params = new URLSearchParams();
      params.set("limit", pageSize.toString());
      params.set("offset", offset.toString());
      params.set("days", days.toString());
      params.set("include_nominee", "true");
      params.set("include_podcast", "true");
      params.set("sort_by", sortBy);
      params.set("max_per_podcast", maxPerPodcast.toString());
      if (excludeParam) params.set("exclude", excludeParam);
      return `/api/v2/nominations/hottest?${params.toString()}`;
    },
    [pageSize, days, sortBy, maxPerPodcast, excludeParam]
  );

  // Initial page (re-fetches when buildUrl(0) changes = when sort changes)
  const { data, error, isLoading } = useSWR(
    enabled ? buildUrl(0) : null,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
      onSuccess: (d) => {
        setPages([d?.data?.nominations ?? []]);
        setHasMore(d?.data?.has_more ?? false);
      },
    }
  );

  const loadMore = useCallback(async () => {
    if (!hasMore || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const currentCount = pages.reduce((sum, p) => sum + p.length, 0);
      const res = await fetcher(buildUrl(currentCount));
      const newNoms = res?.data?.nominations ?? [];
      if (newNoms.length === 0) {
        setHasMore(false);
      } else {
        setPages((prev) => [...prev, newNoms]);
        setHasMore(res?.data?.has_more ?? false);
      }
    } finally {
      setIsLoadingMore(false);
    }
  }, [hasMore, isLoadingMore, pages, buildUrl]);

  const allNominations = useMemo(() => pages.flat(), [pages]);

  return {
    nominations: isLoading ? [] : allNominations,
    hasMore,
    isLoading,
    isLoadingMore,
    loadMore,
    error,
  };
}
