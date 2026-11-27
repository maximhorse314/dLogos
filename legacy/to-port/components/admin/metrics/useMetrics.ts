import useSWR from "swr";
import {
  fetchAuthedJson,
  useOptionalAccessToken,
  type AuthedKey,
} from "@/components/pledges/authedFetch";
import type { AdminPledgeMetricsPayload } from "@/legacy/to-port/api/v2/admin/metrics/pledges";

// ============================================================================
// Types
// ============================================================================

export interface FunnelStep {
  key: string;
  label: string;
  count: number;
  conversionRate: number | null;
  conversionOf: string | null;
}

export interface Acquisition {
  sources: { source: string; people: number }[];
  referrers: { domain: string; people: number }[];
  dailyTraffic: { date: string; pageviews: number; visitors: number }[];
  topPodcasts: { podcastId: string; votes: number }[];
}

export interface PostHogMetrics {
  activeShapers: number;
  totalVotes: number;
  uniqueVoters: number;
  signups: number;
  funnel: { steps: FunnelStep[] };
  acquisition: Acquisition;
}

export interface NominationItem {
  podcastId: string;
  podcastName: string;
  podcastSlug: string;
  nomineeProfileId: string;
  nomineeSlug: string;
  xHandle: string;
  nomineeName: string;
  nomineeImageUrl: string;
  votesTotal: number;
  votesWindow: number;
  votesPrevWindow: number;
  pctChange: number;
  firstVoteAt: string;
  sharedCount: number;
  sparkline: { date: string; value: number }[];
  nominationUrl: string;
}

// ============================================================================
// SWR configuration (per CLAUDE.md — critical to prevent stale/disappearing data)
// ============================================================================

const SWR_OPTS = {
  revalidateOnFocus: true,
  revalidateOnReconnect: true,
  revalidateIfStale: true,
  keepPreviousData: true,
} as const;

// ============================================================================
// Fetcher — unwraps the {success, error, data} API envelope
// ============================================================================

const fetcher = async (url: string): Promise<any> => {
  const response = await fetch(url);
  const json = await response.json();
  if (!json.success) {
    throw new Error(json.message || json.error || "Failed to fetch");
  }
  return json.data;
};

// ============================================================================
// Hooks
// ============================================================================

/**
 * Fetches PostHog-backed metrics: active shapers, total votes, unique voters,
 * signups, conversion funnel, and acquisition breakdown.
 *
 * @param duration - look-back window in days
 */
export function usePostHogMetrics(duration: number) {
  const key = `/api/v2/metrics?metrics=activeShapers,totalVotes,uniqueVoters,signups,funnel,acquisition&duration=${duration}`;
  const { data, error, isLoading } = useSWR<PostHogMetrics>(key, fetcher, {
    ...SWR_OPTS,
  });
  return { metrics: data, error, isLoading };
}

/**
 * Fetches both all-time pledge cards from one admin-gated aggregate read.
 * These are database facts, not PostHog events, and intentionally ignore the
 * PostHog duration selector above them.
 */
export function useAdminPledgeMetrics() {
  const accessToken = useOptionalAccessToken();
  const key: AuthedKey | null = accessToken
    ? ["/api/v2/admin/metrics/pledges", accessToken]
    : null;
  const { data, error, isLoading } = useSWR<AdminPledgeMetricsPayload>(
    key,
    fetchAuthedJson,
    SWR_OPTS
  );

  return {
    metrics: data,
    error,
    // Avoid flashing authoritative-looking zeroes while the admin token resolves.
    isLoading: !accessToken || isLoading,
  };
}

/**
 * Fetches the "Nominations Taking Off" momentum panel.
 *
 * @param mode  - "velocity" | "risers" | "leaders"
 * @param days  - look-back window in days
 */
export function useNominationsMomentum(
  mode: "velocity" | "risers" | "leaders",
  days: number
) {
  const key = `/api/v2/metrics/nominations?mode=${mode}&days=${days}&limit=10`;
  const { data, error, isLoading } = useSWR<{
    mode: string;
    days: number;
    items: NominationItem[];
  }>(key, fetcher, { ...SWR_OPTS });
  return { items: data?.items ?? [], error, isLoading };
}
