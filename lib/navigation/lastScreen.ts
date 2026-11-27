/**
 * The screens this tab has been on, so a full-screen flow (Spin) can send the
 * fan back to where they came from instead of dumping them on the home page.
 *
 * Why not `history.back()`: a sign-in with X or Google inside the flow leaves
 * the site and comes back through a callback page, so "back" can land on the
 * provider's own page. The trail below only records real screens.
 *
 * Session storage, per tab: it survives the OAuth round trip (same tab, same
 * origin) and never leaks into another tab's idea of "where I was".
 */

const KEY = "dlogos_screens";
const LIMIT = 10;

/** Not screens to go back to: sign-in plumbing, the password gate, and the full-screen flows themselves (Spin, Swipe). */
const SKIP = [/^\/auth\//, /^\/password-login/, /^\/spin(\/|$|\?)/, /^\/swipe(\/|$|\?)/];

/** The pathname of a path, without its query or hash. */
function pathnameOf(path: string): string {
  return path.split(/[?#]/)[0] || "/";
}

/** The path as it should be reopened: without `auth=`, which would reopen the sign-in or onboarding it came from. */
export function cleanScreen(path: string): string {
  const [beforeHash, hash] = path.split("#");
  const [pathname, query = ""] = beforeHash.split("?");
  const params = new URLSearchParams(query);
  params.delete("auth");
  const q = params.toString();
  return `${pathname || "/"}${q ? `?${q}` : ""}${hash ? `#${hash}` : ""}`;
}

function read(): string[] {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((p): p is string => typeof p === "string") : [];
  } catch {
    return [];
  }
}

/** Record a screen the fan is now on. Called on every route change (and the first load). */
export function recordScreen(path: string): void {
  if (typeof window === "undefined" || !path.startsWith("/")) return;
  if (SKIP.some((re) => re.test(path))) return;
  const screen = cleanScreen(path);
  const list = read();
  if (list[list.length - 1] === screen) return;
  const next = [...list, screen].slice(-LIMIT);
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable (private mode, quota): the flow falls back to the home page.
  }
}

/** The last screen before the one at `current`, or `fallback` when this tab has none. */
export function lastScreenBefore(current: string, fallback = "/"): string {
  if (typeof window === "undefined") return fallback;
  const here = pathnameOf(current);
  const list = read();
  for (let i = list.length - 1; i >= 0; i--) {
    if (pathnameOf(list[i]) !== here) return list[i];
  }
  return fallback;
}
