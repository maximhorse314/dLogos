/**
 * What a page's `data-action` Server Action returns to `useDelegatedClicks`: the
 * standard `{ success, message, error }` envelope plus what the click host does
 * next. The page is refreshed after a success (`router.refresh()`), so what the
 * fan then sees is the server's answer, not an optimistic guess.
 */
export interface PageActionResult {
  success: boolean;
  /** User-facing; toasted when present. */
  message?: string;
  /** Developer-facing code (`unauthenticated`, `status_500`, …). */
  error?: string | null;
  /** Signed out, and the original asks the fan to sign in here (a dialog, not a toast). */
  authPrompt?: {
    title: string;
    description: string;
    /** Re-run the action once signed in (the original's pending action). */
    retry?: boolean;
  };
  /** A dialog to open after success (the original's share-after-upvote). */
  openDialog?: { name: string; data: Record<string, string> };
  /** The viewer's favourites changed (a star, a heart): the click host tells the sidebar. */
  favoritesChanged?: boolean;
}

/** A favourite write's result, marked on success so the sidebar reads the favourites again. */
export const favoriteResult = (result: PageActionResult): PageActionResult => (result.success ? { ...result, favoritesChanged: true } : result);

export const failedAction = (message: string, error: string): PageActionResult => ({ success: false, message, error });
