/**
 * Server-side mobile/desktop classification from a request's User-Agent.
 *
 * ONE regex, used everywhere a page decides how much to fetch by device —
 * see lib/nomination/pageLimits.ts's registry. Not a design/breakpoint tool
 * (that's Tailwind's `sm:`/`md:` on the client); this exists only to pick a
 * smaller SSR fetch size before any CSS has run. A misclassified UA costs one
 * page a slightly wrong limit, never a broken render — every consumer treats
 * this as a hint, not a security or capability check.
 */
const MOBILE_UA_PATTERN = /android|iphone|ipod|ipad|mobile|blackberry|iemobile|opera mini/i;

export function isMobileUserAgent(userAgent: string | string[] | null | undefined): boolean {
  const ua = Array.isArray(userAgent) ? userAgent[0] : userAgent;
  if (!ua) return false;
  return MOBILE_UA_PATTERN.test(ua);
}

/**
 * X's own in-app browser ("Twitter for iPhone", "TwitterAndroid"), where signing in with
 * X can fail: the page offers "open in your browser" first there. Not Twitterbot, X's
 * link crawler. A hint like the rest of this file: an X build that opens links in the
 * system browser simply reads false and the ordinary sign-in runs.
 */
const X_IN_APP_PATTERN = /Twitter(?!bot)/i;

export function isXInAppBrowser(userAgent: string | string[] | null | undefined): boolean {
  const ua = Array.isArray(userAgent) ? userAgent[0] : userAgent;
  if (!ua) return false;
  return X_IN_APP_PATTERN.test(ua);
}
