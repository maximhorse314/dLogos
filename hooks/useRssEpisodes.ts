// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { useMemo } from "react";
import type { RssEpisode } from "@/interfaces/podcast";

interface Pagination {
  page: number;
  limit: number;
  total_count: number;
  total_pages: number;
  has_more: boolean;
}

const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    if (response.status === 404) {
      return {
        success: true,
        data: {
          episodes: [],
          pagination: { page: 1, limit: 10, total_count: 0, total_pages: 0, has_more: false },
        },
      };
    }
    throw new Error("Failed to fetch episodes");
  }
  return response.json();
};

interface UseRssEpisodesOptions {
  podcastId?: string;
  feedUrl?: string;
  page?: number;
  limit?: number;
  enabled?: boolean;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useRssEpisodes(options: UseRssEpisodesOptions) {
  const { podcastId, feedUrl, page = 1, limit = 6, enabled = true } = options;

  const swrKey = useMemo(() => {
    if (!podcastId || !feedUrl || !enabled) return null;
    const params = new URLSearchParams();
    params.append("page", page.toString());
    params.append("limit", limit.toString());
    return `/api/v2/podcasts/${podcastId}/episodes-rss?${params.toString()}`;
  }, [podcastId, feedUrl, page, limit, enabled]);

  const { data, error, isLoading, mutate } = useSWR(swrKey, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 300000,
    keepPreviousData: true,
    errorRetryCount: 1,
  });

  const episodes: RssEpisode[] = data?.data?.episodes ?? [];
  const pagination: Pagination | null = data?.data?.pagination ?? null;

  return { episodes, pagination, isLoading, error, mutate };
}
