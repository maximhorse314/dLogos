// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import type { HottestNomination } from "@/hooks/useHottestNominees";

const fetcher = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch spotlight nomination");
  return res.json();
};

/**
 * Fetches the hardcoded spotlight nomination (Saylor on JRE) from the
 * dedicated /api/v2/explore/spotlight endpoint. This always returns data
 * regardless of the nomination's trending rank, so the hero card is always
 * populated with a live vote count + real images.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useSaylorSpotlight(): {
  nomination: HottestNomination | null;
  isLoading: boolean;
} {
  const { data, isLoading } = useSWR(
    "/api/v2/explore/spotlight",
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      keepPreviousData: true,
      dedupingInterval: 2 * 60 * 1000, // 2 minutes — matches server cache
    },
  );

  const nomination: HottestNomination | null = data?.data?.nomination ?? null;

  return { nomination, isLoading };
}
