// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useCallback } from "react";
import useSWR from "swr";
import type { SpeakerCampaign } from "@/interfaces/campaign";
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

interface UseSpeakerCampaignsOptions {
  signatureId?: string;
}

/**
 * Hook for fetching campaigns where a speaker has been nominated
 * Used on speaker profile pages to show "What fans want [Speaker] to talk about"
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useSpeakerCampaigns(
  xHandle: string | undefined,
  options: UseSpeakerCampaignsOptions = {}
) {
  const { signatureId } = options;

  // Normalize the handle - remove @ prefix for URL
  const normalizedHandle = xHandle?.replace(/^@/, "");

  // Build URL with query params for checking has_voted
  const buildUrl = () => {
    if (!normalizedHandle) return null;

    const params = new URLSearchParams();
    if (signatureId) {
      params.set("signature_id", signatureId);
    } else if (typeof window !== "undefined") {
      params.set("anonymous_id", getAnonymousId());
    }

    const queryString = params.toString();
    return `/api/v2/profiles/${encodeURIComponent(normalizedHandle)}/campaigns${queryString ? `?${queryString}` : ""}`;
  };

  const { data, error, isLoading, mutate } = useSWR<{ campaigns: SpeakerCampaign[] }>(
    buildUrl(),
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
      keepPreviousData: true,
    }
  );

  // Vote for a speaker in a campaign
  const voteSpeaker = useCallback(async (
    campaignSlug: string,
    speakerId: string,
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
        `/api/v2/campaigns/${campaignSlug}/speakers/${speakerId}/vote`,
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
              if (campaign.id === speakerId) {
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
    voteSpeaker,
  };
}
