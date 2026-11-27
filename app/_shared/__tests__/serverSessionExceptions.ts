import { SAVED_PAGES } from "@/app/_shared/lib/savedPages";

/**
 * THE RENDERS ALLOWED TO READ THE REQUEST, AND WHY (noServerSession.test.ts).
 *
 * Two kinds of page (CLAUDE.md §3 rule 5, docs/playbooks/caching.md §1, §3):
 *
 * - Static pages (no URL params), layouts and the shell read no cookies, headers or session: they
 *   are prefetched from the CDN, the same HTML for everyone. The viewer loads in the browser.
 * - Detail pages (`DETAIL_ROUTES`, every route with a saved page) are not prefetched: their viewer
 *   holes read the session on the server, inside their own `<Suspense>`, through the one module
 *   that does it (`app/_shared/lib/viewer/slots.tsx`). Nothing else in them reads the request.
 *
 * An entry below names one file and the request reads it may make beyond that; it never covers a
 * session read. A detail page's `generateMetadata` may read `searchParams` and the user agent to
 * pick its SEO / share image (the nomination page does; a podcast, profile or episode page's
 * `?t=` variants may later), each added here with its reason when it lands.
 */
export type ServerSessionException = {
  file: string;
  /** Labels from `noServerSession.test.ts`'s `READS`. */
  reads: string[];
  where: string;
  reason: string;
};

export const SERVER_SESSION_EXCEPTIONS: ServerSessionException[] = [
  {
    file: "app/(app)/podcasts/[slug]/guests/[xHandle]/page.tsx",
    reads: [],
    where: "generateMetadata",
    reason:
      "reads searchParams (`?t=`) so a shared link unfurls to the share image it names; never the session; detail pages are not prefetched",
  },
  {
    file: "app/(app)/podcasts/[slug]/episodes/[episodeSlug]/page.tsx",
    reads: [],
    where: "generateMetadata",
    reason:
      "reads searchParams (`?t=`) so a shared moment previews with its own title and moment card; never the session; the head streams on this detail page only",
  },
];

/**
 * The detail routes, as route paths with `[param]` segments (`/podcasts/[slug]/guests/[xHandle]`),
 * from `SAVED_PAGES`: a route with a saved page has URL params and is never prefetched.
 */
export const DETAIL_ROUTES: string[] = Object.values(SAVED_PAGES).map(({ route }) => route);

/**
 * The pages outside `SAVED_PAGES` whose viewer holes read the session on the server (route paths with
 * `[param]` segments; a `SAVED_PAGES` route needs no entry). Every page that belongs to one visitor reads
 * the viewer in server holes (docs/playbooks/page.md §6a, "Where the viewer is read"); each hole reads the
 * session inside its own `<Suspense>` (the same `ViewerSlot`). `/pledges` has one hole, `fit`, a sub-500 B
 * `<style>` of layout numbers (its pledges are read in the browser with the fan's token,
 * docs/routes/account-pages.md), and so has `/notifications` (its inbox is read the same way); `/home` renders the fan's dashboard regions (docs/routes/home.md); the
 * settings card (`/profiles/[slug]/edit`) and an event's responses (each `/responses`) are one hole each
 * (account-pages.md, events.md); `/c/[identifier]`, read per visit and never saved, renders the viewer's own
 * version of the page in one (catalyst-claim.md).
 */
export const VIEWER_FIT_ROUTES: string[] = [
  "/pledges",
  "/notifications",
  "/home",
  "/profiles/[slug]/edit",
  "/podcasts/[slug]/live/responses",
  "/podcasts/[slug]/events/[eventKey]/responses",
  "/c/[identifier]",
];
