# Playbook: caching

Cache Components + Partial Prerendering for every App Router page. The mechanics behind
CLAUDE.md §3 rules 5, 6 and 9. Decisions recorded here were taken 2026-10-08/09; the platform
facts were checked against the installed Next docs (`node_modules/next/dist/docs`, 16.3.6; Next is
16.4.2 since 2026-10-16) and a production-mode reproduction.

Status: `cacheComponents` and `partialPrefetching` are on (PR 4); `experimental.cachedNavigations`
is off (2026-10-20, §7 "Revisits"). Every segment not yet converted exports `instant = false`; a
page's own PR removes it and resolves its insights.

## 1. Two kinds of page, and the platform facts

**Static pages** (no URL params: the landing, `/explore`, `/podcasts`, `/speakers`, the marketing,
legal and learn pages, built at deploy; `/polls` and `/blog`, built at deploy and daily; the landing
rebuilt every 5 minutes) are
prefetched from the CDN and need no server render per visit. Their shell is identical for
everyone, and nothing in them reads cookies, headers or the session. The viewer loads in the
browser through one Server Action, only when the hint cookie says signed in, with a skeleton
while it is pending (§3). Live counts are the only per-request holes; the landing has none (§4):
a page with a hole is resumed by a function on every visit, and it hydrates only once that
response ends, because the page's RSC payload comes with it.

**Dynamic pages** (detail routes with params: a nomination, podcast, episode, profile, poll, blog
post) are not prefetched (§7). The server reads the session in viewer holes and streams the
finished component, skeleton first and then the visitor's real version, in the same response
(§5). A signed-in visitor never sees the signed-out version first: no flicker, no swap.

The facts both rest on:

- **The static shell is prerendered and served from the CDN.** Everything outside a Suspense
  boundary that reads no request data, plus every `use cache` result with a long enough
  lifetime, is in it. Browsers get it before any function runs.
- **Nothing sits ahead of the CDN for every page:** `proxy.ts` runs only on the routes whose check
  needs it ([auth playbook](../features/auth/playbook.md#the-proxy), "The proxy").
- **Request data makes a route dynamic.** `cookies()`, `headers()`, `params`, `searchParams`
  read outside a Suspense boundary block the shell. Inside a boundary they stream.
- **A URL's saved page is one artifact.** After an unlisted URL's first visit (with
  `generateStaticParams` present, §4) Next renders the full page in the background and saves
  it: cached components filled in, live holes left as their fallbacks. It
  re-renders whole at the shortest `cacheLife` inside it.
- **Plain `use cache` is per-instance memory at request time.** On Vercel it rarely survives
  between requests. Its value is what it puts into the prerendered shell and the saved page.
  `use cache: remote` (Vercel Runtime Cache, billed per operation) is **not used**.
- **A saved page's holes read its cached values from the resume data cache, never the database.**
  The resume of a saved page re-renders the page's whole RSC tree to stream its live and viewer
  holes; each `use cache` read in it is answered from the cache entries saved with the page. Next
  16.3.6 with `partialPrefetching` swapped that cache for an empty one on every resume, so every
  request re-ran every cached body of the page against the database (the shell's rankings and
  saved-page picks, the page's entity and content bundles) and, after a write, streamed values the
  saved HTML did not have (React #418). Fixed in 16.4.0. Measured 2026-10-16 on Vercel (functions
  iad1), warm hits: service reads per resume landing 44 → 7, profile 25 → 1, nomination 24 → 5;
  resume first byte (median of 7, from Dhaka) `/` 2.67 → 0.97 s, nomination 3.58 → 1.12 s, podcast
  1.95 → 1.19 s, profile 1.86 → 1.03 s, episode 1.58 → 0.93 s. Check on every Next upgrade: with
  `NEXT_PRIVATE_DEBUG_CACHE=1` (and `cacheMaxMemorySize: 0`, as on Vercel) a warm hit of a saved
  page logs no `use-cache: registering as … invocation leader` line.
- **Arguments must be serializable**; a cached function cannot read `cookies()`/`headers()`
  anywhere below it; JSX children pass through without joining the key.
- **A thrown error is not cached, and its message is sanitized in production.** Do not use a
  thrown error to say "missing": return `null` and call `cacheLife(MISS_LIFE)` for that result
  (`app/_shared/lib/nullOnFailure.ts`: refreshed after 30 s, never a 404 held five minutes), the
  tier's profile otherwise.
- **A miss on a page built at deploy must not expire in under 300 s.** Next drops a `"use cache"`
  entry whose `expire` is below `MIN_PRERENDERABLE_EXPIRE` (300 s) between the cache-warming and the
  final prerender, and the build logs "Unexpected cache miss after cache warming phase during
  prerendering" (measured 2026-10-16: the podcast gate's miss on the saved live-event page, whose
  show demo and dev data lack). Cache a miss as `MISS_LIFE` (`{ stale: 30, revalidate: 30,
  expire: 300 }`); `"seconds"` is only for a failed read.
- **An error thrown inside `use cache` during `next build` fails the prerender**, even when the
  caller catches it (measured: PR 11's demo build; a footer read failing `/auth/link-x-callback`).
  So every cached body runs its read through `nullOnFailure` (`app/_shared/lib/nullOnFailure.ts`):
  a throw, or a read past 30 s (inside the build's cache-fill timeout), is logged and returns
  `null` with `cacheLife("seconds")`. The shortest lifetime in an entry wins, so a successful read
  keeps the body's tier. At build the seconds-lived entry is a per-request hole (under the
  section's Suspense boundary); at request time the loader turns `null` into its designed failure:
  the empty shape, `unavailable`, or a throw outside the cache to the region's error boundary.
  Where `null` is also an answer (a gate's miss), the body boxes it (`{ row: null }`). A read that
  falls back inside itself (a section's stand-in, the og chain's default image, /spin's pool as
  built) reports it instead of hiding it: the service says so in its answer (`failed`), the body
  returns `degradedIf(value, failed)`, and `nullOnFailure` serves the `Degraded` value to this
  request and holds it for seconds, never for the tier. A persona
  page's empty or unusable answer is held the same way (`Unusable` + `usable`,
  `app/(standalone)/_audience/media.ts`). `cachedReadsHold.test.ts` fails on a cached body that
  does neither.
- **An inner seconds-lived entry does not shorten an outer cache that sets its own `cacheLife`**
  (Next keeps the explicit lifetime). A cached component that renders cached reads reads them
  first and calls `cacheLife("seconds")` itself when one failed (`BuiltPicker`, the nominate picker and the landing hero).
- **A failed read never saves a page.** While a URL's own page is saved at runtime (after its first
  visit, or on revalidation), a failed or degraded cached read throws instead of holding `null`
  (`nullOnFailure`; the render is marked by `markRenderKind`, `app/_shared/lib/renderKind.ts`, called
  in the root layout and the nomination page's first wave): the save is discarded, the URL keeps its
  fallback shell or its previous saved page, and the next visit tries again. Only the build holds a
  failure for seconds (a per-request hole, above). A read whose stand-in shows nothing on the page
  (the og chain, `app/_shared/share/ogImage.ts`) passes `{ inSave: "hole" }`. Why: Next leaves a
  seconds-lived entry out of a runtime save, so the page kept its tier's lifetime with that region a
  hole; an omitted entry does not shorten a saved page.
- **A read still running when a prerender completes is aborted**, and an uncached `fetch` there
  rejects with "fetch() rejects when the prerender is complete". Every loader catch block calls `unstable_rethrow(error)` (from
  `next/navigation`) before it logs or degrades, so Next's own abort, dynamic-usage,
  `notFound()` and `redirect()` errors pass through instead of being logged as failures. The
  Supabase client returns that abort as a plain `{ message }` error, which `unstable_rethrow`
  does not recognize: `rethrowNextErrors` (`app/_shared/lib/loaderUtils.ts`) checks for it too.
  A live hole, viewer holes included, calls `connection()` before its first read: a saved-page
  render, or a runtime prerender (a runtime-shell prefetch; until 2026-10-20 also the one
  `cachedNavigations` ran after every render), can read the cookie store, and the reads it starts
  are then aborted.
- **A server session read awaits `connection()` first; the chokepoint does it.** A runtime
  prerender that carries the identity cookie (a signed-in visitor's runtime-shell prefetch of a saved
  page, reproduced on `next start`; the per-URL save a signed-in first visit starts, seen in the demo
  logs) resolves the cookie store, and verifying the token reads the clock (its expiry): Next aborts
  the prerender ("used `Date.now()` while prerendering"), the prefetch fails and the save is
  discarded, so later visitors keep the slower fresh render. `readSessionViewer` (`app/_shared/lib/viewer/session.ts`), the only
  session read in a render, awaits the cookie store, then `connection()`, then verifies the token,
  so every viewer hole, today's and any new one, is covered (`session.prerender.test.ts`). The
  cookie store stays first: the build prerender still sees the route read cookies, so the prefetch
  hints do not change (`connection()` first turned the podcast route's runtime-shell prefetch into
  the static one §7 rejects, measured 2026-10-22). The same holds for any other
  request-only, non-deterministic value (`Date.now()`, `new Date()`, `Math.random()`,
  `crypto.randomUUID()`) read outside `"use cache"` in a render: `connection()` first.
- **Client cache**: `cacheLife.stale` (minimum 30 s) sets how long the browser reuses a piece
  on navigation; under 5 minutes it is excluded from the prefetched shell. The per-request parts
  (live and viewer holes) are reused for `staleTimes.dynamic` (5 min, `next.config.js`) on a link
  back to a page already shown, and always on Back/Forward (§7, "Revisits"). A reload never uses
  the client cache; it is instant only because the shell comes from the CDN.
- **Bots**: browsers and Googlebot are streamed. HTML-limited bots (Next's list plus our AI
  crawlers) skip the shell and get the whole render before the first byte, blocking metadata
  and real 404s; sections still arrive as React's hidden blocks (page playbook §10, §14).
- **Nothing survives a deploy**: shells, saved pages and entries are rebuilt from cold.
- **Shells that read cookies are per session**, cached only in that browser, never on the CDN,
  and a prefetch of one is a server render. So no static page, layout or shell reads the session
  (§3); a detail page reads it only inside its viewer holes, below the shell (§5).

## 2. Tiers

Every component belongs to exactly one tier, declared through the profile registry
(the custom `cacheLife` profiles in `next.config.js`). No inline
lifetimes, no inline `cacheLife("hours")`.

| Tier | Profile | Examples | Lives in | Refreshed by |
|---|---|---|---|---|
| static | none needed | layout, frames, copy, skeletons | the App Shell | a deploy |
| deploy | `deploy` (`max`: revalidate 30 d; the browser reuses it 1 h, `stale` 3600, §11) | every page without URL params: `/`, `/explore`, `/podcasts`, `/speakers`, `/about-us`, `/for-hosts`, `/for-guests`, `/sponsors`, `/for-beneficiaries`, `/faq`, `/terms`, `/privacy`, `/learn/*`, `/blog`, `/polls` | built at deploy | a deploy (or 30 days) |
| entity | `entity` (5 min) | above the fold: hero, names, photos, description, tags, page config, sponsors | the saved page | time |
| content | `content` (5 min) | below the fold: leaderboards, voices, suggestions, topics, related; the landing's counts, tickers and activity feed | the saved page; the landing's HTML | time (the landing: rebuilt in the background) |
| daily | `daily` (revalidate 1 d) | `/polls`, `/blog` | built at deploy | a day, or a deploy |
| live | none; uncached | vote, pledge and boost counts, supporters, the side rail | a Suspense hole, read per request | each request; a link back within 5 min reuses the browser's copy (§7, §11) |
| viewer | none; uncached (one exception: the shell's chrome, kept in the viewer's own browser, §11 "Browser tier") | voted state, voter #, favorites, signed-in chrome, the fan dashboard | static pages and the shell: the browser, one hint-gated Server Action (§3); detail pages: server viewer holes (§5) | each request; detail pages' holes as live; a write, sign-in or sign-out clears the browser's copy (§7); the shell's kept chrome: drawn at once, revalidated by the call after 30 s (§11) |

Entity and content share a lifetime today; they stay separate tiers because they answer
different questions (what the page is about vs what people did on it) and will diverge.

Declaring a tier:

```ts
// _lib/loaders.ts
export const loadHero = cache(async (podcastSlug: string, nomineeSlug: string) =>
  (await loadHeroCached(podcastSlug, nomineeSlug)) ?? EMPTY_HERO);

async function loadHeroCached(podcastSlug: string, nomineeSlug: string) {
  "use cache";
  cacheLife(PROFILES.entity);
  // null on failure, held for seconds (§1)
  return nullOnFailure("hero", async () => unwrapServiceResult(await getNominationHero(db, { podcastSlug, nomineeSlug }), "hero"), {
    page: "nomination",
    podcastSlug,
  });
}
```

React `cache()` outermost (in-request dedupe), the cached body inside with its read in
`nullOnFailure`, the degrade-to-empty fallback outside the cache. Cache data (the loader) by default; cache a component only for
a hero-sized piece whose render is expensive and whose props are a few primitives.

## 3. The static shell

- **Layouts and `AppShell` read no request data.** Both chrome frames (signed-in sidebar and
  top bar; signed-out site nav) are in the static HTML. `{children}` never sits inside a
  viewer-dependent branch.
- **Which frame shows is decided before first paint** by an inline script in the root layout
  that reads a readable hint cookie and sets `html[data-auth="in"|"out"]`; CSS shows the
  frame, sets the content margin and forces the light theme signed out. The hint is a layout
  signal, never a security check. It is set and cleared beside the identity cookie in
  `utils/serverIdentity.ts`, with the same lifetime.
- **Who reads the session** (`noServerSession.test.ts`): Server Actions, and a detail page's
  viewer holes through the one module that does it (`app/_shared/lib/viewer/slots.tsx`, inside
  the `<Suspense>` each `ViewerSlot` renders; only detail routes, derived from `SAVED_PAGES`, may
  render it, and the pages listed in `VIEWER_FIT_ROUTES`: the pages that belong to one visitor and read
  the viewer in server holes, `/c/[identifier]`, and the skeleton-fit holes of the pages whose read only
  the browser can authorize, [page.md](page.md) §5, §6a). Layouts, the shell, static pages and `generateMetadata` never do, so a
  static page's prefetch is a CDN hit (§7) and its render does no per-session work.
- **The viewer's own chrome** (avatar, menu, bell, favorites, admin menu, view-as-fan banner) is a
  set of client slots (`viewerSlots.tsx`) over `ViewerProvider`, mounted once in `AppShell`.
  After hydration, **only when the hint cookie says signed in**, it calls ONE Server Action,
  `loadViewerAction`, which returns the shell's viewer (display, admin flag, view-as-fan, unread
  count, and the sidebar favourites as a promise that streams after the rest). Each slot shows a
  skeleton of its final size until then, unless the browser tier draws its last answer at once
  (§11, "browser tier"). A visitor the hint says is signed out makes **no viewer
  call**: the signed-in chrome holding those slots is hidden before first paint, and the provider
  is `out` at once. The one stale case is a signed-in hint whose session expired or was revoked:
  the answer corrects the frame and clears the hint. It asks again, by the same rule, on sign-in
  and sign-out (`refreshViewer({ shell: true })`, fired by `SignInDialog` and `SignOutButton`) and
  after favourite changes (the stars' writers fire a window event; a page's `data-action` star or
  heart returns `favoritesChanged`, which the click host turns into `FAVORITES_CHANGED_EVENT`). A
  page outside the shell that shows nothing of the viewer checks a signed-in hint with
  `AuthHintCheck` (one boolean action, `loadSignedInAction`: the session, no database read; nothing signed out).
- **Below md, both frames share one bottom tab bar** (`islands/MobileTabBar.tsx`,
  `mobileTabBar.module.css`): Discover (`/explore`, also lit on `/home`), Nominate (`/spin`, outside
  the shell, mounts the bar itself in its dark tone), Search (opens `SearchOverlay` from the bar,
  which stays over the sheet) and Notifications (signed out, or without a deep sign-in, a tap opens
  `SignInDialog`). It reads the path behind a `<Suspense>` (no tab lit in the fallback) and the
  viewer (`useViewer`: the unread badge from `useLiveUnread`, whose one realtime channel the top
  bar's bell shares). It shows on every page of the shell. While it shows, `--tab-bar-h`
  (`styles/app.css`) is the room it takes: a section nav pinned to the bottom pads by it, so its
  background runs under the pill, and the nomination's Vote bar adds it to its offset. A spacer
  after the footer holds the bar's room plus those bars'. On a page with a section nav (a visible
  `[data-section-nav]`; a page left behind stays mounted under React's hidden Activity,
  `display: none !important`, and is skipped), both top bars lead with a back arrow
  (`TopBackButton`), which presses the section nav's own `BackLink`. The signed-in phone top bar is
  the menu (the hamburger opens the menu sheet), the wordmark and the viewer's avatar (photo, else
  initials, `BarProfileLinkSlot`), straight to their profile; signed out, the bar keeps its menu and Sign
  in, with no search icon. Search
  (`SearchOverlay`) is one component at every width: on a phone (`max-md:` classes) it is a
  full-screen sheet with the same sections and results as a list (48px rows, filter chips, no
  keyboard hints); the ⌘K modal above md is unchanged.
- **The shell's chrome and the sidebar favourites are kept in the viewer's browser** and drawn
  at once on a reload, then revalidated by the call: what may be kept, its key and owner, when it
  is drawn and cleared, the favourites' stamp claim and the optimistic stars are §11, "browser
  tier". Earlier measurement (demo, local `next start`): the stamp claim drops a reload's viewer
  answer from the lists (922 B with one favourite) to the claim's confirmation (566 B), no list
  query.
- **The hint is kept in line by the viewer**: `ViewerProvider` clears a signed-in hint whose
  session is gone, and repairs a missing one when the browser holds a stored user (asked once per
  session); `/home` clears a stale one before sending the visitor back to `/`
  ([auth playbook](../features/auth/playbook.md)).
- **A browser-loaded viewer spot on a static page**, and every other viewer rule (what shows
  before the viewer is known, splitting a viewer-dependent component): [page.md](page.md) §6a.
- **`generateMetadata` exceptions** (`app/_shared/__tests__/serverSessionExceptions.ts`, each
  with its reason): a detail page may read `searchParams` and the user agent to pick its SEO and
  share image, never the session. Today the nomination page picks its share image per visitor or
  crawler type from the user agent. Podcast, profile and episode pages may later pick theirs from
  query params (`?t=` variants, moment links) the same way; each is added there when it lands.
- **Per-deployment facts** (pledging on this host) come from env vars (`DEPLOYMENT_HOSTNAME`),
  never `headers()`.
- **The 404s** read no request data: `global-not-found.tsx` mounts `AppShell` (via
  `ShellNotFound`) as a route of its own; the root `not-found.tsx`, rendered into every route, is
  the body only (page playbook §12).
- Files: `app/(app)/_components/shell/AppShell.tsx` (both frames, `SIGNED_IN_ONLY` /
  `SIGNED_OUT_ONLY` wrappers, the content column), `viewerSlots.tsx` (every shell viewer slot),
  `app/_shared/lib/viewer/` (`session.ts` the one session read, `actions.ts` `loadViewerAction`,
  `slots.tsx` the detail pages' `ViewerHoles` + `ViewerSlot`, `holes.ts`, `reads.ts`,
  `favorites.ts`, `refresh.ts`), `app/_shared/islands/viewer/` (`ViewerProvider`, `keptViewer.ts`
  the browser tier (§11), `ViewerView`, `ViewerSwap`),
  `utils/authHint.ts` (cookie, head script, signed-out light script), `app/providers.tsx`
  (forced light from `html[data-auth]`; the pledging gate seeded from `lib/pledging/deployment.ts`).
- Without `cacheComponents` a `cookies()` read anywhere still makes the route dynamic; the
  shell becomes a real static shell when the flag is on.
- `/` is the static landing for everyone; its first node (`HOME_REDIRECT_SCRIPT`) sends a
  visitor the hint says is signed in to `/home`, the fan dashboard, before the landing renders
  (`/home` clears a stale hint, so it never loops). Signed-in navigation links to
  `/home` directly: every `SiteLink` to `/` is a `HomeLink`, `/` in the static HTML and, after
  hydration, `/home` (not prefetched) when the hint says signed in, so no signed-in prefetch meets
  the redirect ([page.md](page.md) §11). A typed or shared `/` is one redirect.

## 4. Saved pages for routes with params

A detail route (podcast, episode, profile, nomination, blog post, poll, event) exports
`generateStaticParams` returning **one real slug** (or pair). That single entry turns on the saved-page path for every other
URL: first visit gets the App Shell and streams, Next renders and saves the full page in the
background, the next visitor gets it from the CDN, and it refreshes every 5 minutes while
visited. Without the export Next renders the route per request and only the generic shell is
cached.

**When the saved page lands** (measured on Vercel, 2026-10-21): the adapter upgrades a fallback-shell
URL to its own saved page 2–5 s after its first visit; it then refreshes every 300 s while visited and is
dropped after 86,400 s without one (the `entity`/`content` profiles). On a fallback shell the resume
starts 250–500 ms after the shell, mostly Vercel's own time before Next's handler runs (200–660 ms per
request; the proxy's ≈190 ms is gone for every route outside its matcher). Measure a revisit only after that delay:
`npm run check:reveal -- <url> --runs=2 --gap=6000`.

**On that first visit the hero comes in the resume, and stays there** (investigated 2026-10-22, Next
16.4.2; production's full SSR shows it 0.6–1.3 s sooner, round 6 measure). The code-only options, and
why none is taken:
- *The hero's data in the shell for an unlisted URL*: impossible. The fallback shell is prerendered
  with the route's params unknown (`fallbackRouteParams`), so anything keyed by them, the hero first,
  postpones to the resume. `ensureStatic = "shell"` (§7) changes the App Shell a link prefetches, not
  this: a local demo build, before → after, hard load of unlisted URLs, hero after the shell's first
  chunk: nomination +178 → +74 ms, podcast +71 → +19 ms, profiles +50 / +84 → +36 / +31 ms, the hero
  in the resume both times (local times on a shared machine: noise, no structural change).
- *A per-URL shell on the first request* (block until the URL's own static shell, then resume):
  Next serves that only when the fallback shell is empty (`resolveFallbackMode` →
  `BLOCKING_STATIC_RENDER`, `next/dist/build/index.js`), i.e. a params read above every boundary
  with `instant = false`. That empties the App Shell the root prefetch hands the router (a tap would
  show only the bar again), makes the first byte wait for every cached region, not only the hero, and
  breaks CLAUDE.md §3 rule 7. Rejected.
- *`ensureStatic = "navigation"`* (wait for the complete static page): fails the build on any uncached
  read even inside `<Suspense>`, and every detail page has live and viewer holes. Not possible.
- What is left is platform time before the resume (a regional CDN miss reading the fallback shell
  and its postponed state, the resume's start, a cold function, the first connections), outside the
  code; the pool warm-up and the two-wave rule work on the last two. On the profile route the proxy
  still runs before the CDN for page GETs (its real 404, `docs/features/auth/playbook.md`): dropping
  `/profiles/:segment` from the matcher saves that hop at the cost of a soft 404, the engineer's call.

The build policy: pages without params are built in full at deploy, `/home` is dynamic, and
each detail route builds exactly **one** page, never more. `SAVED_PAGES`
(`app/_shared/lib/savedPages.ts`) is the one registry: each entry is the route and a `params()`
that the page's `generateStaticParams` returns.

**The rule (2026-10-16): every route with URL params whose content is the same for everyone has a
`SAVED_PAGES` entry, and its one page is picked by a query at build time, never a fixed sample**
(decided 2026-10-15, because slugs differ between production, staging and previews). The pick is
the most popular page, else the most recent, through the reads the pages and indexes already use
(on Drizzle):

| Entry | Route | Picked |
|---|---|---|
| `podcast` | `/podcasts/[slug]` | the most-voted show (`rankedPodcasts`, `discovery.ts`) |
| `nomination` | `/podcasts/[slug]/guests/[xHandle]` | the most-voted pair (`rankedNominations`) |
| `profile` | `/profiles/[slug]` (and `/edit`) | the most-voted nominee with a slug (`rankedSpeakers`) |
| `episode` | `/podcasts/[slug]/episodes/[episodeSlug]` | the newest episode of the most-voted show that has one (`newestEpisode`) |
| `blogPost` | `/blog/[slug]` | the newest published post: posts have no read count (`readBlogIndex`, the index's first card) |
| `poll` | `/polls/[slug]` | the most-voted open poll, else the most-voted decided one (`readPublicPolls`, the board's order) |
| `liveEvent` | `/podcasts/[slug]/live` (and `/responses`) | the live panel's show, at the first of its event's slugs this database has (`readPodcastGate`) |
| `namedEvent` | `/podcasts/[slug]/events/[eventKey]` (and `/responses`) | the most recent named event (`constants/podcastEvents.ts`, by `endsAt`), the same way |

A pick that fails, finds nothing or takes over 15 s (`pickSavedPage`) builds `SAMPLE`
(`__saved-page-sample__`) instead and logs a warning: no page has that slug, so the build
prerenders the route's not-found page and still builds the route's App Shell, which is what the
saved-page path needs. A sentinel, not an empty list: Cache Components fails the build on an empty
`generateStaticParams`. `next build` lists the chosen page under each route. `SAVED_PAGES_FORCE_SAMPLE=1` makes every pick
build its sample (a build-time check that each not-found sample prerenders: one that reads uncached
data fails the build; run it locally as a demo build, no CI job runs it); never set it in a deployed environment.

The exceptions, each named in the tests (`savedPages.test.ts`, `NOT_SAVED` in
`staticPageRegistry.test.ts`):

- **Per-viewer screens** (`viewerScreen`): `/pledges/[id]/complete` and `/pledges/[id]/update-card`
  build the nil UUID, no one's pledge, on purpose: the shell is the frame and the skeleton, the
  pledge is read in the browser, so nothing saved is private.
- **No saved page**: `/c/[identifier]` (the catalyst page reads per request: its words follow the
  link and its counts are live), `/d/[alias]` (a short link: a redirect with no body) and
  `/prototypes/speakers/[speaker]` (a preview-gated, noindex demo with its speakers in code).

Verified 2026-10-09 on 16.3.6 (`next start`): with one `[a]/[b]` pair listed, a URL whose
params were both unlisted was saved after its first visit with the cached hero filled in and
the live hole left as its fallback; the second visit served the saved HTML with the same
render timestamp. Confirm once on a Vercel preview during the nomination pilot.

**Pages without params are built at deploy and never invalidated.** `/`, `/explore`,
`/podcasts`, `/speakers`, the marketing pages (`/about-us`, `/for-hosts`, `/for-guests`,
`/sponsors`, `/for-beneficiaries`, `/links`), `/faq`, `/terms`, `/privacy` and `/learn/*` read
everything through the deploy tier (each is `static` in `PAGE_CLASSES`, `app/_shared/lib/routes.ts`;
`staticPageRegistry.test.ts` keeps it free of request reads), so `next build` renders them whole and the CDN serves that HTML until the next deploy. No time-based refresh,
no tags. Only counts that must be live are holes, each in its own `<Suspense>` with a skeleton;
viewer data (signed-in chrome, the fan's own votes and favourites) is read in the browser (§3). A section that must
show content newer than the last deploy (a new post, a new poll) is named in the route doc and
uses the content tier (5 min) for that section only. Decided per page (2026-10-10): `/polls` and
`/blog` are built at deploy and refreshed daily (`daily` profile), so a new poll or post appears
within a day; on `/explore`, `/podcasts` and
`/speakers` the lists are built at deploy and the vote counts on each card are live holes. The
landing (2026-10-16) has no hole: its cards' and trending rows' counts, the cards' tickers and the
activity feed are content tier (`loadLandingNumbers`, `loadSignalActivity`), so `/` is `○` and is
rebuilt in the background every 5 minutes, and every visitor gets it whole from the CDN
([home.md](../routes/home.md), "First paint"). `/d/*` (nomination short links and the
`/d/beyond-tomorrow*` campaign pages) is outside this rule. A card's live hole carries only its
own key and asks a request-scoped batch (`app/_shared/lib/liveBatch.ts`), so a page of holes is a
few reads and no hole serializes the page's list. A link into the nominate flow states which step a
vote opens (the pair's pledge offer, `app/_shared/lib/pledgeOffers.ts`): a page that reads its list
at the content tier or per request reads the offers inside the statement that reads the list, never
in a read after it (services.md §4, two waves): a detail page's board, the episode's follow-ups and
`/home`'s suggestions carry each row's offer facts as columns (`pledgeOfferPairColumn`,
`pledgeOffersColumn`, `services/pledges/beneficiaryReads.ts`), a catalyst page's lead rides in its head,
and the landing reads them beside its numbers; a list built at deploy reads them in its cards' Vote
holes, through the same kind of batch (`FlowVoteLink`), and the Vote pends until then. A deploy-tier read that fails during the build
turns its section into a per-request hole instead of baking an empty one in
(`app/_shared/lib/deployRead.ts`). A page's revalidate is its shortest lifetime, the App Shell's
included, so the shell's own reads (the footer's strip and constellation,
`app/_shared/sections/siteFooter/loaders.ts`) are in the deploy tier too: `next build` lists the
deploy-tier pages with a 30-day revalidate (`30d`/`1y`), `/` with its numbers at `5m` (2026-10-16;
`1d` from PR 11, for its daily posts). Viewer pages (`/home`, `/notifications`, the settings page, an event's
responses) are a static shell holding a skeleton; their content comes from the page's Server
Action after hydration (`ViewerView`). `/pledges` is a static shell: its dashboard loads through
the page's Server Actions with the fan's Supabase token (each card's skeleton, or the signed-out
notice, picked before paint by the hint). `/spin` and `/swipe` are static shells whose pool or deck
is a content-tier read (`/spin`'s arena with no boundary, a page-local exception: [spin](../routes/spin.md);
its pinned shows' check a `deploy`-tier body inside the pool read); a page's own Spin and Swipe read theirs the same
way, keyed by the page's subject. `/nominate`'s picker (and the landing hero) is built at deploy with nothing picked and is the same for every URL; the URL's picks, tabs and searches are applied in the browser through the picker's Server Actions (a mark: entity; the pair's count and faces: live; another list: deploy or content), never by a server render of the picker ([nominate](../routes/nominate.md)); on `/nominate` the pair of the URL the page is served for streams with the page instead, in small per-request holes passed through the cached picker as slots (its marks: entity; its count and faces: live); each `/nominate` step is its own static route, and a
signed-in fan's own parts load in the browser, hint-gated (`ViewerSwap` with the part's skeleton).

**The App Shell's site-wide reads** (2026-10-21; the rule: [services.md](services.md) §4, rule 7).
One deploy-tier statement carries every read the layouts make; each region reads its part through
its own deploy entry. No tags (§6): a deploy refreshes them.

| Entry | Tier / lifetime | Parts (one statement, `getDiscoveryBundle`) | Read by |
|---|---|---|---|
| `shellReadsCached` (`app/_shared/lib/shellReads.ts`) | `deploy` (30 d); a failed read `seconds` | the footer's strip (`listFeaturedNominations`) and constellation (`rankSpeakers` month, `rankPodcasts` 30-day window, 24 each); the root prefetch's picks (`rankNominations`, `rankPodcasts`, `rankSpeakers` by votes, `getTopShowNewestEpisode`: `PICK_QUERIES`, `savedPages.ts`) | the three below |
| `featuredCached`, `skyCached` (`app/_shared/sections/siteFooter/loaders.ts`) | `deploy` | the strip (pictures HEAD-checked), the constellation | `SiteFooter` |
| `savedPageHref(route)` (`app/_shared/primitives/SavedShellPrefetch.tsx`) | `deploy` | a route's saved page, the same `pick*` as its `generateStaticParams` | `RootShellPrefetch` |

Query-string state (tabs, sorts, filters; the nominate picker's pair) is never cached; it streams into
a shell that is.

## 5. What is never cached

- **Live**: counts and lists that change with fan activity. Own `<Suspense>`, read per
  request, skeleton the same size as the content.
- **Viewer**: anything that depends on who is looking: server viewer holes on a detail page, the
  browser on a static page and in the shell; its own small read, never mixed into a shared read
  (page playbook §6a).
- **Admin**: no `isAdmin` on a page model and no admin control on a page; the Admin Hub island,
  which asks the server after hydration, is the only admin UI a page mounts (CLAUDE.md §3 rule 12,
  [admin-hub](../features/admin-hub/playbook.md)).
- **Device**: a UA read is request data and a cache-key dimension. Only where a smaller mobile
  first page saves real bytes.

## 6. Nothing invalidates

No cache tags, no `revalidateTag`, no `updateTag`, no internal revalidate route. Fan writes
and admin edits appear when the 5-minute lifetime ends. Live and viewer tiers are uncached, so
counts and the fan's own state are current on every request (a link back to a page shown in the
last 5 min shows the browser's copy, cleared by the fan's own writes: §7, §11). The fan's own new item shows at once
through `useOptimistic` ([actions.md](actions.md) §4). The Admin Hub says "changes appear
within 5 minutes" beside its save buttons.

Why: a URL's saved page is one artifact, so invalidating one component's tag re-renders every
URL that contains it; a vote-driven invalidation on a viral page collapses into a render per
vote. Lifetimes give the same freshness at a fixed cost.

## 7. Prefetch and the client cache

**Links prefetch only pages built at deploy.** `SiteLink` reads `PAGE_CLASSES`
(`app/_shared/lib/routes.ts`): a `static` page is prefetched (`auto`: the route's App Shell, once
per route however many links point at it); detail and viewer pages are not, nor are links to a
flow's steps. Two exceptions: the root layout prefetches, once per visit, the four detail routes'
saved pages and five nominate steps' bare shells (`RootShellPrefetch`, below), and a flow step
prefetches the page the fan goes to next, whole, once it knows its URL (`useNextStepPrefetch`,
[page.md](page.md) §11).
`staticPageRegistry.test.ts` fails on an unclassified page and on a `static` page that reads the
request above its first boundary (it would be `ƒ`, and its prefetch a full render).

Measured (PR 12, local `next start`, 16.3.6, a clean build of PR 11's head and of this PR; `/explore` and `/`
each prefetching the other three of `/`, `/explore`, `/podcasts`, `/speakers`, signed out and signed
in). **Before** (PR 11): per route the route tree (`next-router-segment-prefetch: /_tree`) came from
the prerender (`x-nextjs-cache: HIT`, `x-nextjs-prerender: 1`, public `s-maxage`), then, because the
App Shell held cookie-reading viewer holes, a runtime App Shell (`next-router-prefetch: 3`,
`private, no-store`): one server render per prefetched route per session, signed out and signed in
alike (3 per page here). **After**: no `next-router-prefetch: 3` request at all. Each route's tree
and its page segment (`next-router-segment-prefetch: /!KGFwcCk/explore/__PAGE__`) are prerender hits
(`HIT`, `x-nextjs-prerender: 1`, `s-maxage=2592000` or `86400` for `/`). Per visit, signed out:
**no request at all** beyond the page (no viewer action; the PR 12 follow-up gated it on the hint).
Signed in: the one viewer action (`POST`), plus a static page's own browser-loaded viewer spot
(`/polls`' votes, the `/nominate` step); a detail page's viewer state streams in its own response.
Taps after the prefetch, signed out: before `/explore` → `/podcasts` 188 ms, → `/speakers` 292 ms,
`/` → `/explore` 152 ms, → `/podcasts` 104 ms, → `/speakers` 200 ms; after 112, 259, 147, 97,
147 ms, no bar (the one bar either time: `/explore` → `/`, 246 / 291 ms). Signed in, after:
`/home` → `/explore` 136 ms, → `/podcasts` 95 ms, → `/speakers` 144 ms, no bar; from `/explore`
232–472 ms with the bar shown briefly (the page's own viewer action and the bar share the tap's
first frames; not measured before). A tap to an unsaved nomination still shows the bar (410 ms).

- Links to detail and viewer pages do not prefetch. Measured (Next 16.3.6, local
  `next start`): ten default-prefetch links to unsaved URLs made 25 prefetch requests and ten
  background server renders, one per link.
- With prefetch off, the router has no App Shell for a route before its first visit: the first
  tap to a route waits for the server (a saved URL comes from the CDN in about 0.4 s; an unsaved
  one waits for its render). The top progress bar covers the wait: `SiteLink` reports
  `useLinkStatus`, and `NavigationProgress` (in the root layout) shows after 400 ms (120 ms until
  2026-10-22: a cached shell's commit took ~380 ms on a 4x-throttled phone, so the bar flashed for
  ~0.3 s and finished as the skeleton appeared; a tap that waits for the server takes seconds, so
  0.4 s is still early, `SHOW_AFTER_MS`). The current
  page stays on screen and usable until the new one commits; nothing blanks it (the engineer's
  decision, 2026-10-15: `PendingPage`, which swapped the old page for an empty screen-tall area at
  the bar's moment, is gone). The bar is the brand violet token (`bg-dld-violet`, `#826bff` in both
  themes) and only moves forward: it eases towards 90 %, completes and fades on commit, keeps its
  progress when a second tap replaces the first, and goes back to 0 only once it has faded out
  (`NavigationProgressModel`, `app/_shared/lib/navigationProgress.ts`); reduced motion holds it
  still at 90 % with no fade. Measured before the change (local `next start`, `/explore` → a
  nomination, server held 3 s, 5 runs): the bar showed 128–161 ms after the tap and completed
  with the commit (3.3–3.7 s); CLS from the bar 0. Measured after (local `next start`, `/explore` →
  a nomination, its RSC response held 3 s; 1440 and 390, light and dark, reduced motion, and a
  second tap 1 s into the first): the bar's width, sampled every frame, never decreased while
  visible (0 of 118–224 visible frames per run), reached 100 % on commit and faded; the old page
  stayed visible and scrollable in every frame before the commit.
- After one visit to a route the router keeps its App Shell: the next tap to any page of that
  route shows the shell and skeletons at once and the content streams in (measured on the
  PR 6 preview: 27 ms with the server held 3 s). The bar does not show (local: 27–56 ms in 5 of
  6 runs; one 206 ms commit showed it briefly, which the 400 ms delay now covers).
- **The root layout hands the router the detail routes' App Shells** (`app/layout.tsx`,
  `app/_shared/primitives/SavedShellPrefetch.tsx` + `shellPrefetch.tsx`). It prefetches each detail
  route's `SAVED_PAGES` page (nomination, podcast, profile, episode; the path is a deploy-tier read
  of the same pick `generateStaticParams` makes; `ROOT_SHELL_PREFETCH`; then the bare shells of five
  nominate steps, off the list 2026-10-21 and back 2026-10-22, see below), with `router.prefetch`:
  one at a time, the first at hydration (as soon as the root is interactive, with no wait for `load` or an idle period), each
  next one a second (`GAP_MS`) after the previous, once per document. Optimistic
  routing then predicts every other URL of the route, and the router reuses the shell the prefetch
  brought: the first tap to any page of these routes commits its shell at once and the sections
  stream in. Measured 2026-10-16 on Vercel previews (bom1, Next 16.3.6; `arch/v2`'s preview as the
  baseline, both freshly deployed, never-visited targets, five entry pages):
  - **Cost per first page load** (the same signed out and with an identity cookie): 9–11
    requests, 31–39 kB on the wire (260–338 kB raw), every one a CDN hit (`x-vercel-cache: HIT`,
    `STALE` while a saved page revalidates, `PRERENDER` the first time after a deploy): per detail
    route its `/_tree` (≈1.5 kB) and its runtime shell (`next-router-prefetch: 3`: nomination 11.6,
    podcast 7.9, profile 10.4, episode 6.2 kB on the wire; the static page segment since
    2026-10-22, "One shell kind" below); per nominate step ≈1–4 kB. No function
    run per link or per session; the only server work is the saved pages' own 5-minute
    revalidation, shared by everyone. They start 3.6–4.9 s after navigation start and are done by
    11.7–14.5 s; a tap before a route's turn waits as before.
  - **A page that never idles held the list back (fixed 2026-10-21).** The idle callback's deadline
    was 5 s, and the landing's animated decks leave a phone no idle period, so the first prefetch
    ran at `load` + 5 s (testnet, a 4x-throttled phone: `load` at 6.0 s, the nomination's `/_tree` at
    11.2 s). A tap on a nomination before then showed only the progress bar until the whole page
    arrived, on the landing and on a podcast page alike, while a later tap showed the skeleton. The
    deadline became 1 s; a tap before `load` + 1 s still showed the bar, and on a phone the shell had
    not landed by `load` + 3 s.
  - **The saved pages joined the queue late (fixed 2026-10-21).** Their paths were awaited behind a
    `<Suspense>` in the root layout, and that boundary hydrates after the page's own, so on most
    pages the queue had already started on `/nominate` (on the landing, desktop: all three flow steps
    first, the nomination fourth; also `/nominations`, `/explore`, a podcast page). Each saved entry
    now hands `ShellPrefetch` the promise of its path, with no boundary: every entry joins the queue
    when the root hydrates, in the list's order, and the queue waits for the head's path (a route
    with no saved page is skipped).
  - **The list starts at hydration (engineer's decision, 2026-10-22).** After the two fixes above
    the queue still waited for `load` and an idle period, so on a phone a tap within a few seconds of
    `load` showed the bar. The first prefetch now goes out when the root hydrates; the order, one at
    a time and the 1 s gap between items are unchanged (`shellPrefetch.test.tsx`: a page still
    loading and never idle prefetches the head at once). Measured in a local demo `next start` (`/` and
    `/nominations`, 3 runs and 2 taps each, `189eb1571` vs `cb6da44a7`): on a phone (390 px, CPU 4x,
    150 ms RTT) the nomination's `/_tree` went out 0.02–3.3 s after hydration before and 18–31 ms
    after; its shell was in 2.4–9.9 s after navigation start before and 2.1–2.4 s after; a tap at
    `load` + 1 s showed only the bar in 8 of 8 runs before and the shell in 4 of 4 after (committed in
    276–839 ms). On desktop both showed the shell. Locally `load` lands with hydration, so the gain
    measured is the idle wait; on a real network `load` comes later and the gain is larger (not
    measured). The Lighthouse check below was made with the after-`load` trigger and is not redone.
  - **First tap, shell** (branch vs `arch/v2`): nomination 86–234 ms vs 3.9–5.6 s; podcast
    48–86 ms vs 2.6–4.4 s; profile 37–549 ms vs 2.6–5.5 s; episode 36 ms vs 1.8 s; `/nominate?…`
    48–102 ms vs 0.68–1.34 s. The hero is unchanged (server-bound, below).
  - **No Lighthouse drop on the first page** (12.8.2, the same deployment, 5 runs each, the
    prefetches blocked vs on, median score): mobile `/` 46 vs 50, `/explore` 51 vs 50, `/podcasts`
    76 vs 75, a podcast 41 vs 41, a nomination 64 vs 63, `/nominate` 78 vs 78; desktop `/` 92 vs
    94, `/explore` 84 vs 83. LCP and CLS unchanged; TBT within the runs' spread. The first 6–7
    prefetches (≈7–8 kB) fall inside Lighthouse's window. The test machine's runs vary by ±10 points.
  - **Gap: a route's own saved page.** A tap from any other page of a route to another page of the
    same route shows the shell at once without the root prefetch (the current page's load gave the
    router the route's shell: a nomination → another nomination committed in 165 ms). From the
    route's saved page itself (the most-voted nomination, the most-voted show) it does not: that
    page is served whole from the CDN, so its load leaves no reusable shell, and the root prefetch
    names the very URL on screen, so the router skips it. The tap waits as before (4.6–5.0 s).
    One URL per route, but the most-visited one.
- **Do not gate the detail routes' request reads behind `connection()` to get a static
  prefetch.** Tried 2026-10-16 (`8d4325889`, reverted in `438eb4588`): the routes' build prerender
  clears Next's `ShouldAttemptStaticPrefetch` hint through the viewer holes' `cookies()`
  (`readSessionViewer`, all four routes) and `searchParams` (nomination and episode
  `generateMetadata`, the nomination live model, the profile's `?v=`), so their shell prefetch is
  the runtime shell above. Awaiting `connection()` before those reads restores the hint and makes
  the prefetch the static segments, but the static request for a saved page returns that page's
  whole page segment (the shell is only its prefix): 151 kB vs 36 kB on the wire for the four
  routes (1.44 MB vs 334 kB raw), for no gain, because the runtime shell is already a Vercel CDN
  hit, signed in and out. (Superseded 2026-10-22 by the next bullet: the engineer chose the static
  kind for all four, by `ensureStatic`, not `connection()`.)
- **One shell kind: the four saved routes' App Shells are static (`ensureStatic = "shell"`,
  2026-10-22, the engineer's decision; it reverses the 2026-10-16 runtime shell).** By 2026-10-21 the
  kinds had drifted: the nomination's viewer holes read `cookies()` in the shell stage of its build
  prerender (`NEXT_PRIVATE_DEBUG_RUNTIME_DATA=1`: "deopting to a runtime shell because it used
  `cookies()`"), so its shell was a runtime one; the episode's was static; on `perf/pages-data-path`
  the podcast's and the profile's were runtime too. A runtime shell request's `_rsc` key hashes the
  router headers, which differ by source page and by device (seen on testnet: landing 1440, landing
  390, a podcast page and `/nominations` each had their own), so on Vercel a cold (page, device) pair
  is a function render and the shell lands late. The nomination, podcast, profile and episode pages
  now export `ensureStatic = "shell"` (`staticPageRegistry.test.ts` holds every saved
  `ROOT_SHELL_PREFETCH` route to it): the shell prefetch is the build's segments, never a render. The
  viewer holes are untouched: they still read the session in the page's own response. Measured
  (demo build, local `next start`, `/` and `/explore` × 1440 and 390, signed out and with an identity
  cookie, before → after, raw / gzip):

  | Route | Before: the shell prefetch | After: the shell prefetch (the saved page's page segment) |
  |---|---|---|
  | nomination | runtime (`next-router-prefetch: 3`, rendered per request): 74.9 / 9.9 kB | static `__PAGE__` (`x-nextjs-cache: HIT`, prerender): 186.9 / 26.9 kB |
  | podcast | runtime: 52.8 / 6.7 kB | static: 139.1 / 21.0 kB |
  | profile | runtime (body not captured locally; 10.4 kB on the wire on Vercel, 2026-10-16) | static: 212.7 / 24.6 kB |
  | episode | static already: 116.6 / 15.2 kB | unchanged |

  Each route's `/_tree` (1.4–1.6 / 0.5 kB) is unchanged. Per first page load, the four routes'
  prefetch goes from ≈ 42 kB to ≈ 90 kB gzipped (≈ +48 kB, ≈ +400 kB raw), every request now a
  prerender hit and none a render, signed in and out alike (0 `next-router-prefetch: 3` requests in 8
  loads, against 3 runtime renders per load before). The runtime request's `_rsc` differed by device
  (landing 390 vs 1440); the static requests' did not (the same value for both viewports), and their
  bytes are identical from every entry page. Locally `_rsc` still differs by source page for static
  segment requests too; on Vercel a segment request is served from the build's segment files, so
  whether the CDN keys on `_rsc` there is to be confirmed on a preview (Not done). The viewer holes:
  a hard load of an unlisted nomination is 5.6 kB larger signed in than signed out, in both builds
  (the viewer's own versions stream in its response); taps after the prefetch committed the shell in
  25–187 ms and the hero in 128–1,222 ms in both builds (the router already held a shell either way
  locally: the gain is on Vercel's cold pairs, which a local server cannot show). Lighthouse was not
  run (no local Lighthouse); the 2026-10-16 check (the first 6–7 prefetches inside its window) is to
  be repeated on a preview with the bigger segments (Not done). The bytes trade (≈ 2× per first page
  load) for a shell that is a CDN hit from every source page and device is the engineer's call
  (2026-10-22).
- **Why detail links still do not prefetch** (measured 2026-10-16): the default prefetch of a
  link to an unsaved URL asks for that URL's `/_tree`, and the server answers with the fallback
  shell and renders and saves that URL in the background. Ten such links on local `next start`
  made 4 `/_tree` requests (the rest predicted) and 4 background renders, plus one runtime shell
  render; on the Vercel preview the prefetched, never-visited URLs were saved (`HIT`) afterwards
  while an unprefetched one stayed `PRERENDER`, and an unsaved URL's runtime shell is a function
  run (6–7 s). The same holds for a link to a nominate step: its query string makes its own runtime
  shell a render; the bare step's shell (prefetched by the root) is a CDN hit.
- **A first visit's content waits for the whole render, on Vercel.** In minimal mode (Vercel) a
  soft navigation's RSC request for a URL with no saved page carries no postponed state, so Next
  does not treat it as a dynamic resume (`isDynamicRSCRequest && hasPostponedState`,
  `next/dist/build/templates/app-page-runtime.js`): it renders the whole page as the URL's saved
  page and answers when that render is done (TTFB 3.1–4.8 s, `cache-control: public`, then the
  730–935 kB body), so the hero lands at 3.5–6 s with the shell already on screen. A hard load of
  the same URL streams instead (the CDN's fallback shell at once, the hero at 1.6–4.1 s), and
  locally (`next start`, not minimal mode) the navigation streams from its first byte (TTFB
  18–77 ms). The render time is mostly reads from the database in us-west-1 by functions in iad1
  (`x-vercel-id: bom1::iad1::…`: bom1 is the edge nearest the measurer; about 60 ms per round trip,
  one per query since the driver moved to node-postgres; two with postgres.js before 2026-10-16).
- A route whose build prerender reads `searchParams`, `cookies()` or `headers()` loses Next's
  static-prefetch hint, so its App Shell prefetch is a runtime shell (`next-router-prefetch: 3`):
  the nominate steps (the four saved detail routes opt out with `ensureStatic = "shell"`, above). On
  Vercel it is a CDN hit for a prerendered URL and a warm (source page, device) pair (a bare step);
  locally (`next start`) it is a render.
- **A tap while the route's tree is still on its way waits for the whole page** (Next's router,
  not ours to change; investigated 2026-10-22 on 16.4.2). Testnet: a tap at 2.7 s, the nomination's
  shell in at 3.9 s, the page committed at 6.4 s. `navigateImpl`
  (`next/dist/client/components/app-router-state.js`) uses the route cache entry only when it is
  `Fulfilled`; a `Pending` one (its `/_tree` still in flight) goes to `navigateToUnknownRoute`, which
  by design does not wait for the prefetch ("go straight to a full navigation") and ignores what the
  prefetch brings later. Once the tree is in, a still-pending shell segment is adopted
  (`render-tree.js`, `EntryStatus.Pending` → `waitForSegmentCacheEntry`), so only the tree's window
  is lost. Making the tap wait would need a completion signal `router.prefetch` does not give (it
  returns nothing; `onInvalidate` is the only callback), so we leave it to Next and shrink the
  window instead: the tree and the shell are both static CDN files now (above), and the queue
  starts at most 1 s after `load`.
- `prefetch={true}` on a link is banned. `staleTimes` is set once, for revisits (below).
- **A flow step's next page is prefetched whole** (`useNextStepPrefetch`,
  `app/_shared/primitives/nextStepPrefetch.ts`, [page.md](page.md) §11): `router.prefetch(href,
  { kind: FULL })` sends three requests for the exact URL: its route tree and page segment
  (`next-router-prefetch: 1`) and its per-request part with the step's holes rendered with their
  data (`next-router-prefetch: 2`, `x-nextjs-stale-time: 300`, the `staleTimes.dynamic` 5 minutes);
  the router keeps the answer complete for those 5 minutes and the tap commits it with no request
  (measured 2026-10-22 on demo `next start`: picker → Shape, Shape → Rally during the vote's beat,
  Rally → Done; `next/dist/client/components/segment-cache/scheduler.js`, the `Full` case). It is a function run,
  not a CDN hit: the render the tap would have made, earlier, and wasted when the fan leaves the
  flow instead. One per step visit, after the step's data is in, on idle, once per href.

**Revisits: the router reuses a page it showed in the last 5 min (30 s from 2026-10-16, 5 min since
2026-10-21, §11 "Browser caching").** The table and the reasons below were measured with 30 s;
the mechanics are the same with 5 min.
`experimental.staleTimes` in `next.config.js` is `{ dynamic: 300, static: 300 }`. What a revisit
does now:

| Return to a page | Request | On screen |
|---|---|---|
| Back / Forward | none, ever (Next replays the page as it was left) | at once |
| A link, within 5 min of the page's last load | none | at once, as it was left |
| A link, later | one RSC request: the cached pieces (entity, content) are reused for 5 min and show at once, the live and viewer holes are fetched | skeletons in the holes until they stream |
| A reload | the HTML: the shell from the CDN, the holes rendered | as a first visit |

- **Why 5 min (accepted 2026-10-21).** It is the window in which live counts and the viewer's
  state can be older than the server's for other people's changes (Back has no limit at all); the
  fan's own writes clear it. The engineer accepted 5 min for live counts reused from the router
  cache; it matches the entity and content tiers' 5 min. Next's own minimum `stale` is 30 s.
- **The fan's own writes clear it.** `router.refresh()` empties the router's copies, and every
  write on a page goes through `refreshPage` (`app/_shared/lib/viewer/refresh.ts`); a sign-in or
  sign-out sets a cookie in a Server Action, which does the same. The nominate flow writes away from
  the page it returns to, so leaving the flow after a write refreshes the page it lands on
  (`RefreshOnExit`, `FlowProviders.tsx`): the cached copy shows at once, the server's replaces it
  (demo, a vote 4 s after leaving the nomination page: 12 at 100 ms, 13 by 500 ms; without it the
  page stayed at 12). A write path that neither refreshes nor sets a cookie would leave a 5 min
  window; the onboarding deck's votes and favourites were the last one, and onboarding now refreshes
  the page however it ends (`OnboardingFlow`, 2026-10-21).
- **Why a revisit was slow (measured before the change).** Next's `staleTimes.dynamic` is 0, so a
  link back always refetched the page's holes. On the develop deployment (Vercel, functions in
  bom1, database in us-west-1, signed out, A → B → A a few seconds apart): the shell and the
  cached pieces committed in 48–539 ms, then one RSC request per return was an `x-vercel-cache:
  HIT` (`age` 12–360 s) for its prerendered part while a function rendered the live and viewer
  holes in the same response: first byte 276–770 ms, done at 1.5–4.8 s (24–54 kB). Skeletons
  stayed until 4.6–4.7 s on a nomination (side rail, banner, supporters strip), 2.7 s on a
  profile, 2.0–2.4 s on `/explore` (the cards' live counts), 1.8 s on `/podcasts`. Back made no
  request (75–255 ms). After (local `next start`, demo, signed out and in): no request on a link
  back, content at commit in 18–92 ms; before, one render per return (35–184 kB, up to 1.8 s on a
  signed-in profile).
- **`cachedNavigations` is off (2026-10-20).** On by default under `cacheComponents`, it rendered
  every dynamic response, HTML or RSC, a second time and inlined that prerender so the router could
  cache the page's runtime prefetch (`InitialRSCPayload.p`): a third of a resumed page's document,
  for nothing this table shows. Two previews of the same commit, on → off (signed out, A → B → A
  between a nomination and its show, median of 6): Back 91 → 92 ms and a link within 30 s 197 →
  190 ms, no request either way; a link after 30 s one RSC request (65 → 57 kB), two skeletons in
  view, content at 2.1 → 2.2 s; a prefetched first visit 1.8 → 1.6 s (58 → 51 kB); the link to the
  show 1.8 → 1.6 s (104 → 58 kB). Numbers per page: `docs/tech-debt.md`.
- **The CDN already serves what it can.** The page's prerendered part is a CDN hit on every
  revisit; what costs seconds after the 30 s window is the holes' render, which is server time
  (the function region against the database region), not caching.

**The root shell prefetch list (the engineer's rule, 2026-10-16).** `ROOT_SHELL_PREFETCH`
(`app/_shared/lib/rootShellPrefetch.ts`) is the only source of what the root layout prefetches
(`RootShellPrefetch` reads nothing else). Each entry names the route and its kind (`saved`: a
detail route's `SAVED_PAGES` page; `static` or `flow`: the bare path of a `PAGE_CLASSES` page) and
a short reason; the list's order is the prefetch order. It holds 9 today: the nomination, podcast,
profile and episode saved pages, then the bare `/nominate`, `/nominate/comment`, `/nominate/pledge`,
`/nominate/rally` and `/nominate/boost`. The nominate steps were taken off on 2026-10-21 (each card
step's frame had moved into its static shell) and put back on 2026-10-22 (the engineer's decision,
`/pledge` added, then `/boost` for the nomination page's Boost link):
without the route's shell in the router, a soft navigation asks the server function for the step,
not the CDN, and a tap into the flow waited under the progress bar on the preview
([nominate](../routes/nominate.md), pillar 8). One entry also loads JS the step cannot commit
without (`warm`, 2026-10-22): `/nominate` loads the picker's stage chunk after its shell (the
stage is the whole frame, a `next/dynamic` part with nothing to show while it loads, so a tap
waited for it under the bar); a step's other lazy parts draw their own pulse while they load and
need none (Boost's tap measured: no bar, no `warm`). **A prefetched shell's client JS loads with it:** the router loads
the client modules its payload names, so a listed step's static imports are paid at idle on every
first visit. Heavy code used on demand (Stripe's card form and checkout) stays behind `next/dynamic`
in the step (Pledge's Stripe moved there on 2026-10-22: −11.4 kB gzip at idle; `/boost` added
+23.1 kB; demo, `/blog`, first 15 s, [nominate](../routes/nominate.md) working notes). The
browser auth client (`frontendAuthService` + supabase-js, 50.8 kB gzip) loads on use only, through
`loadFrontendAuth` (`services/frontendAuthLoader.ts`): when a fan types an email for a code, opens
a sign-in or verifies, never through a static import a listed shell reaches (until 2026-10-22 it
came in with the comment, pledge and rally steps and the podcast and profile saved pages: −50.8 kB
at idle on every page, and off the first load of those pages, same working notes).
`authClientImports.test.ts` walks every listed page's client imports and fails on one that reaches
it. **Up to
10 routes.** Each one must be a shell only (the route's App Shell, no content), from a CDN-cached
saved or static page, a CDN hit signed in and signed out, with no per-link or per-session render,
reused by the router for the route's links, prefetched by the approved trigger (`ShellPrefetch`:
one at a time from hydration, a second apart), and checked to cost the first page no Lighthouse score.
**Past 10**, an addition must first be measured for its performance impact and prioritized against
the entries already there. **Nothing is added to the list without the engineer's approval.**
`staticPageRegistry.test.ts` fails on more than 10 entries, on an entry that is not a saved page
or the bare path of a static or flow page (or whose page reads the request above its first
boundary), and on any root prefetch that does not come from the list.

**Idea to explore later, not adopted: prefetch a route's shell from the links that lead to it.**
Routes that cannot take a root slot but still deserve an instant first tap (polls, live activity,
blog posts, the topic suggester)
could prefetch their App Shell from their links, when a link becomes visible or loads. Before
anyone adopts it, it must be measured, and it must respect what is already known: the App Shell is
shared per route, so many links should cost one fetch; a default prefetch of an unsaved detail URL
renders and saves that page on the server (one render per link, measured above), so the link must
prefetch the route's shell from its saved page or another CDN-cached target, never the URL itself;
a route that reads `searchParams` at build time gets a runtime prefetch per link (the nominate
flow's finding); the first page of a session must lose no Lighthouse score; and nothing is added
without the engineer's approval.

## 8. Costs

Function invocations drop (shells and saved pages are CDN hits), database reads drop (a cached
read runs once per refresh, not per visitor). What grows the bill: `generateStaticParams`
lists (keep one slug), per-link prefetch (off), bot traffic (always a full render),
invalidations (none). Compare function invocations, ISR reads/writes and transfer in the
Vercel usage dashboard for a week before and after the first page moves.

## 9. Verify

- `next build`: the route is `◐` (partial prerender) or `○` (static), never `ƒ`.
- `next.config.js` sets no `Cache-Control` on pages; Next sets the right one per piece.
- `NEXT_PRIVATE_DEBUG_CACHE=1 next start` logs hits and misses.
- Preview headers: a shell or saved page carries a public CDN `Cache-Control`; a page that
  reads cookies carries `private, no-store` (Next sets both; `next.config.js` sets none).
- A second visit to a detail URL serves the hero with the same render timestamp.
- Bot curls (page playbook §10).

## 10. Enabling Cache Components (its own PR)

Use the `next-cache-components-adoption` skill (`npx skills add vercel/next.js --skill
next-cache-components-adoption`); then `next-partial-prefetching-adoption`. The known work:

1. `cacheComponents: true`, `partialPrefetching: true` in `next.config.js`; the `cacheLife`
   profiles `entity`, `content`, `deploy`.
2. Remove every `export const dynamic` / `revalidate` / `fetchCache` (23 routes at last count;
   nomination and nominate pages among them).
3. `export const instant = false` on every segment not yet converted (codemod
   `cache-components-instant-false`), removed page by page as they convert.
4. Replace `unstable_cache` (13 files) with `use cache` + a profile.
5. Fix synchronous IO during prerender (`Date.now()`, `Math.random()` outside a boundary).
6. The static shell (§3) first: `AppShell`, the root `not-found.tsx`, the env-var pledging flag.
7. Confirm in `next build` that static pages are `○` and detail routes `◐`.

## 11. Browser caching

What the browser keeps, per page type, and for how long: one decision per type (the engineer's
standard, 2026-10-21). The server and CDN tiers are §2; this is the browser's side of them.

| Page type | Examples | Server / CDN | Client router cache (`cacheLife` `stale`) | Document HTTP header | Data held in the browser |
|---|---|---|---|---|---|
| Deploy-built static | `/`, `/explore`, `/podcasts`, `/speakers`, the marketing pages, `/learn/*`, `/faq`, `/nominate` and its step routes | `deploy` tier, built at deploy | 1 h (the `deploy` profile's `stale`, 3600 s) | the browser revalidates (`max-age=0, must-revalidate`); the CDN answers a reload in 150–400 ms | none, except the picker's (`/nominate`, the landing hero): its Server Action answers for the URL's state, per key, for the page's life (the pair's live part until the picker unmounts); on `/nominate` the page's own answer for its URL's pair is seeded under the same keys |
| Saved detail pages | nomination, podcast, profile, episode | a saved page per URL (entity and content tiers, 5 min) | 5 min (the `entity` / `content` `stale`, 300 s) | the same | none |
| Live holes | counts, boards, activity | per request | 5 min (`staleTimes.dynamic`, 300 s; other people's changes up to 5 min old, accepted) | none | none |
| Viewer chrome and viewer state | the sidebar favourites, the fan's own vote or pledge, stars | the shell: one Server Action per load (POST, never HTTP-cached); a detail page: its viewer holes | n/a (the holes: 5 min, as live) | `private` only, never shared (a GET that returns one viewer's data) | the shell's chrome: kept per user (the browser tier, below), stale 30 s, cleared on sign-out or a user switch |
| Per-user dynamic pages | `/home`, settings (`/profiles/[slug]/edit`), an event's `/responses`, `/notifications`, `/pledges` | per request, in the page's server viewer holes (the page's own response: the static shell or saved page, then the holes resumed per request); `/notifications` and `/pledges` read their data through a Server Action with the fan's Supabase token, their document carrying only the `fit` hole ([page.md](page.md) §6a) | 5 min (`staleTimes.dynamic`) | `private, no-store` (a response that ran a viewer hole; Next sets it) | none beyond the browser tier |

The standard names TanStack for the viewer's client data; `app/**` imports no TanStack or SWR
(CLAUDE.md §3 rule 8, a lint error), so the viewer's client side is `ViewerProvider` and the
browser tier below. Moving it to TanStack is a rule change for the lead's review.

**Rules.**

1. **A visitor's own write always shows at once.** It is optimistic (`useOptimistic`, the browser
   tier's patch), and the write clears the whole client router cache: `refreshPage`
   (`router.refresh()`), or a Server Action that sets a cookie or calls `refresh()` (Next docs,
   `cacheLife`, "Client cache behavior"). No tags here (§6), so never `updateTag` or
   `revalidateTag`. That is why 1 h is safe for static pages and 5 min for dynamic ones; other
   people's changes show after the `stale` window. Checked 2026-10-21 on the nomination page and
   the shell: every write refreshes (`refreshPage`, `revalidatePath`, a cookie set) or patches
   optimistically and then refreshes; the reads that `fetch` `/api/v2/*` write nothing.
2. **Per-read control is the `cacheLife` profile's `stale`,** not only the global `staleTimes`.
   Next sends it as `x-nextjs-stale-time`, enforces a 30 s minimum, and keeps a read whose `stale`
   is under 5 min out of the route's App Shell (§1); the `deploy` tier's 1 h keeps deploy-tier
   content in the prefetched shells.
3. **Documents are never long-cached by the browser's HTTP cache** (no `max-age` on HTML). After a
   deploy, cached HTML would point at removed chunks (deployment skew); a signed-in or gated
   response must never be reused; the CDN already serves reloads quickly. Hashed
   `/_next/static/*` assets stay `max-age=31536000, immutable` (Next's default); versioned images
   and fonts get a long `max-age`. `next.config.js` sets no `Cache-Control` on pages (§9).
4. **Keep pages back/forward-cache eligible:** no `unload` listeners, close sockets and channels on
   `pagehide`, and `no-store` only where a response varies per visitor or gate (audit owed,
   `docs/tech-debt.md`).
5. **Prefetch:** in-app links prefetch App Shells (`partialPrefetching`, `ROOT_SHELL_PREFETCH`);
   detail pages are not prefetched (the build policy, §7).
6. **Verify on every page PR:** a reload shows the viewer chrome with no network wait; leaving and
   coming back within the `stale` window makes no request; a write shows at once; sign-out clears
   the persisted data. [page.md](page.md) §18 and §19 step 5 point here.

### Browser tier

What a signed-in visitor's own browser keeps between page loads, so their chrome draws at once on
a reload: the one place viewer data is held in the browser. Everything else of the viewer is read
per request (§5). Decided 2026-10-21 (the engineer: "favorites in the left sidebar don't have to
load on refresh, and navigation").

**What may be kept.** Only the viewer's own shell chrome, as `loadViewerAction` last answered it:
the display (name, initials, avatar URL, profile and settings links, wallet), the admin flag,
view-as-fan, the unread count, and the sidebar favourites with their stamp. Never another person's
data, a token or the session, anything a server render needs, or page-level viewer state (a page's
voted or starred state streams in its viewer holes and lives in the router cache, below). It is
display only: every action and hole authorizes on its own, so a stale admin flag shows a menu whose
every item asks the server. Nothing kept here ever enters a server-cached read (§5).

**Where, and whose.** One `localStorage` entry, `dlogos:viewer`
(`app/_shared/islands/viewer/keptViewer.ts`): `{ profileId, at, chrome, favorites: { stamp, at,
items } }`, owned by the profile id the server's answer named. More browser-kept viewer data joins
this entry under the same owner and rules, never a second key or store, and never a TanStack or
SWR persister (CLAUDE.md §3 rule 8).

**When it is drawn.** Only while the hint says signed in, the entry is well formed and younger than
`VIEWER_KEPT_MS` (7 days), and the browser's stored user (`userInfo`, written at sign-in) is absent
or the same profile; a copy that names someone else is dropped, never drawn. `ViewerProvider` draws
it in a layout effect, before the first paint after hydration. Before that, `KEPT_VIEWER_SCRIPT`
(in `<head>`, after the hint script) sets `html[data-viewer-kept]`, and the static HTML's slot
skeletons keep their box but stay invisible (`Pending`, `viewerSlots.tsx`); with no usable copy the
provider removes the attribute and the skeletons show as before. Same box either way: no shift.

**Revalidated (stale while it revalidates), stale time 30 s.** A page load within `VIEWER_STALE_MS`
(30 s) of the kept answer asks nothing; otherwise the one viewer call runs and its answer replaces
the copy in a transition, without a skeleton; the kept rows stay until the answer's rows arrive. A
sign-in, a sign-out, a favourite change and another tab's change always ask. The favourites are claimed (`favoritesOf`) while their stamp is fresh,
`FAVORITES_KEPT_MS` (15 min, the bound on the shows' live numbers and names), and the server then
reads two stamps (`getFavoritesStamp`, `getFavoriteEpisodesStamp`: one round trip) instead of
four lists; any add or remove anywhere moves the stamp. Older, or after a patch, the lists are read
again.

**Cleared.** On a signed-out hint (checked on every load) or a signed-out answer; on sign-out
(`signOutViewer`, before its action); on an answer for another profile (a user switch: the old copy
is dropped and the new viewer's kept); when another tab removes the entry or writes another owner's
(`storage` event: that tab signed out or switched user); and the favourites part alone when a list
read failed (the answer carries no stamp). A storage error only costs the instant paint.

**Writes.** A favourite star patches the drawn rows and the kept copy before the write answers:
`sidebarFavorite({ favorited, type, href, item })` beside its `action(...)`
(`app/_shared/primitives/delegated.ts`), which the click host dispatches (`patchSidebarFavorites`).
A removal drops the row by type and link; an add puts the row first, drawn as the sidebar's own
read draws it. The patch drops the kept stamp, and the write's settle reads the lists again (the
`favoritesChanged` event on success, `FAVORITES_CHANGED_EVENT` on failure), which reconciles.
Wired today: the nomination and podcast pages' stars; the episode hearts and the hook-driven stars
still update the sidebar on the reconcile only (`docs/tech-debt.md`). Money is never optimistic
(CLAUDE.md §3 rule 4).

**Navigation.** The shell's `ViewerProvider` is mounted once by `app/(app)/layout.tsx` and stays
mounted, so a client navigation between shell pages makes no viewer call and shows no skeleton. A
standalone flow (`/nominate`, `/spin`, `/swipe`) mounts its own provider (`/c/…` reads its viewer in a server hole): one call, drawn
from the kept copy at once. Page-level viewer state is the router's: a link back within
`staleTimes.dynamic` (5 min), or Back and Forward, makes no request (§7, "Revisits"). The browser
tier itself needs no router setting (`staleTimes { dynamic: 300, static: 300 }`,
`cachedNavigations: false`).

**HTTP caching.** The viewer's reads are Server Actions (POST), which no HTTP cache stores, so this
entry is their only cache. A GET route handler that returns one viewer's data (none on the shell
today) answers `Cache-Control: private, max-age=<s>, stale-while-revalidate=<s>` with
`Vary: Cookie` (the browser's HTTP cache is not keyed by the session), never `public` or
`s-maxage`.

**Applying it to another page.** A region of a static page whose signed-in version should draw at
once on a reload keeps its data in this entry, by these rules (owner, window, clearing,
revalidation after its stale time); a detail page's viewer state stays in its server viewer holes
([page.md](page.md) §6a).

**Measured** (local `next start`, demo build, signed in as a demo fan with two favourite
nominations, 1440 px; a playwright walk, ms from navigation start; the first visit of a browser,
with nothing kept, still shows the skeletons until the call answers):

| | Before | After |
|---|---|---|
| Reload `/explore`: favourites and profile-chip skeleton on screen | 80–102 → 240–257 | none (two runs, four reloads) |
| Reload `/explore`: favourite rows drawn | 253–272 (after the viewer call, done at 188–198) | 150–400, at hydration, before the call (done at 215–466) |
| Reload nomination page: skeleton / rows | 97 → 479 / 494 | none / 478–621, before the call (580–738) |
| Four navigations between shell pages: viewer calls, skeleton | 0, none | 0, none |
| Reload within 30 s of the last answer: viewer calls | 1 per reload | 0 (rows at 248–329, no skeleton) |
| Page star toggled: sidebar row follows | at the reconcile (800 ms debounce + the call) | before the write answers (54–71 vs 60–91), reconciled by the call |
| Sign-out | kept favourites removed | the kept viewer and `data-viewer-kept` removed; the next reload draws nothing and calls nothing |

Locally the call answers in 50–110 ms, so the gain is mostly the skeleton; on the #2555 preview a
Server Action from Dhaka takes 0.47–1.05 s after hydration (signed out, read-only, 2026-10-21),
which is how long the slots used to wait on every reload.
