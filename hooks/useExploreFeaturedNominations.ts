// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { useCallback, useMemo } from "react";
import { getFEAccessToken } from "@/utils/auth";
import type { HottestNomination } from "@/hooks/useHottestNominees";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface FeaturedNominationItem {
  position: number;
  podcast_id: string;
  x_handle: string;
}

// `/api/v2/explore/featured-nominations` is a separate, admin-curated route (not
// `nominations/hottest`) whose items are always handle-keyed — its own
// `ItemSchema`/`FeaturedNominationResponse` require a non-null x_handle. Override the
// inherited (now-nullable) field so this type still reflects that guarantee.
/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface FeaturedNomination extends Omit<HottestNomination, "x_handle"> {
  x_handle: string;
  position: number;
}

const fetcher = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch featured nominations");
  return res.json();
};

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useExploreFeaturedNominations() {
  const { data, error, isLoading, mutate } = useSWR(
    "/api/v2/explore/featured-nominations",
    fetcher,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    },
  );

  const nominations: FeaturedNomination[] = useMemo(
    () => data?.data?.nominations ?? [],
    [data],
  );

  const save = useCallback(
    async (items: FeaturedNominationItem[]): Promise<FeaturedNomination[]> => {
      const accessToken = await getFEAccessToken();
      const res = await fetch("/api/v2/explore/featured-nominations", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
        },
        body: JSON.stringify({ items }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || body?.error || "Failed to save featured nominations");
      }
      const body = await res.json();
      await mutate(body, false);
      return body?.data?.nominations ?? [];
    },
    [mutate],
  );

  return { nominations, isLoading, error, save, mutate };
}
