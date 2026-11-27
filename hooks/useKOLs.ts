// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { KOL } from "@/interfaces/kol";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export type SortByType = "popularity" | "votes_count" | "votes_count_period";

interface UseKOLsResult {
  kols: KOL[];
  loading: boolean;
  error: string | null;
  mutate: () => void;
}

// Fetcher function for SWR
const fetcher = async (url: string) => {
  const response = await fetch(url);
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || "Failed to fetch KOLs");
  }

  if (!result.success || !result.data) {
    throw new Error(result.error || "Invalid response format");
  }

  return result.data.kols || [];
};

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useKOLs(sortBy?: SortByType, limit?: number, page?: number, enabled = true): UseKOLsResult {
  const params = new URLSearchParams();
  if (sortBy) params.set("sort_by", sortBy);
  if (limit) params.set("limit", String(limit));
  if (page) params.set("page", String(page));
  const url = enabled ? `/api/v2/kols?${params.toString()}` : null;

  const { data, error, isLoading, mutate } = useSWR<KOL[]>(
    url,
    fetcher,
    {
      dedupingInterval: 60000, // 1 minute
      errorRetryCount: 3,
      errorRetryInterval: 2000,
    }
  );

  return {
    kols: data || [],
    loading: isLoading,
    error: error?.message || null,
    mutate,
  };
} 
