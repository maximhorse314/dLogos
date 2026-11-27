// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { BlogTag } from "@/interfaces/blog";

const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.message || errorData.error || "Failed to fetch");
  }
  return response.json();
};

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useBlogTags() {
  const { data, error, isLoading, mutate } = useSWR(
    "/api/v2/blog/tags",
    fetcher,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    }
  );

  return {
    tags: (data?.data?.tags as BlogTag[]) || [],
    isLoading,
    error,
    mutate,
  };
}
