/**
 * THE ONE PLACE THAT KNOWS WHICH ROUTES LIVE ON THE APP ROUTER.
 *
 * The App Router is the site, and the only router: every page is served from `app/` at its
 * real path. /admin is mounted as is (`app/(app)/admin`) until it is ported; the Pages prototypes
 * wait, unbuilt, in `legacy/to-port/`; the retired pages in `legacy/pages-router/`. A link to an App Router page is a soft `<Link>`;
 * anything else (a path with no App Router page) is a hard navigation.
 */

/** Real-path patterns that have an App Router page. Add a pattern when the page lands. */
const MIGRATED: readonly RegExp[] = [
  /^\/$/,
  /^\/home$/,
  /^\/explore$/,
  /^\/nominations$/,
  /^\/podcasts$/,
  /^\/speakers$/,
  /^\/nominate(\/(comment|backing-comment|pledge|boost|rally|done))?$/,
  /^\/podcasts\/[^/]+$/,
  /^\/podcasts\/[^/]+\/guests\/[^/]+$/,
  /^\/podcasts\/[^/]+\/episodes\/[^/]+$/,
  /^\/podcasts\/[^/]+\/(live|events\/[^/]+)(\/responses)?$/,
  /^\/profiles\/[^/]+$/,
  /^\/profiles\/[^/]+\/edit$/,
  /^\/polls$/,
  /^\/polls\/[^/]+$/,
  /^\/blog$/,
  /^\/blog\/[^/]+$/,
  /^\/notifications$/,
  /^\/pledges$/,
  /^\/pledges\/[^/]+\/(complete|update-card)$/,
  /^\/faq$/,
  /^\/terms$/,
  /^\/privacy$/,
  /^\/about-us$/,
  /^\/(for-hosts|for-guests|sponsors|for-beneficiaries|links|start)$/,
  /^\/learn\/(audience-driven-podcasting|how-to-nominate-podcast-guests)$/,
  /^\/auth\/(signin-with-google-callback|signin-with-x-callback|link-x-callback)$/,
  /^\/password-login$/,
  /^\/d\/[^/]+$/,
  /^\/c\/[^/]+$/,
  /^\/(spin|swipe)$/,
  /^\/admin$/,
];

function pathOnly(href: string): string {
  const end = href.search(/[?#]/);
  return end === -1 ? href : href.slice(0, end);
}

/** True when `href` (a canonical site path, query/hash allowed) has an App Router page. */
export function isMigrated(href: string): boolean {
  const path = pathOnly(href);
  return MIGRATED.some((pattern) => pattern.test(path));
}

/** `soft` — a normal `<Link>` between App Router pages; `hard` — an `<a>` to a
 *  Pages route (or anything that isn't a site path). */
export function linkKind(href: string): "soft" | "hard" {
  return href.startsWith("/") && !href.startsWith("//") && isMigrated(href) ? "soft" : "hard";
}

/**
 * EVERY APP ROUTER PAGE WITHOUT URL PARAMS, CLASSIFIED (`staticPageRegistry.test.ts` fails on a
 * page missing here or an entry with no page). The class decides whether links prefetch it
 * (docs/playbooks/caching.md §4, §7):
 *
 * - `static`: built at deploy (or daily): one prerendered artifact on the CDN, so a prefetch is a
 *   cache hit and starts no server render. Links prefetch it.
 * - `viewer`: about the signed-in viewer; rendered per request. No prefetch.
 * - `flow`: a step of a flow. `prefetch` says whether its shell is static enough to prefetch;
 *   `"next-step"`: no link prefetches it, only the step before it, once it knows the exact URL the
 *   fan goes to next (`useNextStepPrefetch`, the whole page).
 * - `excluded`: not a page links lead to, or outside the deploy rule; `reason` says which.
 *
 * Detail pages (a nomination, podcast, profile, episode, blog post, poll) have URL params and are
 * not here: a prefetch of one would render it.
 */
export type PageClass =
  | { kind: "static" }
  | { kind: "viewer" }
  | { kind: "flow"; prefetch: boolean | "next-step"; reason: string }
  | { kind: "excluded"; reason: string };

const STATIC = { kind: "static" } as const;
const VIEWER = { kind: "viewer" } as const;
const NOMINATE_STEP = {
  kind: "flow",
  prefetch: "next-step",
  reason:
    "a later step of the nominate flow: no link prefetches it; the step before it prefetches the exact next page, holes and all, once its data is in (`useNextStepPrefetch`, docs/routes/nominate.md pillar 8). The root layout prefetches the bare shells of /comment, /pledge, /rally and /boost (`ROOT_SHELL_PREFETCH`): a CDN hit each, reused by every `?…` link",
} as const;

export const PAGE_CLASSES: Readonly<Record<string, PageClass>> = {
  "/": STATIC,
  "/explore": STATIC,
  "/nominations": STATIC,
  "/podcasts": STATIC,
  "/speakers": STATIC,
  "/about-us": STATIC,
  "/for-hosts": STATIC,
  "/for-guests": STATIC,
  "/sponsors": STATIC,
  "/for-beneficiaries": STATIC,
  "/links": STATIC,
  "/start": STATIC,
  "/faq": STATIC,
  "/terms": STATIC,
  "/privacy": STATIC,
  "/learn/audience-driven-podcasting": STATIC,
  "/learn/how-to-nominate-podcast-guests": STATIC,
  "/blog": STATIC,
  "/polls": STATIC,
  "/home": VIEWER,
  "/notifications": VIEWER,
  "/pledges": VIEWER,
  "/auth/signin-with-google-callback": VIEWER,
  "/auth/signin-with-x-callback": VIEWER,
  "/auth/link-x-callback": VIEWER,
  "/nominate": {
    kind: "flow",
    prefetch: false,
    reason:
      "a static shell, but a link carries query-string state (the pair, back=), and Next prefetches a page that reads searchParams at runtime (next-router-prefetch: 3, private, no-store): a server render per link (measured, docs/routes/nominate.md). The bare path's shell is prefetched once from the root layout instead (`ROOT_SHELL_PREFETCH`): a CDN hit, reused for every link",
  },
  "/nominate/comment": NOMINATE_STEP,
  "/nominate/backing-comment": NOMINATE_STEP,
  "/nominate/pledge": NOMINATE_STEP,
  "/nominate/boost": NOMINATE_STEP,
  "/nominate/rally": NOMINATE_STEP,
  "/nominate/done": NOMINATE_STEP,
  "/spin": { kind: "flow", prefetch: false, reason: "a per-visit draw" },
  "/swipe": { kind: "flow", prefetch: false, reason: "a per-visit deck" },
  "/password-login": { kind: "excluded", reason: "the password gate, reached by redirect" },
  "/d/beyond-tomorrow": { kind: "excluded", reason: "a campaign page, outside the deploy rule (docs/playbooks/caching.md §4)" },
  "/d/beyond-tomorrow-debate": { kind: "excluded", reason: "a campaign page, outside the deploy rule (docs/playbooks/caching.md §4)" },
  "/prototypes/speakers": { kind: "excluded", reason: "a prototype" },
  "/admin": { kind: "excluded", reason: "the admin dashboard, mounted as is until it is ported (legacy/to-port/README.md)" },
};

/** True when a link to `href` (query and hash ignored) should prefetch: its page is built at deploy. */
export function prefetchable(href: string): boolean {
  const page = PAGE_CLASSES[pathOnly(href)];
  return page?.kind === "static" || (page?.kind === "flow" && page.prefetch === true);
}

/**
 * True when a step may prefetch `href` as the page the fan goes to next (`useNextStepPrefetch`, the
 * one exception to rule 9): its target must be a flow step classified `"next-step"`. Anything else
 * the step might lead to (a caller's `back=`, an exit out of the flow) stays off.
 */
export function nextStepPrefetchable(href: string): boolean {
  const page = PAGE_CLASSES[pathOnly(href)];
  return page?.kind === "flow" && page.prefetch === "next-step";
}
