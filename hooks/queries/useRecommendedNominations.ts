// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { nominationRecommendationKeys } from "@/lib/queryKeys";
import { useHottestNominees, type HottestNomination } from "@/hooks/useHottestNominees";
import type { SearchNominationResult } from "@/services/search";

function normalizeHandle(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/^@/, "");
}

function deckKey(nomination: HottestNomination): string {
  return `${nomination.top_podcast_id}:${normalizeHandle(nomination.x_handle)}`;
}

// Personalized recommendations come back as SearchNominationResult; adapt them to
// the HottestNomination shape the shared deck renders, so both the trending and
// personalized sources feed one component.
function toDeckNomination(nomination: SearchNominationResult): HottestNomination {
  return {
    nominee_profile_id: "",
    x_handle: nomination.x_handle,
    signatures_count: nomination.signatures_count,
    signatures_count_period: 0,
    votes_count: nomination.signatures_count,
    votes_count_period: 0,
    podcast_count: 1,
    first_signed_at: nomination.first_signed_at,
    latest_signed_at: nomination.latest_signed_at,
    top_podcast_id: nomination.podcast_id,
    nominee: {
      id: "",
      slug: nomination.speaker_slug,
      x_handle: nomination.x_handle,
      first_name: nomination.speaker_first_name,
      last_name: nomination.speaker_last_name,
      image_url: nomination.speaker_image_url,
      bio: null,
    },
    podcast: {
      id: nomination.podcast_id,
      name: nomination.podcast_name,
      slug: nomination.podcast_slug,
      image_url: nomination.podcast_image_url,
    },
  };
}

async function fetchRecommended(
  podcastIds: string[],
  xHandles: string[],
  limit: number,
): Promise<SearchNominationResult[]> {
  const params = new URLSearchParams();
  if (podcastIds.length) params.set("podcast_ids", podcastIds.join(","));
  if (xHandles.length) params.set("x_handles", xHandles.join(","));
  params.set("limit", String(limit));

  const res = await fetch(`/api/v2/nominations/recommended?${params.toString()}`);
  const json = await res.json();
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || "Failed to load recommended nominations");
  }
  return (json.data?.nominations ?? []) as SearchNominationResult[];
}

interface UseRecommendedNominationsArgs {
  /** Podcast ids the user picked (onboarding selection). */
  podcastIds: string[];
  /** Speaker handles the user picked (onboarding selection). */
  xHandles: string[];
  /** Target deck size. */
  limit?: number;
  enabled?: boolean;
}

/**
 * Onboarding "aha" deck data. Fetches nominations personalized to the user's
 * picks, then tops the deck up with trending nominations (existing
 * {@link useHottestNominees}) so it is never empty — the trending fetch only
 * fires when the personalized set falls short.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useRecommendedNominations({
  podcastIds,
  xHandles,
  limit = 8,
  enabled = true,
}: UseRecommendedNominationsArgs) {
  const hasPicks = podcastIds.length > 0 || xHandles.length > 0;

  const personalized = useQuery({
    queryKey: nominationRecommendationKeys.list(podcastIds, xHandles, limit),
    queryFn: () => fetchRecommended(podcastIds, xHandles, limit),
    enabled: enabled && hasPicks,
    staleTime: 60_000,
  });

  const personalizedList = personalized.data ?? [];
  const personalizedResolved = !hasPicks || personalized.isSuccess || personalized.isError;
  const needFallback = enabled && personalizedResolved && personalizedList.length < limit;

  const { nominations: trending, isLoading: trendingLoading } = useHottestNominees({
    limit: 25,
    days: 30,
    sortBy: "trending",
    enabled: needFallback,
  });

  const nominations = useMemo(() => {
    const merged: HottestNomination[] = personalizedList.map(toDeckNomination);
    const seen = new Set(merged.map(deckKey));
    for (const nomination of trending) {
      if (merged.length >= limit) break;
      const key = deckKey(nomination);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(nomination);
    }
    return merged;
  }, [personalizedList, trending, limit]);

  const isLoading =
    (enabled && hasPicks && personalized.isLoading) || (needFallback && trendingLoading);

  return { nominations, isLoading };
}
