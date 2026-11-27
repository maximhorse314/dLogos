> **Archived 2026-10-09.** Folded into `docs/playbooks/` (page, caching, services, actions) with the architecture v2 rollout. Kept for its measurements and history; not maintained. Current rules: `CLAUDE.md` and `docs/playbooks/`.

# App Router migration — the playbook

**Status: Active.** The method for rebuilding every core, in-use page (podcast, speaker,
landing, fan dashboard, explore, podcasts index, …) on the App Router so that, after thorough
QA, the Pages Router can be disabled. Distilled from the nomination page
([nomination-app-router.md](../../routes/nomination.md)) and the nominate flow
([nominate-app-router.md](../../routes/nominate.md)).

**Cutover done (2026-09-29).** The App Router now serves every page a visitor reaches, at its
real path. The Pages Router keeps the
API (`pages/api`), the admin (`/admin*`, an exception by decision) and the retired pages, parked
under `pages/pages/` → `/pages/<old path>` (built, noindex, no-store, linked from nowhere) so
they can be brought back. §21 records what the cutover did. A page added from now on is built
directly at its real path under `app/` with the method below; the "parallel phase" rules
(App Router, never touching Pages) are history.

**This phase was parallel, not a replacement.** Every App Router page was built at
`/<real path>` **beside** the live Pages route. **Pages routes and their components are
not touched** — not edited, not moved, not closed, not linked to the new pages. The cutover
(Pages routes to `/p/…`, App Router to the real path) is a later, separate step, sketched in
§21 only so nothing built now works against it.

**Scope of this phase:** migrate the routes, lay the groundwork (shared sections, section
registries, `app/_shared/`), and **document** — caching strategy, the v2 RPC design and each
page's strengths & weaknesses — for the refactors and optimizations that come after. Caching
and v2 RPCs are designed on paper now, not built.

**This doc is handed to a session that owns one page.** §0 is that session's brief. Every
other section is a rule with its reason. When a page teaches you something that applies to
the next page, revise this doc in the same change.

Three living docs travel with it (CLAUDE.md → "App Router work"): this one,
[page-rpc-redesign.md](page-rpc-redesign.md) (the cross-page v2 RPC contract) and
[app-router-caching.md](app-router-caching.md) (what is cached, tagged, invalidated). Each
page also gets **its own architecture doc** (§3).

**What the method bought on the nomination page** (local prod build, staging data, signed
out, measured on Next 14 with Sentry still installed — both since changed, §1a): first-load
JS 993 kB → 203 kB, TTFB 0.6–2.2 s → 0.3–0.7 s, every section's first page in the crawler's
HTML (ten sections were previously invisible without JS). The cost: the document is
~1.3–1.6× the Pages one compressed, because App Router sends server markup twice (HTML + RSC
payload).

---

## 0. Session brief — the order of work for one page

1. **Read first:** this doc; [app-router-performance.md](app-router-performance.md) (how to
   measure and which levers moved which metric); [page-rpc-redesign.md](page-rpc-redesign.md);
   [app-router-caching.md](app-router-caching.md); **every existing per-page App Router doc**
   (start with [nomination-app-router.md](../../routes/nomination.md)) — another page may
   already have the section, the loader or the v2 caller spec you are about to write
   (§9, §16); [admin-hub.md](../../features/admin-hub/architecture.md) for where admin tools go (§15).
2. **Confirm the route is in use** (§2a). Deprecated routes are not migrated.
3. **Create the page's architecture doc** from the §3 template, register it in
   `docs/README.md`, mark it `Status: In progress`.
4. **Inventory the Pages route** into that doc: every section, every read (source, fields
   actually rendered, first-page size), every write and its analytics event, every inline
   admin tool, every SEO output (title, description, canonical, og:image, JSON-LD), every
   outbound link.
5. **Write the page's section registry** (§5) — before any component.
6. **Copy, then convert** (§2c): copy the Pages page and its components into the new route,
   keep markup, styling and business logic, replace the implementation (SSR reads, Server
   Actions, streamed sections). Reuse shared sections (§9); move any section a second page
   needs into `app/_shared/`.
7. **Wire navigation** (§2d): links go to the App Router page when it exists, else to the Pages
   URL. Nothing on the Pages side changes.
8. **Verify** against the live Pages route (§17). Record measurements and deviations in the
   page doc.
9. **Document as you go, not at the end:** the page's caching strategy (in its doc and the
   caching doc's table), its v2 caller spec + implied indexes (§16), one-line gap pointers in
   page-rpc-redesign.md §7, its strengths & weaknesses, and new traps back into this doc.

---

## 1. Non-negotiables

1. **Server Components by default.** A component becomes a Client Component only when the
   behaviour itself is JS in the hand (a controlled input, a drag, a player). "It has a
   click handler" is not a reason — §10.
2. **No new migrations, no new RPCs.** A migration has a deploy lifecycle the route does not
   control: the nomination page's first gate was a new RPC, and every preview built before
   that migration reached its database called a function that did not exist there — and
   404'd live nominations. Today's RPCs are called as they are; anything they don't give you
   is a plain indexed async read in a loader (the gate in §7 is the worked example). What the page
   *would* want from the database is written down in its doc as a v2 caller spec (§16) —
   never built ahead of [page-rpc-redesign.md](page-rpc-redesign.md).
3. **One section registry per page type** is the only place a section's identity lives —
   config key, seeding key, DOM id, anchor, query params, nav label, scroll behaviour,
   legacy URL aliases (§5).
4. **A section that appears on two pages is one implementation** (§9) — Topics & Questions,
   What People Are Saying, Supporters, Deep Dive, Share. Never a per-page copy.
5. **No inline admin tools on any migrated page.** They move to the Admin Hub (§15).
6. **Every read goes through one cached-getter module** (`_lib/pageData.ts`). No promises
   passed down as props, no ad-hoc `supabase.rpc()` in a component.
7. **Every page-level decision is computed once** in `_lib/pageModel.ts`. Sections receive
   answers, never the inputs to re-decide a gate.
8. **Only the state the visitor is looking at is rendered.** Server markup is sent twice, so
   a hidden tab, a second sort or an unrequested page is pure waste, not "free SSR".
9. **No new SWR, no new TanStack** unless the page genuinely needs a client cache (§11).
10. **Writes go through the existing chokepoints** — the SERVICE the `/api/v2/*` route the
    Pages hooks call runs (`services/<feature>`, returning a `ServiceResult`), or the existing
    flow page. A Server Action is a thin wrapper — identity from the cookie, the route's rate
    limit on the fan's IP — never a second implementation of a write. **Prefer the
    service to an HTTP call to our own API** (reads included): where a route's logic is inline,
    extract it into a service, behaviour-neutral for the route (page-rpc-redesign.md §8).
    Calling the route over HTTP is acceptable when no service exists yet — mind the shared
    rate-limit bucket (§18) on hot paths.
11. **Pages routes and everything only they render are read-only** (§2c). No edits, no new
    links from a Pages page to an App Router page. The two trees run side by side.
12. **Caching and v2 RPCs are documented, not built** (§13, §16, §20).
13. **Parity is verified by diff, not asserted** (§17).

---

## 1a. Platform — what this is built on

Next **16.3.6**, React **19.3**, Turbopack only (`next.config.js` has no `webpack()` block),
React Compiler on (`reactCompiler`, top-level key).

- **Every request API is async.** `await cookies()`, `await headers()`, `await params`,
  `await searchParams` — including inside Server Actions and helpers (`currentViewer()` in
  `viewerApi.ts` is `async` for this reason).
- **Cache Components is not enabled yet.** It is an app-wide switch (route segments
  exporting `dynamic` / `revalidate` become build errors; uncached request data outside
  `<Suspense>` fails the build). Enabling it is step 1 of
  [app-router-caching.md](app-router-caching.md) §7 — a later, app-wide step, **never by a page
  session in this phase**. Until then: `export const dynamic`, `unstable_cache` (superseded by `use cache`
  in 16, still correct without Cache Components), and explicit `fetch` cache options —
  `fetch` is **uncached by default** since Next 15. Write loaders so the switch is cheap:
  primitive arguments, no `cookies()`/`headers()` inside a loader, errors **thrown** from the
  cacheable body with the degrade-to-empty fallback outside it (caching doc §2).
- **Server Action cache APIs:** `revalidateTag(tag, profile)` (second argument required),
  `updateTag(tag)` (read-your-writes), `refresh()` from `next/cache` (refresh the client
  router from inside the action — candidate replacement for ActionHost's client-side
  `router.refresh()`, not yet adopted or measured).
- **React Compiler rules are lint warnings** (`eslint-plugin-react-hooks@7`, 662
  pre-existing, burn-down in tech-debt). New code adds **zero**.
- **Never interpolate a JS value into a `<style jsx>` template** — on Next ≥ 15 it wedges the
  SWC transform and `next build` never finishes, with no error. Use a CSS custom property.
- **`next/dynamic` with `ssr: false` is an error inside a Server Component** — put it in a
  `"use client"` module (§10 requires that anyway).

---

## 2. Scope, routes, copying and navigation (the parallel phase)

### 2a. Only routes in use today

A lot of the Pages tree is deprecated. Migrate a route only if it is **in use**: reachable
from today's nav/links **and** receiving real traffic (PostHog `$pageview` by `$pathname`
over the last 30 days), or a core flow. Out of scope: `pages/prototypes/**`, `*.preview.tsx`,
redirect-only routes (`/home` → `/for-fans`), and anything with no traffic. Record the
decision (and the traffic number) in the page doc.

Core candidates — confirm each before starting:

| Route (Pages) | App Router path | State |
|---|---|---|
| `/podcasts/[slug]/guests/[xHandle]` | `/podcasts/[slug]/guests/[xHandle]` | built |
| `/nominate` | `/nominate` | built |
| `/` — landing (signed out) + fan dashboard (signed in) | `/` | built ([home-app-router.md](../../routes/home.md)) |
| `/podcasts/[slug]` | `/podcasts/[slug]` | built ([podcast-app-router.md](../../routes/podcast.md)) |
| `/profiles/[username]` (served at `/<username>` by rewrite) | `/profiles/[slug]` (slug only) | built ([speaker-profile-app-router.md](../../routes/profile.md)) |
| `/explore`, `/podcasts`, `/speakers` | `/explore`, `/podcasts`, `/speakers` | built ([browse-indexes-app-router.md](../../routes/browse-indexes.md)) |
| `/podcasts/[slug]/episodes/[episodeSlug]` | `/podcasts/[slug]/episodes/[episodeSlug]` | built ([episode-app-router.md](../../routes/episode.md)) |
| `/faq`, `/terms`, `/privacy`, `/learn/*` | same path | built ([content-pages-app-router.md](../../routes/content-pages.md)) |
| `/about-us` | same path | rebuilt standalone 2026-10-06 ([about-app-router.md](../../routes/about-us.md)) |
| `/podcasters` | same path, `(standalone)` | rebuilt as "For Shows & Hosts" ([podcasters-app-router.md](../../routes/for-hosts.md)) |
| `/blog`, `/blog/[slug]` | same path | built ([blog-app-router.md](../../routes/blog.md)) |
| `/polls`, `/polls/[slug]` | same path | built ([polls-app-router.md](../../routes/polls.md)) |
| `/notifications`, `/pledges`, `/pledges/[id]/{complete,update-card}`, `/profiles/[username]/edit` | same path (settings keyed by slug) | built ([account-pages-app-router.md](../../routes/account-pages.md)) |
| `/auth/*-callback`, `/password-login`, `/og`, `/d/[alias]` | same path | built ([flow-pages-app-router.md](../../routes/flow-pages.md)) |
| `/admin*` | — | **stays on Pages** (decision, 2026-09-29) |
| `/spin`, `/swipe` (preview-gated) | `app/(standalone)/spin`, `app/(standalone)/swipe` | built with the page play port: every podcast / speaker page's Spin links "Full Spin" ([page-play.md](../../features/page-play/architecture.md)) |
| everything else (petitions, `/for-fans`, `/metrics`, prototypes, nomination sub-pages, …) | — | retired: parked under `/pages/…`; `/home`, `/for-fans` → `/`, `/about` → `/about-us` |

### 2b. Paths and headers

- **Two route groups, by chrome.** Every page with the app shell (nav or sidebar + top bar,
  and the site footer) lives in **`(app)`**, whose ONE layout mounts `AppShell`
  (`(app)/_components/shell/AppShell.tsx`). One layout is the point: Next keeps a shared layout
  mounted across soft navigations, so the sidebar, nav, providers and footer survive every
  move between app pages (separate per-chrome groups remounted the whole shell on each
  crossing). Pages own only their content — never a nav, a footer or `SvgDefs`. The signed-out
  nav's placement (over the page on `/`, the index and content pages; in the flow on detail
  pages) follows the path (`shell/islands/NavPlacement.tsx`), not a layout. `(app)/(home)` is a
  nested group only because the landing is a layout (see [home-app-router.md](../../routes/home.md)).
  Pages without the shell (the nominate flow, spin, swipe, `/og`, `/d/[alias]`) live in
  **`(standalone)`**, which has no layout. Never add a group that remounts the shell.
  The path inside a group mirrors the Pages path exactly.
- The existing `/:path*` header rule in `next.config.js` covers every new page:
  `private, no-store` + `noindex, nofollow`. Keep it — App Router pages must not compete with the
  canonical Pages URLs in search, and must not be CDN-cached while they render per-viewer
  content. `generateMetadata` keeps `robots: { index: false, follow: false }`.
- **Still build full SEO metadata** (title, description, `alternates.canonical` pointing at the
  **real** path, og/twitter image, JSON-LD) with parity to the Pages route, and verify it (§17).
  It is inert under `noindex` now and is exactly what the cutover needs.

### 2c. Copy, don't touch

**Nothing under `pages/`, and no component only the Pages tree renders, is edited in this
phase.** The Pages route is the production page and the parity reference; changing it moves the
reference you are diffing against.

- **Copy the page and its feature components** into the new route's `_components/` (or
  `app/_shared/` when two pages need them). Copy, never import a Pages page/feature component —
  importing couples the trees, and those components carry SWR/TanStack, client effects and
  admin UI you are about to remove.
- **Keep the markup, class strings, copy and business rules.** Visual parity is the contract;
  the look is optimized later (CSS modules for repeated classes, §13), not redesigned.
- **Replace the implementation:**

  | Pages implementation | App Router implementation |
  |---|---|
  | `getServerSideProps` / `getStaticProps` + dehydrated TanStack/SWR cache | loaders awaited during SSR (§6) |
  | `useQuery` / `useSWR` / `useInfiniteQuery` for a section | server read in the section, streamed through `<Suspense>` (§8) |
  | client-fetched-after-load sections, `LazyMount`, IntersectionObserver fetches | streamed sections (first page in the HTML) |
  | tab/sort/"show more" client state | URL state + `SwapRegion` + a Server Action (§12) |
  | `useMutation` / SWR mutate | Server Action calling the route's **service**, then refresh (§1 rule 10) |
  | click handlers on every button | server markup + `data-*` + one delegated `ActionHost` (§10) |
  | inline admin controls | removed — Admin Hub (§15) |

- **Shared non-UI modules are imported, not copied** — `lib/`, `utils/`, `constants/`,
  `schemas/`, `services/`. They *are* the business logic; copying them would fork it. Design
  system atoms (`components/ui/**`) may be imported too when they are server-safe as they are.
  If a shared module needs a change to work from a Server Component, the change must be
  **behaviour-neutral for the Pages tree** (e.g. splitting a server-safe helper out of a
  client module, as `isPledgingUiHost` moved to `lib/pledging/hostname.ts` and is re-exported
  from its old home). Anything more than that: copy the module into the app tree instead.

### 2d. Navigation between the two trees

- **From an App Router page:** link to the App Router page when one exists; otherwise link to the
  Pages URL. A link to a Pages URL is a hard navigation — use `<a>` or
  `<Link prefetch={false}>` (a `next/link` prefetch of a Pages route requests `?_rsc` and 404s).
  Links between App Router pages are normal `<Link>`s.
- **One helper decides:** `app/_shared/lib/routes.ts` lists the App Router route patterns
  (`MIGRATED`; a new page adds its pattern in the same change) and `linkKind()` says soft or
  hard. Write links as `<SiteLink href="/real/path">` (`app/_shared/primitives/SiteLink.tsx`): a
  soft `<Link>` to an App Router page, else a plain `<a>` to the Pages URL, with no prefetch
  unless asked.
- `returnTo` / `back=` values carry the App Router path of the page that opened the flow, so
  closing a flow returns to the App Router page.
- **From a Pages page:** nothing changes. No links, redirects or banners pointing at the App Router
  are added to the Pages tree in this phase.
- The shared chrome (`app/(app)/_components/shell`) follows the same helper: nav items
  whose target is migrated go to the App Router, the rest to Pages.

---

## 3. The per-page architecture doc

One doc per page: `docs/architecture/<page>-app-router.md`, registered in the README index.
It is the durable record for that page **and** the place its database wishes are written
down, so a v2 RPC session can be run later from the docs alone. Brevity rules from CLAUDE.md
apply — tables, not prose.

1. **Status**, App Router path, the Pages route it mirrors, the in-use evidence (§2a), last
   measured.
2. **Design pillars / key considerations** (what is specific to this page).
3. **Section registry** — the table form of §5 (id, config key, seed key, params, shared
   section?, deferred?).
4. **Reads** — per read: source today (RPC / plain read), critical or deferred, invalidation
   domain.
5. **Caching strategy (documented, not built)** — per read: would it be shared or
   viewer-scoped, its tags and lifetime, who invalidates it. Mirror the rows into
   [app-router-caching.md](app-router-caching.md)'s table.
6. **v2 caller spec + implied indexes** (§16).
7. **Writes** — chokepoint route, Server Action, analytics event.
8. **Copied components** — Pages source file → new file, and what was converted (§2c).
9. **Admin tools removed** and where each lives in the hub (§15).
10. **Deviations from the Pages route** (behaviour that differs by design).
11. **Measurements** — first-load JS, document gzip/brotli (rich and sparse record), TTFB,
    against the Pages route on the same record.
12. **Strengths & weaknesses, for the next refactor** — what this page's shape makes easy or
    hard, what it owes, what to optimize next. Written for a future session, not as a
    changelog.
13. A Mermaid diagram (the wave), trade-offs, feedback & improvements.

[nomination-app-router.md](../../routes/nomination.md) predates this template; bring it up to
it when that page is next touched.

---

## 4. Route skeleton

```
app/(app)/<real path>/
  page.tsx               # await the gate FIRST (real 404), start the wave, render layout + registry
                         # no loading.tsx on a page that can 404 (§7.6)
  error.tsx              # route-segment backstop (console.error until a reporter lands)
  not-found.tsx
  _lib/
    loaders.ts           # the gate + cache()-wrapped reads, primitives-only args
    pageData.ts          # createPageData / preloadWave — every read, one place
    pageModel.ts         # every gate + derived value, computed once
    sectionRegistry.tsx  # registry id → component (typed against the §5 registry)
    sectionActions.tsx   # "use server" — one action per page-specific swappable body
    requestModel.ts      # rebuild the model inside a Server Action
    actions.ts           # "use server" — the page's writes
  _components/           # page-specific sections, rail, islands

app/_shared/             # used by 2+ pages — never copy a third time
  primitives/            # SectionSkeleton, delegated.ts (data-* builders), SiteLink, BlinkerArrow, SvgDefs
  islands/               # SwapRegion, SwapTabs, ActionHost core, BrowsePageEffects, BrowseSearch, CyclingWord
  boundaries/            # SectionErrorBoundary
  lib/                   # routes (§2d), urlState, viewerApi, timing, loaderUtils, metadata, browseLogic
  sections/<section>/    # shared sections (§9): nominationCard, browse, siteFooter
```

**Already in `app/_shared/`** (moved out of the nomination route by the podcast page):
`islands/` useDelegatedClicks (the one delegated click listener; the browse indexes use it too), SwapRegion, SwapTabs, SwapSortMenu, embeds · `boundaries/` SectionErrorBoundary ·
`primitives/` SectionShell (+ `innerClassName` for a page's container), SectionSkeleton,
HoverTip, delegated · `lib/` urlState (takes any `{ pagePath, searchParams }`), timing
(`ctx.page` names the log keyword), viewerApi, flow (FlowContext/FlowKind), text, tweet,
routes · `sections/voices`, `sections/activity` (the ticker) · islands `PageEffects`
(`aliases` prop; `data-nav-progress="scroll"`) · primitives `ShowMoreLess`, `avatars`,
`BlinkerArrow`, `SiteLink` (the `routes.ts`-aware link). From the profile page:
`sections/sectionNav` (the entity pages' `V3SectionNav`: pills, back, star and share as
slots), `sections/share/PageShareSection` + `ShareCardPreview` (podcast and speaker share),
`sections/saylor` (the featured-nomination card + its loaders), primitives `SectionFrame` and
`SocialIcon`, island `SearchField`, and `MoneyBadges`' optional
contributors `hover`. A route keeps a thin wrapper only where it narrows a shared type
(`primitives/delegated.ts` narrows `action`/`dialog` names; `_lib/timing.ts` fills in its page
keyword). Anything else a second page needs moves the same way, with its imports repointed.

---

## 5. One section registry

Today one section's identity is spread across files that drift. Topics & Questions alone is
`shape` (nomination `page_config`), `topics_questions` (podcast `page_config` + podcast
seeding), `topics` (nomination seeding); nav labels are a separate map in `SectionNav.tsx`;
components are in `sectionRegistry.tsx`; legacy URL aliases (`?f=media`, `#videos`) are
hand-mapped in `PageEffects`; seeding keys are a separate list in
`components/admin/seedingTracker/sections.ts`.

**Each page type gets one registry** — extend the existing manifest
(`lib/nomination/sections.ts` for nominations, `lib/podcast/defaults.ts` for podcasts) rather
than adding a new one. Every entry owns every fact about its section:

| Field | Drives |
|---|---|
| `id` | the canonical id: DOM `id`, `#anchor`, `data-section-ref-key`, analytics `surface`, query-param prefix (`?<id>_tab=`) |
| `configKey` | the key stored in `page_config.sections` — stays as the DB has it (no migrations); maps to `id` |
| `seedKeys` | seeding tracker keys / seed sections that fill it |
| `defaultVisible`, `order`, `pinned` | layout defaults (SQL receives them as `p_section_defaults`, never names an id) |
| `nav` | nav-pill label, or absent (not every section gets a pill) |
| `params` | the URL state it owns (`tab`, `sort`, `page`) with defaults and allowed values |
| `aliases` | legacy hashes/params that must still land here (`#videos`, `?f=media`) |
| `scroll` | scroll margin / sticky-header offset for scroll-to and scroll-from-URL |
| `shared` | the `app/_shared/sections/*` implementation, if any |
| `promoOverride`, `title`/`subtitle` defaults | page-specific behaviour |

Everything reads from it: layout resolution (`resolve…Sections`, which **dedupes first-wins**
— stored configs can hold an id twice, and the live nomination page once rendered two
`<section id="related">`), `urlState`, nav, `PageEffects`' deep-link handling, the seeding
tracker, analytics surfaces. The app-side component map is typed
`Record<SectionId, Entry>` against it, so a missing component is a type error. A test asserts
every entry's `seedKeys` exist in `SEEDING_SECTIONS` until the tracker reads the registry
directly. **A section shared across pages uses the same canonical `id` on every page**; the
per-page `configKey` absorbs historical differences.

---

## 6. Data — async calls now, bundled by cost, deferred behind Suspense

The Pages route's original 13–15 *dependent* round trips were the whole latency problem. The
App Router page must not reintroduce a waterfall, and must not let slow data block fast data.

### 6a. Fire every read up front; await each where it renders

```ts
// _lib/loaders.ts — cache()-wrapped, PRIMITIVES ONLY.
export const loadPodcastCore = cache(async (slug: string) => { … });

// _lib/pageData.ts
export function createPageData(k: PageDataKey) {
  return {
    gate:     () => loadPodcastGate(k.slug),
    core:     () => loadPodcastCore(k.slug),
    episodes: () => loadPodcastEpisodes(k.slug, k.isMobile),
    viewer:   () => loadPodcastViewer(k.slug, k.profileId),
  };
}
export function preloadWave(data) {
  for (const read of Object.values(data)) void read();
}
```

- `cache()` keys on **argument identity**: a client object or an options literal misses the
  cache and silently doubles the read. Get the Supabase client inside the loader.
- `preloadWave` runs before anything is awaited — one wave. **Wave 2** only for reads that
  need an id wave 1 produced; start it the instant that read resolves, not in the section.
- Sections call `model.data.<x>()` and get the in-flight promise. Never `<Section promise={p}/>`.
- Inside a section, `Promise.all`, never stacked `await`s.

### 6b. Bundle by cost, not by page

Classify every read in the page doc: **critical** (the gate, above-the-fold) or **deferred**
(everything below the fold, streamed through its section's `<Suspense>`). Then:

- **Nothing above the fold may wait on a read that also carries below-the-fold data.** If a
  bundle RPC mixes a cheap hero field with a slow aggregate, don't await the bundle for the
  hero: read the hero field with its own small indexed read, and let the bundle stream behind
  Suspense.
- **Cut, don't widen.** A slow slice inside a bundle becomes its own async call in its own
  loader, started in the wave, awaited in its own section. Several calls in parallel cost the
  *max*; one plpgsql bundle costs the *sum* (it runs statements serially in one backend).
- **Existing bundles can be split without touching SQL** when they take per-list limits:
  `get_nomination_page_sections` reads every limit from `p_limits` and `LIMIT 0` returns
  nothing, so it can be called twice with complementary limits (the caching doc uses this to
  separate vote data from content).
- **Deferred ≠ fetched late.** A deferred read starts in the wave and streams when done. Only
  state the visitor has not asked for (another tab, page 2) is fetched later, via §12.
- Record each cut in the page doc's v2 spec — it is exactly the bundling the v2 functions
  should have (page-rpc-redesign.md §2f).

**Failure posture:** only the read that carries the 404 may be fatal. Every other loader
degrades to its empty shape and logs — one failing section renders empty, never a 500.

---

## 7. The metadata gate, `loading.tsx`, and why the head flushes

The App Router **cannot emit `<head>` until `generateMetadata` resolves**; every stylesheet,
font and the LCP image queue behind whatever it awaits. Awaiting `core` there gave the
nomination page a 40 ms TTFB whose **first subresource request started at 1,122 ms**.

1. **A cheap gate — plain indexed reads in the loader, not a new RPC.** `loadNominationGate`
   (`_lib/loaders.ts`) is the template: both slugs resolved together, then the count
   (`count: "exact", head: true`) with the hidden flag. It returns only what the 404 decision
   and `<head>` need.
2. **Three-way result:** `{ kind: "ok", gate } | { kind: "missing" } | { kind: "unavailable" }`.
   `missing` must be true on *exactly* the inputs that make `core` null. `unavailable` (a read
   failed) decides nothing — the gate is a fast path, `core` is the authority; treating a
   failed read as a 404 served "not found" for live nominations. `hidden` is returned, not
   acted on (admin-bypassable).
3. **Pick the client for the failure direction.** The gate reads the hidden flag with the
   service-role client: under anon, RLS silently returning no row would read as "not hidden"
   and fail **open**. Select only non-sensitive columns.
4. **`generateMetadata` awaits the gate**, and `core` only on `unavailable`.
5. **`page.tsx` awaits the gate** (same `cache()` promise), 404s on `missing` or
   `hidden && !isAdmin`, then awaits `core`, whose own gate stays authoritative.
6. **No route-level `loading.tsx` on a page that can 404.** On Next 16, `generateMetadata`
   streams for browsers (it no longer holds the head), and a `loading.tsx` fallback commits
   the response the moment it renders. A `notFound()` in the page then lands mid-stream: Next
   sends **200 with `<meta name="robots" content="noindex">`** (its documented soft 404),
   to browsers and HTML-limited bots alike. Measured 2026-09-24 on 16.3.6: unknown
   nominations returned 200 until both routes were fixed ([finalization F13](app-router-finalization.md#f13-real-http-404s-done-2026-09-24)).
   Instead, `page.tsx` awaits the cheap gate **at its top, before any `<Suspense>`**. The
   first byte then waits one indexed read, a miss is a real 404, and the head goes out with
   the shell. Everything after the gate streams through per-section `<Suspense>`. If the page
   must also await something slower (the nomination page's `core`), wrap the tree that needs
   it in its own `<Suspense>` inside the page, below the gate — never `loading.tsx`.

The gate is the only thing awaited before the first byte, which is why it must be cheap. A
page with no 404 case (landing, dashboard) needs no gate and may use `loading.tsx`.

**A `loading.tsx` also wraps every page below its segment, route groups included.** One placed
for an index page becomes the loading state of each child route too. When the route groups
merged into `(app)` (2026-10-01), `podcasts/loading.tsx` (the index's skeleton) started wrapping
the podcast, episode and nomination pages: every load of them flashed "Browse the shows…"
before their own skeleton, and their 404s went out as 200 + `noindex` again (seen on testnet
2026-10-02). An index page with child routes keeps its `loading.tsx` in a route group of its
own: `podcasts/(index)/{page,loading,error}.tsx`. Build-enforced:
`app/_shared/__tests__/loadingBoundaryScope.test.ts` fails when a `loading.tsx` has any page
below its segment but its own.

```mermaid
sequenceDiagram
    participant Page as page.tsx
    participant Meta as generateMetadata
    participant Gate as gate (indexed reads)
    participant Wave as every other read
    participant B as Browser
    Page->>Gate: await (cheap) — before any Suspense
    alt missing, or hidden and not admin
        Page-->>B: real HTTP 404 — nothing has been sent yet
    else unavailable (a read failed)
        Page->>Wave: await core instead — slower, never a false 404
    else ok
        Page->>Wave: start every read, unawaited
        Page-->>B: head + shell + hero (the gate answers them)
        Meta-->>B: metadata (streamed for browsers; in the head for HTML-limited bots)
        Wave-->>B: each section streams through its own Suspense
    end
```

---

## 8. Suspense and streaming

- **Wrap** each below-the-fold section in `<Suspense>` with a skeleton shaped like it; **don't**
  wrap the hero or anything `core` already answers.
- **One boundary per section**, applied by the registry map: `<section>` →
  `SectionErrorBoundary` → `<Suspense>` → component.
- **Error isolation is a Client class component** (`SectionErrorBoundary`), not `error.tsx`
  (which replaces the whole segment). Its `children` stay server-rendered. Use it per card
  where one bad row can throw (one `<Tweet>` with `entities: null` took down all of Voices).
- **Crawlers do not get in-order HTML on Next 16.** "Bots get buffered, in-order HTML" was
  measured on Next 14. Next 16 holds the response only for **HTML-limited bots** (its
  `htmlLimitedBots` list: Twitterbot, Slackbot, Bingbot, facebookexternalhit, LinkedInBot, …),
  and only until `generateMetadata` resolves. Googlebot counts as a JS-rendering bot, and
  GPTBot, ClaudeBot and PerplexityBot aren't on the list at all, so they all get the live
  stream. Measured 2026-09-24 on 16.3.6 (`next start`, Saylor/JRE nomination): browser,
  Googlebot and GPTBot got first byte at ~10–350 ms with 22 Suspense boundaries sent as
  fallbacks. Twitterbot's first byte was held to 2.75 s, but it still got 20 fallbacks. In
  every case a boundary that resolves after the shell ships as a `<template id="B:n">`
  placeholder in place, plus the real HTML in a `<div hidden id="S:n">` near the end, plus a
  `$RC` script that swaps them. Googlebot runs that script. A no-JS crawler reads skeletons
  where sections should be, and the sections themselves hidden at the bottom (the Voices
  section sat at byte 744k of 1,017k, inside a hidden div). The fix, for every page, is
  [app-router-finalization.md F1](app-router-finalization.md#f1-crawlers-get-in-order-html).
  `htmlLimitedBots` (`next.config.js`) is Next's default list plus the AI crawlers, so their
  `<title>`/meta are in `<head>`; it cannot buffer the content (tech-debt).

---

## 9. Shared sections across pages

Topics & Questions, What People Are Saying (embedded media), Supporters, Deep Dive, Share,
Catalysts and Updates each exist, or will, on more than one page. They are built **once**, in
`app/_shared/sections/<section>/`:

```
app/_shared/sections/shape/
  ShapeBody.tsx      # server: renders ONE state (tab/sort/count) + the pure view model
  ShapeBody.module.css
  load.ts            # cache()-wrapped loaders keyed by the SUBJECT
  index.ts           # the public surface
# each page: a thin <Section>.tsx (frame, header CTA, swap action) that binds it
```

- **Keyed by subject, not by page.** Props are a small serializable object —
  `{ subject: { podcastId, nomineeProfileId | null }, state, labels }` — never a page's
  `model`. Topics on a podcast page are the same list with `nomineeProfileId: null`; on a
  nomination page it's set. That is also what makes the section cacheable (the caching doc's
  cached functions cannot take `model`).
- **The page adapts, the section doesn't branch on page type.** The page's registry entry
  passes the subject, its `id` (for params/DOM id) and title overrides.
- **Swap actions re-derive their gates from the subject** on the server, like
  `loadRequestModel` does today; the client sends only the requested state, and the subject is
  bound server-side as slugs or ids the page resolved — never trusted from the client.
- **Built: `sections/voices`** — the embedded-media section, from the Pages podcast page's
  `CommunityHighlightsV2` markup (platform pills, masonry, Show more) plus the nomination
  section's link handling: **All** pages media first and links after them, and **Others**
  shows the links alone in a two-column grid. Subject
  `{ surface: "podcast" | "nomination" | "speaker", podcastId, profileId, xHandle }` picks the
  `show_on_*` flag. Media and links are two reads fired together. The page passes its section
  id, titles, frame, page size, empty state and its own bound swap action; `VoicesBody`
  renders both first paint and swaps. The nomination page's "What People Are Saying" uses it.
  Its Pages-only Top/Recent sort and dLogos tab were dropped by decision. Page 1 keeps the
  600px clip, folded into the pager: its first Show more expands the clip in place (a CSS
  checkbox; `OverflowProbe` says whether it clips at all), then Show less / Show more page as
  everywhere else (the old `Collapsible` island stacked a second pill under the pager's).
- **Paging footer: `primitives/ShowMoreLess`** — every paged section (Voices, Catalysts,
  Supporters, Shape, Updates, Episodes, Leaderboard, Board, Fan activity) renders Show less /
  Show more side by side as the canonical `PILL_BUTTON_CLASS` pill; Show less swaps back to
  page 1 with `scroll: true`. A control may be a `<label htmlFor>` instead (an in-place
  expand before the first swap, as Voices' clip). The row dims while the `SwapRegion` loads. A fade over the list
  stays optional, per section (Episodes keeps its).
- **Built: `sections/shape`** — Topics & Questions as ONE section (`ShapeSection` +
  `ShapeSectionBody`) and one data path for every page: the page passes a subject
  (`{ podcastId, speakerProfileId | null }`), its frame/titles, the suggest dialog, the row share
  wiring and its bound swap action. Same reads (`loadShapeRows` + `loadShapeTotals`, true
  totals on every tab), tabs, Top-votes default sort, rows and look (the section filter pills,
  numbered hairline rows); a show-wide subject adds the "for <speaker>" line. The v2 target is in
  page-rpc-redesign.md §3.
- **Built: `primitives/pillTabs`** — the one tab / filter / sort pill look of a section body
  (What People Are Saying's), shared by Voices, Shape and the nomination Supporters.
- **Built: `sections/share/ShareButtons`** — the labelled platform grid of every inline share
  section; each page keeps its own preview (the nomination page's stored cards, the podcast
  page's canvas-drawn cards as an island).
- **Deep links hold their target** (`PageEffects`): the sections above a `?f=` / `#id` target
- **Built: `sections/siteFooter`** — the ONE footer of every App Router page with site chrome
  (develop's `components/footer/SiteFooter` as a Server Component; the full-screen flows wear
  none). `AppShell` mounts it once, under every `(app)` page; no page mounts its own. Self-tokened; the strip and
  the constellation stream in their own `<Suspense>`; the constellation's riders and the signup
  form are lazy chunks. See
  [site-footer.md](../../features/site-footer/architecture.md).
  stream in after the first scroll and push it down, so the page re-aligns on every resize
  until the reader scrolls (6 s at most). The Pages route rendered everything first and never
  needed it.
- **Shared primitives from the podcast page:** `FanStack` (hexagon fan stack),
  `SearchFilter` (+ `SearchInline`, and `data-search-text` matching), `SwapSortMenu`'s labelled
  check-mark menu (`menuLabel`), `ContributorsHover` (a money badge's lazy top-contributors
  card), `OverflowProbe` (measures a CSS line-clamp so its More / Less toggle shows only when the
  text overflows), and `PageEffects`' row links (`data-row` → the row's
  `a[data-row-link]`, for table rows the original made clickable with `onClick`).
- **Extract on second use.** When your page needs a section another App Router page already
  built, move that one into `app/_shared/` (page-specific inputs become subject props), point
  both pages at it, and verify both against their Pages routes. Do not copy the Pages component
  a second time — the first App Router conversion is the one to share. Only when no App Router
  page has the section yet do you start from a copy of the Pages component (§2c).

---

## 10. The interactivity budget

Target: **three eager client leaves plus one delegated click listener.**

1. The controlled form inputs (sign form, search box).
2. `PageEffects` — nav highlight, sticky headers, deep links (reads `aliases` + `scroll` from
   the §5 registry), mobile bars. Renders `null`.
3. `ActionHost` — one document-level listener.

Everything else is plain server markup with a `data-*` attribute from
`primitives/delegated.ts` (`nominate()`, `share()`, `action()`, `dialog()`); `ActionHost`
lazily imports what the click needs and sets `data-pending` / `data-copied`. Every page's
`ActionHost` is the shared `useDelegatedClicks` (`app/_shared/islands/`) bound to its own
actions and dialogs; an action returns `PageActionResult` (`_shared/lib/actionResult.ts`: the
envelope + its capture, an optional sign-in prompt or follow-up dialog). Every dialog is App
Router code (`app/_shared/islands/dialogs/`, `app/_shared/share/`, or the page's own
`islands/dialogs/`). The Pages-router bridge (`PagesRouterBridge` / `PagesDialogFrame`) remains only for the Admin Hub (the admin stays on Pages, F3); nothing else may use it. A dialog that toasts through the shadcn
toaster mounts `LazyToaster`, which renders once however many hosts ask. Sign-in is
`app/_shared/auth/SignInDialog`; onboarding and ⌘K search are App Router code too
(finalization F15). Prefetch the share
module on idle so the click stays inside the popup gesture window.

**CSS-first for pure-UI behaviour** (checkbox/radio reveals, scroll-snap carousels, CSS
tooltips). Cost: no autoplay, overflow estimated server-side. Accept it or make it an island —
never half-hydrate.

**Lazy-split islands through a client module** (`islands/lazy.tsx`). `next/dynamic` called
from a Server Component does not split — measured on 14.2.35 and stated in Next 16's own
lazy-loading guide. 67 kB route chunk vs 7 kB.

---

## 11. No client data library (and when to break it)

The nomination and nominate routes ship no TanStack and no SWR: Server Components await
loaders, list state is the URL, writes are Server Actions + a refresh. A disclosed deviation
from CLAUDE.md's TanStack rule that has held across two pages.

Reach for TanStack only for genuinely client-owned state (search-as-you-type, an infinite feed
with optimistic writes) — and mount `QueryClientProvider` in that route's layout, not the root.
Money hooks (`useQuickVote`, `usePodcastPledge`) keep SWR internally; they carry consent /
SetupIntent / charge-claim rules and are reused unchanged.

---

## 12. Tabs, sorts, paging — one generic region

Every tabbed / sorted / paged list goes through **`SwapRegion`**. The body renders on first
load with **only the active state's first page**; `data-swap="<state>"` asks the section's
bound Server Action for another state, which replaces it.

**Wiring (6 steps):** (1) split into `<Section>` (reads default state from the URL via the
registry's `params`) and `<SectionBody … state>`; (2) wrap the body in
`<SwapRegion action={loadXBody.bind(null, target)}>`; (3) the action **parses and clamps every
value** and re-derives every gate server-side; (4) mark the body with
`data-swap-current={JSON.stringify(state)}`; (5) tab bars are `SwapTabs` (Radix,
`activationMode="manual"`, controlled so a failed swap reverts), paging uses
`swap({ page }, { kind: "more" })`, collapse uses `{ scroll: true }`; (6) each control carries
`data-swap-href={paramPatch(id, …)}`.

**Caching tabs — four layers, all in `SwapRegion`:**

| Layer | Mechanism | Effect |
|---|---|---|
| Per state | `seen: Map<stateKey, ReactNode>` | returning to a tab is instant, zero requests |
| Concurrent | `inflight: Map<stateKey, Promise>` | a double tap fires one request |
| URL | `paramPatch` → `replaceState` | reload / refresh render the same state; shareable |
| Invalidation | new `children` on refresh | a write's refresh drops every kept body |

**Layout stability:** lock the height while loading and release it in the **same commit** as
the new body; commit in `startTransition` (no second skeleton); `overflow-anchor: none`;
animate height with an explicit clamp on both ends, skipped under reduced motion.

**Cost:** a tab tap is a round trip behind a skeleton — the trade that removes the other tabs
from the document. Plain `<Link scroll={false} href={hrefWith(…)}>` paging is fine where a full
navigation is acceptable.

---

## 13. Minimal payload, and caching

Server markup is paid **twice**; treat every element as costing double.

- **One limits registry per page** (like `lib/nomination/pageLimits.ts`), each the smallest
  first-page size the component renders. **Device-aware** limits from the User-Agent, passed as
  a primitive.
- **Hidden sections are not rendered, so not read.**
- **Class strings are the biggest single weight:** on the nomination document `className` was
  **28% of the RSC payload** (and duplicated in the HTML). Long repeated class strings become
  CSS-module classes via `@apply` (`primitives/SectionShell.module.css`); `<symbol>`/`<use>`
  for repeated SVG; fixed-size avatars.
- **CSS-module trap:** never `@apply dark:…` or `@apply group-…:…` in a module — the ancestor
  gets scoped too and the rule silently never matches. Write ancestors as
  `:global(.dark) .x { @apply … }`, and grep the built CSS after adding a module.
- **Log bytes next to milliseconds** (`[<page>:q] {label, ms, bytes}`). These pages are
  payload- and latency-bound, not query-bound; check bytes before any query tuning.
- **Caching is documented in this phase, not built.** Each page doc's caching-strategy section
  (§3 item 5) and a row per read in [app-router-caching.md](app-router-caching.md)'s table (tags,
  lifetime, invalidation domain) are written in the same change as the read. Pages stay
  `force-dynamic` under the App Router no-store rule. The one existing exception stays as it is:
  recent votes' `unstable_cache` (60 s, site-wide, non-personal — it removed a 2.6–5.4 s tail);
  don't add others. Write every read so it *could* be cached later: viewer-scoped data in its
  own read, never mixed with anonymous data; `isAdmin`, `promo`, `origin` kept out of shared
  reads.

---

## 14. Shell, layout, CSS, fonts

- **`app/layout.tsx` owns `<html>`/`<body>`**; keep it free of `cookies()`/`headers()` (one
  dynamic API there makes every app route dynamic). Per-request chrome lives in the route
  group's layout — and must sit behind `<Suspense>` once Cache Components is on.
- **One route group for the shell** — `(app)`, one layout, so the shell persists across
  navigations; pages without it in `(standalone)`.
- **`overflow-x-clip` on `<body>`, never `hidden`** — `hidden` on `<html>` + `<body>` turns body
  into a non-scrolling scroll container and breaks every `position: sticky`.
- **Fonts: `lib/fonts/index.ts`**, shared by both routers, `display: "swap"` with
  `adjustFontFallback`. New faces go there — never a Google Fonts `<link>` or an `@font-face`
  stylesheet. `public/fonts/Author` is only for the canvas/share-card renderers; a page must not
  import them (`import type` is fine).
- **The app tree's own Tailwind content set** (`styles/app.css` → `tailwind.app.config.js`,
  the import closure from `scripts/app-tailwind-content.js`): 61.6 kB → 26.9 kB gzipped.
  `@import` must come before `@config` or the stylesheet is silently empty. `npm run build`'s
  `prebuild` (`scripts/check-app-css-coverage.mjs`) fails if a class written under `app/` lost
  its rule; runtime-assembled classes go in `SAFELIST`. Never fork the theme.
- **Providers stay minimal** (`app/providers.tsx`): theme, lazy PostHog, tooltip, toaster, host
  gate. Theme is light by default and **forced** light for signed-out visitors.

---

## 15. Inline admin tools are removed

Migrated pages carry **no** inline admin UI: no edit pencils, no layout editor
(`EditPageLayoutModal`), no seeding modals (`SeedPageModal`, `SectionSeedDialog`,
`SeedingModal` entry points), no pickers (`FeaturedEpisodesPicker`), no feature/delete controls
on rows, no admin banners. They belong to the per-page **Admin Hub**
([admin-hub.md](../../features/admin-hub/architecture.md)).

- Inventory every admin affordance of the Pages route in the page doc, with its hub
  destination. A tool the hub does not have yet is a hub gap — record it in admin-hub.md; do not
  port it inline "for now". The untouched Pages route keeps the old tools reachable
  meanwhile — that is what makes dropping them from the App Router page safe.
- Copying a Pages component (§2c) means **stripping** its admin branches, not carrying them
  over behind `isAdmin`.
- The only admin behaviour left on the page is **seeing a hidden page** (the gate's
  admin/manager bypass, decided server-side and only on a hidden page) and the hub island,
  which decides client-side whether to show itself ([page-rpc-redesign.md §10](page-rpc-redesign.md)).
- **No `isAdmin` on any page model** (done 2026-09-30 across podcast, nomination and profile):
  no admin-only tabs (Featured shows only when something is featured), no admin empty-state
  stubs ("Add First Catalyst", "Post First Update"), no server-passed admin flags. The welcome
  modals' "never for an admin" is asked client-side (`useIsAdmin`) inside their islands.
  The shell's Admin menu (a link to `/admin`, not an in-page tool) is the one server-side
  `isDLogosEmail` left in the site chrome.
- Removing them also keeps `isAdmin` out of section rendering — one fewer cache-key dimension
  (caching doc §2) and one fewer client bundle.

---

## 16. v2 caller spec — what each page writes down about its reads

No RPCs are built during the migration, but every page session records **what the page wants
from the database** so the v2 rewrite ([page-rpc-redesign.md](page-rpc-redesign.md)) can be
designed across pages from the docs. In the page doc, one row per logical read:

| Field | Example |
|---|---|
| Read / section | Topics & Questions, first page |
| Today | `get_nomination_page_sections.topics` (RPC) / plain read in `loadShapeTopics` |
| Subject params | `(podcast_id, nominee_profile_id \| null)` |
| Fields actually rendered | `id, title, type, vote_count, created_at, submitter.{name,image}` |
| Filter / sort / page size | `type in (statement,question)`, `vote_count desc, id`, 3 (mobile) / 5 |
| Includes (per-row joins) | submitter, viewer `has_voted` (viewer-scoped → separate) |
| Critical or deferred | deferred |
| Invalidation domain | content |
| v2 function family | `get_topics_page` (2c list contract) |
| Reused by | podcast page (`nominee_profile_id = null`), speaker page |
| Implied indexes | `topics (podcast_id, speaker_profile_id, vote_count DESC, id DESC)` — **not built** |

Rules for filling it in:

- **Name the tables and the subject, not the page** — the same list on two pages must land on
  the same function. Before writing a row, check the other page docs for one that already
  covers it and reference it.
- **List only the fields the page renders.** The v2 contract lets callers pick fields
  (page-rpc-redesign.md §2g), so this list *is* the caller's projection.
- **Key people by profile id and return the slug.** A read that matches or returns an X handle
  (or username) is a v2 migration item: add it to
  [page-rpc-redesign.md §9](page-rpc-redesign.md#9-handle-keyed-reads-to-move-to-profile-ids-and-slugs)
  rather than building a handle-based link or lookup around it.
- **Indexes are documented, never created** — and marked "verify with `EXPLAIN (ANALYZE,
  BUFFERS)` first"; these pages have been payload-bound, not query-bound.
- Add a one-line pointer to page-rpc-redesign.md §7 for each gap (a read that needed a
  workaround), with the detail in the page doc.

---

## 17. Verification — the gate before a migrated page merges

1. **Screenshot diff at 390 / 768 / 1440** of `/<path>` against the live Pages route on
   the **same real record**, signed out and signed in. **Scroll through the page first** —
   `content-visibility: auto` leaves unvisited sections blank in a cold full-page screenshot.
2. **Real backend data, not demo fixtures.** Every structural gap on the nomination page (no
   rail, no hero carousel, a raw id in the nav, dark as default, the `entities: null` tweet) was
   invisible on fixtures and obvious on one popular real record.
3. **Crawler:** Googlebot UA against a production build — every section's first page in the
   HTML (Next 16 still streams to bots, §8, so count the content, not the `S:` segments), and
   the metadata at parity with the Pages route (§2b: canonical to the real path, og:image,
   JSON-LD) even though App Router is `noindex` for now.
4. **Headers:** `/<path>` returns `private, no-store` and `noindex, nofollow` (the existing
   `/:path*` rule).
5. **Pages tree untouched:** `git diff --stat` shows nothing under `pages/` and no edit to a
   component only the Pages tree renders; any shared module you changed is behaviour-neutral for
   Pages (§2c).
6. **Navigation:** every outbound link goes to the App Router page where one exists, else a hard
   link to the Pages URL (§2d); flows opened from the page return to it.
7. **Deep links:** every registry alias (old `#hash`, `?f=` params) lands on its section.
8. **JS disabled:** the non-streamed shell is coherent.
9. **`npx tsc --noEmit` clean, `npm run build` green** (includes the CSS-coverage `prebuild`).
   `npm test` is not a usable gate on its own (~34 suites fail on base): **no new failing
   suites**, `coverage.test.ts` green (every new `.from()`/`.rpc()` has a demo fixture/handler
   or an `OUT_OF_DEMO_SCOPE` entry). `npm run lint`: no new errors or compiler warnings in your
   files.
10. **Analytics:** every user action still fires its `ANALYTICS_EVENTS.<feature>.<event>`
   through its chokepoint — moving a CTA to a delegated handler is where captures go missing.
11. **Bundle:** `ANALYZE=1 npm run build`; record first-load JS against the Pages route.
12. **Docs updated:** page doc (registry, reads, caching strategy, v2 spec, copied components,
    admin tools, measurements, strengths & weaknesses), caching table, page-rpc-redesign §7
    pointers, README row.

---

## 18. Traps — every one cost real debugging time

- **A default state must never depend on `:has()`** — Chromium can leave it unapplied on
  streamed elements. Defaults are plain classes; `:has()` only switches away.
- **A failed gate read is not a 404; an RLS-hidden row must fail closed** (§7).
- **A parent's `loading.tsx` is every child page's loading state** — and a soft 404 for them (§7).
- **`next/dynamic` from a Server Component does not split** (§10).
- **A `next/link` from the app tree to a Pages route prefetches `?_rsc` and 404s** — use `<a>`
  or `prefetch={false}` (§2d).
- **Editing a shared module "just slightly" changes the Pages route you are diffing against** —
  behaviour-neutral changes only, else copy (§2c).
- **Prefetch a `force-dynamic` target explicitly** (found on Next 14; Next 16 rebuilt
  prefetching — re-check in the network panel).
- **tailwind-merge drops `leading-*` placed before a font-size class.**
- **Lone UTF-16 surrogates cause hydration mismatches** — initials via a `wellFormed` helper.
- **`content-visibility: auto` moves scroll targets**; lay the target out before scrolling.
- **`overflow-x: hidden` on `<html>` + `<body>` kills sticky** (§14).
- **`@apply dark:` in a CSS module silently never matches** (§13).
- **`<style jsx>` with an interpolated value hangs `next build`** (§1a).
- **`unstable_cache` does not store a failure** — and a cached loader must throw, not return
  empty, or the empty result is cached for its lifetime.
- **Self-HTTP reads count against `withPublicReadApi`'s 60/min per-IP limit** on cache misses,
  keyed on the server's IP. Prefer calling the service or table directly.
- **`@stripe/stripe-js`'s default entry loads ~250 kB as a side effect** — import `/pure`.
- **`SECURITY DEFINER` bypasses RLS** — a nested function relying on anon RLS to hide a column
  (`voter.email`) publishes it into the HTML. Redaction is re-applied in the projection, never
  inherited.
- **Any external image goes through `getProxiedImageUrl`** (and Next 16 needs
  `images.localPatterns` for the proxy's query string — already configured).
- **Nothing reports errors** (Sentry removed): `error.tsx` `console.error`s only. Keep new
  routes' `error.tsx` in that shape so the replacement reporter wires into one known set.
- **A shared `lib/` loader can drag a client module into a Server Component.** `lib/load-home.ts`
  → `lib/load-delphi-landing.ts` imported `landingData.tsx` (a `createContext` module) for a
  type and a constant. Turbopack fails the build ("importing a module that depends on
  `createContext` into a React Server Component"). Fix it the §2c way: split the pure part out
  (`landingDataFallback.ts`) and re-export it.
- **`sizes` on a fixed-width `next/image` multiplies the srcset.** With `sizes`, Next emits one
  URL per configured width (17 here), about 3.7 kB per avatar. Paid twice, 48 marks cost 178 kB
  of raw document. With a fixed `width` and no `sizes`, it is a 1x/2x pair.
- **A CSS module rejects a bare element/attribute selector** (`img[data-broken]` → "Selector
  is not pure"). Hang it off a local class (`.face[data-broken]`).
- **A full-page screenshot of a signed-out Pages route at ≥ md captures one viewport.** The
  Pages shell scrolls inside its own container. Diff structure instead: element positions
  relative to the page's root, with that container scrolled (the browse indexes' parity check).
- **A layout gets no `searchParams`.** That is what makes "landing = layout, hero = page" cheap,
  and also why a layout-rendered surface (the dashboard) can't read a `?state=` preview flag.
- **An ISR page moved to request time pays its build-time read per visitor.** Check each
  `getStaticProps` read's cold cost against staging before shipping. The landing's was ~25 s.
  Carry the Pages freshness (`revalidate`, `s-maxage`) onto the loader until the caching doc's
  `use cache` lands.
- **A shared client module needs `"use client"` to render under a Server Component.**
  `HexagonVoterAvatar` uses hooks without the directive. Re-export it from a one-line
  `"use client"` file next to the caller (`dashboard/islands/HexagonVoterAvatar.tsx`) rather
  than editing the shared atom.
- **A server-to-self HTTP call is one shared rate-limit bucket.** `withApiSecurity` limits per
  `<ip>:<path>` per warm instance, and a Server Component's or Server Action's fetch to our own
  `/api/v2/*` carries the SERVER's egress IP — every viewer shares it (60/min by default; the
  profile-activity route allows 10, two dashboards' worth). Past it, reads 429 and degrade
  silently. Call the service (§1 rule 10).
- **A read that branches on `node_type` breaks a forced view.** `loadProfileActivity` picked
  the KOL or the user feed by node_type, so a speaker shown as a fan would show votes *for*
  them. Split the branches into their own functions and let the page model pick.
- **A soft `<Link>` navigates before the delegated click host can cancel it.** React's root
  listener runs `next/link`'s handler before the document listener sees the event, so a
  `data-action` button inside a `SiteLink` row follows the link. Put the control beside the
  link (`[data-row]` + `a[data-row-link]`, which `PageEffects` follows), never inside it.
- **A PostgREST embed can break when a later migration adds a second path between the same
  tables.** `episode_comment_likes` (comments ↔ profiles through a junction) made the comments
  route's bare `author:profiles(...)` embed fail with PGRST201 on staging, silently emptying the
  Pages Discussion. Name the FK in new embeds (`profiles!episode_comments_profile_id_fkey`).
- **A Pages component can start throwing under the App Router without anyone touching App Router.**
  A develop change added `next/router` to the Pages sign-in dialogs; the App Router mounts that
  weren't inside the Pages-router bridge threw "NextRouter was not mounted" into
  `global-error`, and jest's global `next/router` mock hid it. `pagesRouterReach.test.ts` now
  fails the build on any `next/router` module reachable from `app/`, and on any `app/` import
  from `components/**` (except `components/ui/**`) or `prototypes/**`: rebuild the component.
- **`.env.local` is per worktree.** A fresh worktree builds (the compile passes) and then fails
  at page-data collection ("supabaseUrl is required"). Copy it from the worktree you branched
  from. It points at the staging project.

---

## 19. Per-page notes

**Podcast page** — Pages `pages/podcasts/[slug]/index.tsx` → `app/(app)/podcasts/[slug]`
(`/podcasts/[slug]`). The closest analogue to the nomination page and the next target. Its
`getServerSideProps` seeds TanStack and dehydrates — the copy replaces that with loaders.
`get_podcast_page_bundle` hardcodes five section ids in plpgsql; call it as is, record the
`p_section_defaults` gap. Its registry (`lib/podcast/defaults.ts`) uses `topics_questions` /
`dive_deeper` / `top_fans` as config keys — map them to the shared canonical ids (§5).
Nominations/media lists are `useInfiniteQuery` → `SwapRegion` `{ kind: "more" }`. Activity feed:
`get_podcast_activity_feed`, keep it `SECURITY INVOKER` (preserves RLS on private signatures).
Admin to strip from the copy: `EditPageLayoutModal`, `FeaturedEpisodesPicker`, seeding entry
points. Needs a gate. Guest cards link to `/podcasts/…/guests/…` (built).

**Speaker / fan profile** — built: Pages `pages/profiles/[username].tsx` →
`app/(app)/profiles/[slug]` (`/profiles/[slug]`). See
[speaker-profile-app-router.md](../../routes/profile.md). **One page, two views**: the
model decides speaker or fan once (`?v=` › `page_config.view_override` › `node_type`,
`resolveProfileViewKind`) and only that view's reads and sections exist. Links that know the
context force it: a nominee is `withProfileView(profileUrl(x), "speaker")`, a voter `"fan"`.
The page is addressed by **slug only** (one gate read); link to it by slug and nothing else —
the Pages route also resolves usernames/handles, and a slug can equal another profile's
username. A row with no slug is not linked. A service that branched on `node_type` (`profileActivity`) was split so
the page picks by view.

**Episode page** — built: Pages `pages/podcasts/[slug]/episodes/[episodeSlug].tsx` →
`app/(app)/podcasts/[slug]/episodes/[episodeSlug]`; see
[episode-app-router.md](../../routes/episode.md). The gate is two indexed reads (podcast, then
episode) plus the lazy catalog: a miss syncs the feed once and retries, a stale catalog refreshes
with `after()`. A page whose sections all seek one player replaces the player context with a
module store (`islands/player.ts`) and `data-seek` controls on server markup; the waveform's
chapter ticks and comment markers stream INTO the player island as server children (positioned by
CSS variables), so it never remounts. A column whose rhythm depended on `:first-child` keys it on
content instead (`:empty` / `:not(:empty) ~`), since every anchor is always rendered.

**Landing** — built: Pages `pages/index.tsx` (SSG + ISR 300 s) → `app/(app)/(home)/` (`/`);
see [home-app-router.md](../../routes/home.md). The landing is the `(home)` **layout** and the hero
picker is the **page**, so a pick (URL state) re-renders only the hero. No gate. Its two
site-wide reads carry the Pages route's freshness through `unstable_cache` (300 s / 600 s):
per request, `loadHomeData` was ~25 s cold. Crawler lists and JSON-LD carried.

**Fan dashboard** — today the **signed-in branch of `/`** (`FanHomeView`, `noindex`), chosen by
a cookie-derived signal (`useChromeAuthSignal`) so the static landing hydrates cleanly;
`/home` redirects to `/for-fans`. In the App Router the server knows the viewer, so `/` can
branch on the server: signed out → landing, signed in → dashboard. Keep the two as separate
component trees under one segment (the dashboard is per-viewer and must never share a cached
render with the landing), and record in the page doc whether it should later get its own path.
Built: `(home)/layout.tsx` forks on `readServerIdentity`, the dashboard's reads are server waves
(`_components/dashboard/loaders.ts`), and pledges stay client-side because `/api/v2/pledges`
needs a verified Supabase session. It keeps the shared URL.

**Explore, podcasts index, speakers** — built at `app/(app)/{explore,podcasts,speakers}`;
see [browse-indexes-app-router.md](../../routes/browse-indexes.md). No gate (static `metadata`),
one wave, a section per read; grid sort/pills/show-all in the URL (`?grid_*`) as server
`<Link>`s; search-as-you-type is a plain island (no TanStack). They share the server
`NominationCard`, the browse sections and the site footer in `app/_shared/sections/`, which
the landing and the dashboard reuse.

**Nominate flow** — built at `/nominate`. Every App Router page opens it with
`nominateFlowHref` and passes `returnTo`/`back` = its own App Router path.

---

## 20. Documented now, built later

**Everything deferred across pages is registered in
[app-router-finalization.md](app-router-finalization.md)** (crawler HTML, share-image minting,
Admin Hub entry, analytics audit, signed-in chrome, …). When your page defers something the
other pages will need too, add a row there instead of a local workaround.

- **Caching** — each page's strategy in its doc + [app-router-caching.md](app-router-caching.md);
  the build starts with that doc's §7 (the app-wide Cache Components switch).
- **The v2 RPC rewrite** — [page-rpc-redesign.md](page-rpc-redesign.md), designed from the
  caller specs of several pages (§16).
- **Each page's strengths & weaknesses** — the input to the refactor/optimization pass that
  follows the migration.
- **Site-wide:** an error reporter to replace Sentry (wired into every `error.tsx`,
  `global-error.tsx`, `pages/_error.tsx`); `initPosthog()` exists three times; `@stripe/stripe-js`
  → `/pure` at four eager call sites. All in [tech-debt.md](../../tech-debt.md).

---

## 21. The cutover — done (2026-09-29)

What moved, in one PR (`perf/app-router-cutover`):

- **Trees.** `app/*` → `app/*` (route groups unchanged; `@/app/` imports rewritten).
  Every non-API Pages route except `/admin*` → `pages/pages/…`, served at `/pages/<old path>`;
  `_app`, `_document`, `_error`, `404` and `api/` stay. Tests import the parked files from
  `@/pages/pages/…`.
- **Links.** `MIGRATED` (`app/_shared/lib/routes.ts`) lists every App Router page, so a link to
  one is a soft `<Link>`, and anything else (`/admin`, `/pages/*`) a hard `<a>`. The prefix
  helpers are gone (2026-10-01): pages link by their real paths. `sectionTarget()` binds to
  `model.routeParams`, not positions in `pagePath`.
- **Headers (`next.config.js`).** The `/:path*` rule is gone; `/pages/:path*` is
  `private, no-store` + `noindex, nofollow`. The page catch-all is `private, no-store` +
  `index, follow`: nothing is CDN-cached until the caching model lands
  ([app-router-caching.md](app-router-caching.md)). `robots.txt` disallows `/pages/`.
- **Indexing.** `pageMetadata()` follows `SEOHead` (`index, follow` unless a page passes
  `robots: "noindex, nofollow"`: the dashboard, account pages, flow pages, non-public polls,
  drafts). Detail pages (podcast, episode, profile, nomination) are indexable; every builder
  spreads `SITE_OPEN_GRAPH` (a page's `openGraph` replaces the root layout's).
- **Redirects / rewrites.** `/home`, `/for-fans` → `/`; `/about` → `/about-us`;
  `/podcasts/{ask,rally}` → `/nominate`. The `/:username` rewrite still lands on
  `/profiles/:username`; the slug-keyed profile page 308s a username or X handle to the slug
  URL (`loadLegacyProfileSlug`), and the speakers sitemap emits slug URLs. podcastshaper.com's
  root rewrites to the parked `/pages/podcasts/nominate` (its future is undecided).
- **404.** A root `app/not-found.tsx` (site chrome) answers every unmatched URL.

Still open after the cutover: [app-router-finalization.md](app-router-finalization.md)
(F1 crawler HTML, F2 share-image minting, F7 error reporter, F8 caching,
F16 signed-in QA of the account pages; F3 Admin Hub entry, F5 signed-in chrome and F6 Submit Highlight are done). Retiring the parked Pages
routes (and then the Pages Router for pages) follows after QA in production.
