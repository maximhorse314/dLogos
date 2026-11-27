/**
 * Window events a favorites writer dispatches so every mounted favorites list
 * (the Pages sidebar's query hooks, the App Router sidebar island) refreshes.
 * A dependency-free module so a small client island can listen without pulling
 * in the SWR/TanStack hooks that also re-export these.
 */
export const PODCAST_FAVORITES_UPDATED_EVENT = "podcast-favorites-updated";
export const KOL_FAVORITES_UPDATED_EVENT = "kol-favorites-updated";
export const NOMINATION_FAVORITES_UPDATED_EVENT = "nomination-favorites-updated";
/** Any of the viewer's favourites changed (a page's star or heart, `PageActionResult.favoritesChanged`). */
export const FAVORITES_CHANGED_EVENT = "favorites-changed";
