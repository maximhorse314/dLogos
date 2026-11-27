// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { useAuthState } from "@/hooks/useAuthState";
import { useMemo } from "react";
import { NominationSignature } from "@/hooks/useNominationSignatures";

// SWR fetcher
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    if (response.status === 404) {
      return { success: true, data: { signatures: [], pagination: { total: 0 } } };
    }
    throw new Error("Failed to fetch");
  }
  return response.json();
};

interface UseQuickVoteOptions {
  podcastId?: string;
  xHandle?: string;
  enabled?: boolean;
}

/**
 * Read-only hook for a nomination's vote (signature) status.
 *
 * Casting a vote is a separate concern (d12) and goes through
 * useEngageQuickVote / useNominateFlow, which route through the real
 * postNominationSignature chokepoint via the modal. This hook only answers
 * "has the current user already signed", so a returning voter sees "Voted"
 * immediately.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const useQuickVote = (options: UseQuickVoteOptions = {}) => {
  const { podcastId, xHandle, enabled = true } = options;

  const { userInfo } = useAuthState();

  // Normalize x_handle
  const normalizedHandle = xHandle?.toLowerCase().replace(/^@/, "");

  // Build SWR key for fetching user's signature status
  const swrKey = useMemo(() => {
    if (!enabled || !podcastId || !normalizedHandle || !userInfo?.email) {
      return null;
    }
    return `/api/v2/podcasts/${podcastId}/nominations/${normalizedHandle}/signatures?limit=1&email=${encodeURIComponent(userInfo.email)}`;
  }, [enabled, podcastId, normalizedHandle, userInfo?.email]);

  // Fetch to check if user has already signed
  const { data, error, isLoading, mutate } = useSWR(swrKey, fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 30000,
  });

  // Check if user has voted (has a signature)
  const hasVoted = useMemo(() => {
    if (!data?.data?.signatures) return false;
    return data.data.signatures.length > 0;
  }, [data]);

  // Get user's signature if exists
  const userSignature: NominationSignature | null = useMemo(() => {
    if (!data?.data?.signatures?.length) return null;
    return data.data.signatures[0];
  }, [data]);

  return {
    hasVoted,
    isLoading,
    error,
    userSignature,
    mutate,
  };
};
