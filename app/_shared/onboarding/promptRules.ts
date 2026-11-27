import { promptDismissedCookie, promptDismissedIn } from "./promptDismissal";
import { openOnboardingAt } from "./trigger";

/**
 * The "pick your favorites" prompt (`FavoritesPrompt`): shown to a signed-in fan who follows no
 * podcast and no speaker, on /explore, /speakers, /podcasts and their own profile. Its button opens
 * onboarding at the podcast step. "Not now" hides it for that account in this browser. On the fan's
 * own profile the page's viewer hole decides it on the server (`FavoritesPromptShown`); elsewhere the
 * browser does, after hydration (`FavoritesPrompt`).
 */

export type FavoritesPromptSurface = "explore" | "speakers" | "podcasts" | "profile";

/** The step the prompt opens onboarding at: the podcast picker. */
export const PODCAST_STEP_ID = 2;

/** This account said "Not now" in this browser (`./promptDismissal`: a cookie the server reads too). */
export function wasPromptDismissed(profileId: string): boolean {
  return typeof document !== "undefined" && promptDismissedIn(document.cookie, profileId);
}

export function dismissPrompt(profileId: string): void {
  try {
    document.cookie = promptDismissedCookie(document.cookie, profileId);
  } catch {
    // Cookies blocked: the prompt hides for this page view only.
  }
}

/**
 * Show the prompt? Only once the follow lists have answered (`follows` is null until then, and on a
 * failed read), only when they hold nothing, and only for an account that has not dismissed it.
 */
export function shouldShowFavoritesPrompt({
  profileId,
  follows,
  dismissed,
}: {
  profileId: string | null | undefined;
  follows: boolean | null;
  dismissed: boolean;
}): boolean {
  return !!profileId && follows === false && !dismissed;
}

/** Opens onboarding at the podcast picker, over the page (`OnboardingLauncher`). */
export function openFavoritesOnboarding(): void {
  openOnboardingAt(PODCAST_STEP_ID);
}
