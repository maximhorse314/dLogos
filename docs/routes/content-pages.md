# /faq, /terms, /privacy, /learn/*

_Content & marketing pages — App Router_

## Architecture

**Status: Built, in QA** (2026-09-29, branch `perf/app-router-cutover`). App Router copies of the
six static content pages, beside their untouched Pages routes. One doc for all six: none reads
the database, none can 404, and they share the same questions (which chrome, which rendering
mode, which analytics). `/podcasters` (now `/for-hosts`) started here and was rebuilt on 2026-10-06 as a standalone
page with live reads: see [for-hosts.md](for-hosts.md). `/about-us` followed
the same day: see [about-app-router.md](about-us.md). The rows and notes below that still
name the about page describe the 2026-09-29 copy it replaced.

| App Router path | Pages route it mirrors | Route group (chrome) | Files |
|---|---|---|---|
| `/faq` | `legacy/pages-router/pages/faq.tsx` (content replaced: now the landing's FAQ block) | `(app)` — fixed nav | `app/(app)/faq/` |
| `/terms` | `legacy/pages-router/pages/terms.tsx` | `(app)` — fixed nav | `app/(app)/terms/` |
| `/privacy` | `legacy/pages-router/pages/privacy.tsx` | `(app)` — fixed nav | `app/(app)/privacy/` |
| `/learn/audience-driven-podcasting` | `legacy/pages-router/pages/learn/audience-driven-podcasting.tsx` | `(app)` — nav in the flow | `app/(app)/learn/…` |
| `/learn/how-to-nominate-podcast-guests` | `legacy/pages-router/pages/learn/how-to-nominate-podcast-guests.tsx` | `(app)` — nav in the flow | `app/(app)/learn/…` |

**In use (§2a):** every page is linked from the site footer (About, FAQ, Terms, Privacy, For
Podcasters) or the nav (Podcasters, FAQ); the learn guides are SEO entry pages that link to each
other. PostHog `$pageview` numbers were not pulled (PostHog connector not authorized in the
migrating session).

### Design pillars

1. **Chrome is the `(app)` shell; the nav's placement is picked per path, the way production's
   `AppLayout` picks it** (`shell/islands/NavPlacement.tsx`). `/faq`, `/privacy` and `/terms`
   get the fixed bar (`isDelphiFixedNavRoute` in production);
   `/learn/*` is not in that list, so its bar sits in the flow. Every page gets the one site
   footer from the shell.
2. **No reads, no gate, static `metadata`.** `pageMetadata(PAGE_SEO.x)` for every page; JSON-LD
   (FAQPage, Article, HowTo, BreadcrumbList) rendered in the body through the new shared
   `app/_shared/primitives/JsonLd.tsx`. No `loading.tsx` needed and none added.
3. **Server markup first; islands only where the behaviour is JS in the hand.**
5. **One FAQ.** `/faq` renders the landing's own block (the shared
   `app/_shared/sections/faq/` `FaqSection` + `FAQ_ITEMS` from `lib/landing/faqData.ts`, heading
   as `h1`, reveal off since only the landing mounts `LandingEffects`), so the two can never
   carry different questions. The block carries its own stylesheet (`faq.module.css`, tokens
   only); `/faq`'s root (`app/(app)/faq/faq.module.css`) declares the landing tokens it reads,
   so the page no longer loads the landing's `landing.module.css` (2026-10-15; `next start`, signed
   out: `/faq` CSS 491,237 → 420,337 B raw, 79.9 → 68.3 kB gzip; `/` +993 B raw, the block's
   copied `.section`/`.container`/`.sectionHead`/intro/`.bodyText` rules). The signed-out nav's FAQ
   item goes to `/#faq` (signed out, `/` is the landing); signed-in visitors and the footer land
   on `/faq`. The legacy `data/faqData.ts` now only feeds the Pages `/for-fans` landing.
4. **Shared, not per-page:** the claim dialog is built once in `app/_shared/islands/dialogs/
   ClaimDialog.tsx`; `/for-hosts` and the podcast page both mount it.

### Rendering mode and caching strategy

| Page | Page segment | Route as served | Why |
|---|---|---|---|
| faq, terms, privacy, learn ×2 | static (no request APIs, no reads) | `○` static since PR 12 (`◐` in PR 11) | the shell reads no session: its viewer slots are read in the browser (`loadViewerAction`) |

The pages are fully static (`○`): the shell reads no session and their bodies are prerendered at
build. A link prefetch of one is served from the CDN with no server render (measured 2026-10-14,
Working notes).

| Read | Treatment | `cacheLife` | Tags |
|---|---|---|---|
| (none on the page) | static shell | build | none |
| site footer's featured nominations and constellation (shared `SiteFooter`) | `use cache`, deploy tier (PR 11) | deploy | none |
| claim dialog fan counts | `loadClaimActivity` Server Action, per open | – | – |

**v2 caller spec:** none — no page reads the database. The claim dialog's three count GETs
(`/podcast-nomination-votes/count` by podcast, `/topics?type=statement|question&limit=1` for the
total) are the Pages hooks' reads unchanged; a v2 `get_podcast_page_core` carrying
`votes`/`statements`/`questions` totals would serve them in one call (same inputs as the podcast
page's hero stats).

### Writes, dialogs and analytics

| Action | Chokepoint on the App Router | Event (`ANALYTICS_EVENTS`) |
|---|---|---|
| Cal opened in the dialog (iframe load / mobile link) | `ClaimDialog` | `podcasters.bookDemo` `{surface: "claim_modal" \| "podcast_page_banner"}` |
| claim inquiry (email) | `ClaimDialog` → browser `POST /api/v2/feedbacks` | `podcasters.claimSubmitted` `{method: "email", surface}` |
| nav links / sign in / search | `SiteNav` islands (shell) | unchanged |
| footer links on the content and learn pages | not tracked — the Pages `AppFooter` does not track either | – |

The claim POST stays a **browser** call: `/api/v2/feedbacks` has no service (logic inline in
`legacy/to-port/api`, which this phase may not touch) and a 5/min per-IP limit, so a Server Action calling
it would put every visitor in the server's one bucket (§18). No new `.from()`/`.rpc()` anywhere.

### Copied components (§2c)

| Pages source | App Router copy | Converted |
|---|---|---|
| `legacy/pages-router/pages/faq.tsx`, `terms.tsx`, `privacy.tsx`, `learn/*.tsx` | `app/(app)/{faq,terms,privacy}/page.tsx`, `app/(app)/learn/*/page.tsx` | markup/classes/copy unchanged; `SEOHead` → `metadata`; `next/head` JSON-LD → `JsonLd`; `Link` → `SiteLink`; `<Button asChild>` → `SiteLink` + `buttonVariants` (same classes); pledge sentences still imported from `lib/pledging/copy.ts` |
| `components/about/primitives/*` (retired 2026-10-06) | `about-us/_components/primitives.tsx` | server; `Fade` = `data-reveal` + CSS; `ValueCard` hover → `:hover`; `TimelineCard` expand → `data-expanded` + CSS; `DotNav` → buttons with `data-dot`, active via `data-[active]:` classes |
| `components/about/sections/*` (not `TeamSection`: commented out on Pages) | `about-us/_components/sections.tsx` | server; closing CTA hover shadow → `:hover`; `Link` → `SiteLink` |
| `components/about/illustrations/*` | `about-us/_components/illustrations.tsx` | server; each animated attribute rendered at its revealed value, hidden value pinned by `.h` / `.r0` / `.rxy` until `data-visible`; `Math.random()` → a seeded generator at module scope |
| `legacy/pages-router/pages/about-us.tsx` state (`scrollY`, `activeSection`) | `about-us/_components/islands/AboutEffects.tsx` | one island: reveal observer, active dot, timeline + dot clicks, parallax written to the element (no re-render per scroll) |
| `components/podcasters-delphi/ClaimModal.tsx` | **`app/_shared/islands/dialogs/ClaimDialog.tsx`** | no `next/router` (route helper + `next/navigation`), no SWR/TanStack (three plain GETs on open), no state set in effects, `LazyToaster` for its toasts; test `__tests__/ClaimDialog.test.tsx` ports the Pages suite |

**Imported unchanged, not copied** (non-UI or stylesheets, the browse pages' precedent):
`explore.module.css`, `podcasters.module.css`, `components/podcasters-delphi/data.ts` (pure copy
data — a copy would fork the marketing copy), `data/faqData`, `lib/seo*`, `lib/pledging/copy`.

### Admin tools removed

None: these pages carry no admin UI on the Pages side either.

### Deviations from the Pages routes

- **`/about-us` chrome.** Pages: `LandingLayout` — the legacy `Navbar` (sticky, being retired)
  and the old organisms `Footer`. App Router: the site nav pinned (`fixed` + spacer, the closest to
  the legacy bar's `sticky top-0`) and the one site footer. The page wraps its fixed ambient
  gradient in `clip-path: inset(0)` so it does not tint the light footer.
- **Signed-in chrome on `/about-us`.** Production renders it without the app shell for everyone
  (`isLandingPageNoAuth`); App Router gives signed-in visitors the app shell like every other App
  Router page (`AppShell` has no "always signed-out" variant). Decide at cutover.
- **Footer.** Every page wears `SiteFooter` (the one App Router footer), where Pages had `AppFooter`
  or the old organisms footer (`/about-us`).
- **About page without JS** now shows every section and every timeline entry open (the hidden
  states sit under `@media (scripting: enabled)`); the Pages page is blank without JS
  (opacity 0 inline). With JS the behaviour is the Pages one.
- **About illustrations' scatter** is seeded (identical every render) instead of re-randomized
  per render; the Pages copy hydration-mismatches on it (console error on every load), App Router has
  none.
- **Claim dialog "View your podcast page"** goes to `/podcasts/<slug>` (soft) while the
  podcast page is migrated, else a hard navigation.
- **Claim dialog fan counts** are fetched once per open (no SWR focus revalidation).

### Verification (2026-09-29, shared dev server :3100, staging data)

The podcasters rows below verified the delphi copy that 2026-10-06 replaced; the new page's
checks are in [for-hosts.md](for-hosts.md).

| Check | Result |
|---|---|
| Structural diff (every h1–h4/p/li/summary/a/button/svg/img/input outside the chrome: text, position relative to the h1, size, font size, colour, opacity) at 390/768/1440, signed out | faq, terms, privacy, learn ×2, about-us: **0 differences** (one Pages-only 1×1 sr-only `<p>` from its chrome). podcasters: 0 visible differences; only the `sr-only` block's offset and the marks' `<img>` text colour (shared `next/image` marks) differ |
| Screenshots 390/1440 | about-us and podcasters top/timeline/claim dialog viewed; match |
| Interactions (Playwright) | "Claim your podcast" focuses the hero search; typing → result → Enter opens the dialog (search endpoint stubbed: it fails locally on both routes); counts render, Cal theme light, body locked; email submit → "We will be in touch."; Escape closes and unlocks; "Claim your page" reveals + focuses the second search; timeline card expands; dot click scrolls to its section and moves the active dot |
| JS disabled | `/about-us`: 0 hidden elements, timeline open; Pages: 22 elements at opacity 0 |
| Googlebot UA | title, description, canonical (real path), og:image and JSON-LD at parity on all seven; content in the HTML; 0 `B:` templates (nothing streams) |
| Headers | `x-robots-tag: noindex, nofollow` on every App Router page (the `no-store` value is dev-overridden locally) |
| Signed in (signed identity cookie) | 200 on all, app shell rendered, `user_signed_in: true` in the podcasters page view |
| Console | no page errors; the only errors are env (PostHog token) and the shared footer's LexFridman artwork 500 from the dev image optimizer (also on Pages) |
| `tsc`, `eslint` (my files), jest (`ClaimDialog`, `mocks/demo`, `pagesRouterReach`) | clean / 0 problems / green |

Not measured: production-build bundle and document sizes, Lighthouse (no `next build` in this
session).

### Strengths & weaknesses, for the next refactor

**Strengths:** zero reads and zero client data libraries; the static pages ship no page JS; the
about page went from ~25 stateful client components to one effects island, and works without JS;
the claim dialog is now one App Router component two pages can share.

**Weaknesses / next:**
- **The about page document is heavy**: the illustrations' ~1,700 polyline points and ~150
  scattered shapes are markup, paid twice (HTML + RSC payload). Lever: move the static SVGs into
  `public/` files or `<symbol>`s once parity is signed off.
- **Pre-existing bug on both routes**: several about-page Tailwind classes produce no CSS
  (`text-[clamp(…)]` headings render at 16 px, `md:pt-[120px]`, the dot nav's `hidden lg:flex`
  stays `display: none`). Verified identical on the Pages route; not fixed here (parity). Tech debt.
- `data.ts` and the two stylesheets still live under `components/`; move them to `constants/` /
  `app/_shared` when the Pages tree retires.

```mermaid
flowchart LR
    subgraph content["(app) — fixed nav"]
      FAQ["faq (details)"]
      T[terms]
      P[privacy]
      A[about-us]
    end
    subgraph site["(app) — nav in the flow"]
      L1["learn/audience-driven"]
      L2["learn/how-to-nominate"]
    end
    A --> AE[AboutEffects island<br/>data-visible · data-expanded · data-active]
    POD["/for-hosts (standalone)<br/>ShowFinder"] -. next/dynamic .-> CD[app/_shared ClaimDialog]
    CD -->|browser GET ×3| API1["podcast-nomination-votes/count + topics"]
    CD -->|browser POST| API2["api/v2/feedbacks"]
    PODPAGE[podcast page ClaimDialog<br/>today: Pages ClaimModal] -. can switch to .-> CD
```

## Working notes

### Footer payload (2026-10-14)

Local `next build` + `next start`, signed out; flight = the inline RSC text; footer copies = `data-site-footer` in the flight; brotli of the HTML at quality 11. Cause and fix: `docs/features/site-footer/architecture.md`. `/links` (standalone, no footer) carried 2 hidden copies: 403 → 78 kB raw, 2 → 0.

| `/terms` | Before | After |
|---|---|---|
| HTML raw / brotli | 598 / 30.0 kB | 293 / 28.6 kB |
| Flight | 440 kB | 172 kB |
| Footer copies in the flight (in the HTML) | 3 (1) | 1 (1) |
| Strip chips in the flight (in the HTML) | 48 (16) | 8 (16) |
| Lighthouse mobile, median of 3 (score, LCP, TBT, CLS) | 73, 5.43 s, 275 ms, 0 | 81, 4.02 s, 260 ms, 0 |
| `check:skeletons` 1440 / 390 | – | footer strip 0 px; CLS 0 |

### Prefetch is CDN-only (measured 2026-10-14)

Clean `next build` of `arch/pr19-final` + `next start` (16.3.6), and the Vercel preview of
`d07945a8f`; Playwright from `/faq`, `/explore`, `/polls`, `/blog`, `/home` and a nomination, each
scrolled end to end with every link hovered, then a session tapping `/faq` → `/terms` →
`/privacy` → `/blog` → `/polls` → `/for-hosts` → `/about-us` → `/explore` → `/speakers` →
`/podcasts`, at 1440 and 390, signed out and signed in (identity cookie + hint).

- **Every static-page prefetch is `next-router-prefetch: 1` with a segment key, from the
  prerender:** the route tree (`/_tree`, 1.3–1.5 kB), the page segment (`/faq` 19 kB, `/terms`
  17 kB, `/privacy` 15 kB, `/blog` 26 kB, `/polls` 21 kB, `/for-hosts` 251 kB, `/about-us` 293 kB
  + its standalone layout 171 kB) and nothing else. Local: `x-nextjs-cache: HIT`,
  `s-maxage=2592000` (`86400` for `/`, `/blog`, `/polls`). Vercel: `x-vercel-cache: PRERENDER` on
  the first fetch, `HIT` after, `public, max-age=0, must-revalidate`. **No
  `next-router-prefetch: 3` (runtime App Shell) and no `private, no-store` prefetch in any run**
  (local 4 pages × 27–31 requests; preview 62 + 56 requests per session).
- **Why none:** Next attempts a static App Shell only when the build-time prerender read no
  runtime data (the route's `ShouldAttemptStaticPrefetch` hint, `app-render.js`; cleared by any
  `searchParams`, `cookies()` or `headers()` read, `trackRuntimeDataAccessed` in
  `dynamic-rendering-utils.js`). With `partialPrefetching` every App Shell walk must be complete,
  so a route without the hint goes straight to a runtime shell (`walkRequiresRuntimeCompleteness`,
  `pingNewPartOfCacheComponentsTree` in `client/components/segment-cache/scheduler.js`). These pages
  read none (the shell's viewer is read in the browser since PR 12), so they keep the hint. Installed
  docs: `partialPrefetching.md` ("Routes that read `cookies()` or `headers()` produce an App Shell
  that includes session data"), `route-segment-config/prefetch.md` ("If a page accesses non-static
  data … it's prefetched at runtime with a fresh server render"), the glossary's App Shell. The
  four candidates: no shared layout reads runtime data; `partialPrefetching` is what makes a
  runtime-data route pay, not these; `SiteLink` sends `prefetch={null}` (`auto`, the App Shell);
  `cachedNavigations` acts on renders, not prefetches.
- **The taps:** `/faq`, `/terms`, `/privacy`, `/blog`, `/for-hosts`, `/about-us` commit with no
  request at all. The `◐` static pages (`/`, `/explore`, `/podcasts`, `/speakers`, `/polls`) make
  one RSC `GET` on the tap (`private, no-store`; on Vercel the static part `HIT`): their live
  holes, by design (caching playbook §5). Its size was doubled by `cachedNavigations`
  (`docs/tech-debt.md`, "Next's cached navigations are off", since 2026-10-20): `/explore`
  1.8 MB, `/speakers` 867 kB, `/podcasts` 541 kB raw on the preview before.
- The runtime App Shell is paid only by routes whose prerender reads `searchParams` and that
  something prefetches: the four nominate steps' bare shells the root prefetches (since 2026-10-22;
  a CDN hit on Vercel, the bare step being prerendered; [nominate](nominate.md), pillar 8).

### Viewer in the browser (PR 12)

- The shell reads no session, so these pages have no hole left: `next build` lists `/faq`,
  `/terms`, `/privacy`, `/learn/*` and `/blog` as `○` (static), and a prefetch of them is two
  prerender hits (tree + page segment), no per-session render (caching playbook §7).

### Architecture v2 (PR 11, 2026-10-10)

`/faq`, `/terms`, `/privacy`, `/learn/*` and `/links`: **deploy** tier, no reads of their own, no
`instant = false`. They are static frames inside the shell; the shell's footer reads are in the
deploy tier since PR 11, so `next build` lists each at a 30-day revalidate (5 minutes before, the
footer's `unstable_cache`). Each is `static` in `PAGE_CLASSES`, so links prefetch it.

| | Before (PR 10 tip) | After |
|---|---|---|
| `next build` | `◐`, revalidate 5 min | `◐`, revalidate 30 days |
| First-load JS (raw / gzip), each legal and learn page | 981 / 307 kB, 22 chunks | 943 / 295 kB, 21 chunks |
| `/links` first-load JS | 969 / 302 kB, 22 chunks | 970 / 304 kB, 22 chunks |
| `/links` after the persona lazy islands (2026-10-14) | 1,003 / 311 kB, 23 chunks | unchanged; its islands already load late (`DesktopField` after `load`), Lighthouse 79 both, skeletons CLS 0 |
| Built HTML | 96–105 kB (`/links` 28 kB) | 96–103 kB (`/links` 28 kB) |
| First byte (browser / Googlebot / GPTBot) | — | 3–12 / 3–9 / 30–56 ms |
| `check:skeletons` 1440 / 390 | — | the footer strip within 0 px; CLS 0 |

`/links` keeps two `<img>`: the SVG wordmark (the optimizer does not take SVG) and the founder's
face rendered with `getImageProps` (the optimizer's `srcset`, no `next/image` client code on a
page that ships almost none).


## Tech debt

## [S3][gap] Parity and conformance gaps open after PR 18 (2026-10-13)

What: the App Router parity audit's open items for this route, each with its file and fix: the
[gap register](../features/app-router-parity.md#browse-indexes-blog-polls-content-and-marketing-pages). Items marked **fixed** there are done (PR 18, PR 19); the rest are
open. Fix: work through them; delete this entry when none is left.

_None recorded._
