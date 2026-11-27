// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useInfiniteQuery } from "@tanstack/react-query";
import { episodeKeys } from "@/lib/queryKeys";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface TranscriptSegment {
  idx: number;
  start_ms: number;
  end_ms: number | null;
  speaker: string | null;
  text: string;
}

interface TranscriptPage {
  segments: TranscriptSegment[];
  total: number;
  page: number;
  page_size: number;
  has_more: boolean;
}

async function fetchPage(episodeId: string, page: number): Promise<TranscriptPage> {
  const res = await fetch(`/api/v2/episodes/${episodeId}/transcript?page=${page}`);
  const body = await res.json();
  if (!res.ok || !body.success) {
    throw new Error(body.error ?? "Failed to load transcript");
  }
  return body.data;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useEpisodeTranscript(episodeId: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: episodeKeys.transcript(episodeId),
    queryFn: ({ pageParam }) => fetchPage(episodeId, pageParam as number),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.has_more ? last.page + 1 : undefined),
    enabled,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}
