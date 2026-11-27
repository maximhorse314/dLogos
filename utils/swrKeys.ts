// DEPRECATED (architecture v2, 2026-10-12): TanStack/SWR cache plumbing; App Router code holds no client data cache (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
/** @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/. */
export const SWR_KEYS = {
  podcasts: (params?: Record<string, any>) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : "";
    return `/api/v2/podcasts${query}`;
  },
  podcastFavoritesByUId: (userId: string, params?: Record<string, any>) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : "";
    return `/api/v2/podcast-favorites/${userId}${query}`;
  },
  podcastNomination: () => "/api/v2/podcast-nomination",
  podcastNominationByNIdVotes: (nominationId: string, userId?: string) => 
    `/api/v2/podcast-nomination/${nominationId}/votes${userId ? `?userId=${userId}` : ""}`,
  podcastByPIdNominations: (podcastId: string, x_handle?: string) => {
    const query = x_handle ? `?x_handle=${encodeURIComponent(x_handle)}` : "";
    return `/api/v2/podcasts/${podcastId}/nominations${query}`;
  },
  podcastByPIdFavoritesByUId: (podcastId: string, userId: string) => 
    `/api/v2/podcasts/${podcastId}/favorites?userId=${userId}`,
  // podcastNominationVotesCount: (params?: Record<string, any>) => {
  //   const query = params ? `?${new URLSearchParams(params).toString()}` : "";
  //   return `/api/v2/podcast-nomination-votes/count${query}`;
  // },
} as const;
