// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { useMemo, useCallback, useState, useEffect } from "react";
import { useAuthState } from "@/hooks/useAuthState";

import { getFEAccessToken } from "@/utils/auth";

// SWR fetcher function with auth header
const fetcher = async ([url, accessToken]: [string, string | null]) => {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(accessToken && { "Authorization": `Bearer ${accessToken}` }),
    },
  });
  if (!response.ok) {
    throw new Error("Failed to fetch topic engagement");
  }
  return response.json();
};

interface NominationKey {
  podcastId: string;
  speakerXHandle: string;
}

interface UseTopicEngagementOptions {
  nominations: NominationKey[];
  enabled?: boolean;
}

interface UseTopicEngagementResult {
  engagements: Map<string, boolean>;
  isLoading: boolean;
  mutate: () => void;
  /** Optimistically set a single nomination's engagement to true without refetching all */
  setEngaged: (podcastId: string, speakerXHandle: string) => void;
}

/**
 * Hook to check topic engagement for multiple nominations in a batch.
 * Returns whether the current user has engaged with topics (created or upvoted) for each nomination.
 *
 * @param options.nominations - Array of { podcastId, speakerXHandle } to check
 * @param options.enabled - Whether to fetch data (default: true)
 * @returns Map of "podcastId:xHandle" -> boolean, plus loading state and mutate function
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useTopicEngagement(
  options: UseTopicEngagementOptions
): UseTopicEngagementResult {
  const { nominations, enabled = true } = options;
  const { userSignedIn } = useAuthState();

  // Get access token for authenticated requests
  const [accessToken, setAccessToken] = useState<string | null>(null);

  useEffect(() => {
    if (userSignedIn) {
      getFEAccessToken().then(setAccessToken).catch(() => setAccessToken(null));
    } else {
      setAccessToken(null);
    }
  }, [userSignedIn]);

  // Build the URL from nominations
  const engagementUrl = useMemo(() => {
    // Don't fetch if disabled or no nominations
    if (!enabled || nominations.length === 0 || !userSignedIn) {
      return null;
    }

    // Build query string: "podcastId:xHandle,podcastId:xHandle,..."
    const nominationParam = nominations
      .map((n) => `${n.podcastId}:${n.speakerXHandle}`)
      .join(",");

    return `/api/v2/topics/engagement?nominations=${encodeURIComponent(nominationParam)}`;
  }, [nominations, enabled, userSignedIn]);

  // Build SWR key as array [url, accessToken] - changes when auth state changes
  const swrKey = useMemo(() => {
    if (!engagementUrl || !accessToken) return null;
    return [engagementUrl, accessToken] as [string, string];
  }, [engagementUrl, accessToken]);

  const { data, error, isLoading, mutate } = useSWR(swrKey, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 5000, // 5 seconds - allow quick revalidation after user actions
    errorRetryCount: 2,
    errorRetryInterval: 2000,
  });

  // Convert response to Map for O(1) lookups
  const engagements = useMemo(() => {
    const map = new Map<string, boolean>();

    if (!data?.success || !data?.data?.engagements) {
      return map;
    }

    const engagementsObj = data.data.engagements as Record<string, boolean>;
    Object.entries(engagementsObj).forEach(([key, value]) => {
      map.set(key, value);
    });

    return map;
  }, [data]);

  // Wrapper around mutate that forces revalidation
  const revalidate = useCallback(async () => {
    await mutate();
  }, [mutate]);

  // Optimistically set a single nomination's engagement to true without refetching all
  const setEngaged = useCallback((podcastId: string, speakerXHandle: string) => {
    const key = `${podcastId}:${speakerXHandle}`;

    // Optimistically update the cache without revalidation
    mutate((currentData: any) => {
      if (!currentData?.data?.engagements) return currentData;

      return {
        ...currentData,
        data: {
          ...currentData.data,
          engagements: {
            ...currentData.data.engagements,
            [key]: true,
          },
        },
      };
    }, { revalidate: false }); // Don't refetch, just update cache
  }, [mutate]);

  return {
    engagements,
    isLoading: isLoading && !error,
    mutate: revalidate,
    setEngaged,
  };
}
