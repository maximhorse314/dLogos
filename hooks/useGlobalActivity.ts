// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { useState, useCallback } from "react";

const fetcher = (url: string) =>
  fetch(url)
    .then((r) => r.json())
    .then((d) => d.data);

export type { GlobalActivity } from "@/lib/activity/types";
import type { GlobalActivity } from "@/lib/activity/types";

interface UseGlobalActivityOptions {
  limit?: number;
  enabled?: boolean;
  /** Scope the feed to a single podcast. */
  podcastId?: string;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useGlobalActivity({
  limit = 30,
  enabled = true,
  podcastId,
}: UseGlobalActivityOptions = {}) {
  const params = new URLSearchParams();
  params.set("limit", limit.toString());
  // Diversify only on the global ticker. Per-podcast scope keeps chronological
  // ordering so the activity feels truly "live" for that podcast.
  if (!podcastId) params.set("diversify", "true");
  if (podcastId) params.set("podcast_id", podcastId);
  const { data, error, isLoading, mutate } = useSWR<{ activities: GlobalActivity[]; has_more: boolean }>(
    enabled ? `/api/v2/activity?${params.toString()}` : null,
    fetcher,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
      refreshInterval: 30000,
    }
  );

  return {
    activities: data?.activities || [],
    isLoading,
    error,
    mutate,
  };
}

// ─── Paginated hook for the activity modal ─────────────────────────────────

interface UsePaginatedActivityOptions {
  limit?: number;
  typeFilter?: string;
  enabled?: boolean;
  /** Scope the feed to a single podcast. */
  podcastId?: string;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function usePaginatedActivity({
  limit = 30,
  typeFilter,
  enabled = true,
  podcastId,
}: UsePaginatedActivityOptions = {}) {
  const [pages, setPages] = useState<GlobalActivity[][]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const buildUrl = useCallback(
    (offset: number) => {
      const params = new URLSearchParams();
      params.set("limit", limit.toString());
      params.set("offset", offset.toString());
      if (typeFilter) params.set("type", typeFilter);
      if (podcastId) params.set("podcast_id", podcastId);
      return `/api/v2/activity?${params.toString()}`;
    },
    [limit, typeFilter, podcastId]
  );

  // Initial fetch
  const { data, error, isLoading } = useSWR<{ activities: GlobalActivity[]; has_more: boolean }>(
    enabled ? buildUrl(0) : null,
    fetcher,
    {
      revalidateOnFocus: false,
      keepPreviousData: true,
      onSuccess: (d) => {
        setPages([d.activities]);
        setHasMore(d.has_more);
      },
    }
  );

  const loadMore = useCallback(async () => {
    if (!hasMore || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const currentCount = pages.reduce((sum, p) => sum + p.length, 0);
      const res = await fetcher(buildUrl(currentCount));
      setPages((prev) => [...prev, res.activities]);
      setHasMore(res.has_more);
    } finally {
      setIsLoadingMore(false);
    }
  }, [hasMore, isLoadingMore, pages, buildUrl]);

  // Reset pages when filter changes
  const activities = pages.flat();

  return {
    activities: isLoading ? [] : activities,
    hasMore,
    isLoading,
    isLoadingMore,
    loadMore,
    error,
  };
}
