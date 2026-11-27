// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useMemo } from "react";
import useSWR from "swr";
import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { getFEAccessToken } from "@/utils/auth";
import { guestPageKeys } from "@/lib/queryKeys";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface NominationSignature {
  id: string;
  podcast_id: string;
  x_handle: string;
  signer_id: string | null;
  first_name: string;
  last_name: string;
  email: string;
  display_name: string | null;
  is_public: boolean;
  comment: string | null;
  invite_code: string;
  referrer_code: string | null;
  is_featured: boolean;
  shared: boolean;
  share_platform: string | null;
  signature_number?: number;
  created_at: string;
  // Vote origin — "x" for votes imported from X posts, "app" for in-app votes.
  // The /signatures API always returns these (source defaults to "app",
  // content_url holds the original tweet URL when present).
  source?: "app" | "x";
  content_url?: string | null;
  signer?: {
    id: string;
    avatar_url?: string | null;
    x_handle?: string | null;
  } | null;
  /** Whether this signer also paid to boost this nomination. Computed per-row
   *  server-side (get_nomination_boosted_profile_ids) against exactly this
   *  page's signer ids -- never derived by intersecting a separate list. */
  boosted?: boolean;
  boost_amount_cents?: number | null;
  /** Whether this signer also has a named (pledge_on_leaderboard) pledge on
   *  this nomination. Same per-row shape as `boosted`, via
   *  get_nomination_pledged_profile_ids -- never derived from the separately
   *  fetched, amount-ranked pledge board. */
  pledged?: boolean;
  pledge_amount_cents?: number | null;
}

interface SignaturesPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

interface SignaturesPageData {
  signatures: NominationSignature[];
  pagination: SignaturesPagination;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export type SignatureFilter = "all" | "featured" | "comments";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface SignerStats {
  signature_number: number;
  total_signatures: number;
  signatures_since: number;
  views_from_shares: number;
  next_milestone: number;
  signatures_to_milestone: number;
}

interface UseNominationSignaturesInfiniteOptions {
  limit?: number;
  enabled?: boolean;
}

function signaturesUrl(
  podcastId: string,
  xHandle: string,
  filter: SignatureFilter,
  page: number,
  limit: number,
): string {
  const params = new URLSearchParams();
  params.set("limit", String(limit));
  params.set("page", String(page));
  if (filter === "featured") params.set("featured_only", "true");
  if (filter === "comments") params.set("with_comment", "true");
  return `/api/v2/podcasts/${podcastId}/nominations/${xHandle.replace(/^@/, "")}/signatures?${params.toString()}`;
}

async function fetchSignaturesPage(url: string): Promise<SignaturesPageData> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("Failed to fetch signatures");
  }
  const json = await res.json();
  return json.data as SignaturesPageData;
}

/**
 * The Supporters section's three lists — All, Featured, Comments — each its
 * own `useInfiniteQuery` at `guestPageKeys.nominationSignatures(podcastId,
 * xHandle, filter)`. getServerSideProps seeds "all" and "featured" onto these
 * exact keys (see the nomination page's Tanstack seed block), so both paint
 * from the SSR HTML with no client round trip — the Featured tab used to have
 * NOTHING to render until a client-only companion fetch resolved (BLD-1904's
 * fix never got an SSR seed). "comments" is fetched client-side only, same as
 * the per-type topics lists on this page.
 *
 * `toggleFeature` flips `is_featured` across all three of THIS podcast+xHandle's
 * cache entries regardless of which filter instance calls it — a signature can
 * move in or out of the Featured list, and its flag has to agree everywhere it
 * appears.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useNominationSignaturesInfinite(
  podcastId: string | undefined,
  xHandle: string | undefined,
  filter: SignatureFilter,
  options: UseNominationSignaturesInfiniteOptions = {},
) {
  const { limit = 6, enabled = true } = options;
  const queryClient = useQueryClient();

  const queryKey = guestPageKeys.nominationSignatures(podcastId ?? "", xHandle ?? "", filter);

  const query = useInfiniteQuery<SignaturesPageData>({
    queryKey,
    queryFn: ({ pageParam }) =>
      fetchSignaturesPage(signaturesUrl(podcastId!, xHandle!, filter, pageParam as number, limit)),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.pagination.hasMore ? lastPage.pagination.page + 1 : undefined,
    enabled: enabled && !!podcastId && !!xHandle,
  });

  const signatures = useMemo(
    () => query.data?.pages.flatMap((p) => p.signatures) ?? [],
    [query.data],
  );
  const lastPage = query.data?.pages.at(-1);
  const total = lastPage?.pagination.total ?? 0;
  const hasMore = lastPage?.pagination.hasMore ?? false;

  const loadMore = () => {
    if (query.hasNextPage && !query.isFetchingNextPage) query.fetchNextPage();
  };

  const siblingKeys = (["all", "featured", "comments"] as const).map((f) =>
    guestPageKeys.nominationSignatures(podcastId ?? "", xHandle ?? "", f),
  );

  const flipFeatured = (signatureId: string) => (data?: InfiniteData<SignaturesPageData>) => {
    if (!data) return data;
    return {
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        signatures: page.signatures.map((s) =>
          s.id === signatureId ? { ...s, is_featured: !s.is_featured } : s,
        ),
      })),
    };
  };

  const toggleFeature = async (signatureId: string): Promise<void> => {
    if (!podcastId || !xHandle) {
      throw new Error("Missing podcast ID or handle");
    }
    const flip = flipFeatured(signatureId);
    // Optimistic flip across every list this signature could appear in.
    siblingKeys.forEach((key) =>
      queryClient.setQueryData<InfiniteData<SignaturesPageData>>(key, flip),
    );

    try {
      const accessToken = await getFEAccessToken();
      if (!accessToken) {
        throw new Error("No access token available. Please sign in again.");
      }
      const res = await fetch(
        `/api/v2/podcasts/${podcastId}/nominations/${xHandle.replace(/^@/, "")}/signatures/${signatureId}/feature`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
        },
      );
      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.message || errorData.error || "Failed to toggle feature");
      }
      // Revalidate so membership in the Featured list (which the optimistic
      // flip above cannot add/remove a row from) reflects server truth.
      siblingKeys.forEach((key) => queryClient.invalidateQueries({ queryKey: key }));
    } catch (error) {
      // Roll back the optimistic flip and re-throw so the caller can toast.
      siblingKeys.forEach((key) =>
        queryClient.setQueryData<InfiniteData<SignaturesPageData>>(key, flip),
      );
      throw error;
    }
  };

  const mutate = () => {
    siblingKeys.forEach((key) => queryClient.invalidateQueries({ queryKey: key }));
  };

  return {
    signatures,
    total,
    hasMore,
    isLoading: query.isLoading,
    isLoadingMore: query.isFetchingNextPage,
    loadMore,
    toggleFeature,
    mutate,
  };
}

// Separate fetcher for stats endpoint
const statsFetcher = async (url: string): Promise<{ success: boolean; data: SignerStats }> => {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("Failed to fetch signer stats");
  }
  return res.json();
};

// Hook for fetching stats for a specific signer
/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useSignerStats(
  podcastId: string | undefined,
  xHandle: string | undefined,
  inviteCode: string | undefined,
  initialData?: SignerStats | null,
) {
  const apiUrl =
    podcastId && xHandle && inviteCode
      ? `/api/v2/podcasts/${podcastId}/nominations/${xHandle.replace(/^@/, "")}/signatures/stats?invite_code=${inviteCode}`
      : null;

  const { data, error, isLoading, mutate } = useSWR<{ success: boolean; data: SignerStats }>(
    apiUrl,
    statsFetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000, // 1 minute
      fallbackData: initialData ? { success: true, data: initialData } : undefined,
    }
  );

  return {
    stats: data?.data || initialData || null,
    isLoading,
    error,
    mutate,
  };
}
