// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { KOL } from "@/interfaces/kol";
import { isValidTwitterHandle } from "@/utils/utils";

interface UseKOLByHandleResult {
  kol: KOL | null;
  loading: boolean;
  error: string | null;
  mutate: () => void;
}

// Fetcher function for SWR
const fetcher = async (url: string) => {
  const response = await fetch(url);
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || "Failed to fetch KOL");
  }

  if (!result.success || !result.data) {
    throw new Error(result.error || "Invalid response format");
  }

  return result.data.kol || null;
};

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useKOLByHandle(xHandle: string | null): UseKOLByHandleResult {
  // Validate xHandle before making the request
  const isValidHandle = xHandle && isValidTwitterHandle(xHandle);
  
  const { data, error, isLoading, mutate } = useSWR<KOL | null>(
    isValidHandle ? `/api/v2/kols/${encodeURIComponent(xHandle)}` : null,
    fetcher,
    {
      dedupingInterval: 60000, // 1 minute
      errorRetryCount: 3,
      errorRetryInterval: 2000,
    }
  );

  // If xHandle is invalid, return error state
  if (xHandle && !isValidHandle) {
    return {
      kol: null,
      loading: false,
      error: "Invalid Twitter handle format",
      mutate,
    };
  }

  return {
    kol: data || null,
    loading: isLoading,
    error: error?.message || null,
    mutate,
  };
} 
