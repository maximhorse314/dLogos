// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";

interface EmbeddedMediaResponse {
  success: boolean;
  data: PodcastEmbeddedMedia[];
  total: number;
}

interface UseEmbeddedMediaOptions {
  podcastId?: string;
  xHandle?: string;
  showOnNomination?: boolean;
  showOnPodcast?: boolean;
  showOnSpeaker?: boolean;
  assetType?: "media" | "link";
  status?: string[];
  /** First-page size. The endpoint defaults to 20 when this is absent, which
   *  is how this list stayed effectively unbounded: every approved embed came
   *  back and every one of them mounted its own third-party iframe or script.
   *  Callers pass the SAME number the SSR bundle was given, so the seeded rows
   *  and a later refetch describe the same page. */
  limit?: number;
  fallbackData?: PodcastEmbeddedMedia[];
  /** Set false to skip the fetch entirely — e.g. when a caller is fed the
   *  same list from elsewhere (a merged useEmbeddedMediaInfinite call) and
   *  this hook's own request would be redundant. Defaults to true. */
  enabled?: boolean;
}

const fetcher = async (url: string): Promise<EmbeddedMediaResponse> => {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("Failed to fetch embedded media");
  }
  return res.json();
};

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useEmbeddedMedia(options: UseEmbeddedMediaOptions = {}) {
  const {
    podcastId,
    xHandle,
    showOnNomination = true,
    showOnPodcast,
    showOnSpeaker,
    assetType = "media",
    status = ["approved"],
    limit,
    fallbackData,
    enabled = true,
  } = options;

  // Build query params
  const params = new URLSearchParams();
  if (podcastId) params.set("podcast_id", podcastId);
  if (xHandle) params.set("x_handle", xHandle);
  if (showOnNomination) params.set("show_on_nomination", "true");
  if (showOnPodcast) params.set("show_on_podcast", "true");
  if (showOnSpeaker) params.set("show_on_speaker", "true");
  if (assetType) params.set("asset_type", assetType);
  if (status.length > 0) params.set("status", status.join(","));
  if (typeof limit === "number") params.set("limit", String(limit));

  // Only fetch if we have at least podcast_id or x_handle
  const shouldFetch = enabled && (podcastId || xHandle);
  const apiUrl = shouldFetch ? `/api/v2/embedded-media?${params.toString()}` : null;

  // Only treat a NON-EMPTY fallback as real SSR data worth skipping the mount
  // fetch for. An empty array is the "SSR didn't populate this list" case (e.g.
  // nomination links aren't SSR-hydrated) — if we treated `[]` as a fallback we'd
  // suppress the mount fetch and show an empty section forever, hiding rows that
  // exist in the DB (a freshly-seeded/added link never appeared until a manual
  // revalidation). Empty fallback → still fetch on mount.
  const hasFallback = Array.isArray(fallbackData) && fallbackData.length > 0;
  const { data, error, isLoading, mutate } = useSWR<EmbeddedMediaResponse>(
    apiUrl,
    fetcher,
    {
      // When SSR provides real (non-empty) fallback data, skip the immediate
      // re-fetch on mount; otherwise fetch so newly-added rows show up.
      revalidateOnMount: !hasFallback,
      revalidateOnFocus: false,
      revalidateIfStale: true,
      keepPreviousData: true,
      dedupingInterval: 5000,
      fallbackData: fallbackData
        ? { success: true, data: fallbackData, total: fallbackData.length }
        : undefined,
    }
  );

  return {
    media: data?.data || [],
    total: data?.total || 0,
    isLoading,
    error,
    mutate,
  };
}
