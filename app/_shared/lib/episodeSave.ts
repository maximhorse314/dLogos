/**
 * An episode save (favorite / listen later) as every episode surface speaks it:
 * the kinds, the surfaces it is tracked from, and the sign-in words. Plain data —
 * safe for the client islands; the write itself is `setEpisodeSave` (`app/_shared/episodes/actions.ts`).
 */
import type { PageActionResult } from "./actionResult";

export const EPISODE_SAVE_KINDS = ["favorite", "watchlist"] as const;
export type EpisodeSaveKind = (typeof EPISODE_SAVE_KINDS)[number];

/** `episode_v1:save_toggled`'s `surface` values (docs/analytics-events.md). */
export const EPISODE_SAVE_SURFACES = ["episode_hero", "episode_card", "podcast_featured_episode", "profile_shelf"] as const;
export type EpisodeSaveSurface = (typeof EPISODE_SAVE_SURFACES)[number];

/** Sign-in first, in the words the Pages route's dialogs use. */
export const EPISODE_SAVE_SIGN_IN = {
  save: { title: "Sign in to save episodes", description: "Create an account or sign in to save episodes for later." },
  favorite: { title: "Sign in to save episodes", description: "Create an account or sign in to favorite episodes." },
} as const;

/**
 * The save's envelope (`setEpisodeSave`) as a page's delegated click answers it: the filled control
 * is the feedback on success (no toast); signed out opens the sign-in dialog in the words of that
 * control.
 */
export function episodeSaveResult(
  result: { success: boolean; message?: string | null; error?: string | null },
  kind: string | undefined,
  surface: string | undefined,
): PageActionResult {
  if (result.success) return { success: true };
  if (result.error === "sign_in") {
    const prompt = kind === "favorite" && surface !== "episode_card" ? EPISODE_SAVE_SIGN_IN.favorite : EPISODE_SAVE_SIGN_IN.save;
    return { success: false, message: result.message ?? undefined, error: "unauthenticated", authPrompt: prompt };
  }
  return { success: false, message: result.message ?? undefined, error: result.error };
}
