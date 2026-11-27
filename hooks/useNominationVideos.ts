// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { getFEAccessToken } from "@/utils/auth";
import type { NominationVideo, VideoStatus } from "@/services/media/types";

/** The video types live in `services/media` (one definition); re-exported for the legacy callers. */
export type { MediaType, NominationVideo, VideoModerationStatus, VideoStatus } from "@/services/media/types";

interface VideosResponse {
  success: boolean;
  data: {
    videos: NominationVideo[];
    total: number;
  };
}

const fetcher = async (url: string): Promise<VideosResponse> => {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("Failed to fetch videos");
  }
  return res.json();
};

/**
 * `ssrFallback` seeds SWR so this section renders from the SSR HTML instead of
 * appearing after a post-hydration round trip. It comes off the nomination
 * page's `get_nomination_page_sections` bundle, which already fetched this list
 * server-side — same wiring `useNominationSponsors` uses.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useNominationVideos(
  podcastId: string | undefined,
  xHandle: string | undefined,
  ssrFallback?: NominationVideo[]
) {
  // limit=6 matches the featured-videos carousel's own display cap (it has
  // none of its own — it renders every video it's given) and the SSR seed's
  // FEATURED_VIDEOS_LIMIT, so a client revalidation doesn't silently widen
  // the fetch back up to the route's default of 12.
  const apiUrl =
    podcastId && xHandle
      ? `/api/v2/podcasts/${podcastId}/nominations/${xHandle.replace(/^@/, "")}/videos?limit=6`
      : null;

  const { data, error, isLoading, mutate } = useSWR<VideosResponse>(apiUrl, fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 30000,
    fallbackData: ssrFallback
      ? { success: true, data: { videos: ssrFallback, total: ssrFallback.length } }
      : undefined,
  });

  const getUploadUrl = async (signatureId: string): Promise<{
    upload_url: string;
    video_id: string;
  }> => {
    if (!podcastId || !xHandle) {
      throw new Error("Missing podcast ID or handle");
    }

    const res = await fetch(
      `/api/v2/podcasts/${podcastId}/nominations/${xHandle.replace(/^@/, "")}/videos/upload`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signature_id: signatureId }),
      }
    );

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.message || errorData.error || "Failed to get upload URL");
    }

    const result = await res.json();
    return result.data;
  };

  const checkVideoStatus = async (videoId: string): Promise<{
    status: VideoStatus;
    mux_playback_id: string | null;
  }> => {
    if (!podcastId || !xHandle) {
      throw new Error("Missing podcast ID or handle");
    }

    const res = await fetch(
      `/api/v2/podcasts/${podcastId}/nominations/${xHandle.replace(/^@/, "")}/videos/${videoId}/status`
    );

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.message || errorData.error || "Failed to check video status");
    }

    const result = await res.json();
    return result.data;
  };

  const moderateVideo = async (
    videoId: string,
    action: "approve" | "reject",
    rejectionReason?: string
  ): Promise<void> => {
    if (!podcastId || !xHandle) {
      throw new Error("Missing podcast ID or handle");
    }

    const accessToken = await getFEAccessToken();
    const res = await fetch(
      `/api/v2/podcasts/${podcastId}/nominations/${xHandle.replace(/^@/, "")}/videos/${videoId}/moderate`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ action, rejection_reason: rejectionReason }),
      }
    );

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.message || errorData.error || `Failed to ${action} video`);
    }

    mutate();
  };

  const toggleFeature = async (videoId: string): Promise<void> => {
    if (!podcastId || !xHandle) {
      throw new Error("Missing podcast ID or handle");
    }

    const accessToken = await getFEAccessToken();
    const featureUrl = `/api/v2/podcasts/${podcastId}/nominations/${xHandle.replace(/^@/, "")}/videos/${videoId}/feature`;

    // The endpoint is a pure toggle, so flipping the current is_featured value
    // in the cached list always matches the server result. Always returns a
    // VideosResponse (SWR's optimisticData can't be undefined); the empty
    // fallback only applies before any list has loaded, which never coincides
    // with an admin toggling a visible tile.
    const flip = (current?: VideosResponse): VideosResponse =>
      current
        ? {
            ...current,
            data: {
              ...current.data,
              videos: current.data.videos.map((v) =>
                v.id === videoId ? { ...v, is_featured: !v.is_featured } : v,
              ),
            },
          }
        : { success: true, data: { videos: [], total: 0 } };

    // Optimistically flip the tile in/out of the strip immediately, then POST.
    // We skip revalidation on purpose: the GET /videos list is CDN-cached via
    // withPublicReadApi, so refetching would pull a stale list and revert us.
    // rollbackOnError restores the previous state if the request fails.
    await mutate(
      async (current) => {
        const res = await fetch(featureUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
        });
        if (!res.ok) {
          const errorData = await res.json().catch(() => null);
          throw new Error(errorData?.message || errorData?.error || "Failed to toggle feature");
        }
        return flip(current);
      },
      {
        optimisticData: flip,
        rollbackOnError: true,
        revalidate: false,
        populateCache: true,
      },
    );
  };

  // The GET /videos endpoint already filters server-side to
  // moderation_status='approved' AND status='ready' and strips those fields
  // from the response — so any defensive FE filter on them would always
  // exclude every row. Trust the API contract and pass through.
  const approvedVideos = data?.data?.videos || [];

  return {
    videos: data?.data?.videos || [],
    approvedVideos,
    total: data?.data?.total || 0,
    isLoading,
    error,
    mutate,
    getUploadUrl,
    checkVideoStatus,
    moderateVideo,
    toggleFeature,
  };
}
