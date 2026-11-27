// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useMemo } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { podcastPageKeys } from "@/lib/queryKeys";
import type { PodcastNomination } from "@/interfaces/podcast";

// ─── Types ───────────────────────────────────────────────────────────────────

interface NominationsPage {
  // Named `data` (not `nominations`) to match the generic `pageOf()` shape the
  // SSR seed in getServerSideProps() writes for page 1 — see GOTCHA 1.
  data: PodcastNomination[];
  pledgeSummary: { total_amount_cents: number; nomination_count: number } | null;
  pagination: {
    page: number;
    limit: number;
    total_count: number;
    total_pages: number;
  };
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface UsePodcastNominationsInfiniteOptions {
  podcastId: string;
  limit?: number;
  includeNominee?: boolean;
  includeVotes?: boolean;
  limitVotes?: number;
  sortBy?: "votes" | "created_at";
  enabled?: boolean;
}

// ─── Fetcher ─────────────────────────────────────────────────────────────────

/**
 * Transforms one raw row from GET /api/v2/podcasts/[id]/nominations into the
 * PodcastNomination shape `mapNominationsToV3Nominees` expects — mirrors the
 * transform in `usePodcastNominations` (votes_count fallback, signatures→votes,
 * signer→voter) so both hooks feed the leaderboard identically.
 */
function normalizeNomination(nom: any): PodcastNomination {
  return {
    ...nom,
    votes_count: nom.votes_count ?? nom.signatures_count ?? 0,
    votes_count_period: nom.votes_count_period ?? nom.signatures_count_period,
    status: nom.nomination_status || "accepted",
    status_url: nom.status_url || undefined,
    status_note: nom.status_note || undefined,
    votes: (nom.signatures || nom.votes || []).map((sig: any) => ({
      ...sig,
      voter_id: sig.signer_id,
      voter: sig.signer || (sig.first_name || sig.last_name ? {
        first_name: sig.first_name,
        last_name: sig.last_name,
        image_url: null,
      } : null),
    })),
  };
}

async function fetchNominationsPage(url: string): Promise<NominationsPage> {
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 404) {
      return {
        data: [],
        pledgeSummary: null,
        pagination: { page: 1, limit: 12, total_count: 0, total_pages: 0 },
      };
    }
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to fetch nominations (${res.status})`);
  }

  const json = await res.json();
  const raw = json.data?.nominations ?? [];
  const rawPagination = json.data?.pagination ?? { page: 1, limit: 12, total: 0, totalPages: 0 };

  return {
    data: raw.map(normalizeNomination),
    pledgeSummary: json.data?.pledge_summary ?? null,
    // Normalized to page/limit/total_count/total_pages — the same field names
    // used by the SSR bundle's pageOf() seed, so the first cached page (from
    // getServerSideProps) and every subsequently fetched page agree on shape.
    pagination: {
      page: rawPagination.page,
      limit: rawPagination.limit,
      total_count: rawPagination.total,
      total_pages: rawPagination.totalPages,
    },
  };
}

// ─── Hook ────────────────────────────────────────────────────────────────────

/**
 * Infinite-query counterpart to `usePodcastNominations`, used only by the
 * podcast detail page's SSR-hydrated leaderboard (podcastPageKeys.nominations).
 * The other 11 usePodcastNominations callers are untouched — migrating them is
 * out of scope (CLAUDE.md §1, Safety: stay in scope).
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function usePodcastNominationsInfinite(options: UsePodcastNominationsInfiniteOptions) {
  const {
    podcastId,
    limit = 12,
    includeNominee = true,
    includeVotes = true,
    limitVotes = 4,
    sortBy = "votes",
    enabled = true,
  } = options;

  const baseParams = useMemo(() => {
    const p = new URLSearchParams();
    p.append("include_nominee", String(includeNominee));
    p.append("include_signatures", String(includeVotes));
    p.append("limit_signatures", String(limitVotes));
    p.append("sort_by", sortBy);
    p.append("limit", String(limit));
    return p.toString();
  }, [includeNominee, includeVotes, limitVotes, sortBy, limit]);

  const query = useInfiniteQuery<NominationsPage>({
    queryKey: podcastPageKeys.nominations(podcastId),
    queryFn: ({ pageParam }) =>
      fetchNominationsPage(`/api/v2/podcasts/${podcastId}/nominations?${baseParams}&page=${pageParam}`),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.pagination.page < lastPage.pagination.total_pages
        ? lastPage.pagination.page + 1
        : undefined,
    enabled: enabled && !!podcastId,
    refetchOnWindowFocus: true,
  });

  const nominations = useMemo(
    () => query.data?.pages.flatMap((p) => p.data) ?? [],
    [query.data],
  );

  const pledgeSummary = query.data?.pages?.at(-1)?.pledgeSummary ?? null;

  return {
    nominations,
    pledgeSummary,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: query.hasNextPage ?? false,
    fetchNextPage: query.fetchNextPage,
    refetch: query.refetch,
  };
}
