import { useQuery } from "@tanstack/react-query";
import { swipeKeys } from "@/lib/queryKeys";
import type { SwipeDeckData, SwipeScope } from "./types";

/** The query string for a scope, empty for the whole site. */
export function deckQuery(scope: SwipeScope = {}): string {
  const params = new URLSearchParams();
  if (scope.podcastId) params.set("podcast", scope.podcastId);
  if (scope.nomineeProfileId) params.set("nominee", scope.nomineeProfileId);
  const q = params.toString();
  return q ? `?${q}` : "";
}

/**
 * The deck for an embed, the whole site's or a page's own (`scope`). Pass `initialData` where the page already
 * read it (as /swipe does at build time).
 */
export function useSwipeDeckQuery(initialData?: SwipeDeckData, scope: SwipeScope = {}) {
  return useQuery({
    queryKey: swipeKeys.deck(scope),
    initialData,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<SwipeDeckData> => {
      const res = await fetch(`/api/v2/swipe/deck${deckQuery(scope)}`);
      const body = (await res.json().catch(() => null)) as { success?: boolean; data?: SwipeDeckData; error?: string } | null;
      if (!res.ok || !body?.success || !body.data) throw new Error(body?.error || "swipe_deck_unavailable");
      return body.data;
    },
  });
}
