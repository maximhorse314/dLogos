// proxy.ts (Next 16 name for middleware.ts)
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getProxyDb, markProxyProcess } from "@/db/client";
import { hasProfileAt, profileAddressOf, type ProfileAddress } from "@/services/profiles";
import { profileSegmentOf } from "@/constants/profileCatchAll";
import { aliasDestination, aliasTarget, type AliasLookup } from "@/lib/urlAliases/resolveAlias";
import { eventDestination, podcastEventByShortPath, type ShowLookup } from "@/lib/urlAliases/eventDestination";
import { findAlias } from "@/services/shareLinks";
import { getPodcastGate } from "@/services/podcasts";
import { isPasswordGatedPath } from "@/constants/passwordGatedPaths";
import { SITE_ACCESS_COOKIE, SITE_ACCESS_GRANTED } from "@/lib/auth/sitePassword";

/**
 * THE PROXY RUNS ONLY WHERE ITS CHECK IS NEEDED (docs/features/auth/playbook.md "The proxy").
 * Nothing sits ahead of the CDN for every page: `config.matcher` (bottom) names the only requests
 * it sees, and every other page (the nomination and podcast pages included) skips it.
 *
 * - podcastshaper.com: the host's routing (every path on that host).
 * - `/pitch`, `/pitch.pdf`, `/vision`, `/vision.html`, any letter case: the password gate.
 * - `/d/<alias>`: the 307 to its destination, or a real 404 when no alias answers; the events'
 *   short links (`/d/beyond-tomorrow`, …) the same, to the event's form.
 * - the profile addresses: a real 404 when no profile answers.
 *
 * The rest moved to the pages: a signed-in `/` goes to `/home` from the landing's head script, the
 * preview site wall is a client island (`SiteWall`), and the auth-hint repair is the viewer's
 * (`ViewerProvider`).
 */

// The proxy reads through its own one-connection client and never warms the pages' pool (db/client.ts).
markProxyProcess();

// A profile address no profile answers, and a `/d/<alias>` short link no alias answers, are a real
// 404 here (a short link one answers is its 307, `shortLink`). With Cache Components a page streams
// its static shell first, so the page's own notFound() can only send 200 (docs/routes/profile.md,
// docs/routes/flow-pages.md). A failed or slow read leaves the request to the page (its soft 404),
// never a false 404.
const LOOKUP_TIMEOUT_MS = 1_000;

/** `read`, or a rejection after `LOOKUP_TIMEOUT_MS`. */
async function withTimeout<T>(read: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label}_timeout`)), LOOKUP_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** The site 404 (status 404, `noindex`) in place of the requested page. */
function siteNotFound(request: NextRequest): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = "/404";
  // The status is set here, not left to the page: a CDN serves the prerendered /404 with 200.
  const res = NextResponse.rewrite(url, { status: 404 });
  // Overrides the `index, follow` the headers catch-all in next.config.js stamps (it runs first).
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
}

// The profile answer is memoized per instance: the username catch-all makes every top-level path
// that is not a route a profile address.
const PROFILE_HIT_TTL_MS = 300_000;
const PROFILE_MISS_TTL_MS = 10_000;
const PROFILE_MEMO_MAX = 5_000;
const profileMemo = new Map<string, { exists: boolean; expiresAt: number }>();

async function lookupProfile(address: ProfileAddress): Promise<boolean> {
  return hasProfileAt(await getProxyDb(), address);
}

async function profileExists(address: ProfileAddress): Promise<boolean | null> {
  const now = Date.now();
  const memo = profileMemo.get(address.slug);
  if (memo && memo.expiresAt > now) return memo.exists;
  try {
    const exists = await withTimeout(lookupProfile(address), "profile_address");
    profileMemo.delete(address.slug);
    if (profileMemo.size >= PROFILE_MEMO_MAX) profileMemo.delete(profileMemo.keys().next().value as string);
    profileMemo.set(address.slug, { exists, expiresAt: now + (exists ? PROFILE_HIT_TTL_MS : PROFILE_MISS_TTL_MS) });
    return exists;
  } catch (error) {
    console.error("[proxy] profile lookup failed", { slug: address.slug, error });
    return null;
  }
}

/** The site 404 (status 404) for a page view of a profile address that no profile has. */
async function missingProfile(request: NextRequest): Promise<NextResponse | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const segment = profileSegmentOf(request.nextUrl.pathname);
  const address = segment === null ? null : profileAddressOf(segment);
  if (!address || (await profileExists(address)) !== false) return null;
  return siteNotFound(request);
}

/** The `/d/` alias read on the proxy's own client (a failed read throws, as `lookupAlias`). */
const lookupAliasOnProxy: AliasLookup = async (alias) => findAlias(await getProxyDb(), alias);

/** The event short link's show read (`services/podcasts`' gate) on the proxy's own client. */
const hasShowOnProxy: ShowLookup = async (slug) => (await getPodcastGate(await getProxyDb(), { slug })) !== null;

/** The visitor's query as the page's `searchParams` holds it (a repeated key as an array). */
function queryOf(params: URLSearchParams): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {};
  params.forEach((value, key) => {
    const seen = query[key];
    query[key] = seen === undefined ? value : ([] as string[]).concat(seen, value);
  });
  return query;
}

// A short link's answer is kept per instance for a minute (a hit) or 10 s (a miss): an alias is
// re-pointable, so a change shows within the minute, and a tap skips the read and its connection.
const SHORT_LINK_HIT_TTL_MS = 60_000;
const SHORT_LINK_MISS_TTL_MS = 10_000;
const SHORT_LINK_MEMO_MAX = 1_000;
const shortLinkMemo = new Map<string, { destination: string | null; expiresAt: number }>();

/** `pathname`'s destination (`null`: a miss), from the memo or `read`; a failed or slow read throws. */
async function memoDestination(pathname: string, read: () => Promise<string | null>): Promise<string | null> {
  const now = Date.now();
  const memo = shortLinkMemo.get(pathname);
  if (memo && memo.expiresAt > now) return memo.destination;
  const destination = await withTimeout(read(), "short_link");
  shortLinkMemo.delete(pathname);
  if (shortLinkMemo.size >= SHORT_LINK_MEMO_MAX) shortLinkMemo.delete(shortLinkMemo.keys().next().value as string);
  shortLinkMemo.set(pathname, { destination, expiresAt: now + (destination ? SHORT_LINK_HIT_TTL_MS : SHORT_LINK_MISS_TTL_MS) });
  return destination;
}

/**
 * A page view of `/d/<alias>` or an event short link, answered here with one read (none within
 * the memo's minute): a hit is the 307 to its destination (an alias carries the visitor's query
 * minus `alias`, as its page does; an event's page carried none), a miss the site 404. A failed
 * or slow read returns `null` and leaves the request to the page, which reads again and
 * redirects or 404s.
 */
async function shortLink(request: NextRequest): Promise<NextResponse | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const { pathname, searchParams } = request.nextUrl;
  const segment = /^\/d\/([^/]+)$/.exec(pathname)?.[1];
  if (segment === undefined) return null;
  // The events' short links are static routes beside `/d/[alias]` (they win over it), not aliases.
  const event = podcastEventByShortPath(pathname);
  let target: string | null;
  try {
    const destination = await memoDestination(pathname, () =>
      event ? eventDestination(event, hasShowOnProxy) : aliasDestination(segment, lookupAliasOnProxy),
    );
    target = destination && (event ? destination : aliasTarget(destination, queryOf(searchParams)));
  } catch (error) {
    console.error("[proxy] short link lookup failed", { pathname, error });
    return null;
  }
  if (!target) return siteNotFound(request);
  // 307, not 308, and never cached by a browser or the CDN: an alias is re-pointable.
  const res = NextResponse.redirect(new URL(target, request.url), 307);
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}

/** podcastshaper.com (and podcastshaper.local in dev): the same host test as the matcher's `has`. */
const PODCAST_SHAPER_HOST = /^(?:.+\.)?podcastshaper\.(?:com|local)$/;

/**
 * The podcastshaper.com host: its homepage is the App Router nominate flow. Its root rewrites to
 * /nominate (query kept, so a shared podcastshaper.com/?podcast=… link lands on that step), and the
 * flow stays on this host: /nominate and its step routes (/nominate/comment, /pledge, /rally, …)
 * with their RSC fetches and Server Action posts. API routes (same backend) and assets go through;
 * everything else goes to dlogos.xyz (the flow's links out, a podcast or nomination page).
 */
function podcastShaper(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/") || pathname.startsWith("/_next/")) return NextResponse.next();
  if (pathname === "/" || pathname === "") {
    const url = request.nextUrl.clone();
    url.pathname = "/nominate";
    return NextResponse.rewrite(url);
  }
  if (pathname === "/nominate" || pathname.startsWith("/nominate/")) return NextResponse.next();
  return NextResponse.redirect(`https://dlogos.xyz${pathname}${search}`, 302);
}

/**
 * The investor pitch deck and the vision page are always behind the password, in every
 * environment: each page and the static file its rewrite serves (constants/passwordGatedPaths.ts,
 * any letter case, as Next matches rewrites). The visitor goes to /password-login (its
 * `verifySitePassword` Server Action sets the `site-access` cookie), which returns them to the page.
 */
function pitchGate(request: NextRequest): NextResponse | null {
  const { pathname } = request.nextUrl;
  if (!isPasswordGatedPath(pathname) || request.cookies.get(SITE_ACCESS_COOKIE)?.value === SITE_ACCESS_GRANTED) return null;
  const url = request.nextUrl.clone();
  url.pathname = "/password-login";
  url.search = `?redirect=${encodeURIComponent(pathname.toLowerCase())}`;
  const res = NextResponse.redirect(url);
  // Varies by the site-access cookie: never cached at the CDN, or a granted visitor gets the cached
  // redirect and bounces (next.config.js marks the paths no-store too).
  res.headers.set("Cache-Control", "private, no-store, must-revalidate");
  return res;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const host = (request.headers.get("host") ?? "").split(":", 1)[0].toLowerCase();
  if (PODCAST_SHAPER_HOST.test(host)) return podcastShaper(request);
  return pitchGate(request) ?? (await shortLink(request)) ?? (await missingProfile(request)) ?? NextResponse.next();
}

/**
 * The only requests the proxy sees (static strings: Next reads them at build time). Each entry is
 * pinned by `__tests__/proxyMatcher.test.ts`; the profile entry must list the same routes as
 * `constants/profileCatchAll.js` (the test derives it from there and fails on any drift).
 */
export const config = {
  matcher: [
    // podcastshaper.com: every path on the host, static assets aside.
    {
      source: "/((?!_next/static|_next/image|favicon.ico|.*\\.png$|.*\\.jpg$|.*\\.svg$).*)",
      has: [{ type: "host", value: "(?:.+\\.)?podcastshaper\\.(?:com|local)" }],
    },
    // The password gate: /pitch, /pitch.pdf, /vision, /vision.html in any letter case.
    "/([pP][iI][tT][cC][hH](?:\\.[pP][dD][fF])?|[vV][iI][sS][iI][oO][nN](?:\\.[hH][tT][mM][lL])?)",
    // A short link: its 307, or a real 404 when no alias answers.
    "/d/:alias",
    // The profile addresses: /profiles/<segment>, and every top-level segment that is not a route
    // (the username catch-all) and has no dot (a file is never a profile address).
    "/profiles/:segment",
    "/:username((?!home|podcasts|profiles|auth|nft-verify|logo|api|admin|search|new|faq|about|about-us|learn|password-login|metrics|terms|privacy|speakers|organizations|topics|explore|polls|campaigns|petitions|blog|pitch|one-pager|saylor-game|vision$|vision\\.html$|sitemap\\.xml|sitemap-static\\.xml|sitemap-podcasts\\.xml|sitemap-guests\\.xml|sitemap-speakers\\.xml|sitemap-blog\\.xml|sitemap-campaigns\\.xml$|_|404|500|offline|prototypes|podcasters|for-hosts$|for-guests$|sponsors$|for-beneficiaries$|episodes|embed|nominate|notifications|pledges|og$|spin$|swipe$|links$|nominations$|start$|d/|c/)[^/.]+)",
  ],
};
