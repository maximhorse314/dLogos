// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";

const fetcher = (url: string) => fetch(url).then(res => res.json());

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function usePetitionBackers(slug: string | undefined) {
  const shouldFetch = Boolean(slug);
  const { data, error, isLoading } = useSWR(
    shouldFetch ? `/api/v2/petitions/${slug}/backers` : null,
    fetcher
  );

  return {
    data,
    error,
    isLoading,
  };
} 
