/**
 * Favorites nudge — entices a brand-new signer toward the "+ Add favorites"
 * button in the left sidebar.
 *
 * Armed the FIRST time a user completes a petition signature (email or X) in
 * this browser. The sidebar then draws a gold rotating shimmer ring on the +
 * button; clicking + dismisses it permanently.
 *
 * Single localStorage key, three states:
 *   absent      → user has never signed → no ring
 *   "armed"     → signed once, not yet clicked + → ring shows
 *   "dismissed" → clicked + → ring gone for good
 *
 * Same-tab updates fan out via a CustomEvent; cross-tab updates ride the
 * native `storage` event (mirrors how LeftSidebar already tracks campaigns).
 */

const STORAGE_KEY = "dlogos_favorites_nudge";
export const FAVORITES_NUDGE_EVENT = "favoritesNudgeChange";

export type FavoritesNudgeState = "armed" | "dismissed" | null;

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function emitChange(): void {
  if (!isBrowser()) return;
  try {
    window.dispatchEvent(new CustomEvent(FAVORITES_NUDGE_EVENT));
  } catch {
    // Dispatch unavailable — the sidebar still picks up the change on its
    // next mount via getFavoritesNudgeState().
  }
}

export function getFavoritesNudgeState(): FavoritesNudgeState {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw === "armed" || raw === "dismissed" ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Arm the nudge on the user's first-ever signature. No-op once the key exists
 * (already "armed" or "dismissed"), so the ring only appears after the very
 * first sign and never resurfaces on later signatures.
 */
export function armFavoritesNudgeOnFirstSign(): void {
  if (!isBrowser()) return;
  try {
    if (window.localStorage.getItem(STORAGE_KEY) !== null) return;
    window.localStorage.setItem(STORAGE_KEY, "armed");
    emitChange();
  } catch {
    // Storage disabled or full — skip the nudge rather than block signing.
  }
}

/** Permanently dismiss the nudge once the user clicks +. */
export function dismissFavoritesNudge(): void {
  if (!isBrowser()) return;
  try {
    if (window.localStorage.getItem(STORAGE_KEY) === "dismissed") return;
    window.localStorage.setItem(STORAGE_KEY, "dismissed");
    emitChange();
  } catch {
    // no-op
  }
}
