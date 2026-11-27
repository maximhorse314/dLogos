// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useMemo } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { podcastPageKeys } from "@/lib/queryKeys";
import type { RssEpisode } from "@/interfaces/podcast";

// ─── Types ───────────────────────────────────────────────────────────────────

interface EpisodesPage {
  // Named `data` (not `episodes`) to match the generic `pageOf()` shape the
  // SSR seed in getServerSideProps() writes for page 1 — see the nominations/
  // media infinite hooks for the same convention.
  data: RssEpisode[];
  pagination: {
    page: number;
    limit: number;
    total_count: number;
    total_pages: number;
  };
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface UseRssEpisodesInfiniteOptions {
  podcastId: string;
  feedUrl?: string | null;
  limit?: number;
  enabled?: boolean;
}

// ─── Fetcher ─────────────────────────────────────────────────────────────────

async function fetchEpisodesPage(url: string): Promise<EpisodesPage> {
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 404) {
      return { data: [], pagination: { page: 1, limit: 12, total_count: 0, total_pages: 0 } };
    }
    throw new Error(`Failed to fetch episodes (${res.status})`);
  }
  const json = await res.json();
  const raw = json.data?.episodes ?? [];
  const p = json.data?.pagination ?? { page: 1, limit: 12, total_count: 0, total_pages: 0 };
  return {
    data: raw,
    pagination: { page: p.page, limit: p.limit, total_count: p.total_count, total_pages: p.total_pages },
  };
}

// ─── Hook ────────────────────────────────────────────────────────────────────

/**
 * Infinite-query counterpart to `useRssEpisodes`, used only by the podcast
 * detail page's SSR-hydrated "Latest Episodes" section (podcastPageKeys.episodes).
 * Reads the same table-first/RSS-fallback `/episodes-rss` route every other
 * caller of `useRssEpisodes` uses — only the page-1 cache seed differs (SSR,
 * from get_podcast_page_bundle's `episodes` key, at the page size that RPC
 * echoes back on `limits.episodes`), so "Show more" (and any window-focus
 * refetch past staleTime) hits the real route exactly like it always did.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useRssEpisodesInfinite(options: UseRssEpisodesInfiniteOptions) {
  const { podcastId, feedUrl, limit = 12, enabled = true } = options;

  const query = useInfiniteQuery<EpisodesPage>({
    queryKey: podcastPageKeys.episodes(podcastId),
    queryFn: ({ pageParam }) =>
      fetchEpisodesPage(`/api/v2/podcasts/${podcastId}/episodes-rss?page=${pageParam}&limit=${limit}`),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.pagination.page < lastPage.pagination.total_pages
        ? lastPage.pagination.page + 1
        : undefined,
    enabled: enabled && !!podcastId && !!feedUrl,
    refetchOnWindowFocus: true,
  });

  const episodes = useMemo(
    () => query.data?.pages.flatMap((p) => p.data) ?? [],
    [query.data],
  );

  return {
    episodes,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: query.hasNextPage ?? false,
    fetchNextPage: query.fetchNextPage,
    refetch: query.refetch,
  };
}
