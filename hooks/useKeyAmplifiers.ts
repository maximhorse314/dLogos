// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { KeyAmplifier } from "@/interfaces/petition";

interface KeyAmplifiersResponse {
  key_amplifiers: KeyAmplifier[];
  total_count: number;
  all_amplifiers: KeyAmplifier[];
}

interface UseKeyAmplifiersResult {
  keyAmplifiers: KeyAmplifier[];
  allAmplifiers: KeyAmplifier[];
  totalCount: number;
  isLoading: boolean;
  error: Error | null;
  mutate: () => Promise<any>;
}

const fetcher = async (url: string): Promise<KeyAmplifiersResponse> => {
  const response = await fetch(url);
  
  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }
  
  const data = await response.json();
  
  if (!data.success) {
    throw new Error(data.message || data.error || "Failed to fetch key amplifiers");
  }
  
  return data.data;
};

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useKeyAmplifiers(petitionSlug: string | null, limit?: number): UseKeyAmplifiersResult {
  const { data, error, mutate } = useSWR<KeyAmplifiersResponse>(
    petitionSlug ? `/api/v2/petitions/${petitionSlug}/key-amplifiers${limit ? `?limit=${limit}` : ""}` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      dedupingInterval: 30000, // 30 seconds
    }
  );

  return {
    keyAmplifiers: data?.key_amplifiers || [],
    allAmplifiers: data?.all_amplifiers || [],
    totalCount: data?.total_count || 0,
    isLoading: !error && !data,
    error: error || null,
    mutate,
  };
} 
