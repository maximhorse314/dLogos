/**
 * The favorites prompt's "Not now", per account in this browser: a cookie, so a detail page's viewer
 * hole can leave the band out on the server (the fan's own profile, `FanBody`) instead of the browser
 * removing it after hydration. Server-safe (no imports): the session reader and the prompt both read it.
 */

export const PROMPT_DISMISSED_COOKIE = "dlogos_favorites_prompt_dismissed";

/** The accounts kept (the newest last): a browser rarely holds more, and the cookie rides every request. */
const KEPT = 5;
const YEAR_SECONDS = 365 * 24 * 60 * 60;

/** The profile ids a Cookie header (or `document.cookie`) says dismissed the prompt. */
export function promptDismissedIds(cookie: string | null | undefined): string[] {
  const match = cookie?.match(new RegExp(`(?:^|;\\s*)${PROMPT_DISMISSED_COOKIE}=([^;]*)`));
  if (!match) return [];
  try {
    return decodeURIComponent(match[1]).split(".").filter(Boolean);
  } catch {
    return [];
  }
}

/** This account said "Not now" in this browser. */
export function promptDismissedIn(cookie: string | null | undefined, profileId: string): boolean {
  return promptDismissedIds(cookie).includes(profileId);
}

/** The cookie that adds `profileId` to the dismissed accounts in `cookie`. */
export function promptDismissedCookie(cookie: string | null | undefined, profileId: string): string {
  const ids = [...promptDismissedIds(cookie).filter((id) => id !== profileId), profileId].slice(-KEPT);
  return `${PROMPT_DISMISSED_COOKIE}=${encodeURIComponent(ids.join("."))}; Path=/; Max-Age=${YEAR_SECONDS}; SameSite=Lax`;
}
