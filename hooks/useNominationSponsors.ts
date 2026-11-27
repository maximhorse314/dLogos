// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useQuery } from "@tanstack/react-query";
import { guestPageKeys } from "@/lib/queryKeys";
import type { NominationSponsor } from "@/services/nominations";

interface UseSponsorsResult {
  sponsors: NominationSponsor[];
  isLoading: boolean;
  error: Error | null;
}

async function fetchSponsors(
  podcastId: string,
  nomineeKey: string,
): Promise<NominationSponsor[]> {
  const res = await fetch(
    `/api/v2/podcasts/${podcastId}/guests/${encodeURIComponent(nomineeKey)}/sponsor`,
  );
  // A failed sponsor load must never break the page it decorates — the strip
  // renders empty and the next revalidation tries again.
  if (!res.ok) return [];
  const json = await res.json();
  return Array.isArray(json?.data) ? json.data : [];
}

/**
 * The sponsors attached to a nomination, tier-ordered (gold → silver → bronze).
 *
 * KEYED ON THE NOMINEE'S SLUG, on the same `guestPageKeys.nominationSponsors`
 * entry `getServerSideProps` seeds from the core bundle. That is the whole
 * point of the key matching: the hydrated cache IS this query's first result,
 * so the "Presented by" strip is in the server HTML and never pops in after
 * hydration — that pop was a measurable layout shift above the fold.
 *
 * Because the seed arrives through hydration rather than as a prop, there is no
 * `fallbackData` parameter any more and no disabled bridge query on the page
 * reading the entry just to hand it back. Freshness comes from the app-wide
 * default in lib/queryConfig.ts; this hook declares none of its own.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useNominationSponsors(
  podcastId: string | undefined,
  nomineeKey: string | undefined,
): UseSponsorsResult {
  const query = useQuery<NominationSponsor[]>({
    queryKey: guestPageKeys.nominationSponsors(podcastId ?? "", nomineeKey ?? ""),
    queryFn: () => fetchSponsors(podcastId as string, nomineeKey as string),
    enabled: !!podcastId && !!nomineeKey,
  });

  return {
    sponsors: query.data ?? [],
    isLoading: query.isLoading,
    error: (query.error as Error | null) ?? null,
  };
}
