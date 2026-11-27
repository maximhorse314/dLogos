import useSWR from "swr";

export interface BoostSummary {
  boost_count: number;
  total_amount_cents: number;
  my_amount_cents?: number;
  my_boost_count?: number;
  my_last_paid_at?: string | null;
}

interface BoostSummaryResponse {
  success: boolean;
  data: BoostSummary | null;
  error: string | null;
}

export interface BoostHistoryItem {
  id: string;
  amount_cents: number;
  paid_at: string | null;
  display_name: string;
  avatar_url: string | null;
  /** Surfaced so the client can tag the current user's row with "You". */
  profile_id: string | null;
}

interface BoostHistoryResponse {
  success: boolean;
  data: { boosts: BoostHistoryItem[] } | null;
  error: string | null;
}

const fetcher = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}`);
  return res.json() as Promise<T>;
};

/** Nominee identity for boost reads. Profile id is canonical (works for
 *  X-less nominees); xHandle is the legacy fallback for callers that only
 *  know the handle. */
export interface BoostNomineeRef {
  nomineeProfileId?: string | null;
  xHandle?: string | null;
}

function nomineeQueryString(nominee: BoostNomineeRef | undefined): string | null {
  if (nominee?.nomineeProfileId)
    return `nominee_profile_id=${encodeURIComponent(nominee.nomineeProfileId)}`;
  if (nominee?.xHandle) return `x_handle=${encodeURIComponent(nominee.xHandle)}`;
  return null;
}

export function useNominationBoostSummary(
  podcastId: string | undefined,
  nominee: BoostNomineeRef | undefined,
  /** SSR seed (e.g. the nomination page's get_nomination_page_boosting read) —
   *  same fallbackData pattern as useSignerStats below, so a caller with an
   *  SSR seed paints instantly while this still revalidates live in the
   *  background. Callers without one (StepRally, NominateFlow) just omit it. */
  initialData?: BoostSummary | null,
) {
  const nomineeQuery = nomineeQueryString(nominee);
  const key =
    podcastId && nomineeQuery
      ? `/api/v2/podcasts/${podcastId}/boost-summary?${nomineeQuery}`
      : null;

  const { data, error, isLoading, mutate } = useSWR<BoostSummaryResponse>(key, fetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
    dedupingInterval: 30000,
    fallbackData: initialData ? { success: true, data: initialData, error: null } : undefined,
  });

  return {
    summary: data?.data ?? initialData ?? null,
    isLoading,
    error,
    mutate,
  };
}

export function useNominationBoostHistory(
  podcastId: string | undefined,
  nominee: BoostNomineeRef | undefined,
  limit = 5,
  /** Same SSR-seed pattern as useNominationBoostSummary's initialData. */
  initialData?: BoostHistoryItem[] | null,
) {
  const nomineeQuery = nomineeQueryString(nominee);
  const key =
    podcastId && nomineeQuery
      ? `/api/v2/podcasts/${podcastId}/boost-history?${nomineeQuery}&limit=${limit}`
      : null;

  const { data, error, isLoading, mutate } = useSWR<BoostHistoryResponse>(key, fetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
    dedupingInterval: 30000,
    fallbackData: initialData
      ? { success: true, data: { boosts: initialData }, error: null }
      : undefined,
  });

  return {
    boosts: data?.data?.boosts ?? initialData ?? [],
    isLoading,
    error,
    mutate,
  };
}
