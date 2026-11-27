// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useQuery } from "@tanstack/react-query";
import { nominationTeaserKeys } from "@/lib/queryKeys";
import type { TeaserNomination } from "@/services/discovery/teaserTypes";

async function fetchTeaserNominations(): Promise<TeaserNomination[]> {
  const res = await fetch("/api/v2/nominations/teaser");
  const json = await res.json();
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || `Teaser request failed (${res.status})`);
  }
  return Array.isArray(json.data) ? (json.data as TeaserNomination[]) : [];
}

/**
 * The pairs the nominate pair stage's empty sockets rotate through, shared by
 * the landing hero, the "Start a nomination" modal and /nominate. A failure
 * leaves the plain "?" (an empty list), never an error in front of the fan.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useTeaserNominations(enabled = true) {
  return useQuery({
    queryKey: nominationTeaserKeys.all,
    queryFn: fetchTeaserNominations,
    enabled,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: 1,
  });
}
