/**
 * Which gate sent the visitor to `/password-login`, read from `?redirect=` the
 * way `pages/password-login.tsx` read it: `proxy.ts` sends `/pitch*` and
 * `/vision*` visitors here with `?redirect=<encoded path>`, and the site-wide
 * testnet wall with no `redirect` at all.
 *
 * The Pages page re-checked the RAW query (`asPath.includes("redirect=%2Fpitch")`)
 * because its static HTML rendered before the router had a query. Here the
 * server has the parsed params on the first byte, so every value of `redirect`
 * is checked directly — which also covers what the raw check caught: a repeated
 * param, and a `/vision…` path (the proxy always encodes, so the raw check
 * matched any of them).
 */

type RedirectParam = string | string[] | undefined;

export interface PasswordGate {
  /** The visitor was sent by a shared link (pitch deck, vision page), not the testnet wall. */
  isLinkGate: boolean;
  isPitchGate: boolean;
  isVisionGate: boolean;
  /** `<title>`, per gate. */
  title: string;
  heading: string;
  copy: string;
  placeholder: string;
  /** Where a correct password goes: `?redirect=` if it is a single same-site path, else the gate's page. */
  redirectTo: string;
}

export function resolvePasswordGate(redirect: RedirectParam): PasswordGate {
  const values = typeof redirect === "string" ? [redirect] : (redirect ?? []);
  const redirectParam = typeof redirect === "string" ? redirect : "";
  const isPitchGate = values.some((v) => v.startsWith("/pitch"));
  const isVisionGate = values.some((v) => v.startsWith("/vision"));
  const isLinkGate = isPitchGate || isVisionGate;
  const fallback = isPitchGate ? "/pitch" : isVisionGate ? "/vision" : "/";

  return {
    isLinkGate,
    isPitchGate,
    isVisionGate,
    title: isPitchGate ? "dLogos Pitch Deck" : isVisionGate ? "dLogos" : "Password Protected | dLogos Testnet",
    heading: isLinkGate ? "dLogos" : "dLogos Testnet",
    copy: isPitchGate
      ? "Enter the password provided to you to access the pitch deck."
      : isVisionGate
        ? "Enter the password provided to you to view this page."
        : "This environment is password protected",
    placeholder: isLinkGate ? "Enter provided password" : "Enter password",
    redirectTo: sameSitePath(redirectParam) ?? fallback,
  };
}

/**
 * `target` as a path on this site, or `null`. The Pages page sent the visitor
 * to `?redirect=` verbatim — an open redirect (`?redirect=https://evil.example`,
 * `//evil.example`, `/\evil.example` all left the site after a correct
 * password). Only a path that stays on this origin survives; anything else
 * falls back to the gate's own page. Every value `proxy.ts` sends passes.
 */
export function sameSitePath(target: string): string | null {
  if (!target.startsWith("/")) return null;
  // The URL parser does the hard part: `//host`, `/\host` and tab/newline
  // tricks all resolve to another origin and fail the check below.
  const base = "https://site.invalid";
  let url: URL;
  try {
    url = new URL(target, base);
  } catch {
    return null;
  }
  if (url.origin !== base) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}
