// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useCallback } from "react";
import useSWR from "swr";
import type { PodcastCampaign } from "@/interfaces/campaign";
import { getAnonymousId } from "@/utils/anonymousId";

const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch");
  }
  const data = await response.json();
  if (!data.success) {
    throw new Error(data.message || data.error || "API error");
  }
  return data.data;
};

interface UsePodcastCampaignsOptions {
  signatureId?: string;
}

/**
 * Hook for fetching campaigns where a podcast has been nominated
 * Used on podcast pages to show "What [Podcast] listeners want to hear"
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function usePodcastCampaigns(
  podcastId: string | undefined,
  options: UsePodcastCampaignsOptions = {}
) {
  const { signatureId } = options;

  // Build URL with query params for checking has_voted
  const buildUrl = () => {
    if (!podcastId) return null;

    const params = new URLSearchParams();
    if (signatureId) {
      params.set("signature_id", signatureId);
    } else if (typeof window !== "undefined") {
      params.set("anonymous_id", getAnonymousId());
    }

    const queryString = params.toString();
    return `/api/v2/podcasts/${podcastId}/campaigns${queryString ? `?${queryString}` : ""}`;
  };

  const { data, error, isLoading, mutate } = useSWR<{ campaigns: PodcastCampaign[] }>(
    buildUrl(),
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
      keepPreviousData: true,
    }
  );

  // Vote for a podcast in a campaign
  const votePodcast = useCallback(async (
    campaignSlug: string,
    nominationId: string,
    currentlyVoted: boolean
  ): Promise<{ success: boolean; voted: boolean; voteCount: number }> => {
    const method = currentlyVoted ? "DELETE" : "POST";
    const body: Record<string, string> = {};

    if (signatureId) {
      body.signature_id = signatureId;
    } else if (typeof window !== "undefined") {
      body.anonymous_id = getAnonymousId();
    }

    try {
      const response = await fetch(
        `/api/v2/campaigns/${campaignSlug}/podcasts/${nominationId}/vote`,
        {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || result.error || "Vote failed");
      }

      // Optimistically update the cache
      mutate(
        (currentData) => {
          if (!currentData) return currentData;
          return {
            campaigns: currentData.campaigns.map((campaign) => {
              if (campaign.id === nominationId) {
                return {
                  ...campaign,
                  has_voted: result.data.voted,
                  vote_count: result.data.vote_count,
                };
              }
              return campaign;
            }),
          };
        },
        { revalidate: false }
      );

      return {
        success: true,
        voted: result.data.voted,
        voteCount: result.data.vote_count,
      };
    } catch (err) {
      console.error("Vote error:", err);
      // Revalidate on error to get fresh data
      mutate();
      return {
        success: false,
        voted: currentlyVoted,
        voteCount: 0,
      };
    }
  }, [signatureId, mutate]);

  return {
    campaigns: data?.campaigns || [],
    isLoading,
    isError: !!error,
    error,
    mutate,
    votePodcast,
  };
}
