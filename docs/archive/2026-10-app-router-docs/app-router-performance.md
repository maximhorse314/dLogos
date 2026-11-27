> **Archived 2026-10-09.** Folded into `docs/playbooks/` (page, caching, services, actions) with the architecture v2 rollout. Kept for its measurements and history; not maintained. Current rules: `CLAUDE.md` and `docs/playbooks/`.

# App Router performance — the playbook

**Status: Active.** How to make a migrated page fast, distilled from two weeks of work on the
nomination page (PRs #2196–#2220 on the Pages route, all in production; #2244 and #2261 on
the App Router rebuild, not yet merged). Read it with
[app-router-migration.md](app-router-migration.md), which owns the *mechanics* (loaders, gate,
`SwapRegion`, registry). This doc owns the *method*: how to measure, which levers moved which
metric and by how much, and the recommendations that measurement overturned. §12 holds the
navigation-feel work: what was tried, what it taught, and the proposals still to decide.

When your page teaches you something new about performance, add it here in the same change.

> **Status of §0a, §4 additions and §10 (2026-10-02): findings from an experiment, not shipped.**
> They come from PR #2361 (branch `perf/nomination-page-optimization`, not merged). Its code, and
> the two measurement scripts this doc cites (`scripts/perf-profiler/lighthouse.mjs` and
> `page-audit.mjs`), exist only on that branch; commit hashes refer to it. Wherever the text says a
> change "is now" in place or something "is switched off", it describes that branch, not `develop`.
> §10 is the list to choose from.
>
> **§11 (2026-10-02): navigation and browser caching.** Its "what was changed" part is PR #2382
> (open); its Cache Components rules are a **proposal, not decided**.
>
> **§12 (2026-10-02): navigation feel and instant navigation.** The `PendingNavigation` experiment
> (PR #2362, open) and three proposals. Nothing in it is built or decided.

---

## 0. The five rules

1. **Measure first, and measure twice the same way.** Every fix below started from a trace, and
   several "obvious" fixes were wrong when measured (§8). Compare two routes only when they were
   measured on the same runner, record and vantage point.
2. **Bots see what users see.** Never withhold content to win TBT or DOM size. Hiding ten
   sections behind a mount gate made them invisible to crawlers and only moved their cost off
   the report (§6).
3. **Find the queue, not the slow thing.** The LCP image loaded in 59 ms and LCP was still
   5.3 s. The 20 KB LCP image took 6.8 s because 5 MB of images below the fold were competing
   for bandwidth. Look at what the slow thing is **waiting behind**.
4. **These pages are payload- and latency-bound, not query-bound.** Every statement in the
   biggest bundle RPC ran in under 10 ms. The ~286 ms cost tracked **response size** crossing
   iad1↔us-west-1. Check bytes before you tune queries.
5. **Server markup is paid twice** in the App Router (HTML + RSC payload). Every element,
   class string and hidden tab costs double.

### 0a. The page performance contract

Every App Router page passes these before it merges. Each line names the command that proves
it, so the contract is checked, not remembered. Both scripts live in `scripts/perf-profiler/` **on the #2361 branch (not on `develop`)**
(`npm install` there once); run them against a **clean** production build (`rm -rf .next`
first, §7) or a deployed URL.

| # | Rule | Proof |
|---|---|---|
| 1 | The head goes out in the first flush, one gate round trip after the request. No `loading.tsx` above a page that can 404, **including one in a parent folder** (it wraps every nested route). | `page-audit.mjs`: `</head>` arrives with the first byte. An unknown slug answers `404` (curl `-w "%{http_code}"`). |
| 2 | The LCP image is preloaded with `fetchpriority=high` in the first flush, and the `<img>` itself is `fetchPriority="high" loading="eager"` (§4a). | `page-audit.mjs` check 1; Lighthouse's LCP discovery checklist all `yes`. |
| 3 | At most two font preloads, and only faces most pages render above the fold. | `page-audit.mjs` check 2 (reads the `Link` header, where next/font puts them). |
| 4 | No analytics, auth or error SDK in the scripts the document references. | `page-audit.mjs` check 3 (`[PostHog.js]`, `GoTrueClient`, Sentry markers). |
| 5 | No other route's CSS in the render-blocking set (≤ 10 KB raw of graph-merge residue). A `_shared` module never imports a page's stylesheet. | `page-audit.mjs --foreign <other routes' module names>` check 4. |
| 6 | No raw external `<img>`, no unresized image-proxy URL, including in modals that open on a first visit. | `page-audit.mjs` check 5, and Lighthouse's image list sorted by size. |
| 7 | The site shell is serialized once. No boundary file (`not-found`, `error`, `loading`) renders the shell's heavy parts. | `page-audit.mjs` check 6. |
| 8 | CLS 0 signed out and signed in, at 412 and 1280 px. Anything that mounts on the client reserves its final height. | `lighthouse.mjs` CLS column; a `layout-shift` observer at both widths (§5). |
| 9 | Crawler HTML is complete. | Googlebot-UA curl (§6). |
| 10 | Numbers recorded: `lighthouse.mjs --runs 5` median before and after, and the document / flight / CSS bytes, in the page doc. Don't let them regress. | The page doc's Measurements section. |

`page-audit.mjs` exits 1 on any failed check, so it can gate CI once a preview URL is wired in.

---

## 1. Production today vs the App Router rebuild

Both columns are the Michael Saylor / JRE nomination (a large record).

- **Production:** `dlogos.xyz`, measured 2026-09-24 with curl from the `bom1` edge, mobile UA.
  This is the Pages route with every Pages-side fix already merged.
- **App Router:** local production build against staging data, measured 2026-09-22/23, from
  [nomination-app-router.md](../../routes/nomination.md) and the
  [perf report](https://claude.ai/artifact/1YRSYrSGrUM9okkFLVsxJh).

| | Production (Pages route) | App Router rebuild |
|---|---|---|
| JS on load, gzip | **1,049 KB**: 41 script tags, `_app` 321 KB (1.07 MB parsed) | **203 kB** first-load (measured before Sentry was removed) |
| Sentry in `_app` | yes (236 matches, rrweb present) | removed entirely |
| Render-blocking CSS, gzip | **84 KB** (543 KB parsed), plus 2 cross-origin Google Fonts sheets | **26.7 KB**, no cross-origin CSS |
| Fonts | 14 `@font-face` at `font-display: optional`; **9 preload tags** for 3 static faces the browser never uses | one 37 KB variable file through `next/font`, `swap` with metric-matched fallback |
| Document, gzip / br | 51 KB / 43 KB (366 KB raw; `__NEXT_DATA__` 71 KB) | ~93 KB gzip / ~58 KB br (rich record) |
| Class-string share of document | 25% of raw HTML | 28% of RSC payload **and** duplicated in HTML (being swept, §4e) |
| Server time | `Server-Timing` total **237 ms**, one wave | TTFB 0.3–0.7 s local |
| TTFB seen by client | 0.75–0.9 s warm, 2.0 s cold (includes the bom1→iad1 hop) | not comparable (local) |
| Images | 30 of 31 `<img>` through `/_next/image`, 29 lazy, LCP preloaded with `fetchpriority=high` | same, plus tweet media proxied |
| CDN cache | `private, no-store` (deliberate, #2202) | `private, no-store` (App Router rule) |
| Sections in crawler HTML | all (since #2204) | all (first page only; tabs load on demand) |

**What this tells a migrating session:**

- **The Pages route has run out of cheap wins.** Server work, image weight and SSR coverage are
  done. What's left is structural: the 1 MB shared JS and the site-wide CSS that every Pages
  route downloads. The App Router is the fix for those, so hitting parity with the Pages route
  is not the goal. Hitting the App Router numbers is.
- **The font, Sentry and CSS fixes exist only on `perf/nomination-app-router`.** `lib/fonts/` is
  already shared by both routers there, so production will get the font fix when #2244 merges.
- **The App Router document is bigger than the Pages document.** That cost is paid back by
  shipping ~5× less JS. Keep it paid back: §4e is how.
- **Not yet measured:** a Lighthouse run of both routes on the same clean runner. Nobody has
  done that comparison since the head-flush, Sentry and CSS fixes, and it is the number that
  settles the question.

---

## 2. The method

```mermaid
flowchart TD
    M[Measure: clean headless Lighthouse<br/>+ document bytes + bundle analyzer<br/>+ per-read ms and bytes] --> Q{What is the<br/>slow thing waiting on?}
    Q -->|TTFB high| S[Server: §3a<br/>dependent chain? one wave?<br/>payload size per read]
    Q -->|TTFB low, first request late| H[Head flush: §3b<br/>what does generateMetadata await?<br/>is there a Suspense boundary?]
    Q -->|LCP load duration >> file size| B[Bandwidth contention: §4a<br/>total bytes, below-fold images]
    Q -->|render-blocking time| C[CSS + fonts: §4c, §4d]
    Q -->|TBT, long tasks| J[JS: §4b<br/>analyzer on the worst chunk]
    Q -->|CLS| L[Layout: §5<br/>client-only state in first paint]
    S & H & B & C & J & L --> V[Fix one lever, re-measure<br/>same runner, same record]
    V --> R[Record before/after in the page doc]
```

### 2a. Instruments

| Question | Instrument | Notes |
|---|---|---|
| Real Lighthouse numbers | `scripts/perf-profiler/lighthouse.mjs <url> --runs 5` (Lighthouse 13, fresh headless Chrome per run, median), or a clean hosted runner (PageSpeed Insights) | **Never a local Chrome profile** (extensions: TBT 160 vs 570 ms, `chrome-extension://` "unused JS"). **Never while a build runs on the same machine**: TBT tripled. Lantern's LCP/FCP are bimodal (a few KB of document can cross a simulated round trip), so compare medians of 5. |
| What a page sends before JS runs | `scripts/perf-profiler/page-audit.mjs <url>` | Streamed head/LCP-preload timing, `Link`-header preloads, document/flight/markup bytes, render-blocking CSS per CSS module, SDK markers per script, the §0a checks. |
| Where server time goes | `Server-Timing` header (`lib/ssrTiming.ts` on Pages); `[<page>:q] {label, ms, bytes}` logs (`_lib/timing.ts` on the App Router) | Log **bytes next to ms**. Rule 4 came from this. |
| Why the first byte isn't used | Lighthouse network waterfall: when does the **first subresource request** start, relative to TTFB? | 40 ms TTFB with the first request at 1,122 ms means the head is blocked (§3b). |
| What's in the document | curl with `accept-encoding: gzip` / `br`; split the `self.__next_f.push()` payload from the markup; count `className` occurrences | That's how "29% of the document is Tailwind strings" was found. |
| What's in a chunk | `ANALYZE=true node --max-old-space-size=12288 ./node_modules/next/dist/bin/next build` | `.npmrc` pins 4 GB, which **overrides** `NODE_OPTIONS`, and the analyzer OOMs at that size. |
| Which component a byte came from | Lighthouse `total-byte-weight` + the trace's request start times | The 4.97 MB was attributed to the wrong component until the start times lined up with `/share-templates` ending (§8). |
| Crawler view | curl with a Googlebot UA against a production build; a browser with JS disabled | Everything must be in the body, with no `S:` streaming templates for bots. |
| A fix actually landed | grep the **built** output (`.next/static`, the emitted CSS) | Tests passed on every silent failure in §7. |

### 2b. Per-page loop

1. Baseline: the Pages route and your App Router route, the **same real record** (rich and sparse),
   same runner. Put the numbers in the page doc's Measurements table.
2. Classify with the flowchart. Fix **one lever** per commit.
3. Re-measure. Put the before and after in the commit message, and grep the build to prove
   the change is really there.
4. Record any recommendation measurement overturned (§8). Those are the most useful lines
   for the next session.

---

## 3. Server and head

### 3a. Server latency

| Lever | Evidence |
|---|---|
| **Collapse dependent chains, don't parallelise leaves.** Map which read waits on an id from which. | Pages gSSP: a ~15-step chain went to 4 slug-keyed RPCs, then to 1 wave of ~6. It had 2.1 s of function time. `getServerSideProps` went from 1,047 lines to 348. |
| **Several parallel calls cost the max; one plpgsql bundle costs the sum** (its statements run serially in one backend). Cut slow slices out into their own call. | Beneficiary's 3 chained reads were the wave's long pole (~900 ms vs ~450 ms next). As one call they run at the same time as the rest. |
| **Key everything on the URL's identity (the slug)** so nothing waits on a resolve step. | Removed the podcast → profile → nomination resolve chain. |
| **Derive, don't re-read.** A value the core read already carries is a pure function. | og:image went from 4 queries to 0. |
| **Cache site-wide, non-personal reads** even on a dynamic route. | Recent votes behind `unstable_cache` (60 s) removed a 2.6–5.4 s response tail. |
| **Prefetch dynamic flow targets explicitly.** | Nominate flow: 2.7 s cold vs ~80 ms prefetched. Shell links stay `prefetch={false}` (§ migration 2d). |
| **Every list has a limit, from one registry** (`lib/nomination/pageLimits.ts`, device-aware via `lib/http/device.ts`). | Cross-podcast votes fetched 100 rows to show 3. `media` was unbounded: 38 rows meant 30 react-tweet fetches plus 6 iframes on one load. |

### 3b. The head flush (App Router only)

CSS, fonts and the LCP image wait behind whatever holds the first byte. With `core` awaited
before the head, the nomination page had a **40 ms TTFB and its first subresource request at
1,122 ms** (Next 14). The fix is a cheap gate: one or two indexed reads awaited before
anything else ([app-router-migration.md §7](app-router-migration.md)). On Next 16,
`generateMetadata` streams for browsers, so the head goes out with the shell right after
the gate. **Don't use `loading.tsx` to flush earlier on a page that can 404:** it commits a
200 before `notFound()` runs (§7.6). Measured on the podcast page (2026-09-24, local
`next start` against staging): first byte and `</head>` arrive together, one gate round trip
after the request (≈340–400 ms from the dev machine to the staging DB), with a real 404 for an unknown
slug.

**A `loading.tsx` wraps every route below its folder, not just its own page.** The `(app)`
refactor left the `/podcasts` index's `loading.tsx` at `app/(app)/podcasts/`, above every podcast,
episode and nomination page: unknown nominations answered 200 + noindex (on testnet too), and
every nomination load painted the podcasts-index skeleton first. An index that wants a
`loading.tsx` lives in its own group (`app/(app)/podcasts/(index)/`). (`develop` got this fix
independently in #2367.) Fixing it took the
nomination page's LCP from 10.4 to 7.5 s.

**Preload the LCP image from the shell.** An image inside the `core` Suspense boundary streams
in ~440 KB into the body. Read what its URL needs in the gate (in parallel with the gate's own
reads) and call `ReactDOM.preload(src, { as: "image", imageSrcSet, imageSizes, fetchPriority:
"high" })` before the boundary, with `getImageProps()` so the srcset matches the `<Image>`
exactly (`HeroSection.tsx` `preloadHeroImage`). React writes it right behind `</head>` in the
same flush, which the preload scanner treats like the head.

---

## 4. Bytes on the wire

### 4a. Images: the biggest lever by far

The Pages route went from **36.3 MB → 7.45 MB → ~2.5 MB** (the last figure is projected, not
measured). The Lighthouse score was 63 when the work started, and 67 → 35 once #2204 put every
section into the HTML. At that point LCP was 14.3 s (simulated) for a 20 KB LCP image.

- **Next 16's `priority` only preloads; it no longer sets `fetchpriority=high`** (it is
  deprecated for `preload`). The LCP `<Image>` gets `fetchPriority="high" loading="eager"`.
- **Look at what opens on a first visit.** Lighthouse is always a first visit, so the welcome
  modal's two raw `<img>` faces (a 154 KB artwork and a 55 KB avatar, both High priority) were
  the page's two largest images. Modal images go through `next/image` like any other.
- **`next/image` is the only thing that resizes pixels.** `getProxiedImageUrl` passes trusted
  CDNs (supabase.co, imgix, cloudfront …) **through untouched**, and the proxy route never
  resizes. One hexagon avatar pulled a 2418×2880 JPEG (3.79 MB) to paint at 34×40.
- **A fixed-size image gets `width`/`height`, not `fill` + `sizes`.** `fill` emits a srcset of
  every configured width (17 entries, ~2.9 KB of HTML per avatar); a fixed box emits 1x/2x.
- **`sizes` must be the real rendered box**, set per caller. A hardcoded `sizes="160px"`
  served 384 px images into 70 px slots. **A fixed-size image takes no `sizes` at all.** A
  `width` equal to the rendered size gives a 1x/2x srcset, and adding `sizes` expands it to
  every configured width (§8). **Pick the fixed `width` from the largest box the image paints
  in, then check that `imageSizes` has that width** (a tile that fills a fluid column is ~170 css
  px, ~180 on its hover scale: `width={160}` gave a 160 px 1x and looked soft; `192` gives 192 /
  384). Measure with a density-aware scan: `naturalWidth` is in CSS px, so with an `Nx` srcset it
  is the file's width / N, and comparing it to `css × DPR` reports crisp images as soft. What is
  left soft after that is a low-resolution source (a 400 px avatar), which no `width` fixes.
- **`display: none` does not cancel an image request.** Two `dark:hidden`-toggled `<img>`
  wordmarks both downloaded on every page. Use one CSS `background-image`.
- **`content-visibility: auto` skips layout and paint only.** It still downloads images and
  iframes, and React still hydrates everything.
- **A duplicate query key means a duplicate fetch.** A component keyed on the handle while SSR
  seeded the slug refetched `/share-templates` (2,994 ms), and 4.97 MB of full-size images
  waited behind that refetch.
- **Config:** `remotePatterns: https://**`, with width and quality bounded by
  `deviceSizes`/`imageSizes`/`qualities: [50, 60, 75]`. A `quality` outside the list returns
  400. AVIF/WebP, 30-day TTL. A Vercel Firewall rate limit sits on `/_next/image`.
- **`@next/next/no-img-element` is `error` repo-wide.** Every carve-out has its reason in
  `docs/tech-debt.md`. Raw `<img>` is right only for `data:`/`blob:` URLs, same-origin SVG,
  tracking pixels and canvas sources.
- **Third-party renderers emit raw tags.** react-tweet sent `pbs.twimg.com` straight through
  until `components={{AvatarImg, MediaImg}}` rewrote them (61 KB).
- **Canvas sources:** fetch at draw size (`/_next/image?w=480`), not the original.
- **Check the static assets too.** The favicon was 746 px and 353 KB (now 15.5 KB). All three
  "SVG" logos were the same 512 px PNG inlined as base64 (95 KB → 31 KB).

### 4b. JavaScript

- **One static import defeats a `dynamic()` everywhere.** `OnboardingFlow` was lazy in
  `AppLayout` but static in two files reachable from `Navbar`. Fixing that took **113 KB** off
  `_app` (framer-motion went with it). Grep **every** import of a lazy module.
- **`posthog-js/react` imports the whole SDK statically** (its context's default client), and so
  did `utils/analytics` and `hooks/useShare`: ~52 KB gz in every App Router page's first load
  despite the lazy `import("posthog-js")`. The instance now arrives through
  `releaseEventsHeldUntilReady(instance)`, flags go through `hooks/useFeatureFlagEnabled`, and
  init waits for the first idle period so its CDN add-ons (~120 KB) stay out of the load.
- **Split server-only code out of modules the client imports.** `utils/auth.ts` mixed
  `jsonwebtoken` in with client helpers, and the bundler silently substituted crypto
  polyfills. Moving it to `utils/authServer.ts` took `_app` from **1,765 KB to 1,068 KB
  (−39.5%)**.
- **Third-party scripts wait for the visitor.** The Meta Pixel (`fbevents.js` 110 KB + Meta's config
  144 KB + two ~150 ms tasks) is switched off on the App Router (conversions move to the server,
  tech-debt); `MetaPixel.tsx` keeps an `fbq` stub until the first interaction if restored; Vercel Analytics
  loads after `load` (`RenderAfterLoad`). Anything that is not needed to paint or to answer a tap
  does not belong in the load.
- **"Idle" is not "loaded".** `requestIdleCallback` fires in the first quiet gap, which on a slow
  connection is inside the load. `app/_shared/lib/afterLoad.ts` waits for the `load` event, then idle;
  PostHog's init, the share chunk prewarm (Supabase client) and `RenderAfterLoad` use it.
- **Know the stack's floor before chasing a target.** A 31 KB-gz page with no images (`/terms`) scores
  89 mobile here (FCP 1.5 s, LCP 3.7 s): the shared ~270 KB JS + fonts + CSS set the ceiling.
- **Observability costs real bytes.** Sentry was 168 KB of the worst chunk (1,111 ms of eval,
  the longest task), plus a 48 KB CDN replay script, plus 122 KB in `pages/_app`. It's removed
  on the branch, so **nothing reports errors** until a replacement lands (tech-debt).
- **`next/dynamic` called from a Server Component doesn't split the code.** Put it in a
  `"use client"` module: a 67 kB route chunk became 7 kB.
- **Global scripts outlive their feature.** A Stripe `buy-button.js` (259 KB) loaded on every
  page for a widget nothing rendered any more. Import `@stripe/stripe-js/pure`, because the
  default entry loads ~250 kB as a side effect.
- **Mount on open, not hidden-while-closed.** Modals, search and sign-in should mount only when
  they open, through one lazy wrapper per component (`NominateModalLazy`).
- **Budget:** three eager client leaves and one delegated listener
  ([migration §10](app-router-migration.md)). No TanStack or SWR on a page that doesn't own
  client state.

### 4c. CSS

- **Give the App Router tree its own Tailwind content set.** The import closure is 546 of
  2,436 files, taking CSS from **61.6 → 26.7 KB gzip (−57%)**. It's safe by construction and
  was verified against all 1,187 classes the route renders. The `prebuild` coverage check is
  the guard. Neither the bundler nor Tailwind can notice a missing rule.
- **Lighthouse's "93.6% unused CSS" was not a purge bug.** It's the cost of one site-wide
  sheet. The per-tree content set is the fix.
- **Turbopack's default CSS chunking merges CSS across routes.** The `(app)` layout's shared
  chunk held swipe, spin, explore, fanHome and fanProfile modules (~83 KB raw), render-blocking
  on every page. `experimental.cssChunking: { type: "graph" }` (Turbopack only, gated on
  `process.env.TURBOPACK`, §7) cut render-blocking CSS 74 → 63 KB gz on the nomination page,
  92 → 81 on home and 66 → 52 on `/explore`, for more, smaller sheets.
- **A `_shared` component must not import a page's stylesheet.** `CatalystTagRow` imported the
  nominate flow's 5,000-line `nominate.module.css` for 20 rules, so every page with the row
  loaded the whole flow's CSS. Give a shared component its own module.
- **Don't let a shared stylesheet `@import` things the other tree loads directly.**
  `global.css` imported `fonts.css`, which added 14 dead `@font-face` rules to every app route.

### 4d. Fonts

- **Put every face through `lib/fonts/`** (`next/font`, `display: "swap"`,
  `adjustFontFallback`). No Google Fonts `<link>`: two cross-origin sheets cost **910 ms** of
  render-blocking for 1.6 KB of CSS.
- **`font-display: optional` was the "Author sometimes doesn't load" bug.** It gives a ~100 ms
  block period with no swap. That window can't be met on a cold slow connection, so the
  fallback stays for the whole page load. `optional` was there only because nothing set
  fallback metrics. `adjustFontFallback` does, so `swap` costs no CLS.
- **Preload the face that wins the cascade.** The variable face (inside `@supports`) is what
  renders. Nine preloads pointed at static faces the browser then downloaded anyway: ~123 KB
  across 5 files for what one 37 KB file covers.
- **Every face in `lib/fonts` is preloaded on every page**, in the response's `Link` header at
  High priority, ahead of the CSS and the LCP image. DM Sans (now replaced by Author) and
  Playfair (no live user) were four of six preloads, ~155 KB per first load. A face most pages
  don't render above the fold gets `preload: false` or doesn't exist.
- **Delete what the tree doesn't use.** Playfair had one call site, on a Pages route, and cost
  760 ms of blocking.

### 4e. Document payload (App Router)

- **The root `not-found.tsx` is rendered and serialized into every page's flight**, twice. With
  the full `AppShell` inside it, every page carried two extra site footers (~163 KB of flight).
  Keep boundary files light (`AppShell footer={false}`).
- **A Suspense fallback that is the whole component costs twice** and replaces the element
  later. The hero carousel rendered once without the viewer's `?ref=`, then again with it, which
  also re-created the LCP `<img>`. Per-viewer bits that only matter on click go in at click time
  (`ShareSpec.viewerRef`).
- **Render only the state being viewed.** The first page of the active tab only. Other tabs,
  sorts and pages go through `SwapRegion` ([migration §12](app-router-migration.md)).
- **Class strings are the largest single weight:** 2,674 `className` values, 138 KB, only 701
  distinct. One 442-character string was used 9×. Move repeated strings into CSS modules with
  `@apply`. Fifty-four uses of a module class cost less than nine uses of the raw string. The
  target is ~29% → ~10% of the document (about −180 KB), and crawlers see no difference.
  **Trap:** see §7.
- **Style repeated structures by position, not per element.** A hexagon fan carried six module
  classes and four inline styles; one class on the fan plus `.fan > :nth-child(n)` rules and
  size variables on the stack carry the same design (`app/_shared/primitives/FanStack`).
- **Use `<symbol>`/`<use>`** for repeated SVG (hexagon outlines, ticker icons, chevrons).
- **Dedupe config-driven sections.** A `page_config` that lists a section twice rendered two
  `<section id="related">`: 169 elements and a duplicate DOM id.

---

## 5. Layout shift and hydration

Every CLS fix had the same cause: **the first paint depended on state only the client knew.**

| Symptom | Cause | Fix |
|---|---|---|
| Hero CLS 0.114 | font swap at 56 px | metric-matched fallback (§4d) |
| Hero jumps to the carousel after hydration | carousel-vs-default decided by a client fetch | decide on the server (SSR-seed the data) |
| Sticky vote box changes shape | `userSignedIn` was hardcoded `false` until the auth effect ran | seed from the verified cookie: `loaded ? client : ssrValue` |
| Carousel dots strip (~64 px) pops in | `useState(0)` until Embla mounts | pass `slideCount` from the server |
| Every carousel invisible in SSR HTML | `opacity-0` until a mount effect | no visibility gate. Responsive width comes from a CSS custom property plus `@media`, and the remaining correction runs in a layout effect |
| Marquee chips grow after hydration | time-ago renders empty until mount | reserve the space with a skeleton |
| Marquee chips shoved sideways | client-fetched rows **prepended** to an animating list | append instead |
| "Show more" block pops in, then clips | clip decided by a post-mount `ResizeObserver` | clip is the server default. JS only decides whether the control shows |
| Tabs flicker in and out | shown only once client data existed | gate on config (known on the server), not on data presence |
| Page jumps 18 px up (phone) / 22–41 px down (desktop) on every load | the progress banner mounts client-side; its placeholder's floor (176/88 px) matched none of its heights (158–178 / 110–130) | one shared floor for both (`BANNER_MIN_H`), content centred |

In the App Router most of these go away by construction. The server knows the viewer, the data
and the config. What's left: never make a **default** depend on `:has()` (Chromium can leave it
unapplied on streamed elements), and lock `SwapRegion`'s height and release it in the same
commit.

---

## 6. Crawlability is a constraint, not a lever

- **`LazyMount` rendered `null` until an effect ran,** so 10 of 17 sections were absent from
  the server HTML. Replacing it with `content-visibility: auto` +
  `contain-intrinsic-size` put the content back. Lighthouse then went from 0.67 to 0.35,
  because the content's cost had only ever been hidden from the report. The fix for that cost
  was reducing bytes and interactivity (§4). Removing content was never the fix.
- **Most AI crawlers and link unfurlers run no JS** (GPTBot, ClaudeBot, PerplexityBot,
  Twitterbot, Slackbot). For them, only the initial HTML exists. "Defer below-fold sections"
  was withdrawn for this reason (§8).
- **The App Router trade:** render the first page of every section on the server, and fetch
  only unrequested state (other tabs, page 2) on demand.

---

## 7. Traps that failed silently

Each of these passed every test and was caught only by measurement or by grepping build output.

- **`@apply dark:…` / `@apply group-…:…` in a CSS module** scopes the ancestor too, so the rule
  never matches. Write `:global(.dark) .x { @apply … }` and grep the emitted CSS.
- **`@config` above `@import` in `styles/app.css`** silently produces an empty stylesheet.
- **A narrowed Tailwind content set** drops rules with no error. The `prebuild` check exists
  for this. Runtime-assembled classes go in `SAFELIST`.
- **`var(--x), 'Font'` with `--x` unset** is invalid at computed-value time, so `font-family`
  inherits. The fallback goes *inside* `var()`.
- **SSR reads with the wrong Supabase client** were silently permission-denied and swallowed
  by `Promise.allSettled`. The pledge board "SSR seed" never seeded anything.
- **`jsonb_agg` has no `LIMIT`.** Limit an ordered subselect, and take the total count
  **before** the slice, or "show more" can never be reached.
- **`SECURITY DEFINER` bypasses RLS.** Nesting a function that relied on anon RLS would have
  put voter emails into the SSR HTML.
- **A client refetch widens a limit back up** when the SSR query key and the client key
  disagree. Resolve the device once on the server and use it in both keys.
- **`<style jsx>` with an interpolated value** hangs `next build` on Next ≥ 15.
- **An incremental local `next build` can serve a stale App Router Tailwind sheet.** With
  Turbopack's build cache on (the Next 16 default), a class added in a `.tsx` did not appear in
  `styles/app.css`'s output until `rm -rf .next`; the sheet's hash never changed across a dozen
  builds. Deployed builds were fine (testnet carried a class added that day). Measure CSS on a
  clean build.
- **`experimental.cssChunking: "graph"` throws under any loader but Turbopack**, next/jest
  included: every jest suite failed at config load. Gate it on `process.env.TURBOPACK`.
- **A `Cache-Control` set in `next.config.js` `headers()` overrides the one Next computes per
  page.** `send-payload` sets Next's own only when none is present, so the page catch-all's
  `private, no-store` replaced Next's header on every page, `public/` files included (§11b).
- **An `<a>` between two App Router pages is a full document reload.** The cutover left them
  behind wherever the target used to be on the Pages Router (a cross-router link was a hard
  navigation anyway). The nominate flow's Close was one: closing it re-streamed the nomination
  page's skeleton and restarted the JS. Grep for `<a` after moving a page across (§11b).

---

## 8. Recommendations that measurement overturned

Record yours here. Each of these looked right and cost time.

| Claim | What measurement showed |
|---|---|
| "`useEnsureShareImages` is the 4.97 MB" | It was `ShareImagePreview`'s raw `<img>` of 1200×630 originals, found from trace start times. The gate on the hook was right but beside the point. |
| "`optimizePackageImports: []` disables Next's defaults" | Next unions the config with its defaults. Adding `@radix-ui/react-icons` had no effect: it's one bundled file, with no per-icon modules to redirect to. |
| "Tailwind split saves only 19%" | Wrong instrument (it globbed `components/**` wholesale). The import closure saved 57%. |
| "Defer below-fold sections to cut the document" | Costs crawlable content (§6). The class-string sweep gets the bytes back at no cost. |
| "Per-row avatars and icons dominate the DOM" | 54 hexagons, 71 icons. The marquee duplication is structural (×2 is the floor for a −50% keyframe). |
| "TBT is healthy at 160 ms" | Local Chrome flattered it. The clean runner said 570 ms. |
| "`lazyLoadIntegration` for Sentry Replay" | Loads from `browser.sentry-cdn.com`, which the CSP may block. Removing Sentry was the real fix. |
| "The class-string sweep shrinks what users download" (podcast page, 2026-09-24) | It cut the raw document 14% (1.29 → 1.11 MB) but the gzip only 5% (143 → 136 KB): repeated strings are what gzip already removes. It helps parse and RSC-payload size; the wire weight is the flight payload's unique content. The larger raw win there was images: 24 `fill` avatars emitted 17-width `srcset`s (70 KB of HTML); a fixed `width`/`height` box gives a 1x/2x pair. |
| "Trim the bundle RPC's payload / share an identity resolver" | Measured low payoff once the wave was a single round. Not shipped (tech-debt, 2026-09-17). |
| "Googlebot gets buffered, in-order HTML (no `S:` segments)" | True on Next 14. On Next 16.3 a Googlebot UA still gets `<div hidden id="S:…">` segments and `B:` templates. The content is in the HTML, just inside hidden divs until a script moves it (migration §8). |
| "The 154 KB / 55 KB High-priority images are the progress banner's" (2026-10-01) | For a first visit they were the welcome modal's faces (`welcomeMarks.tsx`); the banner draws the same two for signed-in fans. Both fixed. |
| "The shell is serialized three times because of `error.tsx`" | It was the root `not-found.tsx` wrapping its 404 in the full `AppShell`; Next serializes that boundary into every page, twice. |
| "`experimental.inlineCss` removes the CSS round trip" (2026-10-01) | It did (FCP −270 ms) but Next inlines the CSS per component, so the document went 150 → 305 KB gz and LCP/SI got worse. |
| "Preload only the upright Author file with a second `localFont`" | `next/font` preloads a different `-s.p.` subset file than the one the `@font-face` requests: the face downloaded twice. `preload` is per declaration; both faces stay preloaded. |
| "`loading=\"lazy\"` keeps the other carousel slides out of the load" | A slide just off-screen in a horizontal row is inside Chrome's lazy-load distance and still fetched at High. Render it after `load` (`RenderAfterLoad`). |
| "Override react-tweet's media through `components`" | Only `AvatarImg` and `MediaImg` are overridable; `EmbeddedTweet` hard-wires `TweetMedia` and the video poster is a raw `<video poster>`. Compose the tweet from its exported parts instead. |
| "The LCP preload must be in the `<head>`" | A preload React emits right after `</head>` in the same flush is discovered at the same moment. The flush matters, not the element. |
| "Sweep class strings and `<symbol>` the lucide icons next" | Deferred: gzip already removes repetition (the podcast page's sweep cut gzip 5%). The flight's wins were structural (a boundary's shell, a doubled carousel). |
| "`next/image` with a `sizes` is always the careful choice" | On a fixed-size avatar it emits 17 srcset URLs instead of a 1x/2x pair: ~3.7 kB per mark, 178 kB raw on one browse page (§4a). Drop `sizes` when `width` is the rendered size. |
| "Returning to a page we just left should come from the browser's cache" (2026-10-02) | Not on Next 16 for a dynamic page, and every page of ours is dynamic: a `<Link>` hop always makes a server round trip and shows the page's Suspense fallback. Only Back/Forward replays the client cache (§11a). |
| "Removing `force-dynamic` changes how pages are cached" | It changed nothing: the build's route table was identical, every page still `ƒ`. Each page reads the request (the `(app)` shell reads the identity cookie), which already makes it dynamic. |
| "Close can just `router.back()` to get the cached page" | The flow pushes a history entry per step, so one Back lands on the previous step. Counting entries back is fragile; a `<Link>` plus fresh server data is the simple fix. |
| "Set `staleTimes.dynamic` so hops reuse pages" | Rejected: one global window, so every page would serve stale vote counts for that long, including right after a vote. Per-function `cacheLife({ stale })` is the right knob (§11c). |

---

## 9. Checklist before a migrated page merges

Alongside [app-router-migration.md §17](app-router-migration.md):

- [ ] `page-audit.mjs` passes every check (§0a), on a clean build, signed out.
- [ ] Baseline and after numbers in the page doc: Pages route vs App Router, same record, same
      clean runner. FCP, LCP (with its phases), TBT, CLS, SI, first-load JS, document gzip,
      render-blocking CSS.
- [ ] First subresource request starts within ~100 ms of TTFB (the head isn't blocked).
- [ ] One server wave. Every read logs `{label, ms, bytes}`. The gate uses only indexed reads.
- [ ] Every list is limited from the page's limits registry. Totals are counted before slicing.
- [ ] Zero raw external `<img>`. Every `sizes` matches its rendered box. The LCP image is
      `fetchPriority="high" loading="eager"` and preloaded from the shell; everything below the
      fold is lazy.
- [ ] No new client dependency in the shared bundle. Analyzer run on the route chunk. Every
      lazy module grepped for a static import.
- [ ] No new font source outside `lib/fonts/`. No cross-origin CSS.
- [ ] Repeated class strings over ~100 chars used 3+ times are in a CSS module. Grepped the
      built CSS for scoped ancestors.
- [ ] CLS 0 on load, signed out **and** signed in.
- [ ] Googlebot curl: every section's first page in the body. JS-disabled shell is coherent.
- [ ] Anything measured that overturned a plan is added to §8.
- [ ] Every internal same-tab link is `SiteLink` / `next/link`; a plain `<a>` only for external,
      `target="_blank"`, download, in-page `#hash` and `data-swap` links (§11b).
- [ ] No `export const dynamic` / `revalidate = 0` segment config, and no `Cache-Control` for
      pages in `next.config.js`: Next decides (§11b).

---

## 10. The 2026-10-01/02 nomination pass: every change, its gain, its drawback, and how safe it is

PR #2361 was an experiment: each change is its own commit so it can be taken or left alone.
Numbers are local prod builds (Lighthouse 13 mobile, median of 5, staging data), nomination page,
signed out; **re-measure on testnet after any of it deploys**. Mobile score went 59 → ~71 (desktop 94);
`/terms`, a 31 KB-gz page with no images, scores 89 on the same runner, which is this stack's mobile floor.

**Tier 1, safe and standard, no real drawback:** take these.

| Change (commit) | Gain | Note |
|---|---|---|
| Scope the `/podcasts` index's `loading.tsx` to a `(index)` group (`72d58115f`; **already on `develop` via #2367**) | Real 404s back for unknown nominations/podcasts (were 200 + noindex); no stray skeleton; LCP 10.4 → 7.5 s | A bug fix. Moves files only; URL unchanged. |
| Preload the hero (LCP) image from the shell, `fetchPriority="high"` (`4a76be983`) | LCP discovery checks all green | The gate reads one more row, in parallel with its other reads. |
| `next/image` for the welcome modal's faces and the banner's marks (`a66d0ef88`) | −200 KB of High-priority images on a first visit | Slightly more optimizer requests. |
| `CatalystTagRow` gets its own CSS module (`afc155aa3`) | Podcast page render-blocking CSS 89 → 76 KB gz | Pure CSS move. |
| Hero carousel rendered once; `?ref=` added at click time (`f05299e5e`) | Element render delay 390 → 254 ms; one less copy in the document | A viewer whose invite code comes only from `viewer.inviteCode` now gets `?ref=` where it didn't. |
| Progress banner and placeholder share one height floor (`54e233459`) | CLS 0.015–0.06 → 0.0001 | Banner up to 20 px taller when its copy is short. |
| Welcome modal's settle starts at `load` (`29f56a254`) | Modal code and photos out of the load | On a slow load the modal appears later. |
| PostHog init and the share-chunk prewarm wait for `load` (`c5351200a`) | TBT ~225 → ~160 ms; −97 KB gz (SDK + Supabase client) out of the load | The share chunk is warmed later: a share tap in the first seconds loads it on demand, as before the prewarm existed. |
| `lighthouse.mjs`, `page-audit.mjs`, the §0a contract (`2f6848cea`, `65f883099`, `6579a8f0e`) | Makes every claim above checkable | Dev tooling only. |

**Tier 2, real value, but a drawback or a judgement call:** each needs a decision.

| Change (commit) | Gain | Drawback |
|---|---|---|
| DM Sans → Author in 99 files, Playfair dropped (`a94a6d622`) | Font preloads 6 → 2, −126 KB, LCP −1.2 s | **A visible design change**: all former DM Sans text is now Author. Dropping Playfair alone has none. |
| `posthog-js` out of first-load JS: lazy instance, `hooks/useFeatureFlagEnabled`, no `PostHogProvider` (`664a7d6d5`) | −53 KB gz of scripts | Touches the analytics chokepoint; PostHog (autocapture, session replay, flags) now starts after `load`, so very early interactions are not autocaptured and flag-gated UI resolves later. The Pages tree keeps the old path. |
| `experimental.cssChunking: graph`, Turbopack only (`b5d7caf4c`, `4f6a2bc4a`) | Render-blocking CSS 74 → 63 KB gz on the nomination page; home 92 → 81, explore 66 → 52 | An experimental Next flag: more, smaller sheets (6 → 11); CSS ordering is the usual risk. Verify on a Vercel preview; the config must keep the `TURBOPACK` guard or jest breaks. |
| Root `not-found.tsx` without the site footer (`390195d04`) | Decoded flight 790 → 643 KB; −163 KB of payload on every page | A 404 page loses its footer (the nav stays). |
| Tweet video tiles: poster through the optimizer, lazy, play on tap (`7bd6bc637`) | Images 299 → 178 KB; no `pbs.twimg.com` request in the load | Our own markup replaces react-tweet's media tile for video-only tweets (a "Watch on X" link added): a library upgrade can drift from it. |
| Hero slides 2+ render after `load` (`1605d9a80`) | −42 KB of High-priority bytes before LCP | Slides 2+ are absent from the server HTML (no-JS clients, crawlers) and a swipe before `load` shows an empty slide. They are share-card variants, not page content. |
| Vercel Web Analytics after `load` (`29d52c1c2`) | −7 KB gz first-load JS | A visit that leaves before `load` is not counted. |
| `PendingNavigation`: skeleton at the tap, top of page, Back restored (PR #2362) | Visible change at ~40 ms instead of ~600 ms | Custom client navigation logic: stores the old scroll in `history.state` and restores it on Back; revisit when Next ships instant navigation (Cache Components). |
| Featured carousel stops auto-advancing (PR #2362) | A slide can't change under a tap | A product decision, not a performance one. |

**Tier 3, a business decision first:**

| Change (commit) | Gain | Drawback |
|---|---|---|
| Meta Pixel switched off on the App Router (`230bf28ff`, `8079ffd24`) | −254 KB and two ~150 ms tasks from the load | **Meta gets no `PageView` or `Lead` from the live site** until conversions move to the Conversions API (tech-debt). Whoever runs the ads must agree. |

**Tried and dropped** (measured, worse or no better; §8): `experimental.inlineCss` (document 150 → 305 KB gz), `preload: false` on
Author (italic is painted above the fold; FCP 2.56 → 2.71 s), an upright-only second `localFont` preload (double download),
`<symbol>` for repeated SVGs (already `<use>`; 2.7 KB gz), halving the document (no single piece is large).

**Not attempted:** CDN-cached signed-out HTML (`app-router-caching.md`: needs Cache Components and a per-viewer split;
a bare `s-maxage` would serve one viewer's page to another). The proposal for that split is §12g.

---

## 11. Navigation and browser caching (2026-10-02)

Found from a report: "open the nominate flow from the Vote button, close it, and the nomination
page's skeleton streams again; shouldn't it be cached?" §11a and §11b are fact, shipped in PR
#2382. §11c is a **proposal**, kept here so it can be decided later.

### 11a. What Next 16 does by default (without Cache Components)

| | Static page | Dynamic page (every page of ours) |
|---|---|---|
| Prefetched by a `<Link>` in the viewport | yes, the whole page | no (unless it has a `loading.js`) |
| Client cache TTL on a `<Link>` hop | 5 min (`staleTimes.static`) | 0 (`staleTimes.dynamic`, 0 since Next 15) |
| Back / Forward | replays the client cache | **replays the client cache** |

So hopping between pages with links always goes back to the server and shows each page's
Suspense fallback; only the Back button is instant. Two consequences:

- **After a write, a `<Link>` back is fresh and Back is stale.** The nomination page's vote count,
  supporters and viewer reads are per request, so closing the flow after a vote shows the vote
  (except "You Might Also Enjoy": `unstable_cache` 60 s, site-wide, by design). Pressing Back
  instead shows the pre-vote page until a refresh (Feedback).
- **There is no "default" switch to flip.** Every page is dynamic because the `(app)` shell reads
  the identity cookie. Instant hops need the page split into a cached shell and dynamic holes:
  Cache Components (§11c).

### 11b. What was changed (PR #2382)

- **Close is a `next/link`**, and so are 24 other internal same-tab links (`SiteLink`): cards,
  tiles, search results, the picker's "Vote now". A soft navigation keeps the shell mounted and
  the JS running; only the page segment re-renders. Plain `<a>` stays for external,
  `target="_blank"`, download, in-page `#hash` and `data-swap` links (the delegated swap handler
  owns those clicks; a `<Link>` would race it).
- **`next/link` honors `preventDefault()` in its `onClick`**, so links that call `router.back()`
  or `router.push()` themselves (profile Back, search overlay) keep working as `<Link>`s. Test
  doubles for `IntersectionObserver` need `unobserve()`: `<Link>` calls it on unmount.
- **No `force-dynamic` anywhere, and no `Cache-Control` for pages in `next.config.js`**: Next
  sets `private, no-cache, no-store` for a dynamic page itself. The removal is also the
  prerequisite for Cache Components, which rejects `dynamic` / `revalidate` segment config.
- **`SiteLink` keeps prefetch off by default** (Feedback: re-measure).

### 11c. Proposal: Cache Components tiers (not decided)

Next 16's model for instant navigation is `cacheComponents: true` plus `partialPrefetching: true`.
Each page splits into a **shell** (static markup + cached content), prefetched once per route and
reused across hops, and **dynamic holes** that stream into `<Suspense>`. How long the browser may
reuse a piece is set per function by `cacheLife({ stale })`, not globally. Facts from the Next 16
docs that shape the rules:

- `stale` drives the client cache (sent as `x-nextjs-stale-time`), minimum 30 s. A `stale` under
  5 min is left out of the prefetched App Shell and streams after the navigation.
- `revalidate: 0`, or `expire` under 5 min, makes the piece a dynamic hole.
- `revalidateTag` / `updateTag` work only in Server Functions and App Router route handlers, not
  in Pages API routes. A Server Action's revalidation clears the whole client cache.
- Plain `"use cache"` is an in-memory LRU per instance at runtime (it barely persists on Vercel);
  durable shared entries are `"use cache: remote"` (Vercel Runtime Cache, billed per operation).

**Rule 1: every section belongs to one tier.**

| Tier | What | How | In the prefetched shell? |
|---|---|---|---|
| **Static** | no data | nothing | yes |
| **Entity** | hero, names, images, page config, sponsors | `"use cache"` + `cacheLife("entity")` + tags | **yes**: FCP and LCP come from here |
| **Content** | topics, voices, videos, related, breakdowns | `cacheLife("content")`, `stale` ≥ 5 min, + tags | yes |
| **Counts** | vote counts, supporters, pulse, leaderboards | `cacheLife("counts")`, `stale` 30 s, + tags; invalidation throttled per nomination | no, streams |
| **Viewer** | voted state, the fan's voter #, favorites, `has_voted` | never shared-cached; inside `<Suspense>` with a same-size fallback | no, streams |

Example, the nomination page's rail vote card: the **count** is the same for everyone (Counts
tier, invalidated by votes); **"You voted · #N" and the voted state** are the Viewer tier. Its
fallback is a neutral block the size of the CTA, not the "Vote" button, or a returning voter sees
"Vote" flip to "You voted". Below the fold is not one tier: topics, voices, videos and related are
Content (generous `stale`); supporters and pulse are Counts.

**Rule 2:** `cookies()`, `headers()` and `searchParams` are read only inside a Viewer hole, never
at the top of a layout. `AppShell`'s identity read is the first thing to move.

**Rule 3:** the LCP element comes from the Static or Entity tier, never from behind a viewer read.

**Rule 4: cache data, not components** (the loaders; a whole component only for heroes). Cached
functions take primitives and **throw** on error, so an error is never cached as a 404 or an
empty section; the empty fallback sits outside the cache. Same as
[app-router-caching.md](app-router-caching.md) §3a.

**Rule 5:** one registry for tag builders and `cacheLife` profiles; no inline tag names.

**Rule 6: every write invalidates its tags and refreshes the writer's client.** A Server Action
calling `updateTag` does both; a Pages API write needs the server-side invalidation path and a
client `router.refresh()`.

**Rule 7:** links are plain `<Link>` with the default prefetch; `prefetch={true}` only where the
next step is near-certain (the nominate flow). No hand-tuned `staleTimes`.

**Open decisions:**

1. **The invalidation entry point.** Writes live in Pages API routes, where `revalidateTag`
   can't be called, and CLAUDE.md forbids a `route.ts` under `app/`. Recommended: one exception,
   `app/api/internal/revalidate/route.ts` behind a secret, called by a DB trigger
   ([app-router-caching.md](app-router-caching.md) §4). The alternative is moving writes to
   Server Actions, a much bigger change.
2. **Storage.** `"use cache"` (in memory) vs `"use cache: remote"` (durable, billed). Price it on
   one nomination page first.
3. **Rollout order.** (1) `cacheComponents` app-wide with `AppShell`'s identity read behind
   `<Suspense>`, as its own PR; (2) pilot the tiers on the nomination page and measure;
   (3) `partialPrefetching`; (4) page by page.

---

## 12. Navigation feel and instant navigation (proposals, not built)

**Status: Proposed.** Nothing in this section is built or approved. It records what one
review of PR #2362 (the tap-time skeleton overlay) and the Cache Components research after it
established, so the decisions can be taken later. Every Next.js claim was checked against the
installed docs (`node_modules/next/dist/docs`, Next 16.3.6) on 2026-10-02.

### 12a. The problem

- **A soft navigation shows nothing until the server answers.** With no `loading.tsx` (a page
  that can 404 must not have one, §3b) and no prefetch (`SiteLink`), the old page sits there
  for the gate plus the render up to the page's first Suspense: **0.6–0.9 s click → commit on
  broadband** (podcast → nomination page), seconds on a phone.
- **PR #2362's cover (§12b) fixed the wait, but the hand-off after it was flaky.** The skeleton
  appeared at the tap. Then the visitor saw four states: old page → overlay skeleton → the
  page's own `PageSkeleton` → section skeletons → content. Three of the swaps could move things:
  1. *Overlay → in-page fallback.* Same component, two positioning contexts: a `fixed` box
     measured at click vs the in-flow fallback. Anything that differs after the commit moves
     it: the signed-out nav sits over the page on index paths and in the flow on detail paths
     (`NavPlacement`), the sidebar margin animates, the scrollbar can change.
  2. *`PageSkeleton` → body.* The skeleton had no `SectionNav` and no `ProgressBannerSlot`
     (which always renders: `hasPair` only needs a podcast and a nominee, so the shift is
     guaranteed). It also had no `PresentedByStrip` (data-dependent), and its rail heights
     were guesses.
  3. *Section fallbacks → content,* each at a guessed height.
- **"The footer flashes at the top" was not reproducible from the code.** With no loading
  boundary, the router holds the old UI in a transition until the page's first chunk arrives
  (`layout-router.js` suspends on `unresolvedThenable`). It may come from a navigation the
  overlay doesn't catch (`router.push`, Back). Confirm with a filmstrip before claiming a fix.

### 12b. The experiment that worked: `PendingNavigation` (PR #2362)

**The instant skeleton itself worked well:** the tap paints the destination's skeleton in
**~40 ms** instead of 0.6–0.9 s of nothing, with no framework change. It is a candidate part of
any final solution: today on its own, later as the miss path behind prefetching (§12c rule 6).
The code is `app/(app)/_components/shell/islands/PendingNavigation.tsx` on branch
`perf/nomination-instant-nav`, mounted in `AppShell` around the content column.

How it works:

- **One capture-phase `click` listener on `document`**, so every link counts, whatever
  component drew it. It acts only on a plain left click on a same-tab, same-origin link to
  another path. It skips modifier keys, `target`, `download`, and anything a delegated handler
  owns (`[data-share]`, `[data-action]`, `[data-dialog]`, `[data-nominate]`), since that handler
  may cancel the navigation.
- **A registry, `SKELETONS: { path: RegExp; render }[]`.** It holds only routes that have a page
  skeleton (the nomination page, via `NOMINATION_PATH` exported from `lib/routes.ts`). Adding a
  route = its path pattern + its skeleton.
- **The skeleton renders over the content column at once,** under the fixed nav bars. The old
  page stays mounted beneath it until the commit.
- **Dropped in the render that commits.** When `usePathname()` changes, state resets during that
  render, so the new page never paints under the overlay. The new page then shows its own
  in-page fallback (the same skeleton) and streams as before.
- **The new page starts at the top, at the tap.** The window scrolls to 0 with the click.
- **Back keeps its position.** The App Router leaves scroll restoration to the browser, which
  records the scroll when the router pushes the new entry, at the commit, by then 0. So the
  click first writes the old `scrollY` into the old entry's `history.state` (`__dlogosScrollY`,
  next to Next's `__NA`, through Next's patched `replaceState`). A `popstate` onto that entry
  scrolls there in a layout effect once the page renders, and again on the next frame (the
  browser's own stale restoration runs too).
- **A give-up timer (20 s)** drops the layer and puts the scroll back if the navigation never
  commits.

**What to keep, what to change:** keep the click detection, the registry, the commit-time drop,
the scroll-to-top and the Back-position fix. Change the presentation: draw the placeholder **in
the flow** in place of the children, not as a measured `fixed` overlay (§12c rules 1–2). The
two options:

- **Same skeleton, in flow.** The overlay → in-page swap becomes pixel-identical. It still needs
  the skeleton completed (§12c rule 3) for the swap to the body.
- **An empty block, in flow,** shown after ~100 ms. The simplest version: nothing moves, the
  page's own skeleton is the only one.

Once Cache Components with the App Shell land (§12e), prefetched taps no longer need it. It stays
useful for the misses: a tap before the prefetch, non-`<Link>` navigations, cold caches.

### 12c. Rules this produced

1. **Without Cache Components, two skeleton copies are unavoidable:** the server fallback for a
   hard load's early flush, a client one for an instant tap. Make them the **same component in
   the same container**. Never a measured `fixed` overlay.
2. **A pending state belongs in the flow.** Replace the children with the placeholder and hide
   the old page behind a wrapper that never changes (`hidden` ↔ `contents`, so nothing
   remounts). A `min-h-screen` placeholder holds the footer below the fold from the first
   frame. Show it only after ~100 ms so a fast navigation never flashes it. The simplest form
   is an **empty** block: then nothing moves, content only appears.
3. **The skeleton is the page's frame.** Build it from the same layout piece the body uses
   (grid, gaps, top padding, rail), so the two can't drift, and include every above-the-fold
   element that always renders. An above-the-fold element whose presence depends on data is a
   decision: reserve its space, accept one shift, or move it below the fold.
4. **Above the fold reveals in one swap.** Below the fold may stream piece by piece: shifts
   there are unseen unless the visitor has scrolled.
5. **`loading.tsx` is not instant without prefetch.** Next shows a `loading.tsx` only once it
   has been prefetched; otherwise it is fetched on click (docs: Linking and navigating → Slow
   networks). It also still breaks the 404 status, whatever it renders.
6. **Prefetching is best-effort, never a guarantee.** A tap can beat the prefetch (slow
   network, a link that just scrolled in, links scrolled off are dropped from the queue);
   caches can be cold; `router.push` and delegated clicks never prefetch unless you call
   `router.prefetch()`; an invalidation leaves a gap. Keep a miss-path indicator: Next's
   `useLinkStatus`, or rule 2's delayed empty block.
7. **Measure the navigation, not only the load.** A `layout-shift` observer must keep the
   entries Chrome drops within 500 ms of input (`hadRecentInput`), or a tap's shifts never
   show up.

### 12d. Cache Components: platform facts that shape any plan

§11c holds the tiers and the stale-time facts; this table adds the rest.

| Fact | Consequence |
|---|---|
| `cacheComponents` is **app-wide**. `dynamic`, `revalidate`, `fetchCache` and `dynamicParams` exports become build errors. A route that blocks fails `next build`. | Step one is a flag flip with no behavior change: delete the exports (23 routes at the time; PR #2382 removes the `force-dynamic` ones), add `instant = false` to every segment not yet converted (codemod `cache-components-instant-false`), fix synchronous IO (`new Date()`, `Math.random()` during prerender), which `instant = false` does not excuse. Its own PR. |
| `experimental.instantInsights.validationLevel: 'manual-warning'` validates only segments that export `instant`. | Convert one page at a time without dev-overlay noise from the rest. |
| **Every dynamic route streams a static shell first.** | `notFound()` can no longer produce a real 404. The existence check moves to `proxy.ts` (the `notFound` docs say so). |
| `params`, `searchParams`, `cookies()`, `headers()` outside `<Suspense>` block the route. `generateMetadata` follows the same rules. | No top-level awaits in `page.tsx`. Read `params` inside a boundary. Metadata reads cached data, no `headers()`. |
| `"use cache"` cannot read `cookies()`/`headers()`, anywhere down the call stack. Arguments must be serializable. JSX slots (`children`, other props) pass through without joining the key (**interleaving**). Passing a request promise in hangs the build (50 s cache-fill timeout). | Cached components take primitives, never `model` (it holds functions). Live parts nest inside a cached component as slots. |
| Plain `"use cache"` is an in-memory LRU per instance: on serverless, entries "typically don't persist across requests". `"use cache: remote"` is shared across instances and billed. Neither survives a deploy. `unstable_cache` persists across instances and deploys and keeps working. | On Vercel, runtime entries need `remote` to be worth it. Price it first. |
| A thrown result is not cached. | A cached loader **throws** on an RPC error and on a miss. A cached `null` would 404 a just-created nomination for the entry's lifetime. The degrade-to-empty fallback lives outside the cache. |
| `React.cache` is isolated per cache scope. | Keep `cache()` outermost (in-request dedupe), the cached body inside. |
| **Partial prefetching:** a `<Link>` prefetches the route's **App Shell**: its static output plus session content (`cookies()`/`headers()`), minus URL data. One per route, shared by every link to it. `<Link prefetch={true}>` adds a **per-link** prefetch that resolves `params`/`searchParams` and the cached content behind them: **one server invocation per visible link**. | The App Shell makes every tap show the skeleton at once. Only a per-link prefetch shows param-dependent content (a nomination's hero) before the tap. |
| `export const prefetch = 'partial'` enables partial prefetching for one segment. The global `partialPrefetching` flag changes what every existing `<Link prefetch>` fetches (~40 `prefetch` usages in `app/`, the nominate-flow links among them). | Opt in per page. Audit the existing links before flipping the global flag. |
| `"use cache: private"` caches per session in the browser only. With a `stale` ≥ 5 min the App Shell can carry it. | For viewer data with a known lifetime. Voted state is not one of those: keep it live. |
| `updateTag` works only in Server Actions. `revalidateTag(tag, profile)` needs a profile (`'max'` = stale-while-revalidate). The client router enforces a 30 s minimum stale time. | Writes from Pages API routes can't call either (app-router-caching.md §2). |
| **ISR with Cache Components** needs `generateStaticParams` returning at least one real param. Without it the route "renders on every request, even when it uses `use cache`". An unlisted URL gets the App Shell, is upgraded in the background, and a prefetch counts as the first visit. One docs sentence ("params are resolved in route order; a param value not returned … prevents any deeper params from upgrading") is ambiguous for nested params. | **Dropped for detail pages (2026-10-02).** If revisited, verify the nested-param behaviour on a production build first. |

**Instruments:** the dev overlay's instant insights; the Navigation Inspector (Next DevTools,
"Pause on navigations"); `@next/playwright`'s `instant()` (needs
`experimental.exposeTestingApiInProductionBuild` under `next start`; set it from a test-only
env var); `NEXT_PRIVATE_DEBUG_CACHE=1` for hit/miss logs; `next build --debug-prerender` for
readable prerender errors. **Automatic prefetching does not run in `next dev`**: verify
prefetch behaviour on a production build.

### 12e. Proposal A: the nomination page

**Shell first, per-link second.** A per-link prefetch cannot fix a route that blocks without
its App Shell (instant-navigation guide). So the first milestone is that every plain link shows
the skeleton at once. Then a per-link prefetch adds the hero and rail.

```mermaid
flowchart TD
    P["page.tsx<br/>no top-level awaits<br/>export const prefetch = 'partial'"] --> S["&lt;Suspense fallback=PageSkeleton&gt;<br/>= the route's App Shell"]
    S --> F["Frame: await params<br/>cached, keyed (podcastSlug, nomineeSlug)"]
    F --> C1["SectionNav · PresentedBy · Hero · rail frame<br/>'use cache' + cacheLife"]
    F --> L["slots: &lt;Suspense&gt; each<br/>vote count · supporters · voted state ·<br/>favourite star · signed-in variants · pledge bits ·<br/>?promo pitch · 'to discuss' chip"]
    F --> B["&lt;Suspense&gt; body<br/>Pulse, banner, every lower section<br/>(cookies, headers, uncached core)"]
```

| Part | Cached (frame) | Streams (slot or body) |
|---|---|---|
| `SectionNav` | pills, back link, admin hub entry | favourite star |
| `PresentedByStrip` | sponsors | the `?promo` pitch |
| `HeroSection` | title, taxonomy chips, share carousel (the LCP image), avatars, hosts stack | "to discuss" chip (topic votes) |
| Rail `SignFormCard` (rail and mobile) | frame, buttons, flow links, anonymous unvoted card | vote count + progress bar, voted state, supporters list, pledge controls |
| Champion Hub card | anonymous version | viewer version |
| Pulse, progress banner, welcome, every section below the hero, breadcrumbs, related, JSON-LD, `ActionHost`, share-image gate | – | all of it, as today |

- **The frame keys on the URL's params only.** `origin` comes from the deploy's site-URL env,
  not the Host header. Signed-in variants, the pledging host gate and `?promo` are slots. This
  keeps entries few, and ISR a one-export change later.
- **Vote counts stay live** in phase 1: the streamed parts read `core` uncached, as today. The
  frame reads a cached core loader (revalidate ~5 min, stale-while-revalidate, time-only;
  database-trigger invalidation is app-router-caching.md §4). An admin or seeding edit to the
  hero shows within ~5 min. Demo mode bypasses the cache so in-session writes still reflect.
- **404:** `proxy.ts` runs the existing gate (missing, or hidden + `seesHiddenPage`) for
  document requests on nomination paths, cached with `unstable_cache`. A miss rewrites to an
  unmatched path, which serves `not-found.tsx` with a 404 status.
- **Order, each step verified before the next:** (1) the flag flip, its own PR; (2) `instant()`
  tests written first and failing: default-link nav shows the skeleton, per-link nav shows the
  hero and rail but not the live count, page load returns 404 for an unknown slug; (3) the 404
  in proxy; (4) the instant shell, with the skeleton completed; (5) the frame and slots;
  (6) the link policy (§12f); (7) docs.
- **Relation to §11c:** the frame is §11c's Entity tier, and the vote count its Counts tier
  (kept uncached here in phase 1). Caching whole components (SectionNav, PresentedBy, the rail
  frame, not only the hero) goes further than §11c rule 4 ("cache data, not components"); see
  §12h.
- **Relation to `PendingNavigation` (§12b):** for prefetched taps, the App Shell becomes the
  tap-time skeleton: one copy, defined by the page's own Suspense fallback. `PendingNavigation`,
  rendering in flow, can stay as the cover for the taps the prefetch misses.

### 12f. Proposal B: one link primitive, one prefetch policy

This differs from §11c rule 7 (plain `<Link>`, default prefetch, `prefetch={true}` only for the
nominate flow) in adding a per-link prefetch on intent and for `eager` links.

`SiteLink` stays the only site link. Which routes are instant-ready lives in `lib/routes.ts`
(an `instant` flag per route), so converting a page later only flips its flag.

- **Recommended:**
  - Defer the default prefetch (the App Shell) until the browser is idle after load, so it
    doesn't queue in front of the LCP image (rule 3, "find the queue").
  - Upgrade to `prefetch={true}` on intent (pointer enter, touch start, focus).
  - Upgrade on idle only for links marked `eager`, the one or two likely next taps. A phone
    has no hover and touch start gives only ~100–300 ms, so `eager` is what makes the hero
    instant on mobile.
- **Alternative (the original ask):** a per-link prefetch on idle for every visible link. The
  docs warn this is one server render per visible card: ~10 per view on a podcast page. It only
  pays with a shared (`remote`) cache.
- **Mechanics:** Next's hover-prefetch pattern: render `<Link prefetch={false}>`, then switch
  the prop when the trigger fires (idle via `requestIdleCallback` with a `setTimeout`
  fallback, or intent).

### 12g. Proposal C: static index pages for signed-out visitors

`/explore`, `/podcasts`, `/speakers` and `/` signed out have no URL params and the same content
for every signed-out visitor: a plain static prerender with time-based refresh (not param ISR).
Detail pages and the fan dashboard stay dynamic. What ties them to the request today, and the
proposed fix:

| Blocker | Where | Fix |
|---|---|---|
| The shell layout awaits `cookies()`/`headers()` | `AppShell` (`(app)` layout) | **Split in `proxy.ts` on the identity cookie** (no database read). Signed-in requests rewrite to today's dynamic routes, unchanged. Signed-out ones go to a static route group with a static shell (signed-out nav + footer). Both render the same page components, the static one with `identity = null`. Keeps `AppShell`'s "the correct chrome is in the first byte" guarantee. A client-corrected chrome brings back the Pages Router flash; chrome behind Suspense paints late and shifts. |
| `/` forks landing vs dashboard on the cookie | `(home)/layout.tsx`, `page.tsx` | The same proxy split. |
| `await props.searchParams` at the page top | the three index pages, the landing `Hero` | The URL-state grid / picker moves inside `<Suspense>` with `"use cache"` data. The hero, search, shelves and rails prerender. |
| `hostnameFromHostHeader(headers())` (pledging gate) | the three index pages, `Landing.tsx` | One build serves every hostname: a small client island on `location.hostname` with reserved space, or an env flag per deployment. |
| The `private, no-store` catch-all in `next.config.js` (PR #2382 removes it; Next then sends its own `no-store` for a dynamic page) | every page | `next.config` rules can't tell the two variants apart (same URL), so proxy sets the headers: CDN-cacheable for the static variant, `private, no-store` for the signed-in rewrite. The browser must never cache the signed-out HTML. Verify on a preview deploy. |

- **Data:** the index loaders and `loadHome` move from `unstable_cache` to `"use cache"` +
  `cacheLife` (~5 min, the old `s-maxage=300`).
- **Build risk:** prerender runs these reads during `next build`. `loadHome` was measured at
  ~25 s cold locally against a 50 s cache-fill timeout. Every read needs a build-time fallback.
- **Known limit:** a localStorage-only session (shallow email) has no cookie and gets the
  signed-out page, the same hole `AppShell` already documents.
- **Order:** the flag flip → the proxy split + static shell, proven on `/podcasts` → `/speakers`
  and `/explore` (shared browse model) → `/` signed out (picker, teaser, layout fork).

### 12h. Open decisions

1. Shared cache: `"use cache: remote"` (billed) or plain `"use cache"` and measure.
2. 404: `proxy.ts` (keeps the real status) or accept 200 + `noindex`.
3. Link policy: idle-deferred App Shell + per-link on intent and for `eager` links, or per-link
   on idle for every visible link.
4. `@next/playwright` + `@playwright/test` as dev dependencies, for `instant()` tests.
5. Static index pages: the proxy split vs a client-corrected chrome; the pledging gate as a
   client island vs an env flag per deployment; a 5-minute refresh or another window; before or
   after the nomination-page work.
6. ISR for detail pages: dropped for now; revisit once the frame keys on params only.
7. Reconcile with §11c: cached frame components vs "cache data, not components" (rule 4); the
   link policy vs rule 7; and step one, `instant = false` everywhere vs moving `AppShell`'s
   identity read behind `<Suspense>` first (§11c rollout).

---

## Feedback & improvements

- **Wire `page-audit.mjs` into CI against the Vercel preview URL** so §0a is enforced, not
  remembered.
- **Re-measure on testnet once the 2026-10-01 pass deploys**: the local numbers carry a
  ~570 ms dev-machine → staging TTFB.
- **Finish the class-string sweep**, one file done so far (tracked in
  [tech-debt.md](../../tech-debt.md)).
- **An error reporter to replace Sentry,** lazy and off the critical chunk.
- **Edge caching is off** (`no-store`) on both routers. That also rules out bf-cache. Since
  PR #2382 the header is Next's own (every page is dynamic), not a `next.config.js` override.
  The plan is [app-router-caching.md](app-router-caching.md) and §11c; static signed-out index
  pages are §12g.
- **Refresh the page when the fan comes Back after a write** (vote, pledge, boost): Back replays
  the pre-write page from the client cache (§11a). A Server Action calling `updateTag` /
  `refresh` clears the client cache by itself; our writes are Pages API routes, so the client
  has to call `router.refresh()`.
- **Re-measure `SiteLink`'s prefetch-off default.** Next 16's docs say a dynamic route without
  `loading.js` isn't prefetched by default anyway; the default was switched off after links on
  the landing each triggered a server render (measured under `force-dynamic`, 2026-09-24).
- **Soft navigations wait 0.6–0.9 s with nothing on screen.** The tap-time skeleton experiment
  (§12b) and the proposals (§12e–§12g) are waiting on the decisions in §12h.
- **The Pages route's 1 MB shared JS and 84 KB CSS** are structural. They go away at cutover,
  not through more Pages-side work.
