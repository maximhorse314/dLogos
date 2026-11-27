# /podcasts, /speakers, /explore, /nominations

_Browse indexes (/podcasts, /speakers, /explore, /nominations) — App Router_

## Architecture

**Status: Built; Architecture v2 (built at deploy, PR 10, 2026-10-10); `/nominations` added
2026-10-20.** App Router builds of the browse indexes; the Pages routes are parked under
`legacy/pages-router/pages/**`. One doc for four pages because they share every section, card,
island and loader shape; per-page differences are called out in the tables.

| App Router path | Pages route it mirrors | Files |
|---|---|---|
| `/podcasts` | `legacy/pages-router/pages/podcasts/index.tsx` → `legacy/pages-router/components/browse-delphi/PodcastsBrowse.tsx` | `app/(app)/podcasts/` |
| `/speakers` | `legacy/pages-router/pages/speakers/index.tsx` → `legacy/pages-router/components/browse-delphi/SpeakersBrowse.tsx` | `app/(app)/speakers/` |
| `/explore` | `legacy/pages-router/pages/explore.tsx` → `legacy/pages-router/components/explore-delphi/ExploreDelphi.tsx` | `app/(app)/explore/` |
| `/nominations` | none: new on the App Router (2026-10-20), built from the other three's parts | `app/(app)/nominations/` |

**In use (§2a):** confirmed by the product owner (2026-09-24): linked from the site nav, the
footer and the signed-in sidebar on every page. `/nominations` is linked from the signed-in
sidebar (above Podcasts), the signed-in mobile menu and the footer's "Nominations" link (which
pointed at `/explore` before the page existed); the signed-out top nav does not list it. PostHog `$pageview` numbers not pulled (the
PostHog connector wasn't authorized in the migrating session). Record them here at next touch.

### Design pillars

1. **Built at deploy, counts live.** No gate, no request read: `metadata` is static, every list
   is a deploy-tier read, `next build` renders the page whole. Each card's numbers are a live hole
   (Working notes).
2. **The grid's state is the URL, applied in the browser.** `?grid_sort=`, `?grid_domain=a,b`,
   `?grid_all=1` (`lib/browse/sections.ts`). The server renders the default; a `SwapRegion` over
   the page's grid action applies a URL-named state on hydration, and the toolbar's controls
   (`GridControls`) swap it. Only the first 12 cards of a state are in the document.
3. **Search is a Server Action** (`searchBrowse`, the search services in process), its results
   rendered by the same hook-free cards in an island loaded on focus (`SearchResults`). The
   server sections are handed back untouched when the box is emptied.
4. **Main controls with the page, the rest on intent:** the search box, sort buttons and the
   category pill hydrate with the page; the category menu, the search results, the suggest
   dialogs and share load on intent. `BrowsePageEffects` (page view, tracked links; a failed
   picture falls back through the document's `ImageFallbacks`) and `BrowseActionHost` (share, dialogs, shelf arrows) are the page-level islands.
5. **Writes go through Server Actions or the flow.** Vote / "Nominate a guest" / "Nominate them" /
   "Start a nomination" are links into `/nominate`. A card's Vote links the step the flow opens:
   the lists are built at deploy, so each card's Vote is its own hole (`FlowVoteLink`, pending until
   the request's one batched pledge-offer read answers, like the counts); a search result's comes with
   the `searchBrowse` answer (`voteOffers`). The suggest dialogs post to
   `suggestPodcast` / `suggestSpeaker` (captured server-side); share is `useShare` via
   `ActionHost`.

### Section registry

`lib/browse/sections.ts` (`BROWSE_SECTIONS`: the regions under the toolbar, per page), mapped to
components and skeletons by each page's `_lib/sectionRegistry.tsx`. These pages have no
`page_config`, so order and visibility are fixed. The limits registry is `lib/browse/pageLimits.ts`.

| id | Params | podcasts | speakers | explore | nominations | Shared impl |
|---|---|---|---|---|---|---|
| `hero` | – | ✓ | ✓ | ✓ (`CyclingWord` tail, no counters) | ✓ | `HeroStats`, `ArcPattern` |
| `grid` | `sort`, `domain`, `all` | show cards | speaker cards | nomination cards | nomination cards, each sort its own ranking | `GridCards` / `ExploreNominationCard` |
| shelves | – | top-5 domains (`FEATURED_DOMAINS`) | `domainShelves` (empty today: no profile categories) | top-3 domains | top-5 domains, trending order | `Shelf` |
| rails | – | Up-and-coming | Trending this week · Where they're wanted | Up-and-coming podcasts · Emerging voices · Rising this month · Top questions | New nominations · Top questions | `RailCards`, `ExploreNominationCard` |
| suggest | – | Suggest a podcast | Add a speaker | – | – | `dialog("suggest-*")` |
| `closer` | – | ✓ | ✓ (ghost → /podcasts) | ✓ | ✓ | `CloserBand` |
| footer | – | ✓ | ✓ | ✓ | ✓ | `SiteFooter` |

Categories and sort: podcasts, explore and nominations use the fixed `FEATURED_DOMAINS` (no
read). Speaker categories are derived from the loaded speakers, so the speakers' pill streams
with the pool behind a pill-shaped skeleton.

**`/nominations` sorts are three rankings, not one pool re-sorted.** Trending is the site's
trending ranking (`listHottestNominations` over `TRENDING_PERIOD_DAYS`, at most 20 per show: the
same order as the ⌘K "Trending" row), Most voted is all time, New is latest first vote. The grid
only narrows its sort's ranking (`domainShelfInOrder` keeps the order for the shelves too). Why
not `/explore`'s approach (the all-time top 24 re-sorted by 7-day votes): a nomination outside
the all-time top can never trend there. No "Rising this month" rail: with a 30-day trending
window it would repeat the grid; "New nominations" (the newest not in the grid's first page)
stands in. The search box has its own scope, `nominations` (nominations only, 24 results).

### Reads

Every read is a `services/discovery` function through `app/_shared/lib/discovery.ts`, in the
deploy tier (`"use cache"` + `cacheLife("deploy")`, `cache()` outside); the per-card counts are
live (`live.tsx`).

| Read (loader) | Pages | Service |
|---|---|---|
| `loadTotals` | podcasts, speakers, nominations | `getSiteTotals` (podcasts, profiles and speakers: the planner's estimates; signatures: exact, one scan; once per build) |
| podcasts `loadPool` / `loadEmerging` | podcasts | `rankPodcasts({ sort: "votes", windowDays: 30 })`, `listEmergingPodcasts` |
| speakers `loadSpeakers` / `loadTrending` | speakers | `rankSpeakers({ sort: "votes" })`, `rankSpeakers({ sort: "week" })` |
| `loadHottest` / `loadCloser` | speakers, podcasts | `rankNominations({ windowDays: 30 })`, `rankNominations({})` and their money, one statement (`rankingsWithMoney`) |
| explore `loadPools` | explore | 4× `rankNominations` (all time, 7 d, 30 d, newest) and the money of the three that become cards, one statement |
| explore `loadPodcasts` / `loadSpeakers` / `loadQuestions` | explore | `rankPodcasts({ sort: "window" })`, `rankSpeakers({ sort: "month" })`, `listTopQuestions` |
| nominations `loadPools` | nominations | `hottestNominationsQuery({ recentDays: TRENDING_PERIOD_DAYS })`, `rankNominations({})`, `rankNominations({ sort: "newest" })` (60 each) and their money, one statement |
| nominations `loadQuestions` | nominations | `listTopQuestions` |
| live holes | all | `countNominations`, `getNominationActivity`, `countPodcasts`, `countSpeakers`, `countTopicVotes` (a nomination card's counts and its ticker are two holes on two reads) |

Retired callers on these pages (the RPCs stay until their last caller goes):
`get_podcast_nomination_votes`, `get_podcast_engagement_metrics`, `get_user_list`,
`get_global_metrics`; the Supabase reads of `topics`/`topic_votes`, `profiles` (categories, ids
by slug) and the activity batch (the `lib/load-*` fallback that kept them went on 2026-10-16).
Counts are of every signature (public or not), as the nomination page's;
the old anon reads counted public ones only. Only public signatures name anyone in a ticker.

**Hidden nominations are in no list and no count (2026-10-15).** An admin hides a pair with
`podcast_nomination_metadata.page_config.hidden` (JSON `true`, the rule the nomination page 404s
visitors and fans on). Every read above, plus the site totals, top questions, footer pins and the
saved-page pick, leaves it out: its row, and its signatures in its show's and its nominee's counts,
so a show or a person whose only nominations are hidden is not listed. Drizzle: one predicate,
`notHidden` (`services/discovery/rows.ts`, an anti-join on the metadata's (podcast_id,
nominee_profile_id) index). Fallback: the RPCs cannot, so `app/_shared/lib/hiddenNominations.ts`
reads the hidden pairs (service role) and `discovery.ts` drops them from the RPCs' rows (asking for
enough extra rows to fill the limit) and takes their per-pair RPC counts off the shows and people.
Admins see a hidden pair on its page only (`HiddenPreview`), never on a browse page. The same
two tools keep it off every other public list (2026-10-15): `notHidden` on the landing's activity
band (`listSiteActivity`) and a nomination page's related lists (`getNominationPageDiscovery`); the
helper (filter after the read, widen the read where a limit must still fill) on the reads with no
Drizzle path yet: the band's pledge rows, Spin's cards and Swipe's rooms (`app/_shared/sections/play/load.ts`). The podcast,
speaker and fan pages and the onboarding grids too (docs/routes/podcast.md, profile.md). The ⌘K
empty state's "hot speakers" and "rising podcasts" rows read `rankedSpeakers` / `rankedPodcasts`
(two shell Server Actions, content tier). Since the sweep's P3 the activity feeds
(`listActivity`), trending, recommendations and both nomination searches leave a hidden pair out
in SQL; the public `/api/v2/kols` list and `/api/v2/podcasts`' list modes were retired. What is
left: tech-debt.md. Tests: `services/__tests__/pglite/hiddenNominations.pglite.ts`,
`app/_shared/lib/__tests__/discoveryHidden.test.ts`, `app/_shared/sections/play/__tests__/loadHidden.test.ts`.

### v2 caller spec + implied indexes

| Read | Subject | Fields rendered | Filter / sort / size | Includes | v2 family | Reused by |
|---|---|---|---|---|---|---|
| Top podcasts | site | id, slug, name, image_url, nominations_count, votes_count, votes_30d, categories | sort by votes (all-time / 30d / nominations), 60 | categories | `get_podcasts_page` (2c) | landing (trending shows) |
| Top speakers | site | id, slug, x_handle, name parts, image_url, x_follower_count, votes_count, votes_7d, categories | sort votes / votes_7d / followers, 60 | categories | `get_speakers_page` (2c) | landing (trending speakers) |
| Hottest nominations | `(window_days)` | podcast{id,slug,name,image_url}, nominee{slug,x_handle,display_name,image_url,**profile id**}, votes_count, votes_window | sort votes / first_vote_at, 12–24 | money totals, activity (≤4 rows), categories | `get_nominations_page` (2c) | landing grid, speaker page, fan dashboard suggestions |
| Top questions | site | topic id, title, votes, podcast{slug,name,image}, nominee{slug,name,image} | `type=question`, not AI, votes then recency, 10 | submitter-free | `get_topics_page` (2c, `nominee_profile_id` optional) | nomination Shape, podcast page |

Implied indexes (**not built; verify with `EXPLAIN (ANALYZE, BUFFERS)` first**):
`nomination_signatures (created_at DESC)` covering `(podcast_id, nominee_profile_id)` for the
windowed hottest counts; `topics (type, created_at DESC) WHERE source IS DISTINCT FROM 'ai'`.
The windowed "hottest" ranking is an aggregate per request, so ranking by it can't be an index
scan. It needs a maintained counter or rollup (page-rpc-redesign.md §4).

### Writes

| Action | Chokepoint | Event |
|---|---|---|
| page view | `BrowsePageEffects` | `podcasts.pageView` / `speakers.pageView` / `nominations.pageView` (explore has none) |
| share a card | `ActionHost` → `runShare` | `share_v1:*` |
| suggest a podcast / add a speaker | `suggestPodcast` / `suggestSpeaker`: `guard` → `callService(recordPodcastSuggestion / recordSpeakerSuggestion)` (`services/feedback`: a `feedbacks` row, `kind: podcast_suggestion / speaker_suggestion`) → effects: the Slack message + capture in `after()` | `podcast_v1:suggestion_sent` / `speakers_v1:suggestion_sent` (server, in `effects`) |
| search | `searchBrowse` → podcast, profile and nomination search services (scope `nominations`: the nomination search alone) | none (a read) |
| footer / tracked links | `BrowsePageEffects` delegated listener | `landing.ctaClicked` |
| vote / nominate | `/nominate` | the flow's own events |

### Copied components (§2c)

| Pages source | App Router copy | Converted |
|---|---|---|
| `legacy/pages-router/components/nomination/card/NominationCard.tsx` | `app/_shared/sections/nominationCard/NominationCard.tsx` | server; vote → flow link; share → `data-share`; ticker → CSS (`ActivityTicker`); stats → `CardStats` (no hover); no voted state |
| `components/explore-delphi/{Marks,cards,Shelf,CloserBand,ArcPattern,ExploreNominationCard}.tsx` | `app/_shared/sections/{nominationCard,browse}/*` | server; `next/image`; initials fallback via CSS + one listener; shelf arrows via `ActionHost`; closer rotation is the only island |
| `components/browse-delphi/{cards,BrowseToolbar,CategoryDropdown,useRemoteSearch,browseLogic}` | `GridCards`, `BrowseFilters` (`BrowseCategories`, `BrowseSort`) + `islands/CategoryDropdown` + `BrowseSearch`, `islands/useRemoteSearch`, `lib/browseLogic` | toolbar split: sort/Clear → server links, categories → popover island over server links, search → island |
| `prototypes/delphi-landing/components/{Footer,CyclingWord}.tsx` | `app/_shared/sections/siteFooter/*`, `islands/CyclingWord` | server footer + 3 leaves |
| `PodcastsBrowse` / `SpeakersBrowse` / `ExploreDelphi` | `app/(app)/*/_components/sections.tsx` + `page.tsx` | one Server Component per section |

Stylesheets are **imported unchanged** (`explore.module.css`, `nominationCard.module.css`,
`nominationCardStats.module.css`, `landing.module.css`, `nominationMoneyBadges.module.css`).
Shared modules changed, behaviour-neutral for Pages: `lib/load-{podcasts,speakers,explore}-delphi.ts`
and `lib/pledging/nominationTotals.ts` export helpers they already had.
`prototypes/delphi-landing/components/landingData.tsx` has its data shape + fallback split
into `landingDataFallback.ts` and re-exported, because `legacy/pages-router/lib/load-home.ts` → `load-delphi-landing.ts`
pulled a `createContext` module into Server Components.

### Ported from develop (2026-09-29, `d81bcabee..b45e457f8`)

One-row toolbar with the category dropdown (all three pages; search 560px, centred; sticky on
phones via `global.css`'s `overflow-x: clip`, already shared; on the page's solid `--paper`, not
glass, since 2026-10-15: the build kept only `-webkit-backdrop-filter`, which Chrome ignores, so
cards showed through the bar; `/polls` shares the rule; it sticks just below whichever fixed bar
shows: `top` adds the signed-out nav's `--nav-h`, which `siteNav.module.css` hands across
`AppShell`'s nav wrapper to the content column signed out only, and the signed-in top bar's
`--shell-top`); `/explore` hero reads "Explore
the episodes" and drops its counters (`loadTotals` removed from its wave); the explore
"Emerging voices" rail prints "N votes this month" (`SpeakerRailCard`, test ported to
`browse/__tests__/SpeakerRailCard.test.tsx`), fed by `loadTrendingSpeakers`' 30-day window
(shared `legacy/pages-router/lib/load-speakers.ts`); `/speakers` rails already carried `votesPeriod`. The loading
skeletons wear the one-row toolbar. The explore mini pair teaser is off upstream (commented
out), so it was not ported.

### Admin tools removed

None: these pages carry no admin UI on the Pages side either.

### Deviations from the Pages routes

- **Card vote state.** The Pages card read `useQuickVote` (per-viewer, client) to show
  "Voted". The server card renders one public list for every viewer, so it never shows "Voted".
  The flow handles an already-voted pair. A viewer overlay is the fix (caching doc §3c pattern).
- **Money hovers** (top backers / top boosters) are not on the cards or the closer badges. On
  Pages they are a lazy TanStack read per hover.
- **Search Clear.** The toolbar's Clear clears the categories. A typed query is cleared from
  the box or the results' "Clear filters". The Pages Clear reset both.
- **Category picks and sort taps are swaps** (the grid action, `replaceState`): the menu stays
  open across picks; Back does not walk them (it did when they were navigations).
- **Image failure → initials** is CSS + one listener, not a per-mark `onError` state. Same result.
  A show plate's face is the shared `ShowArtwork` (2026-10-15): its initials tile, not the delphi
  `--placeholder` square; the closing band passes `onDark` for the tile's dark palette.

### Measurements (2026-09-24, local `next start` against staging data, signed out, curl)

| | Pages | App Router |
|---|---|---|
| TTFB (local → staging DB) | 4.2 s / 5.5 s / 11.5 s (podcasts / speakers / explore) | 17–20 ms (head + shell) |
| Full document | 4.2 s / 6.4 s / 10.0 s | 3.1 s / 3.7 s / 7.6 s |
| JS, all script tags, gzip | 661 kB / 661 kB / 612 kB (41 files) | 324 kB (22 files), about the same as the App Router nomination route in the same build |
| CSS, gzip | 101 kB | 51 kB, of which `landing.module.css` (footer + `CyclingWord`) ~17 kB |
| Document gzip / br | 23.5 / 17.2 · 22.0 / 18.1 · 36.7 / 24.5 kB | 40.3 / 26.9 · 40.9 / 28.3 · 74.2 / 38.5 kB |
| Structural diff (h1/h2/article/footer positions vs root, 390/768/1440) | – | **0 differences**, all 9 combinations |
| Signed in (cookie identity) | – | 200, app shell, 12 grid cards, 0 page errors |

Not measured yet: clean-runner Lighthouse (app-router-performance.md §2a), first-load JS from
the analyzer, and search with real results (the search endpoints fail against the local env on
**both** routes: `Search failed`).

### Landing and /explore: late islands, images, motion (2026-10-14, local `next start`, staging data, signed out)

What changed: the landing's below-the-fold islands (use cases, the activity feed, the three Why
demos) are server markup with their code loaded when the region nears the viewport
(the shared `app/_shared/islands/Deferred.tsx`, `lazy.tsx`; each island is a pure view the
server renders plus a client driver); the featured cards' pills are radios styled with `:has()`
(no JS). The how-it-works art is three PNGs through `next/image` (they were 2.4-2.8 MB SVGs each
wrapping the same PNG); the hero teaser and Shuffle frames load optimizer URLs
(`optimizedImageSrc`, `SOCKET_IMAGE_W`), not raw external art or the 2.1 MB `michael_saylor.png`;
the rail tiles in view at load and the sockets are `fetchPriority="high"` (the deprecated
`priority` prop is gone from `Art`); `BlinkerArrow`'s sweep animates transforms, not
`mask-position` (Lighthouse "non-composited animations" on `/explore`: 52 → 0); `CyclingWord`
rests off screen and in hidden tabs.

| `/` | Before (PR 19 tip) | After |
|---|---|---|
| First-load JS (script tags, raw / gzip) | 1,169 / 363 kB, 27 chunks | 1,128 / 348 kB, 24 chunks |
| JS executed before interaction (coverage, 6 s idle, 390 / 1440) | 524 / 531 kB | 493 / 502 kB |
| Raw (unoptimized) images | 3 step SVGs (6.0 MB), `michael_saylor.png` (2.1 MB), teaser art (libsyn all-in 1.1 MB, mzstatic, substack, megaphone) | none (the 0-px logo SVG aside) |
| Bytes transferred, Lighthouse `total-byte-weight` | 7,344 kB | 1,608-1,618 kB; 1,336 kB landed (Meta pixel off) |
| Bytes transferred, scrolled to the bottom (1440) | 10,197 kB | 2,103 kB |
| Long tasks at rest (5 s trace, 4x CPU, 390) | – | 0 (max 30 ms) |
| `check:skeletons` 1440 / 390 | every skeleton matches; CLS 0.0017 / 0.0044 | every skeleton matches; CLS 0.0001 / 0 (`/explore`: matches; 0 / 0.0016) |

Lighthouse mobile, local, median of 3 (this machine was shared with other builds; TBT moved by
2x between identical rounds, so read TBT as noise and LCP/SI/bytes as the signal):

| | Score | FCP | LCP | TBT | SI | CLS |
|---|---|---|---|---|---|---|
| `/` before | 58 | 3.0 s | 13.8 s | 370 ms | 4.6 s | 0.0003 |
| `/` after the late islands | 63 | 3.0 s | 13.6 s | 258 ms | 4.1 s | 0 |
| `/` after everything | 58 | 3.0 s | 11.7 s | 400 ms | 3.6 s | 0.0003 |
| `/` landed (merged with the Meta pixel off) | 53 | 3.0 s | 8.7 s | 599 ms | 4.4 s | 0.0003 |
| `/` `--preset=perf` before / after | 39 / 35 | 4.1 / 4.0 s | 34.0 / 16.3 s | 1,397 / 2,512 ms | 4.7 / 4.9 s | 0.0017 / 0.0006 |
| `/explore` before | 56 | 2.6 s | 6.0 s | 729 ms | 2.6 s | 0.0017 |
| `/explore` after | 48-50 | 2.6 s | 6.0 s | 1,223-1,592 ms | 2.6-2.8 s | 0.0017 |
| `/explore` A/B, old arrows, same session | 51 | 2.6 s | 6.0 s | 1,139 ms | 2.6 s | 0.0017 |
| `/explore` landed (machine under load: TBT 2.2-15.6 s across the 3 runs) | 43 | 2.6 s | 6.0 s | 3,796 ms | 4.1 s | 0.0017 |
| `/explore` `--preset=perf` before / after | `NO_TTI_CPU_IDLE_PERIOD` both (tech debt) | | 3.7 s | – | | |

The LCP on `/` is a rail tile (`img.artLoaded`, a twimg avatar through `/_next/image`); it now
loads with `fetchpriority="high"`, and React's preload hint carries it too.

### Strengths & weaknesses, for the next refactor

**Strengths:** the whole page is static HTML from the CDN (the grid, rails and closer built at
deploy) with only the counts read per visit; the sorted/filtered states are still shareable URLs;
one card implementation for every App Router surface, hook-free, so the search island reuses it;
images are resized by `next/image` with no proxy hop.

**Weaknesses / next:**
- **Document is ~1.7–2× Pages.** Markup is paid twice. Largest costs per nomination card
  (~7.9 kB): class strings (2.6 kB), the 4-SVG BlinkerArrow (1.6 kB), the ticker's lines (1 kB),
  the share spec (0.6 kB). Levers: module-class sweep of the card, cap ticker lines at 2 on
  rails. (The BlinkerArrow is already a single `<use>` symbol set.)
- **The footer's CSS is an excerpt now** (`app/_shared/sections/siteFooter/siteFooter.module.css`,
  9 kB, generated from `landing.module.css` by class name and closed over `composes`). It was the
  whole 114 kB file (17 kB gzip, render-blocking) for the footer and `CyclingWord` alone. Computed
  styles of every footer and title element are identical before/after at 1440 and 390 on
  `/podcasts` and `/explore`. Regenerate it if those components gain classes.
- **Not done, on purpose:** the card's "Voted" state (a viewer overlay: batch vote status for the
  visible cards, marked after hydration) and the money hovers (a lazy island) — features rather
  than fixes, listed under Deviations. The card's class-string sweep and a 2-line ticker cap on
  rails would cut ~2–3 kB per card and change markup every App Router surface shares; do it with a
  visual diff.
- **A URL-named grid state renders after hydration** (a round trip to the grid action), and a
  JavaScript-off reader or crawler sees the default state for every grid URL.

```mermaid
sequenceDiagram
    participant Build as next build
    participant CDN
    participant B as Browser
    participant Holes as live holes (per visit)
    Build->>Build: page.tsx frame + each region from services/discovery (use cache, deploy)
    Build->>CDN: static HTML: hero, toolbar, grid (default), rails, closer; holes as skeletons
    B->>CDN: GET /explore
    CDN-->>B: built HTML at once
    Holes-->>B: each card's counts and ticker (connection(), batched per request)
    B->>B: SwapRegion applies ?grid_*= through the grid action; search → searchBrowse action
```

## Working notes

### /nominations (2026-10-20, local `next build` + `next start`, demo data, signed out)

| | Result |
|---|---|
| `next build` | `◐ /nominations` (30d / 1y), as `/explore`, `/podcasts`, `/speakers` |
| Built HTML (demo data: 5 nominations) | 174 kB, 20.8 kB gzip (`/explore` on the same data: 180 kB, 21.4 kB gzip) |
| `check:skeletons` 1440 / 390 | rails within 0 px (the fit); grid −430 / −82 px and the closer −21 / −18 px, identical on `/explore` with the same data: demo has 5 nominations, so no "Show all" row and no money badges. Re-run on a preview with staging data |
| CLS (4× CPU, Fast 3G) | 0 / 0.0022 |
| JavaScript off | h1 and the hero counters in the HTML; grid, rails and closer outlined (page.md §14) |

Category shelves were not seen in a browser: demo shows carry no categories. Their selection is
unit-tested (`app/(app)/nominations/_lib/__tests__/rails.test.ts`); check them on a preview.

### Card motion only on screen (2026-10-22, testnet QA F1)

`/nominations` draws ~110 nomination cards (the grid and the rails). Each card's `BlinkerArrow` sweep (two
transform animations on a 600 %-wide masked layer) and activity ticker ran whether on screen or not: 455
running animations, and the renderer layerized them every frame, so the main thread was ~97 % busy for good
(testnet, 1440, 5 s at load + 3 s: 84–90 long tasks, 4.8 s busy) and a tap waited 3–14 s for its commit.

The grid body and the rails are wrapped in `CardMotion`
(`app/_shared/sections/nominationCard/islands/CardMotion.tsx`): a `display: contents` scope whose effect
(after the scope's own boundary hydrated) puts its cards on one shared IntersectionObserver (200 px margin)
that sets `data-inview`. Inside a scope, the card stylesheets remove a card's animations while it lacks
`data-inview` (`animation-name: none`; reduced motion stays as it was); they restart as it comes into view.
Measured on testnet by injecting each variant into the live page (same 5 s window, 2 runs): pausing the
off-screen ones (`animation-play-state: paused`) did nothing (51–82 long tasks, 4.7–4.9 s busy: a paused
animation keeps its layer); removing them: 1–2 long tasks, 82–188 ms; `content-visibility: auto` on the
cards: 0 (rejected: placeholder heights would move the rails and the footer). Other card pages (`/`, `/explore`,
`/speakers`) keep running every card's animations (0 long tasks on testnet at 1440); they can opt in with
`CardMotion` (tech debt below).

### Viewer in the browser (PR 12)

- The App Shell's viewer slots are client components over `loadViewerAction` (asked only when the
  hint says signed in: a signed-out visit makes no viewer call), so a prefetch of
  `/`, `/explore`, `/podcasts`, `/speakers` is the route tree and the page segment from the
  prerender, with no `next-router-prefetch: 3` render (numbers: caching playbook §7). The pages
  stay `◐` for their live count holes.

**Architecture v2 (PR 10, 2026-10-10).** The detail pages' recipe (frame first) applied to the
three indexes, with one difference: these pages have no params, so their shell is the page and
everything not tied to a live count or the query string is built at deploy
(`cacheLife("deploy")`, caching.md §4). The landing has its own block in [home.md](home.md).

- **Frame first, no `loading.tsx`.** `page.tsx` is synchronous: hero, toolbar and the regions'
  boxes are static; each region under the toolbar (`BROWSE_SECTIONS`, `_lib/sectionRegistry.tsx`)
  is its own `<Suspense>` with a skeleton of its final size. No `cookies()`, `headers()`,
  `searchParams` or `instant = false`: the page model (`buildBrowsePageModel(path)`) is a
  constant; the pledging gate comes from `DEPLOYMENT_HOSTNAME`; the page view's
  `user_signed_in` comes from `html[data-auth]`. `app/**/loading.tsx` now fails the suite.
- **Reads: `services/discovery` (Drizzle)** through `app/_shared/lib/discovery.ts`
  (`rankedNominations`, `rankedPodcasts`, `emergingPodcasts`, `rankedSpeakers`, `siteTotals`,
  `topQuestions`), mapped to cards by `app/_shared/lib/browseCards.ts`. Money
  stays the frozen pledge read (`loadNominationMoneyTotals`), built with the list. A read that
  fails at build turns its section into a per-request hole instead of baking it empty
  (`app/_shared/lib/deployRead.ts`).
- **Live holes, one per card.** Every card's numbers (a nomination's lead figure, meta line and
  ticker; a show's nominations and votes; a person's votes; a question's upvotes; the closer's
  "N want this") are a hole that calls `connection()` and asks a request-scoped batch for its key
  (`app/_shared/lib/liveBatch.ts`, `sections/browse/live.tsx`), so a page of ~60 holes is three
  or four statements. Without the pooler a hole shows the built count (the tickers still read).
  A rail's "this month" is now the 30-day count (it was the 7-day one on /speakers).
- **Query-string state.** The grid renders its default from the pool; `?grid_sort=`,
  `?grid_domain=`, `?grid_all=1` are applied on hydration by `SwapRegion` through the page's grid
  action (`_lib/sectionActions.tsx`), height locked. The toolbar's sort and category controls sit
  outside the region and swap it over its bus (`GridControls`, `SwapRegion`'s `bus` prop); a
  selected category sets `data-narrowed`, which hides the rails in CSS. Every old URL renders the
  same state, after hydration instead of on the server.
- **First load.** Loaded with the page: the search box, the sort buttons and the category pill
  (the main controls), `BrowsePageEffects`, `BrowseActionHost`. On intent: the category menu
  (`CategoryMenu`, on hover/focus/press), the search results (`SearchResults`, on focus), the two
  suggest dialogs, share. Search is the `searchBrowse` Server Action over the search services
  (debounced 300 ms, a stale answer dropped), not three `/api/v2` GETs; the suggest dialogs post
  to `suggestPodcast` / `suggestSpeaker` (`services/feedback`; since 2026-10-16 each suggestion is also a `feedbacks` row, the Slack message its side effect).
- **SEO.** The crawler block (JSON-LD + sr-only list) is its own no-space boundary per page; its
  links are `SiteLink`s.

| Page | Region | Tier | In the built HTML |
|---|---|---|---|
| all | hero, toolbar | static | yes |
| `/podcasts`, `/speakers` | hero totals | deploy | yes |
| all | grid (default state) | deploy | yes |
| all | each card's counts, tickers | live hole | skeleton |
| all | rails | deploy | yes |
| `/podcasts`, `/speakers` | suggest band | static | yes |
| all | closer pairs | deploy | yes; "N want this" live |
| `/speakers` | category menu options | deploy | yes |
| all | grid in a URL-named state, search results | per visit (action) | no |

**Measurements (PR 10, 2026-10-10; local `next start`, staging data through the pre-Drizzle
fallback, signed out).**

| | Before (PR 9 tip) | After |
|---|---|---|
| `next build` | `◐`, the shell only (the `loading.tsx` skeleton: hero title, toolbar, card bones) | `◐`, the whole page built at deploy; holes for counts |
| Built HTML (`.next/server/app/<page>.html`) | explore 100 kB, podcasts 101 kB, speakers 101 kB | 585 kB, 312 kB, 413 kB (every region's content) |
| First-load JS (route-bundle-stats, raw / gzip) | 1,057 / 333 kB, 26 chunks (each page) | 1,016 / 319 kB, 24 chunks |
| First byte (curl, browser / Googlebot / GPTBot) | 17–20 ms browser (2026-09-24) | 4–5 ms / 4–5 ms / 75–120 ms (HTML-limited bots wait for the holes) |
| Whole document | 3.1 / 3.7 / 7.6 s (explore, podcasts, speakers; reads per request) | 0.6–1.5 s (only the live holes are read) |
| Document, gzip | 74 / 40 / 41 kB | 238 / 194 / 203 kB: two copies of the RSC payload, app-wide (tech-debt.md) |
| Bots | title in `<head>`; content streamed | Googlebot and GPTBot get the title, h1, every grid card (explore: 55 nomination cards), every rail, the JSON-LD and the sr-only lists |
| `check:skeletons` 1440 / 390 | the PR 6 card, shelf and closer bones (first PR 10 build: /explore grid −213 px, rails −331 px, closer +35 px) | every region within 4 px (grid, rails, closer, hero totals; footer strip) |
| CLS (4× CPU, Fast 3G) | not measured | explore 0.002 / 0.0018, podcasts 0 / 0, speakers 0 / 0 (the hero's cycling word only) |
| Tap /explore → a nomination (server held 3 s) | — | progress bar and the empty page at 221–238 ms, 3 runs (the empty page is gone since 2026-10-15: the old page stays until commit, caching.md §7) |
| URL state | server-rendered | `?grid_sort=most`, `?grid_sort=nominated`, `?grid_sort=audience` render their state after hydration; sort and category taps swap the grid and patch the URL |

The rails' skeletons are fitted to the build (the rails fit, below): how many shelves and each
shelf's height come from the same reads the rails render from. The rest is sized to the reference
data (the closer's money badges; on `/explore` the questions rail is taken at a three-line
question): a page whose data changes shape there collapses or grows by a few px below the fold on
a first paint without JavaScript. The live holes' skeletons are the lines they replace.

### The sort pill in dark (2026-10-15)

The selected sort pill (`.sortSegOn`, all four browse pages and `/polls`) is the page's paper on
the segment's surface: in dark the two are 1.05:1 apart, so only the label's tint marked the sort
in force. In dark it is now inverted (ink pill, paper label): about 16:1 for the label on the
pill and for the pill on the segment. Light is unchanged. A shot of a dark page with a grey,
unreadable pill was the 0.14 s colour transition caught mid-way by a harness that forced the
`dark` class just before the capture; a real signed-in dark session never shows it.

### The rails fit (2026-10-15)

`/speakers` drew a fixed nine shelves while the data rendered eleven: its rails skeleton was
689 px short at 1440 and 390, and the closer and footer moved down by as much on reveal. Now
every index sizes its rails skeleton with the shared skeleton fit
(`app/_shared/lib/skeletonFit.ts`, page playbook §5), applied to a static page:

- **Slots.** `RailsSkeleton` (`app/_shared/sections/browse/railsFit.tsx`) draws one shelf for
  every shelf the page can render: `/speakers` 2 + one per category domain (13), `/podcasts`
  `shelfDomains` + 1, `/explore` `shelfDomains` + 4. The reference page's shelves show, the rest
  are hidden; each slot reads `--sk-d-r<i>` (shown) and `--sk-h-r<i>` (card height, px).
- **Fit.** Each page's `RailsFitRegion`, a no-space boundary beside the crawler block, reads the
  page's shelf list (`loadShelves` / `loadRails`, the function the rails render from, so the two
  cannot disagree) and writes, as one `<style>` on `[data-browse-root]`, only what differs from
  the reference. The page is built at deploy, so the rule is inline in the saved HTML (under
  500 B, pinned by `railsFit.test.ts` for the busiest build) and the skeleton fits from the
  first paint. A read that fails at build makes both the rails and the fit per-request holes.
  The references stay the 2026-10-10 measurements (the fallback if the fit cannot read): on
  2026-10-15's data the fit shows `/speakers`' two extra shelves and resizes three, and swaps two
  `/podcasts` shelf heights.
- **Heights.** A rail stretches to its tallest card. A nomination card has one height; a
  person's or a show's is its mark, its name (one or two lines, counted with Author's measured
  advance widths, `app/_shared/lib/textLines.ts`, `font: "author"`) and its fact lines (the same
  rule as the facts' own skeleton, `speakerRailFactLines` / `podcastRailFactLines`):
  `railCardHeight` in `Shelf.tsx`. Checked against all 242 rail cards on staging: no name
  miscounted.
- **Left as reference.** The questions rail (text clamped at three lines; the estimate is not
  reliable for 15.5 px text, it miscounted 2 of 10) and the closer.

### Data path check (2026-10-21, page.md §19)

`/nominations` audited fresh (it came with develop's #2558); `/explore`, `/podcasts` and `/speakers`
re-verified on develop c5fd003dc. All four comply; no code changed.

| `/nominations` region | Awaits | Tier | Reveals |
|---|---|---|---|
| Frame: hero title, toolbar (search, domain pills, sort), the regions' boxes | nothing | static | the shell |
| Hero counters (`HeroStatsSection`) | `loadTotals` (`siteTotals`) | deploy | its own read |
| Grid (`NominationsGridBody`) | `loadPools` | deploy | its own read |
| Rails, and their skeleton fit (`RailsFitRegion`) | `loadPools` + `loadQuestions` | deploy | together (one `Promise.all`) |
| Closer | `loadPools` | deploy | its own read |
| JSON-LD + sr-only list (`CrawlerBlock`) | `loadPools` | deploy | no space |
| Each card's counts and ticker, each question's upvotes | `liveBatch` per kind (`countNominations` + `listNominationActivity`; `countTopicVotes`) | live hole | per request, one batch per kind (since 2026-10-22: counts and ticker apart, below) |

Checked against §19: no page params and no `generateMetadata` (static `metadata`), so no gate and no
id-keyed second wave per request; each region awaits only its own deploy-tier read; the counts are live
holes that await only their own tier (`liveBatch`, one read per kind, the keys carried by each hole); no
viewer data on the server (the shell's viewer is the browser's). Deploy-tier pools run rankings → `moneyFor`
(2 waves), at build only, or per request after a failed build read (`createDeployRead`); folding them is a
proposal, not a rule (coordinator's proposals list). `/explore` (rankings → money), `/podcasts` (pool,
emerging; closer rankings → money) and `/speakers` (speakers, trending; hottest/closer rankings → money)
have the same shape and the same verdict.

### Rankings with their money, and the counts apart from the tickers (2026-10-22)

**Rankings and money, one statement.** Every pools read above was its rankings (1 wave), then `moneyFor` over
their show ids (1 wave, 2 statements). `getDiscoveryBundle` takes `money` (names of its nomination rankings): those
rankings become CTEs read once each (by their own column and by the money's show list), and the grids' money
builders (`nominationPledgeTotalsQuery`, `paidBoostRowsQuery`) read over their show ids in the same statement
(`NominationTotalsScope.podcastsIn`, additive). `rankingsWithMoney` (`app/_shared/lib/browseCards.ts`) is the one
helper; `moneyFromRows` (`services/pledges/totals.ts`) builds the lookups as `loadNominationMoneyTotals` does. Each
loader: 1 wave, 1 statement (`browseMoney.pglite.ts`, against the wire with latency), at build and on a re-read after
a failed build read. Parity, both drivers: every ranking equals the frozen ranking (`_oracle/shellReads.ts`), the
money rows the frozen money reads over the old show ids (`_oracle/gridTotals.ts`), every card the old card.
Failure: a failed money part now fails the statement, held seconds (at build, a per-request hole), where a failed
money read used to bake badge-less cards in for the deploy. The landing keeps `moneyFor`: its money may fail alone
and degrade the landing (`landingHold.test.ts`), which a fold would turn into the fallback landing.

**The late region on `/nominations`** (measured: last region 2.4–3.7 s, shell and hero under 1.1 s). From the code:
every nomination card's hole awaited its counts and the ticker read (the activity feed over every card's shows and
people, `max(120, keys × 24)` rows: the page's slowest live read), and the closer's "N want this", which renders only a
count, awaited the ticker read too and widened it with its own pairs. Now a card's numbers are two holes, each with
its part of the old skeleton (`NominationCardStats` / `NominationCardTicker` and their skeletons;
`NominationCardLive` is composed of them, unchanged for its other callers), on two batches: the counts (one grouped
statement) and the tickers. The closer reads the counts only. Wave placement (the revised rule, pending wording):
both reads start in the holes' one wave, as before, with no statement added (counts, tickers, question upvotes: 3).
The counts are what the grid's first row paints; the tickers, the slow part, no longer gate them. The ticker lines
still land when their read does: that read is now narrower (no closer pairs), not cheaper per row; per-card tickers
are the [home] proposal. Shared by `/explore`, `/speakers`, `/podcasts`. Tested: `liveCounts.test.tsx` (a count
answers with the ticker read never answering). Not measured on a deployment (no re-measure this round).

## Tech debt

### [S3][ux] `/explore`'s and `/nominations`' grid skeleton is the live site's grid, taller than the demo's (2026-10-21)

What: `check:skeletons` on the preview (staging data) passes at 1440 and 390; in demo mode the grid is
428 / 81 px shorter than its skeleton (fewer cards) and the closer band 21 / 18 px, moving the rails and the
footer strip; the same at `0e8712418`. CLS 0.003 / 0.011. `/nominations` (the same `Grid` and `CloserBand`) measures
the same on the demo build (2026-10-21: grid −428 / −81 px, closer −21 / −18 px at 1440 / 390, CLS 0 signed out). Both
pages are built at deploy and served whole, so a visitor sees the skeleton only when a build read failed. Fix: size the grid skeleton from the built grid's
card count (a fit hole, page playbook §5) if the demo's numbers are to be held to the 4 px rule.
Files: `app/_shared/sections/browse/Grid.tsx`, `app/_shared/sections/browse/CloserBand.tsx`.

### [S3][gap] `/explore` and `/nominations` rank "Trending" differently (2026-10-20)

What: `/explore`'s "Trending now" re-sorts its all-time top 24 by 7-day votes; `/nominations` (and
the ⌘K "Trending" row) use the site's trending ranking, `listHottestNominations` over
`TRENDING_PERIOD_DAYS` (30 days, at most 20 per show). The same label lists different
nominations on the two pages. Fix: move `/explore`'s grid onto `listHottestNominations`, or decide
the two answer different questions and rename one. Files: `app/(app)/explore/_lib/loaders.ts`,
`app/(app)/nominations/_lib/loaders.ts`.

### [S2][perf] `/explore` keeps the main thread busy for seconds after load (2026-10-16)

What: measured on the branch preview (Playwright, 412 px, CPU throttled 4x, 25 s after
navigation, 3 runs each, the root shell prefetches on and blocked): 110–161 long tasks, 12.5–14.7 s
of blocking time in all, 9.1–12.1 s of it after `load`, the longest task 0.5–1.2 s; the same with
the prefetches on (9.3–11.3 s after load) or blocked (9.1–12.1 s). `/podcasts` and `/` have 6–17
long tasks and 0.5–1.3 s after load. It is the page's own work after load (likely the grid's and
rails' client islands, the live count holes, the cycling word), not the prefetches; Lighthouse
mobile scores it 55–56 (TBT 1.2–1.5 s). Fix: profile the page's tasks after load and cut or defer
the heaviest island. Files: `app/(app)/explore/`, `app/_shared/sections/browse/`.

### [S3][gap] Parity and conformance gaps open after PR 18 (2026-10-13)

What: the App Router parity audit's open items for this route, each with its file and fix: the
[gap register](../features/app-router-parity.md#browse-indexes-blog-polls-content-and-marketing-pages). Items marked **fixed** there are done (PR 18, PR 19); the rest are
open. Fix: work through them; delete this entry when none is left.

### [S3][dx] The old `lib/load-*` loaders outlive the fallback they served (2026-10-16)

What: the discovery reads are Drizzle only since 2026-10-16, but `lib/load-{delphi-landing,podcast-detail}` still carry RPC reads (the home, explore,
podcasts and speakers loaders moved with the retired pages to `legacy/pages-router/lib/`), next to
pure helpers the landing reuses; `app/_shared/lib/hiddenNominations.ts` stays while RPC-backed reads
(search, trending, Spin, Swipe, the activity feeds) remain. Fix: move the helpers to their callers,
move those reads to Drizzle, then delete the loaders and the helper. Files: `lib/load-*.ts`.

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

### [S2][seo] App Router browse indexes (`/podcasts`, `/speakers`, `/explore`) (2026-09-24)

Taken on knowingly; detail in `docs/routes/browse-indexes.md`.

- **Cards show no "Voted" state.** The Pages card read `useQuickVote` per viewer. The server
  card is one public list. Fix: a viewer overlay (`(podcast_id, nominee_profile_id)[] → voted`)
  over the cached grid.
- **No top-backers / top-boosters hover** on the server card's money figures or the closer's
  badges (a lazy TanStack read per hover on Pages). Bring it back as a lazy island if it's missed.
- **Document is ~1.7–2× the Pages route** (explore 74 vs 37 kB gzip): class strings and the
  ticker's lines per card, paid twice (the `BlinkerArrow` is already one `<use>` symbol). Sweep
  the card into module classes, cap rail tickers at 2 lines. (The footer's 114 kB
  `landing.module.css` is now a 9 kB excerpt: `siteFooter.module.css`.)
- **Next 16 streams a dynamic App Router page to every UA, bots included** (`S:` hidden
  segments; the migration playbook's §8 said it buffered). Content is present but hidden until JS
  runs. `htmlLimitedBots` cannot buffer content on a dynamic route (only a prerendered/SSG one
  waits for `allReady` for bots); it decides who gets BLOCKING metadata. `next.config.js` now
  adds the AI crawlers (GPTBot, ClaudeBot, PerplexityBot, CCBot, …) to Next's default list, so
  their `<title>`/meta are in `<head>` (verified); Googlebot renders JS and keeps streaming
  metadata. Full-content buffering for non-JS crawlers needs a prerendered shell (Cache
  Components) — revisit at the cutover.
- **Search can't be verified locally.** The search services (Elasticsearch) fail against the local
  env (`searchBrowse` returns "Search isn't available right now"). Verify on a preview.
- **Base-branch build break fixed in passing:** `legacy/pages-router/api/v2/spin/generate.ts` imported
  `requireAdmin` from `lib/api/adminGate`, moved to `lib/api/adminGate`
  in 0fb8921a1. The develop merge left the import behind and `next build` failed.

### [S2][bug] The landing's grid cards pull `explore.module.css` into the signed-out homepage (2026-08-18)

The shared card renders `PersonMark`/`ShowMark` from `components/explore-delphi/Marks.tsx`,
which own the app's gold-ring/violet-plate convention and the pre-hydration image-failure
handling (an `<img>` that 404s before hydration never re-fires React's `onError`). Importing
them pulls that whole ~23KB stylesheet into every page that renders a card, including `/`.

**Fix:** move the marks and the handful of rules they need into their own module under
`components/nomination/`, and have explore-delphi import them from there.

---

### [S2][bug] next-pwa registers a service worker that 404s on every production build (2026-08-10)

`next.config.js` wraps the app in next-pwa, which registers `/sw.js`, but the worker is
emitted to `public/builds/sw.js`. Every production page load therefore throws
`Failed to register a ServiceWorker ... A bad HTTP response code (404) was received`.

Measured on testnet (develop) and on a branch preview: one error per page load, on
`/explore`, `/podcasts` and `/speakers` alike. Two consequences — the PWA does nothing it
claims to (no offline shell, no precache), and the noise sits in every production error
console, which is where a real page error would otherwise stand out. It is invisible in
development, because next-pwa disables itself there ("PWA support is disabled" in the dev
log), so only a production build or a deployed URL shows it.

Fix is either `sw: "builds/sw.js"` in the next-pwa config so registration and output
agree, or dropping next-pwa if the PWA is not wanted. Deferred because it changes what
gets installed in every returning visitor's browser, so it deserves its own change and
its own verification. Related: g75 (a stale service worker pinning the previous build) is
the other half of this story.

### [S2][perf] `/explore` (and `/`) never go idle in Lighthouse while their decorative loops run (2026-10-14)

Update 2026-10-22: `/nominations` runs its cards' loops only on screen (`CardMotion`, working notes "Card motion
only on screen"); wrapping `/explore`'s and the landing's card regions the same way is the cheapest next step
(not measured there).

What: with `--preset=perf` (DevTools throttling, 4x CPU) `/explore` ends in
`NO_TTI_CPU_IDLE_PERIOD`. The cause is every always-on animation in view (53 card arrows, 40
activity tickers, the cycling headline): each keeps the renderer producing frames, and a frame
on `/explore` costs 50-130 ms of layerization at 4x CPU, so there is never a 5 s quiet window.
With motion reduced the page is quiet ~6 s after load. Making the arrows composited did not move
the lab numbers (A/B, TBT within noise); the headline already rests off screen. Fix (a design
decision): bound the loops (a few sweeps, then rest; tickers rotate on hover or a few times), or
animate only while hovered. Files: `app/_shared/primitives/BlinkerArrow*`,
`app/_shared/sections/nominationCard/activityTicker.module.css`, `app/_shared/islands/CyclingWord.tsx`.

### [S3][seo] A grid or picker state named in the URL renders after hydration (2026-10-10)

What: `?grid_sort=`, `?grid_domain=`, `?grid_all=1` are applied by `SwapRegion` (the landing's
picker params by `PickerStage`, docs/routes/nominate.md) through a Server Action after hydration; crawlers and JavaScript-off readers get
the default state, and the state's body costs a round trip. Back no longer walks sort, category
or pick changes (`replaceState`). Accepted for a page built at deploy (page.md §6).

### [S3][cleanup] `legacy/to-port/prototypes/explore-nominations.tsx` still renders the pre-delphi card (2026-08-18)

`components/nomination/NominationCard.tsx` — the old Tailwind card with `status` badges and
a hardcoded `#0e0b16` — is alive solely because that prototype page imports it. It is the
reason the shared card had to be introduced one directory down, at
`legacy/pages-router/components/nomination/card/NominationCard.tsx`, rather than at the path the design brief
named.

**Fix:** delete the prototype page (or point it at the shared card) and delete the legacy
component, then move the shared card up a level.
