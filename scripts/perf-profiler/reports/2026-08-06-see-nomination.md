# See-Nomination flow — first performance profile (2026-08-06)

Profiling report for the reported pain: the home page feels slow/buggy, especially clicking
into a nomination page ("See Nomination"). Captured with the committed profiler
(`scripts/perf-profiler`) driving headless Chromium over CDP, **CPU throttled 4x** to mimic a
mid/low-end phone (the case where it actually feels bad). No fixes applied — this is
profile + report only.

Two targets: a **local DEMO_MODE production build** (deterministic, in-memory fixtures — the
CI substrate) and a pass against **production dlogos.xyz** (real data/network). Where they
differ is called out.

## TL;DR — what's actually slow

1. **The nomination page never goes idle.** Sitting on it doing nothing, 98% of frames miss
   the 60fps budget, the main thread is blocked for ~12s out of a 90s idle window, and the
   compositor repaints continuously. **Proven root cause:** a ~54 calls/sec
   `requestAnimationFrame` loop plus ~10 always-running CSS animations (the `animate-pulse`
   gradient shimmers + the activity-feed ticker). Kill them at runtime and the page drops to
   **0% janky frames and stops producing frames entirely.** This burn rides along on every
   other interaction too, so it's the highest-impact issue.
2. **The "See Nomination" click takes ~3.8s to show content** (throttled) and blocks the main
   thread for ~3.3s across 30 long tasks, adding ~2,100 DOM nodes and ~180 listeners in a
   single client-side navigation.
3. **The nomination page is just heavy:** cold mount blocks the main thread ~14s (worst single
   task 2.7s), mounts ~9,000 DOM nodes and ~950 event listeners, and ships ~1.8MB of
   un-optimized "logo" SVGs plus eager Stripe + Meta Pixel scripts.
4. **On real data (prod) it's much worse:** the click flow does **263 long tasks / ~39s** of
   blocked main thread, mounts **~43,000 DOM nodes**, pulls **17MB** (incl a 7.6MB artwork PNG and
   3000x3000 share JPGs), fires **33 serial `/api/tweet` requests** (N+1), and grows memory
   **~11MB/min per navigation**. The fixtures hide the data-driven cost; the structure is the same.

## How it was measured

- Harness: `scripts/perf-profiler` (Playwright + Chrome DevTools Protocol). Real DevTools
  performance traces (self-time computed the way DevTools does, so busy-ms are real, not
  double-counted), plus `Performance.getMetrics` deltas (exact layout/style recalc counts),
  in-page `PerformanceObserver` (long tasks, LCP/FCP/CLS), and precise `Runtime.getHeapUsage`
  heap sampling + CDP network payload bytes.
- 4x CPU throttle, 1440x900. Frame budget = 16.7ms (60fps).
- Scenarios: `home-to-nomination` (the click), `nomination-cold-load`, `nomination-idle` (90s),
  `nomination-scroll`.
- Reproduce: `cd scripts/perf-profiler && node profile.mjs --target demo` (see README).

## Findings, ranked by impact

### 1. Continuous compositor/paint burn — the page is never quiet (HIGHEST)

The nomination page runs animations forever, so the compositor repaints every frame even when
the user isn't touching it. On the 90s idle scenario:

- **98.1%** of 2,565 frames over the 16.7ms budget; worst frame **1,113ms**.
- **106 long tasks** totalling **12,085ms** of blocked main thread — while idle.
- **9,058 style recalcs + 4,529 layouts** in the window, doing nothing.
- Compositor `SoftwareRenderer::DoDrawQuad` ran **79s of the 90s** window;
  `PaintArtifactCompositor::Update` **25s**; `Paint` **7.9s**.

Root cause is confirmed, not guessed. A probe shows **269 rAF callbacks in 5s idle (~54/sec)**
and **10 running CSS animations** — `animate-pulse` gradient shimmers on large (320px-tall)
elements and absolutely-positioned overlay divs, plus the activity-feed ticker's rAF loop.

**A/B proof** (same page, cancel animations + neuter `requestAnimationFrame` at runtime, no
code change, re-trace 6s idle each):

| idle 6s | % frames over budget | main-thread busy | paint/raster | long tasks |
|---|---|---|---|---|
| animations ON | 95.4% | 5,887ms | 437ms | 18 |
| animations OFF | **0%** | **240ms** | ~0ms | 2 |

With animations off, `BeginMainFrame` stops firing entirely — the page finally idles. So this
one behavior is essentially **100% of the idle main-thread cost**, and because the compositor
is always busy it inflates the click and scroll scenarios too. This is the "gets janky/slow,
especially on my machine" complaint.

### 2. The "See Nomination" click is slow and janky

`home-to-nomination` (click the "View nomination" spotlight CTA → nomination page):

- **Time to content: 3,840ms** (throttled) before the page's own `<h1>` paints.
- **30 long tasks / 3,348ms** of blocked main thread during the navigation.
- **79%** of frames over budget; worst frame 128ms.
- **+2,112 DOM nodes, +181 event listeners, 662 style recalcs** for one client-side nav.

### 3. Nomination page cold mount is very heavy

`nomination-cold-load` (full document load + hydration):

- **53 long tasks / 14,288ms** blocked main thread; worst single task **2,724ms**, then 2,105ms.
- Hydration cost: `EvaluateScript` 5.2s + `FunctionCall` 6.2s on the main thread.
- Mounts **+8,975 DOM nodes and +946 event listeners** — a very large component tree
  (the ~2,900-line `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`).
- `_app` bundle is **634KB**.

### 4. ~1.8MB of un-optimized "logo" SVGs on the nomination page

Biggest payloads on cold-load:

- `/dLogos_logo.svg` **589KB**, `/dLogos_full_text_black.svg` **590KB**,
  `/dLogos_full_text_white.svg` **590KB** — half a megabyte each for a logo means embedded
  bitmap or huge path data, not a real vector.
- `/images/share/nomination_seo_bg_v1.png` **224KB** (an off-screen SEO/share background).

Near-zero-effort wins: these are static assets, data-independent (identical on prod).

### 5. Redundant / duplicate fetches on mount (N+1-ish)

Within the mount window the page fires the same endpoints multiple times:

- `POST /api/v2/share-image/upload` **3x** — canvas share-image generation runs on every mount
  (client CPU + 3 uploads), before the user does anything.
- `/boost-history` **2x**, `/api/v2/topics` **2x**, `/count` **2x**, `/embedded-media` **2x**,
  `/nominations/.../signatures` **2x**, `/activity` **2x**.

Duplicates point to double-firing effects/hooks; the share-image-on-mount is pure waste.

### 6. Third-party scripts loaded eagerly on the nomination page

`/dahlia/stripe.js` (**246KB**) and Meta Pixel `/signals/config` (**116KB**) load during
nom-page mount, on the critical path, though payment isn't imminent.

### 7. Scroll layout shift

`nomination-scroll`: **CLS 0.104** (content jumps as you scroll), 60% of frames over budget,
worst tasks ~178ms. Layout-shift-on-scroll usually means images/embeds without reserved space.

### Memory

No passive idle leak in either target — DEMO_MODE idle heap oscillates 27–44MB (GC recovers),
and **prod pure-idle is nearly flat (+0.3 MB/min)**. The growth is **interaction-driven**: on
prod the click/mount grows the heap **+10.8 MB/min** while adding ~43k DOM nodes (see the
production pass below). So it's per-navigation mount accumulation (heavy tree not fully
reclaimed), not a timer/polling leak — profile prod to see it, and look at mount/unmount cleanup
rather than hunting a runaway interval.

## Production (real data) pass — much worse than demo

The DEMO_MODE numbers above use small fixtures. Running the same harness against
**https://dlogos.xyz** (the "See Nomination" click, real data + network) shows the real-world
picture is significantly worse, and confirms the two things demo can't: real payloads/N+1 and a
real memory slope.

`home-to-nomination` on prod (Saylor spotlight → nomination page), 4x CPU throttle:

- **263 long tasks / 39,407ms** of blocked main thread on the click flow (demo: 30 / 3,348ms).
- **85%** of frames over budget; worst frame 659ms.
- **+42,930 DOM nodes and +1,866 event listeners** mounted on one navigation (demo: +2,112 / +181)
  — real data explodes the tree ~20x.
- **Memory grows +10.8 MB/min during the click/mount** (44 → 56 MB over 64s). But a separate
  **pure-idle 90s prod run is nearly flat (+0.3 MB/min, +34 nodes)** — so this is **per-navigation
  mount accumulation, not a passive idle leak**: each mount of the heavy tree adds memory that
  isn't fully reclaimed. (Pure idle on prod is still **73% janky / 56 long tasks / 5,986ms** in
  90s — the animation/rAF burn from finding #1 is confirmed present on prod, independent of data.)
- **17.4 MB / 196 requests** for the click flow.

**Confirmed N+1 on real data:**

- **33x `/api/tweet/:n`** — tweets fetched one at a time (the activity feed / voices pulling each
  embedded tweet individually). This is the single biggest real-data waste.
- 12x Sentry `/api/:n/envelope/`, 3x `/api/v2/oembed/reddit`, plus the same 2x duplicates seen in
  demo (`boost-history`, `topics`, `count`, `signatures`).

**Oversized real payloads (not present with fixtures):**

- **7.6 MB** podcast artwork PNG (`.../artwork_3000-230.png`) served full-res.
- **1.7 MB + 1.6 MB** share JPGs (3000x3000 `seo-images/share/guest/.../c2.jpg`, `c3.jpg`) loaded
  into the page.
- 819 KB + 646 KB more full-res artwork. Plus the same 589 KB `dLogos_logo.svg`.

So on top of the animation/rAF burn (identical on prod), real data adds a ~20x larger DOM, a
memory leak, ~33 serial tweet fetches, and multi-megabyte unoptimized images. Reproduce:

```bash
# (Git-Bash mangles a leading-slash env value; use MSYS_NO_PATHCONV=1 there, or PowerShell)
MSYS_NO_PATHCONV=1 NOM_URL="/podcasts/<slug>/guests/<handle>" node profile.mjs --url https://dlogos.xyz
```

## Biggest wins (shortlist for Varand to green-light)

Ordered by impact, using the real-data (prod) numbers where they differ:

1. **Stop the idle animation/rAF burn.** Gate the activity-feed rAF loop and the `animate-pulse`
   shimmer animations so they pause when off-screen / tab hidden / `prefers-reduced-motion`, and
   don't run when there's nothing to animate. Proven (A/B) to remove ~100% of idle main-thread
   work, and it rides along on every interaction. **Single highest-impact fix.**
2. **Batch the tweet fetches.** Real data does **33 serial `/api/tweet/:n` calls** on the click —
   fetch them in one batch/parallel with a cap, or lazy-load embedded tweets on scroll. Biggest
   real-data network + main-thread waste.
3. **Serve right-sized images.** Real pages pull a **7.6MB artwork PNG** and **3000x3000 share
   JPGs (1.6–1.7MB each)** into the viewport, plus the **~1.8MB logo SVGs**. Resize/optimize +
   lazy-load off-screen ones. Biggest byte win by far (~13MB+ on the click flow).
4. **Cut the real-data DOM/leak.** The nomination page mounts **~43,000 DOM nodes / ~1,900
   listeners** and grows **~10.8MB/min** on real data — lazy-mount/virtualize below-the-fold
   sections (activity feed, media embeds, supporters) and make sure listeners/observers are torn
   down. Addresses both the ~39s of blocked main thread and the memory growth.
5. **Defer Stripe.js + Meta Pixel** until needed (checkout intent / post-vote). ~360KB + parse off
   the critical path.
6. **De-dupe mount fetches** and stop generating/uploading the share image on mount (3x) — pure
   client + network waste before any user action.

## Regression gating

A baseline for this run is committed (`baselines/`). Future runs compare against it and flag
any metric that meaningfully regresses; `--strict` makes it a hard gate. See README + the
`perf-profile.yml` workflow (currently manual/non-blocking).
