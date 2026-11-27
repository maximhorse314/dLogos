// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { getFEAccessToken } from "@/utils/auth";
import type {
  SeedingOverviewResponse,
  PageType,
} from "@/components/admin/seedingTracker/types";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export type SeedingOverviewSort =
  | "recency_desc"
  | "recency_asc"
  | "seeded_desc"
  | "seeded_asc";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface UseAdminSeedingOverviewParams {
  type: "all" | PageType;
  search: string;
  limit: number;
  offset: number;
  sort: SeedingOverviewSort;
}

type AuthedKey = [string, string];

async function fetchAuthedJson([url, accessToken]: AuthedKey): Promise<SeedingOverviewResponse> {
  const resp = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "cache-control": "no-cache",
    },
  });
  const json = await resp.json();
  if (!resp.ok || !json?.success) {
    throw new Error(json?.error || `Request failed (${resp.status})`);
  }
  return json.data as SeedingOverviewResponse;
}

function useOptionalAccessToken() {
  const [accessToken, setAccessToken] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getFEAccessToken()
      .then((token) => {
        if (!cancelled) setAccessToken(token);
      })
      .catch(() => {
        if (!cancelled) setAccessToken(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return accessToken;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useAdminSeedingOverview(params: UseAdminSeedingOverviewParams) {
  const accessToken = useOptionalAccessToken();

  const swrKey = useMemo<AuthedKey | null>(() => {
    if (!accessToken) return null;
    const qs = new URLSearchParams();
    qs.set("type", params.type);
    if (params.search.trim().length > 0) qs.set("search", params.search.trim());
    qs.set("limit", String(params.limit));
    qs.set("offset", String(params.offset));
    qs.set("sort", params.sort);
    return [`/api/v2/admin/seeding-overview?${qs.toString()}`, accessToken];
  }, [accessToken, params.type, params.search, params.limit, params.offset, params.sort]);

  const { data, error, isLoading, mutate } = useSWR<SeedingOverviewResponse>(
    swrKey,
    fetchAuthedJson,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    }
  );

  return {
    rows: data?.rows ?? [],
    total: data?.total ?? 0,
    isLoading,
    error,
    mutate,
  };
}
