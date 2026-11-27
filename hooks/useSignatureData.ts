// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { useAuthState } from "@/hooks/useAuthState";
import { PetitionSignature } from "@/interfaces/petition";

/**
 * Custom hook to check if the current user has signed a petition
 * @param petitionSlug - The slug of the petition to check
 * @returns Object containing signature status information
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useSignatureData(petitionSlug: string | undefined) {
  const { userInfo } = useAuthState();
  const signerId = userInfo?.id;

  const shouldFetch = !!(petitionSlug && signerId);
  
  const { data, error, isLoading, mutate } = useSWR(
    shouldFetch ? `/api/v2/petitions/${petitionSlug}/signatures/${signerId}` : null
  );

  const signatureData = data?.data
    ? data.data as PetitionSignature 
    : null;
  
  return {
    signatureData,
    hasSigned: !!signatureData,
    isLoading,
    isError: !!error,
    error,
    mutate,
  };
} 
