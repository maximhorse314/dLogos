// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { useMemo } from "react";

const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch hottest signers");
  }
  return response.json();
};

interface SignerProfile {
  id: string;
  x_handle: string | null;
  first_name: string | null;
  last_name: string | null;
  image_url: string | null;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface HottestSigner {
  signer_id: string | null;
  email: string;
  display_name: string;
  first_name: string | null;
  last_name: string | null;
  is_public: boolean;
  signatures_count: number;
  signatures_count_period: number;
  first_signed_at: string;
  latest_signed_at: string;
  signer?: SignerProfile;
}

interface UseHottestSignersOptions {
  limit?: number;
  days?: number;
  includeSigner?: boolean;
  enabled?: boolean;
  sortBy?: "trending" | "top" | "new";
}

/**
 * Hook to fetch hottest signers (fans/Dialogue Stewards) across all podcasts
 * @param options Configuration options
 * @param options.limit Number of signers to fetch (default: 10)
 * @param options.days Time period in days (default: 7)
 * @param options.includeSigner Include signer profile data (default: true)
 * @param options.enabled Enable/disable the query (default: true)
 * @param options.sortBy Sort mode: "trending" (default), "top", or "new"
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useHottestSigners(options: UseHottestSignersOptions = {}) {
  const {
    limit = 10,
    days = 7,
    includeSigner = true,
    enabled = true,
    sortBy = "trending",
  } = options;

  const key = useMemo(() => {
    if (!enabled) return null;

    const params = new URLSearchParams();
    params.append("limit", limit.toString());
    params.append("days", days.toString());
    params.append("include_signer", includeSigner.toString());
    params.append("sort_by", sortBy);

    return `/api/v2/signatures/hottest?${params.toString()}`;
  }, [limit, days, includeSigner, enabled, sortBy]);

  const { data, error, isLoading, mutate } = useSWR(
    key,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      dedupingInterval: 60000,
      errorRetryCount: 2,
    }
  );

  const signers: HottestSigner[] = useMemo(() => {
    return data?.data?.signers ?? [];
  }, [data]);

  return {
    signers,
    isLoading,
    error,
    mutate,
  };
}
