/**
 * The password gate (`proxy.ts` sends visitors to `/password-login` while protection is on, and
 * guards `/pitch*` and `/vision*`): one password and one cookie, read by the proxy and set by the
 * gate's Server Action (`verifySitePassword`).
 */
export const SITE_PASSWORD = "WeNeedMoreDialogue";
export const SITE_ACCESS_COOKIE = "site-access";
export const SITE_ACCESS_GRANTED = "granted";

/** One week. Lax, not Strict: a shared /pitch link opened from another site still carries it. */
export function siteAccessCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV !== "development",
    sameSite: "lax" as const,
    maxAge: 60 * 60 * 24 * 7,
    path: "/",
  };
}
