// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import type { EpisodeComment } from "@/interfaces/episode";
import { episodePublicFetch } from "@/hooks/episodeApi";

type CommentsData = { comments: EpisodeComment[] };

const fetcher = (url: string) => episodePublicFetch<CommentsData>(url);

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useEpisodeComments(episodeId: string | null) {
  const { data, error, isLoading, mutate } = useSWR(
    episodeId ? `/api/v2/episodes/${episodeId}/comments` : null,
    fetcher,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    }
  );
  return { comments: data, error, isLoading, mutate };
}
