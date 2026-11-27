> **Archived 2026-10-09.** Folded into `docs/playbooks/` (page, caching, services, actions) with the architecture v2 rollout. Kept for its measurements and history; not maintained. Current rules: `CLAUDE.md` and `docs/playbooks/`.

# Nomination page performance experiment: everything we learned

**Status: reference, to be revised.** A record of the 2026-10-01/05 experiment on the nomination page
(`/podcasts/<slug>/guests/<nominee>`): what we measured, what worked, what didn't, the traps, and how
to run the next one. It is the long form behind [app-router-performance.md](app-router-performance.md)
(§0a the contract, §10 the tiered change list). Where the two disagree, fix this one.

Everything here is **evidence from an experiment, not shipped code.** The work lived in PRs #2361
(load pass, closed), #2362 (navigation, closed), #2384 (tier-1 subset, closed), on branches
`perf/nomination-page-optimization`, `perf/nomination-instant-nav` and `perf/nomination-tier1`, which
still exist. Only the docs (#2368) and, independently, the `/podcasts` `loading.tsx` fix (#2367)
reached `develop`. The two measurement scripts cited below (`lighthouse.mjs`, `page-audit.mjs`) live
only on those branches. Every number is a **local production build against staging data** unless
stated; none has been re-measured on testnet.

---

## 1. Results at a glance

Michael Saylor / JRE page, signed out, Lighthouse 13 mobile (simulated Slow 4G, 4× CPU), fresh
headless Chrome per run, median of 5.

| Stage | Score | LCP | TBT | Transfer | Notes |
|---|---|---|---|---|---|
| testnet, before | 55 | 11.5 s | 418 ms | 1,822 KB | |
| local, before | 59 | 11.6 s | 277 ms | 1,810 KB | 6 font preloads, PostHog SDK in first load |
| after round 1 (#2361) | 61 (69 in the 5 s-LCP runs) | 6.9 s | ~290 ms | 1,424 KB | CLS 0.015 → 0, document 1,394 → 1,200 KB raw |
| after round 2 | ~71 (63–74) | 5.0 s | ~160 ms | ~1,000 KB | Meta Pixel off, `afterLoad`, tweet tiles |
| desktop preset, round 2 | **94** | 1.0 s | 0 | | FCP 0.57 s |
| tier-1 subset alone (#2384) vs `develop` | 60 vs 60 | 7.9 vs 7.7 s | 269 vs 280 ms | 1,589 vs 1,783 KB | **No score movement**; CLS 0.015 → 0 |

Three conclusions:

1. **The score gains came from the "tier 2" changes** (fonts, PostHog, CSS chunking, footer-less 404,
   tweet tiles, deferred third parties), not from the safe, drawback-free ones. The safe subset removes
   190 KB and CLS but not the score.
2. **Mobile has a floor of ~89 on this stack.** `/terms`, a 31 KB-gz page with no images, scores 89
   (FCP 1.5 s, LCP 3.7 s) on the same runner, because every page ships ~270 KB of JS, 77 KB of fonts and
   48 KB of CSS. 95 on a content page needs a lighter baseline, not page-level tuning.
3. **Lab scores are noisy**: 49–66 across runs of the same build. Only medians of 5, on the same runner,
   with nothing else running, are comparable (§3).

---

## 2. Why LCP was 6.9 s when the LCP image is 20 KB

Lighthouse (Lantern) does not report what the browser saw; it **replays the page on a simulated slow
connection**. The real, unthrottled LCP was ~965 ms. Lantern then charged for everything the browser had
*requested* by that moment, ~1.15 MB: Meta Pixel 254 KB, our JS chunks ~290 KB, tweet video posters
148 KB, the hero's second slide 42 KB, the 150 KB document, fonts 77 KB, CSS 67 KB.

So LCP is a **bytes-before-paint problem**: to move it, remove or defer requests that start before the
hero paints, even if they are not on the critical path. A 20 KB image behind 1.1 MB of competing
requests is slow (the playbook's rule 3, "find the queue, not the slow thing").

Corollary: FCP barely moved in the whole experiment (2.0–2.6 s locally) because it is bound by the
render-blocking CSS and fonts plus time to first byte, which none of the byte-deferrals touch.

---

## 3. Measurement: instruments, traps, method

### 3.1 What worked

- **`lighthouse.mjs`**: Lighthouse 13 through its Node API, one fresh headless Chrome per run, median of
  N, with the LCP breakdown, discovery checklist, transfer by type and font/PostHog counts. A local
  DevTools run with extensions installed reported 400 ms TBT and "unused JS" that was all extension noise.
- **`page-audit.mjs`**: no browser. A streamed fetch (when `</head>` arrives, when the LCP preload
  arrives), the `Link` header, document/flight/markup bytes, render-blocking CSS per CSS module, every
  referenced script fingerprinted for SDKs, and PASS/FAIL checks (the playbook's §0a). It exits 1 on a
  failure, so it can gate CI against a preview URL.
- **A control page.** Measuring `/terms` as a "best this stack can do" is what exposed the 89 ceiling. Do
  this before chasing a target score.
- **Honest baseline.** Compare against plain `develop` built and measured on the same runner the same
  day, not against numbers from earlier in the session. `develop` moved underneath the work (§9).

### 3.2 Traps

| Trap | What happens | Do this |
|---|---|---|
| Wrong Next installed | The worktree had Next 14.2.35 against a declared `^16.3.6`; `priority` behaved differently and the Next 16 docs in `node_modules/next/dist/docs` were missing | `npm install` first; check `next --version` |
| Stale local build cache | With Turbopack's build cache (default in Next 16) a class added in a `.tsx` did **not** reach the App Router Tailwind sheet until `rm -rf .next`; the sheet's hash never changed across a dozen builds. Deployed (Vercel) builds were fine | `rm -rf .next` before measuring CSS or checking styles |
| Stale types | `tsc` read `.next/types` of a deleted route | `rm -rf .next` |
| Build edits a tracked file | `next build` appends `.next/dev/types/**/*.ts` to `tsconfig.json` | `git checkout tsconfig.json` after builds |
| Measuring during a build | TBT tripled | Nothing else running; never measure while building |
| Lantern is bimodal | Runs of the same build alternated 5.0 s / 7.0 s LCP: a few KB can cross a simulated round trip | Median of 5; read the distribution, not the mean |
| Local TTFB | ~570 ms of it is the dev machine to the staging database | Compare local to local; re-measure on testnet |
| Windows / Git Bash | A leading-slash CLI argument (`/podcasts/...`) is rewritten into `C:/Program Files/Git/...` | `MSYS_NO_PATHCONV=1` |
| Playwright browser | The installed Playwright wanted a Chromium revision that was not downloaded | `chromium.launch({ channel: "chrome" })` |
| Port left running | A background `next start` held the port and file locks (`EBUSY` on `.next/diagnostics`) | Kill the port before rebuilding |
| `next experimental-analyze` | The analyzer's own build wipes `.next`, and its chunk file names do not match a real build | `-o` to write files, copy the data out, match chunks by byte size; the `.data` format is a 4-byte length plus JSON (`sources`, `chunk_parts`, `output_files`) |
| Overlays in test scripts | The first-visit welcome modal intercepted clicks | Press Escape and wait, or account for it |
| jest vs the Next config | See §5.7 | |

### 3.3 Per-lever method that held up

Fix one lever per commit; measure before and after on the same runner; put the numbers in the commit
message; grep the **built** output to prove the change landed. Several wins below were found only by
measuring something that tests passed on.

---

## 4. What we found in the page (diagnosis)

### 4.1 Real bugs

- **Soft 404s.** The `(app)` refactor left the `/podcasts` index's `loading.tsx` and `error.tsx` in
  `app/(app)/podcasts/`, where they wrap **every** nested route. Unknown nominations and podcasts
  answered 200 + noindex (testnet too), and every nomination load painted the podcasts-index skeleton
  first. A `loading.tsx` applies to every route below its folder; an index that wants one goes in its own
  route group. (`develop` fixed this independently, #2367.)
- **Layout shift on every load.** The progress banner mounts client-side; its server placeholder was
  176/88 px, the banner 158–178/110–130 px. CLS 0.015 (phone), ~0.06 (desktop). One shared height floor
  fixed it (CLS 0.0001).

### 4.2 Bytes that did not need to be in the load

| Finding | Size | Cause |
|---|---|---|
| Six font preloads | 228 KB, High priority, ahead of CSS and the LCP image | next/font preloads every face declared, in the `Link` header; DM Sans (regular + italic) and Playfair were four of the six; Playfair had no live user |
| `posthog-js` in first-load JS | 52 KB gz | `posthog-js/react` imports the SDK statically; so did `utils/analytics` and `hooks/useShare`; the lazy `import()` in the init was defeated three times |
| Other routes' CSS | ~83 KB raw render-blocking | Turbopack's default CSS chunking merged swipe/spin/explore/fanHome/fanProfile into the `(app)` layout chunk |
| A shared component importing a page stylesheet | ~74 KB raw | `CatalystTagRow` imported the nominate flow's 5,000-line `nominate.module.css` for 20 rules |
| Site shell footer serialized twice more | ~163 KB of RSC flight (decoded flight 790 → 643 KB) | The **root `not-found.tsx`** wrapped its 404 in the full `AppShell`; Next serializes the root not-found boundary into every page. (My first hypothesis was `error.tsx`; measured wrong.) |
| Hero carousel rendered twice | one copy in the document; LCP `<img>` re-created late | A Suspense fallback that was the whole component, replaced when the viewer read landed (it only added `?ref=`) |
| Welcome modal faces | a 154 KB artwork and a 55 KB avatar, High priority | Raw `<img>` of the proxy's original on a **first visit** (Lighthouse is always a first visit); I first blamed the progress banner, which draws the same two for signed-in fans |
| Tweet video posters | 148 KB | react-tweet puts the poster on `<video poster>`, which loads at once, raw from `pbs.twimg.com`, and is not overridable |
| Hero slides 2+ | 42 KB at High priority | A slide just off-screen in a horizontal row is inside Chrome's lazy-load distance, so `loading="lazy"` still fetched it |
| Meta Pixel | 254 KB + two ~150 ms tasks | `fbevents.js` 110 KB gz plus Meta's per-pixel config 144 KB (§6) |
| Share chunk prewarm | 45 KB gz | `useDelegatedClicks` prewarmed `hooks/useShare` in the first idle gap; that chunk carries the Supabase browser client and its demo-mode fakes |
| Vercel Analytics | 7 KB gz | Imported statically in the root layout |

### 4.3 Next 16 specifics

- **`priority` on `next/image` is deprecated and only preloads; it no longer sets `fetchpriority=high`.**
  Use `fetchPriority="high" loading="eager"`. For an image that streams in late, call
  `ReactDOM.preload(src, { as: "image", imageSrcSet, imageSizes, fetchPriority: "high" })` from the shell
  before the Suspense boundary, with `getImageProps()` so the srcset matches.
- **A preload React emits after `</head>` in the same flush is as good as one in the head.** The flush is
  what matters, not the element. To make the URL known that early, the cheap 404 gate also reads the hero's
  first carousel slide in parallel with its other reads.
- **next/font preloads are in the HTTP `Link` header**, not the `<head>` (audits that grep the head miss
  them). `preload` is per declaration: a second `localFont` to preload only the upright file downloaded the
  file twice (the preload subset file differs from the one the `@font-face` asks for).
- **`experimental.cssChunking: { type: "graph" }`** is Turbopack-only. It cut render-blocking CSS 74 → 63 KB gz
  on this page (home 92 → 81, explore 66 → 52) for more, smaller sheets (6 → 11). Residue of ~5 KB of other
  routes' CSS stays by design.
- **`experimental.inlineCss`**: FCP 2.56 → 2.29 s, but Next inlines per component and repeats rules: the
  document went 150 → 305 KB gz and LCP/SI got worse. Dropped.

---

## 5. What worked, in detail (the changes)

Gains are local, nomination page. The playbook's §10 has the same list with commit hashes.

### 5.1 Safe, standard, no real drawback

- Scope `loading.tsx` to `(index)`: real 404s, LCP 10.4 → 7.5 s (the largest single win; a bug, not a tweak).
- Hero LCP image preloaded from the shell with `fetchPriority="high"`.
- Welcome-modal faces and banner marks through `next/image` (−200 KB of High-priority images on first visit).
- `CatalystTagRow` in its own CSS module (podcast page CSS 89 → 76 KB gz).
- Hero carousel rendered once; the viewer's `?ref=` added at click time (`ShareSpec.viewerRef`, applied in
  `useDelegatedClicks`). Drawback: a viewer whose invite code comes only from `viewer.inviteCode` now gets
  `?ref=` where they did not.
- Banner and placeholder share one height floor (`BANNER_MIN_H`, content centred; up to 20 px taller when short).
- Welcome modal's 900 ms settle starts at `load`, not mount.
- Share-chunk prewarm after `load`.
- The two scripts and the contract.

### 5.2 Worked, with a drawback or a judgement call

- DM Sans → Author in 99 files, Playfair dropped (preloads 6 → 2, −126 KB). **A visible design change.**
- Lazy `posthog-js`: instance handed in through `releaseEventsHeldUntilReady(instance)`,
  `getPosthog()`/`onPosthogReady()`, a `useFeatureFlagEnabled` of our own (same undefined-until-loaded
  contract), no `PostHogProvider`. PostHog (autocapture, replay, flags) now starts after `load`.
- Graph CSS chunking (experimental; keep the `TURBOPACK` guard, §5.7).
- Root `not-found.tsx` without the footer (`AppShell footer={false}`): a 404 loses its footer.
- Tweet video tiles composed from react-tweet's exported parts with our own `TweetVideo` (lazy optimised
  poster, plays on tap, "Watch on X" link). `EmbeddedTweet` hard-wires its `TweetMedia`, so the layout is
  repeated for the video-only case; it can drift on a library upgrade.
- Hero slides 2+ through `RenderAfterLoad` (absent from the server HTML; they are share-card variants).
- Vercel Analytics after `load`.
- `afterLoad()` (`window.load`, then idle) for PostHog's init, the share prewarm and `RenderAfterLoad`.
  **`requestIdleCallback` fires in the first quiet gap, which on a slow connection is inside the load.**

### 5.3 Business decision: Meta Pixel off (§6)

### 5.4 Tried, measured, dropped

| Idea | Result |
|---|---|
| `experimental.inlineCss` | document 150 → 305 KB gz; LCP/SI worse |
| `preload: false` on Author | both faces still download (italic is painted above the fold); FCP 2.56 → 2.71 s |
| Upright-only second `localFont` preload | file downloaded twice |
| `<symbol>` for repeated SVGs | the big ones already use `<use>`; the duplicates cost 2.7 KB gz |
| Sweeping class strings into modules | gzip already removes repetition (the podcast page's sweep cut gzip 5%); deferred |
| Inlining Meta's loader | no benefit over deferring it |

### 5.5 Not attempted: CDN-cached signed-out HTML

The page reads cookies and the user agent, so a header such as `s-maxage` alone would serve one viewer's
page to another. It needs Cache Components and a per-viewer split ([app-router-caching.md](app-router-caching.md)).
It is also what unlocks bfcache and instant navigation in Next 16.

### 5.6 Where the first-load JS actually is

Attributing the 313 KB gz of scripts the document references (Next's analyzer data, matched by chunk size):
React + Next runtime ~210 KB; the app's own first-load code ~60 KB (VoteForm 5, ProgressBanner 4,
FavoritesPanel 3, admin-hub copy 3 for non-admins, Radix menu/popper/tooltip ~20, sonner 9). Lazy-loading
the app's share might save ~30 KB at most, so the floor is ~270 KB. The document's flight is 90 KB gz and
the markup 68 KB gz with no single large piece (the biggest row costs ~4 KB gz); class strings and inline
SVGs are ~29 KB gz together.

### 5.7 Config and test traps

- `cssChunking: "graph"` makes **Next throw** under any loader but Turbopack, and `next/jest` loads the
  config without it: every jest suite failed at config load. Gate it on `process.env.TURBOPACK`.
- `PostHog was initialized without a token` on a local build is expected (no key in `.env.local`).
- `/_vercel/insights/script.js` 404s locally; it is the Vercel script.

---

## 6. Meta Pixel: facts and options

**History.** Added 2026-06-02 by 0xan000n (`103552731`, "add Meta Pixel site-wide", `_app.tsx`) and the same
day (`1da37da96`) wired `Lead` on a new nomination signature and `Donate` on a completed boost, for ad
conversion measurement. Carried to the App Router on 2026-09-29 (`12ac5db25`). No commit states a business
reason.

**What loads.** The inline base snippet installs an `fbq` queue and appends `fbevents.js` (428 KB raw,
~110 KB gz, `Cache-Control: public, max-age=1200`); that fetches Meta's per-pixel config
(`connect.facebook.net/signals/config/<id>?v=2.9.x`, ~144 KB), and events go to `facebook.com/tr`. Plus a
`<noscript>` 1×1 image (never fetched by a JS browser). On the App Router, `MetaPixel.tsx` also fires
`PageView` on every soft navigation. The `Lead` calls are in `lib/nomination/postNominationSignature.ts`
and `utils/postPendingNominationSignature.ts`; the only `Donate` call is in the retired `EngageModal`.

**Options.**

| Option | Effect | Drawback |
|---|---|---|
| Keep it as is | no change | 254 KB and two ~150 ms tasks in the load |
| `lazyOnload` | out of the load | visits that leave before `load` send no PageView |
| First-interaction loader (built: an `fbq` stub queues init + PageView, `fbevents.js` is added on the first pointerdown/keydown/touchstart/wheel/scroll, Meta replays the queue) | nothing downloads until the visitor acts; verified zero Facebook requests before a scroll | a visit with no interaction sends no PageView; I did not confirm the replayed queue is processed after the late load |
| Off | maximum saving | no PageView/`Lead` from App Router pages until the server side exists |
| Server-side Conversions API | no browser cost, not blockable | matching is weaker for site-visitor audiences (no `_fbp`); needs an access token |

**Server side.** Meta's Conversions API takes events POSTed to `graph.facebook.com/<ver>/<pixel_id>/events`
with an access token. The same standard events work and Events Manager reports them. For `Lead` (we have
the email) SHA-256 email, IP and user agent give good matching; `_fbc` can come from a first-party cookie
set from `fbclid` in `proxy.ts`. Server `PageView`s match poorly and cost a request per view, so skip them
unless marketing builds audiences from them. Follow the repo's side-effect pattern (best-effort, off the
request path, env-gated). **Ask marketing before changing it**, and check the API against Meta's current
docs (written from memory here).

---

## 7. Navigation experiment (#2362)

**Problem.** A tap on a nomination link showed nothing until the server's first response (gate round trip
plus render to the page's own Suspense): 0.6–0.9 s on broadband, more on a phone; then skeletons, then the page.

**Why the obvious fixes do not apply.** A route `loading.tsx` would hide it but starts the response before
the 404 gate, so unknown nominations become 200 + noindex (migration §7.6). Prefetch is off by design
(`SiteLink`: `force-dynamic` pages, dozens of in-viewport links). Next 16's real answer, Cache Components with
partial prefetching ("instant navigation"), is the caching migration.

**What worked: `PendingNavigation`**, a client island in the shell's content column.

- A capture-phase click listener; only plain left clicks on same-tab, same-origin links to a path matching a
  registry (`SKELETONS`, the nomination pattern now exported from `lib/routes.ts`); ignores modified clicks,
  `target`/`download`, and anything a delegated handler owns (`data-share|action|dialog|nominate`).
- It lays the destination's skeleton as a **fixed overlay** over the content column and scrolls to the top
  at the tap; removed in the render that commits the new page (pathname change), on popstate, or after 20 s
  (restoring scroll). Result: something visible at ~40 ms instead of ~600 ms; commit and hero timing unchanged.

**Lessons.**

- **Back/Forward scroll restoration in the App Router is the browser's native one**, and the position is recorded
  into the old history entry when the router `pushState`s at the **commit**. Scrolling to the top at the tap
  therefore made Back land at the top (1576 → 0). Fix: write the old `scrollY` into the old entry's
  `history.state` (`__dlogosScrollY`, keeping `__NA`; Next's patched `replaceState` passes `__NA` states
  through) and restore it in a layout effect on popstate.
- My first version (hide/swap the old page) broke Back for the same reason. A **fixed overlay**, with the page
  left mounted underneath, is what kept scroll intact.
- I could not reproduce a "scroll jumps only after all sections load" behaviour (signed in/out, phone/desktop,
  Slow 4G, the Vercel preview): the old version already jumped to top at the commit.
- It is custom navigation logic: revisit it when Cache Components make navigations instant natively.

**Carousel auto-advance.** The only auto-advancing carousel was the **home page's featured-nominations deck**
(`FeaturedDeck`, 4 s, pausing on hover/focus); the nomination hero carousel never auto-advanced. Removed the
timer (dots only). Other things that move on the nomination page, none a carousel: the activity ticker,
vote-card supporters rotation, pledges activity crawl, footer strip, cycling word.

---

## 8. Methods that paid off (reusable)

- **Block a chunk to find who needs it**: `page.route("**/<chunk>.js", r => r.abort())` and read the
  `ChunkLoadError` module id, then look the id up in the other chunks (`t.v(...Promise.all([chunks]).then(()=>s(<id>)))`)
  to find the dynamic importer. That traced the 45 KB Supabase chunk to the share prewarm.
- **Stack-trace script injection**: patch `appendChild`/`insertBefore` in an init script to log who adds each
  `<script src>`.
- **Marginal gzip cost**: gzip the flight with and without a row; raw size misleads (a 29 KB raw faces pool is 4 KB gz).
- **Decode the RSC flight**: concatenate `self.__next_f.push([1,"..."])` strings, split on newlines, group rows
  by what they contain (footer, nav, sections). That is how the triple-serialized shell was seen.
- **Fingerprint chunks by library** with regexes (`supabase`, `marked`, Radix, `[PostHog.js]`) before deciding
  what to lazy-load.
- **A `layout-shift` observer with source rects** at two widths, then trace what grows above the shifted node.
- **Compare no-JS and JS layouts** (`javaScriptEnabled: false`) to find client-only height changes.
- **Time click → skeleton → URL → hero** with Playwright, and log `scrollY` per animation frame through a navigation.
- **Read git history for a third party's origin** (`git log -S`, `--follow`) before deciding whether to remove it.

---

## 9. Process learnings

- **Experiments should be one-lever commits**, so they can be cherry-picked. Entangled commits (the share
  prewarm and PostHog's init shared one commit) had to be rebuilt by hand for the tier-1 branch.
- **`develop` moves.** The same `loading.tsx` fix landed in #2367 while the experiment was open; the tier-1
  cherry-pick needed a conflict resolution in `HeroSection.tsx` because `develop` added `AvatarPhoto`; and a
  collaborator commit on the branch (`79924c7e9`: the nominate flow's Close as a `next/link`, Next's own
  `Cache-Control` for pages, no `force-dynamic` on the nomination page) was not tested with this work.
- **A safe subset can be a no-op for the metric you care about.** Tier 1 alone changed transfer and CLS but not
  the score. If a score is the goal, say which tier delivers it before cutting the PR.
- **Say what was and was not verified.** Not done: a testnet re-measurement; confirmation that Meta's replayed
  queue is processed after a late load; observation of actual `facebook.com/tr` hits on testnet in headless
  Chrome (none appeared, before or after).
- **The shared team tooling (claudestate)** was unavailable at times; its HTTP MCP endpoint can be called
  directly with the token and `Accept: application/json, text/event-stream`.
- **Ask before removing a third party.** The Meta Pixel was commented out only on an explicit instruction, with
  the conversion consequence stated, and the plan recorded in tech debt.

---

## 10. Backlog, in the order I would do it

1. Re-measure the experiment's tier-2 items on **testnet / a Vercel preview**, one at a time, with
   `page-audit.mjs` for the contract and `lighthouse.mjs` for the score.
2. Fonts: decide DM Sans → Author (visible); the Playfair removal alone is free.
3. PostHog off the first load (analytics owner to review early-event capture and flag timing).
4. Graph CSS chunking behind a preview check; keep the `TURBOPACK` guard.
5. Root `not-found` without the footer; tweet video tiles; hero slides after `load`.
6. Meta: agree with marketing, then Conversions API (`Lead` from the signature write, `Donate` from the boost
   payment) before removing the browser pixel.
7. The caching migration (Cache Components, per-viewer split), then revisit `PendingNavigation`.
8. Port `lighthouse.mjs` / `page-audit.mjs` and the §0a checks into `develop` and CI.

---

## Files and where the code is

| Thing | Where |
|---|---|
| Playbook and contract | [app-router-performance.md](app-router-performance.md) (§0a, §10) |
| Tech-debt entries (Meta Pixel; what limits mobile Lighthouse) | `docs/tech-debt.md` |
| Experiment code | branches `perf/nomination-page-optimization`, `perf/nomination-instant-nav`, `perf/nomination-tier1` |
| Scripts | `scripts/perf-profiler/lighthouse.mjs`, `page-audit.mjs` (on those branches) |
| PRs | #2361, #2362, #2384 (closed); #2367, #2368 (merged) |
