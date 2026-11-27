/**
 * The server-safe half of "View as a fan": the cookie and the mode's words,
 * importable anywhere — including a Server Component, which may not import
 * `./viewAsFan` (it imports a React client hook). The mode itself, and why it
 * is a cookie, is documented there; `./viewAsFan` re-exports all of this.
 */
export const VIEW_AS_FAN_COOKIE = "dlogos_view_as_fan";
export const VIEW_AS_FAN_COOKIE_RE = new RegExp(`(?:^|;\\s*)${VIEW_AS_FAN_COOKIE}=1(?:;|$)`);

/** Server side: the request's Cookie header (or Next's parsed `req.cookies`). */
export function viewAsFanFromCookies(cookies: string | Partial<Record<string, string>> | undefined): boolean {
  if (!cookies) return false;
  if (typeof cookies === "string") return VIEW_AS_FAN_COOKIE_RE.test(cookies);
  return cookies[VIEW_AS_FAN_COOKIE] === "1";
}

/** One source for the mode's words, so the menus and the banner agree. */
export const VIEW_AS_FAN_COPY = {
  enter: "View as a fan",
  banner: "You are viewing the site as a fan. Admin controls are hidden.",
  exit: "Exit fan view",
} as const;
