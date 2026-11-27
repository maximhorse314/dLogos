// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { PetitionSignature } from "@/interfaces/petition";
import { ApiResponse } from "@/types/api";

interface FeaturedSignaturesResponse {
  signatures: PetitionSignature[];
}

/**
 * Custom hook to fetch featured signatures for a petition
 * @param petitionSlug - The slug of the petition
 * @param fallbackData - Optional array of petition signatures to use as fallback data
 * @returns Object containing featured signatures data and status
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useFeaturedSignatures(
  petitionSlug: string | undefined, 
  fallbackData?: PetitionSignature[]
) {
  const shouldFetch = !!petitionSlug;
  
  const { data, error, isLoading, mutate } = useSWR<ApiResponse<FeaturedSignaturesResponse>>(
    shouldFetch ? `/api/v2/petitions/${petitionSlug}/signatures?is_featured=true` : null,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      refreshInterval: 60000, // Refresh every minute
      fallbackData: fallbackData ? {
        success: true,
        data: { signatures: fallbackData }
      } : undefined,
    }
  );

  const signatures = data?.data?.signatures || [];
  
  return {
    signatures,
    isLoading,
    isError: !!error,
    error,
    mutate,
  };
} 
