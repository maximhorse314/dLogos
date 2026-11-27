const COOKIE_NAME = "dlogos_signed_in";
const COOKIE_RE = /(?:^|;\s*)dlogos_signed_in=1(?:;|$)/;

function isClient(): boolean {
  return typeof document !== "undefined";
}

/**
 * The signed-in hint (`utils/authHint.ts`) is written by the server beside the identity cookie,
 * with its lifetime, and by `ViewerProvider` after the session answers; never here from browser
 * storage alone (a stored user outlives its session). The browser only clears it on sign-out.
 */
export function clearSignedInCookie(): void {
  if (!isClient()) return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE_NAME}=; path=/; SameSite=Lax; Max-Age=0${secure}`;
}

export function readSignedInFromCookieHeader(cookieHeader: string | undefined): boolean {
  if (!cookieHeader) return false;
  return COOKIE_RE.test(cookieHeader);
}

/**
 * The Pages Router's first-paint auth hint from a request's cookies: the identity cookie, or the
 * signed-in marker. A page that wants it (the admin) returns it from `getServerSideProps` as
 * `initialAuthSignal`; `_app` reads it from `pageProps`.
 */
export function initialAuthSignalFromCookieHeader(cookieHeader: string | undefined): boolean {
  return /(?:^|;\s*)dlogos_user=/.test(cookieHeader ?? "") || readSignedInFromCookieHeader(cookieHeader);
}
