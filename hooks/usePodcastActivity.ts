// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { podcastPageKeys } from "@/lib/queryKeys";
import { PODCAST_ACTIVITY_LIMIT } from "@/lib/podcast/defaults";

// Activity types
import type { PodcastActivity } from "@/lib/activity/types";

/** The row type lives in `lib/activity/types.ts` (the server's feeds project to it). */
export type { PodcastActivity };

interface UsePodcastActivityOptions {
  podcastId?: string;
  limit?: number;
  enabled?: boolean;
  /** Canonical guest scoping — works for X-less nominees. Wins over the handle. */
  speakerProfileId?: string;
  speakerXHandle?: string;
  initialData?: PodcastActivity[];
}

/**
 * Pure URL builder, exported for tests. Profile-id scoping must take priority:
 * scoping only by handle meant an X-less guest produced an UNSCOPED podcast-wide
 * URL, and the client refetch replaced the guest-scoped SSR feed with the whole
 * podcast's activity.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function buildPodcastActivityUrl(opts: {
  podcastId: string;
  limit: number;
  speakerProfileId?: string;
  speakerXHandle?: string;
}): string | null {
  if (!opts.podcastId) return null;
  const params = new URLSearchParams({ limit: String(opts.limit) });
  if (opts.speakerProfileId) {
    params.set("speaker_profile_id", opts.speakerProfileId);
  } else if (opts.speakerXHandle) {
    params.set("speaker_x_handle", opts.speakerXHandle.replace(/^@/, "").toLowerCase());
  }
  return `/api/v2/podcasts/${opts.podcastId}/activity?${params}`;
}

async function fetchActivity(url: string): Promise<PodcastActivity[]> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("Failed to fetch activity");
  }
  const data = await res.json();
  return data.data || [];
}

/**
 * The podcast/guest activity feed, on TanStack Query keyed at
 * `podcastPageKeys.activityFeed` — the SAME key the podcast page's
 * getServerSideProps seeds from the SSR bundle. That identity is the point: on
 * SWR with its own URL key this hook ignored the seed entirely, so the server
 * shipped a serialized feed nothing read and the browser cold-fetched it
 * anyway. Keep the key builder and the seed in lockstep (limit + guest scoping
 * are both key inputs).
 *
 * Freshness is INHERITED, not declared: this hook sets no staleTime, so it
 * takes the app-wide default from lib/queryConfig.ts, measured against the SSR
 * `dataUpdatedAt`, plus revalidate-on-focus. Same for every other SSR-seeded
 * podcast-page hook — they used to each restate "5 minutes" and would have
 * drifted the moment that number moved. The SWR version's 60s
 * `refetchInterval` is deliberately gone — it made every open tab re-run the
 * three-table assembly twenty times an hour for a feed whose rows change on
 * human timescales, and it was the only section on the page that polled.
 * Returning to the tab is what refreshes it now.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function usePodcastActivity({
  podcastId,
  limit = PODCAST_ACTIVITY_LIMIT,
  enabled = true,
  speakerProfileId,
  speakerXHandle,
  initialData,
}: UsePodcastActivityOptions) {
  const activityUrl = useMemo(() => {
    if (!podcastId) return null;
    return buildPodcastActivityUrl({ podcastId, limit, speakerProfileId, speakerXHandle });
  }, [podcastId, limit, speakerProfileId, speakerXHandle]);

  const query = useQuery<PodcastActivity[]>({
    queryKey: podcastPageKeys.activityFeed(podcastId ?? "", {
      limit,
      speakerProfileId,
      speakerXHandle,
    }),
    queryFn: () => fetchActivity(activityUrl as string),
    enabled: enabled && !!activityUrl,
    refetchOnWindowFocus: true,
    ...(initialData ? { initialData } : {}),
  });

  return {
    activities: query.data || initialData || [],
    isLoading: query.isLoading,
    error: query.error,
    mutate: query.refetch,
  };
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export default usePodcastActivity;
