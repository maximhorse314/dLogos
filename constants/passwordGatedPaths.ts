// constants/passwordGatedPaths.ts
//
// Pages that always sit behind the site password, on every environment and
// independent of the site-wide password-protection flag: the investor pitch deck
// and the vision page. Each is listed with the static file its rewrite serves,
// because the file is reachable directly (middleware runs before public/ files).
//
// Zero-dep on purpose: middleware.ts imports this, and the login page and tests
// read the same list, so the gate and its copy cannot drift apart.

export const PASSWORD_GATED_PATHS = [
  "/pitch",
  "/pitch.pdf",
  "/vision",
  "/vision.html",
] as const;

/**
 * True when a request path is password-gated.
 *
 * Compared in lower case. Next matches `rewrites()` sources case-insensitively,
 * so `/PITCH` is rewritten to the deck exactly like `/pitch`; a case-sensitive
 * check here let that request straight past the gate.
 */
export function isPasswordGatedPath(pathname: string): boolean {
  const normalized = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  return (PASSWORD_GATED_PATHS as readonly string[]).includes(normalized);
}
