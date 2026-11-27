import { useQuery } from "@tanstack/react-query";
import { kpisKeys } from "@/lib/queryKeys";

// ============================================================================
// Fetcher — unwraps the {success, error, data} API envelope. Public (no-auth)
// endpoints, same as the sibling admin Metrics tab.
// ============================================================================

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const json = await res.json();
  if (!json.success) throw new Error(json.message || json.error || "Request failed");
  return json.data as T;
}

// ============================================================================
// Types
// ============================================================================

/** The duration selector's value — a day count, or "all" for no window. */
export type KpiDuration = number | "all";

export interface VoteShareSummary {
  totalVotes: number;
  totalShares: number;
  /** shares / votes for the selected window. null when there were no votes. */
  ratio: number | null;
  nominationsTotal: number;
}

/** Sort pills for the by-page table. "recent" is the default. */
export type KpiSortMode = "recent" | "velocity" | "best_ratio" | "most_shared";

export interface KpiNominationItem {
  podcastId: string;
  podcastName: string;
  podcastSlug: string;
  nomineeProfileId: string;
  nomineeSlug: string | null;
  xHandle: string | null;
  nomineeName: string | null;
  nomineeImageUrl: string | null;
  votesTotal: number;
  votesWindow: number;
  /** null in "all time" mode — there's no prior window to compare against. */
  votesPrevWindow: number | null;
  pctChange: number | null;
  firstVoteAt: string;
  lastVoteAt: string;
  sharesWindow: number;
  ratio: number | null;
  sparkline: { date: string; value: number }[];
  nominationUrl: string | null;
}

// ============================================================================
// Hooks
// ============================================================================

/** Hero: aggregate vote-to-share ratio + Total Nominations, for the selected window. */
export function useVoteShareSummary(duration: KpiDuration) {
  return useQuery({
    queryKey: kpisKeys.summary(duration),
    queryFn: () =>
      fetchJson<VoteShareSummary>(`/api/v2/metrics/vote-share-summary?duration=${duration}`),
    staleTime: 30_000,
  });
}

export interface KpiNominationsParams {
  mode: KpiSortMode;
  days: KpiDuration;
  podcastId: string | null;
  nomineeProfileId: string | null;
  /** Free-text filter over nominee/podcast name — replaces the old ES popover search. */
  search: string;
  page: number;
  limit?: number;
}

/** The by-page table: nominations with merged DB votes + PostHog shares. */
export function useKpiNominations({
  mode,
  days,
  podcastId,
  nomineeProfileId,
  search,
  page,
  limit = 10,
}: KpiNominationsParams) {
  const params = new URLSearchParams({ mode, days: String(days), limit: String(limit), page: String(page) });
  if (podcastId) params.set("podcast_id", podcastId);
  if (nomineeProfileId) params.set("nominee_profile_id", nomineeProfileId);
  if (search.trim()) params.set("q", search.trim());

  const { data, error, isLoading, isFetching } = useQuery({
    queryKey: kpisKeys.nominations(mode, days, podcastId, nomineeProfileId, search.trim(), page, limit),
    queryFn: () =>
      fetchJson<{ mode: string; days: number | null; page: number; hasMore: boolean; items: KpiNominationItem[] }>(
        `/api/v2/metrics/nominations?${params.toString()}`
      ),
    staleTime: 15_000,
  });

  return { items: data?.items ?? [], hasMore: data?.hasMore ?? false, error, isLoading, isFetching };
}
