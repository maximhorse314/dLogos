// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface WhatPeopleAreSayingComment {
  id: string;
  content: string;
  created_at: string;
}

interface WhatPeopleAreSayingResponse {
  success: boolean;
  data: {
    topic_id: string | null;
    comments: WhatPeopleAreSayingComment[];
  };
}

const fetcher = async (url: string): Promise<WhatPeopleAreSayingResponse> => {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("Failed to fetch What People Are Saying");
  }
  return res.json();
};

/**
 * Fetches the AI-seeded "What People Are Saying" comments for a nomination.
 * Returns an empty array if the pinned topic doesn't exist yet (i.e. the
 * admin hasn't run the seed flow).
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useNominationWhatPeopleAreSaying(
  podcastId: string | undefined | null,
  xHandle: string | undefined | null
) {
  const apiUrl =
    podcastId && xHandle
      ? `/api/v2/podcasts/${podcastId}/nominations/${xHandle.replace(/^@/, "")}/what-people-are-saying`
      : null;

  const { data, error, isLoading, mutate } = useSWR<WhatPeopleAreSayingResponse>(
    apiUrl,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
    }
  );

  return {
    comments: data?.data?.comments || [],
    topicId: data?.data?.topic_id || null,
    isLoading,
    error,
    mutate,
  };
}
