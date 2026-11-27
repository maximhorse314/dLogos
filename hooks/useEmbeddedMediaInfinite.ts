// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useMemo } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { podcastPageKeys } from "@/lib/queryKeys";
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";

// ─── Types ───────────────────────────────────────────────────────────────────

interface MediaPage {
  // Named `data` to match the generic pageOf() shape the SSR seed writes for
  // page 1 (see GOTCHA 1 in pages/podcasts/[slug]/index.tsx).
  data: PodcastEmbeddedMedia[];
  pagination: {
    page: number;
    limit: number;
    total_count: number;
    total_pages: number;
  };
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface UseEmbeddedMediaInfiniteOptions {
  podcastId: string;
  limit?: number;
  showOnPodcast?: boolean;
  showOnNomination?: boolean;
  enabled?: boolean;
}

// ─── Fetcher ─────────────────────────────────────────────────────────────────

async function fetchMediaPage(url: string): Promise<MediaPage> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch embedded media (${res.status})`);
  }
  const json = await res.json();
  return {
    data: json.data ?? [],
    pagination: json.pagination ?? { page: 1, limit: 12, total_count: 0, total_pages: 0 },
  };
}

// ─── Hook ────────────────────────────────────────────────────────────────────

/**
 * Infinite-query counterpart to `useEmbeddedMedia`, used only by the podcast
 * detail page's SSR-hydrated Community Highlights section
 * (podcastPageKeys.media). Requests BOTH podcast_embedded_media asset types
 * ('media' and 'link') merged in one paginated list — see GOTCHA 3 / the
 * embedded-media route's asset_type=media,link support.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useEmbeddedMediaInfinite(options: UseEmbeddedMediaInfiniteOptions) {
  const {
    podcastId,
    limit = 12,
    showOnPodcast = true,
    showOnNomination = false,
    enabled = true,
  } = options;

  const baseParams = useMemo(() => {
    const p = new URLSearchParams();
    p.set("podcast_id", podcastId);
    p.set("asset_type", "media,link");
    p.set("show_on_podcast", String(showOnPodcast));
    p.set("show_on_nomination", String(showOnNomination));
    p.set("limit", String(limit));
    return p.toString();
  }, [podcastId, showOnPodcast, showOnNomination, limit]);

  const query = useInfiniteQuery<MediaPage>({
    queryKey: podcastPageKeys.media(podcastId),
    queryFn: ({ pageParam }) =>
      fetchMediaPage(`/api/v2/embedded-media?${baseParams}&page=${pageParam}`),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.pagination.page < lastPage.pagination.total_pages
        ? lastPage.pagination.page + 1
        : undefined,
    enabled: enabled && !!podcastId,
    refetchOnWindowFocus: true,
  });

  const media = useMemo(
    () => query.data?.pages.flatMap((p) => p.data) ?? [],
    [query.data],
  );

  return {
    media,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: query.hasNextPage ?? false,
    fetchNextPage: query.fetchNextPage,
    refetch: query.refetch,
  };
}
