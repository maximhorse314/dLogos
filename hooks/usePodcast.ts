// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { useCallback } from "react";
import type { Podcast } from "@/interfaces/podcast";

async function fetcher(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch podcast");
  const result = await res.json();
  return result.success ? result.data : null;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function usePodcast(slug: string, fallbackData?: Podcast) {
  const { data, mutate, isLoading } = useSWR(
    `/api/v2/podcasts?slug=${slug}`,
    fetcher,
    {
      fallbackData: fallbackData ? { podcast: fallbackData } : undefined,
      // When SSR provides fallback data, skip the immediate re-fetch on mount.
      // The data is at most 5 min old (s-maxage=300) and will refresh on focus.
      revalidateOnMount: !fallbackData,
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    }
  );

  const podcast: Podcast = (data?.podcast ?? fallbackData) as Podcast;

  const updatePodcast = useCallback(
    (partial: Partial<Podcast>) => {
      mutate(
        (current: { podcast: Podcast } | undefined) => ({
          podcast: { ...(current?.podcast ?? fallbackData!), ...partial },
        }),
        { revalidate: false }
      );
    },
    [mutate, fallbackData]
  );

  // Force a CDN-bypassing fetch of the canonical podcast row, then write it into
  // the SWR cache. Both the SSR page and the `?slug=` GET are edge-cached
  // (s-maxage), so a normal revalidation can return a stale `page_config` for a
  // few minutes — long enough for an admin who just edited layout to see their
  // change "revert" on refresh. The cache-busting query param guarantees a
  // fresh origin response. Used by admin surfaces; not on the anonymous path.
  const refreshFromServer = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/v2/podcasts?slug=${encodeURIComponent(slug)}&_fresh=${Date.now()}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const result = await res.json();
      const fresh = result?.success ? result.data : null;
      if (fresh?.podcast) mutate({ podcast: fresh.podcast }, { revalidate: false });
    } catch {
      // Best-effort freshness; the cached value remains until next revalidation.
    }
  }, [slug, mutate]);

  return { podcast, updatePodcast, mutatePodcast: mutate, refreshFromServer, isLoading };
}
