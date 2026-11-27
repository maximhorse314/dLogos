# / (landing) and /home (fan dashboard)

_Home (`/`): landing + fan dashboard — App Router_

## Architecture

**Status: Built, in QA** (2026-09-24, branch `perf/static-pages-app-router`). The App Router
rebuild of `legacy/pages-router/pages/index.tsx` at the App Router, beside the untouched Pages route. One doc for two
pages because they share one URL: signed out → the landing, signed in → the fan dashboard.

| Branch | Pages source | Files |
|---|---|---|
| Landing (signed out) | `legacy/pages-router/pages/index.tsx` → `legacy/pages-router/prototypes/delphi-landing/components/LandingPage.tsx` (SSG, ISR 300 s) | `app/(app)/(home)/page.tsx` (hero), `_components/landing/`, `_lib/loaders.ts` |
| Fan dashboard (signed in) | `legacy/pages-router/pages/index.tsx` → `legacy/pages-router/prototypes/fan-home/components/FanHomeView.tsx` (client-fetched, `noindex`) | `app/(app)/home/_components/dashboard/` |

**In use (§2a):** `/` is the site's front door; both branches are live. The dashboard keeps
the shared URL. It doesn't need its own path: the branch is chosen on the server, the two trees
never share a render, and its `noindex` metadata follows the branch.

### Design pillars

1. **Two URLs, no fork in a render.** `/` is the landing for everyone; its first node
   (`HOME_REDIRECT_SCRIPT`, `utils/authHint.ts`) sends a visitor the hint says is signed in to
   `/home` (the dashboard) before the landing renders. Neither page ships the other's code.
2. **The landing is built at deploy, whole.** Its lists come from the deploy tier, its counts,
   tickers and feed from the content tier (5 minutes); nothing is read per request, so `/` is `○`
   and is rebuilt in the background every 5 minutes. The picker's URL state is applied in the
   browser (Working notes, "First paint").
3. **The hero is the nominate flow's own picker** (`app/(standalone)/nominate`'s `VoteStep` +
   `PickerStage`, `path="/"`, `hero` mode): the Pages `PairStage` layout — a Lock under each
   name, then the voter line, Vote now and Shuffle under the pair — plus the socket teaser. The rails' controls
   (search, sort tabs, categories) show on hover of the rail and stay open while searching, as the
   hero first shipped (17fa5e9a3; `pickerRail.module.css`; the Pages hero later made them always
   visible); the category menu is the Popper-positioned one (no clipping on a phone). Picks and
   shuffles stay in the landing's URL; Vote now (the pair's, or a teaser's) enters
   `/nominate` with `back=/`. Whatever the built picker imports is in the landing's first load, so its
   Favorites tab answers from its own action (`favoritesActions.tsx`), not the steps' viewer parts
   (they import the step islands and, through Pledge's form, the browser auth client: +96 KB gzip
   on the landing until 2026-10-22; now 0.8 KB under develop).
4. **The dashboard's reads are one wave on the server render.** `useFanHomeData` was a client
   waterfall (favorites → boards/votes/boosts → activity batch) behind "Loading your nominations.".
   Since 2026-10-21 the page's two viewer holes (the board, the suggestions band) read the session on
   the server and start every read at once: one statement per region and tier, keyed by the verified
   viewer, plus two cached site-wide reads ("The data path", below).
5. **One island per shared client state.** The dashboard's `DashboardBoard` owns dismissed next
   actions and the fan's pledges. Updates,
   episodes, suggestions and the empty state are Server Components passed in as slots.
6. **Freshness matches the Pages route.** The landing's two site-wide reads sit in the data cache
   for the Pages route's own lifetimes: `loadHomeData` for 300 s (its ISR `revalidate`) and the
   teaser for 600 s (its route's `s-maxage`). The mechanism is the `unstable_cache` stopgap the
   nomination route already uses. Run per request, `loadHomeData` took ~25 s locally.

### Sections

**Landing**, in the Pages composition root's order: hero · How it works · Use cases
(`UseCases` island, late) · Featured nominations (`FeaturedDeck` island / `FeaturedTabs`, CSS) · Signal band
(`SignalFeed`) · Why dLogos (`WhyDemos`: demand funnel, actions, orbit) · Trending · Blog · FAQ
(the shared `app/_shared/sections/faq/`, also `/faq`) · Steps CTA, then the shell's site footer. The static sections render
with the shell. Each data section awaits `loadLanding()` in its own `<Suspense>`. A crawler block
carries the WebSite/podcast/speaker JSON-LD and the `sr-only` ranked lists. Reveal-on-scroll is
one `IntersectionObserver` (`LandingEffects`) that adds the class named in `data-reveal`.

**Dashboard:** masthead (greeting, tagline, six-cell stat rail → `StatModal`, lazy) · Next
actions (dismiss/restore) + Updates · Your nominations (cards/table, 12 per page, step tracker
with tooltips) · Episodes on your watchlist · Suggested for you (delegated carousel). With
nothing backed yet, the dashboard shows the onboarding state (`EmptyState` + suggestions), never
the seeded sample.

### Reads

| Read | Branch | Source | Freshness |
|---|---|---|---|
| `loadLanding` | landing | `services/discovery` (`landingData.ts`) | deploy |
| `loadPosts` | landing | `listLatestPosts` | daily |
| `loadLandingNumbers` (card/row counts, tickers, the cards' pledge offers) | landing | `countNominations`, `listNominationActivity`, `countPodcasts`, `countSpeakers` for every featured, hot and trending key of `loadLanding`, one read each; the cards' pledge offers (`readPledgeOffersNow`, one statement; a failure leaves the counts, held seconds) | content |
| `loadSignalActivity` | landing | `listSiteActivity` + the public pledge activity (`services/pledges` `listPublicPledgeActivity`) | content |
| hero rails / pair / teaser | landing | `app/(standalone)/nominate/_lib/data.ts` (teaser: `services/discovery` `listTeaserNominations`, 600 s) | the flow's own |
| the teaser's pledge offers (`TeaserOffers`, beside the hero) | landing | the teaser's pairs through `readPledgeOffersNow` | content |
| board bundle | dashboard (board, next actions, episodes) | `services/dashboard` `getHomeBoard` (one statement, the identity cookie's profile id and address; the fan's pledges for a verified backer) | per request (viewer) |
| suggestions bundle | dashboard (suggestions band) | `services/dashboard` `getHomeSuggestions` (one statement: the recommendation rule in SQL, tickers and pledge offers for its ≤ 8 cards) | per request (viewer) |
| updates | dashboard (updates panel, its own boundary) | `services/discovery` `listSiteActivity` (limit 100, one statement) | content, instance-wide |
| trending deck | dashboard (suggestions top-up, started only when the suggestions bundle falls short) | `services/dashboard` `getTrendingWithActivity` (with each card's pledge offer; `app/_shared/lib/trending.ts` `trendingDeck`) | content, instance-wide |
| pledges | dashboard: the board bundle for a verified backer, else the **client** | `getHomeBoard`'s `pledges` part (`backerPledgeContractsQuery` by `verifiedBackerRef`); else `loadMyPledges(token)` (Server Action, the fan's access token) | per request / per visit |

**Where pledges are read (2026-10-22).** Money reads need a verified Supabase user, not the identity
cookie alone (the email-only sign-in mints one). Since 2026-10-22 the cookie carries that proof when a deep
sign-in minted it: `sb`, the Supabase user the flow verified in that request, set only when it is the
profile's linked user (`identityToken(profile, verifiedUserId)`, auth playbook "The identity cookie"). Where
the pledging UI is on (`isPledgingUiHost`), `homeViewerHoles` passes it as `backer` and the board statement
reads the fan's pledges by `verifiedBackerRef` (the cookie's profile while still linked to that user: the
mapping `resolvePledgeBacker` makes from a token), so the Pledges cell and the pledged step are right in the
first paint. A cookie without the claim (minted before it, or by the email-only sign-in) keeps the island's
read with the fan's token (`loadMyPledges`), as before. Everywhere else nothing on the page shows a pledge.

Every server read logs `[landing:q]` / `[dashboard:q] {label, ms, bytes}` and degrades to
its empty shape.

### Writes and events

No writes on either page. Vote, nominate and "Start a nomination" are links into `/nominate`
(`nominateFlowHref`, `back=/`), and the flow owns the write. A Vote (the cards', the suggestions',
the hero teaser's) links the step the flow opens: Pledge when the pair offers one, else Shape (the
offers above; [nominate](nominate.md), "Callers link the step").

| Action | Chokepoint | Event |
|---|---|---|
| landing view | `LandingEffects` | `landing.viewed` |
| landing CTAs / footer links | `BrowsePageEffects` (`data-track-*`) | `landing.ctaClicked` |
| newsletter | footer `NewsletterForm` | `landing.newsletterSubscribed` |
| share a card | `BrowseActionHost` → `runShare` | `share_v1:*` (surfaces `fan_home_board`, `fan_home_suggestions`, landing surfaces) |
| vote / nominate | `/nominate` | the flow's own |

### Copied components (§2c)

| Pages source | App Router copy | Converted |
|---|---|---|
| `LandingPage` + section components | `_components/landing/{StaticSections,DataSections,Landing}.tsx` | server; motion → `islands/*`; landing context → props |
| `PairStage` (hero) | the flow's `PickerStage` (`path`, `hero`, `teaser` props; Shuffle via the prototype's `useShuffle` + `ShuffleControls`) | reuse, not copy |
| `useFanHomeData` | `_lib/loaders.ts`, `_lib/model.ts` + `lib/dashboardModel.ts` over `services/dashboard` | one wave of bundles; `useMemo` rules → pure functions |
| `fanDataLogic`, `fanLogic`, `types` | `dashboard/lib/*` | copies (+ pledge fold-in helpers) |
| `FanHomeView`, `Masthead`, `NextActions`, `CampaignBoard` | `dashboard/islands/DashboardBoard.tsx` | one island; greeting via `useSyncExternalStore` |
| `StatModal` | `dashboard/islands/StatModal.tsx` | `next/dynamic` on first open |
| `EmptyState`, `UpdatesPanel`, `EpisodesShelf`, `SuggestionsBand` | `dashboard/sections.tsx` | server; shared `NominationCard`; CTA → flow link |

Stylesheets are imported unchanged (`landing.module.css`, `heroVote.module.css`,
`explore.module.css`, `fanHome.module.css`, `portalTokens.module.css`). Shared modules were
split and re-exported, behaviour-neutral for Pages: `landingDataFallback.ts`,
`howItWorksSteps.ts`, `useCaseLogic.ts`.

### Ported from develop (2026-09-29, `d81bcabee..b45e457f8`)

Landing: "Live nominations" subtext cut to its first sentence; trending speaker rows append
"· N votes" after the nominations count when `totalVotes > 0` (QA-17, test ported to
`landing/__tests__/TrendingSection.test.tsx`); the live-nominations rail's 20px bleed and the
Next actions card's paper background arrived with the renamed CSS. Dashboard: the masthead
tagline is the fixed line "Here's how you are stewarding dialogos." (empty state unchanged).
Footer (shared `siteFooter`): Subscribe is the secondary button (`.btnSecondary` added to the
excerpt); invite links come from `constants/community.ts`. The explore "mini pair" (`HeroVote
surface="explore"`) is off upstream, so nothing was ported; its `.wrapInline` rule, which came
over by rename with a Pages-relative `composes` path and broke the landing's compile, was removed
from `heroVote.module.css`.

### Deviations from the Pages route

- **Dashboard pledges arrive with the board for a verified backer** (the cookie's `sb` claim), else
  after hydration (the Pledges cell says "Soon" until they do). Pages held the whole page on the pledge read.
- **The updates panel is always there, in a fixed frame** (2026-10-22): eight one-line rows beside the next
  actions, an empty state when nothing happened on the fan's campaigns, labels truncated on a phone too.
  Pages hid it when empty and wrapped its labels on a phone.
- **Suggestions exclude pairs the fan already backs** by id, page URL or show + handle. Pages
  matched by id only, and personalized rows carry no nominee id, so it showed the fan's own
  campaigns back to them (tech-debt).
- **No `?state=empty` preview.** The dashboard is rendered by the layout, which gets no
  `searchParams`.
- **No seeded sample.** A signed-in fan without a first name reads "there", not the sample
  persona's name. The "It happened" card and the Questions stat were sample-only.
- **Server cards** (shared `NominationCard`): no "Voted" state, no money hovers, vote = flow link.
- **Show marks are `ShowArtwork`** (2026-10-15): the landing's poster and trending plates, the
  Why-dLogos tally and orbit, and the dashboard's 16 px pair badge (one initial) show the show's
  initials tile when the art is missing or fails. The badge and the tally drew nothing; the orbit an
  empty plate.

### Measurements (2026-09-24, local `next start` → staging, curl)

| | Pages `/` | App Router |
|---|---|---|
| Signed out, TTFB / full doc | 5 ms / 6 ms (prebuilt ISR HTML) | warm: 46–57 ms / 47–58 ms. Cold (first request per 300 s window): 3.6 s TTFB, 36 s doc |
| Signed in, TTFB / board in HTML | 8 ms, board after client fetches | 16–50 ms; board streamed by 3.8–5 s (long pole: card activity ~2.2 s) |
| JS (all script tags, gzip) | 731 kB (49 files) | 346 kB (23 files) |
| CSS (gzip) | 98 kB | 63 kB |
| Document gzip, signed out / in | 57 / 57 kB | 91 / 40 kB |

Verified: signed-in empty state on staging (greeting, suggestions, vote hrefs, carousel). The
full board in demo mode (the demo fan Maya's favorites are fixtures now): campaigns, stat rail,
updates, table view, dismiss/restore, stat modal at 1440 and 390, no horizontal scroll. The
landing hero: picks re-render the hero only; Shuffle lands both sides in `/?…`, a Lock holds
its side through the next Shuffle, Vote now carries `back=/`.

### Strengths & weaknesses, for the next refactor

**Strengths:** half the JS; the dashboard's data is in the streamed HTML instead of behind a
client waterfall; the landing's hero shares one picker with the flow; a hero pick costs no
server render, only the pair's live read (2026-10-21).

**Resolved after the first cut:** the hero's controls are on-hover again (see pillar 3); the
hero has Shuffle / Locks and the Pages layout; the suggestions rail no longer shows backed
nominations; every dashboard read is a service call; the trending top-up is cached 5 min.

**Open, and why:**
- **The cold landing / the dashboard's trending scan need the v2 RPCs** (below and
  page-rpc-redesign.md §7): `get_landing_page` for the landing bundle. The dashboard's trending
  top-up is one SQL ranking now (`listHottestNominations`, the sweep's P3), cached 5 min.
- **Cards show no "Voted" state and no money hovers** on the server `NominationCard` (browse doc,
  Deviations). Both are features, not fixes: a viewer overlay over the cached lists (batch vote
  status for the visible cards) and a lazy island for the top-backers/boosters hover.
- **Pledges arrive after hydration for a cookie without the verified-user claim** (minted before
  2026-10-22, or by the email-only sign-in): the island's token read is the fallback (tech debt below).
- **The Pages fan-home shows the fan's own campaigns under "Suggested for you"** (Pages is not
  edited; fixed in the App Router copy and, as a deliberate exception, `isBackedRecommendation` in
  the Pages hook — see the tech-debt entry).

**Weaknesses / next:**
- **The landing's cold render is ~20–50 s locally** (`loadHomeData` against staging), paid by the
  first visitor after a deploy or an expiry with nothing cached. Pages pays it at ISR time.
  **Traced 2026-09-24 (every request timed, headers vs body, CPU-profiled):** the process is idle,
  not computing. One read dominates: `loadNominees(RELATED_LIMIT = 400)` →
  `get_podcast_nomination_votes` returns **416 kB** (3 s to the first byte, ~15 s more to
  download over a laptop → staging link); everything after it is gated on it, then five more
  serial waves (`loadFeaturedDetails` → `attachNominationActivity` → `loadTrendingRelations`, each
  ≥ 1 round trip of ~330 ms and 20+ requests at once). It is round-trip- and payload-bound, not
  query-bound (app-router-performance.md rule 4). Not measured in production (Vercel → Supabase
  in region); the local numbers overstate it. Fixes, none allowed in this phase: a smaller pool
  (the wide read only feeds "related" maps; `RELATED_LIMIT` is shared with the Pages loader), or
  `get_landing_page` (page-rpc-redesign.md §7) collapsing the waves into one call; `use cache:
  remote` with background refresh hides the cold visit (app-router-caching.md §3e).
- **The landing document is 1.6× Pages** (91 vs 57 kB gzip). The same card/class-string costs as
  the browse indexes, plus the landing's RSC payload.
- **The dashboard is two viewer statements per render** (since 2026-10-21; it was ~9 service reads
  over five waves): the board bundle and the suggestions bundle, plus two cached site-wide reads
  ("The data path"). No `get_fan_dashboard` RPC: the bundles are the owning services' builders.

```mermaid
flowchart TD
    R["/ request"] --> L["(home)/layout.tsx: readServerIdentity"]
    L -->|signed out| LA["Landing (layout) + Hero (page)"]
    L -->|signed in| D["/home: static shell + viewer holes"]
    LA --> H["loadHome · loadTeaser (unstable_cache 300 / 600 s)"]
    LA --> P["Hero: VoteStep/PickerStage, URL = picker state"]
    D --> W1["wave 1: board bundle (+ pledges for a verified backer) · suggestions bundle · updates"]
    W1 --> B["board region: DashboardBoard island + episodes"]
    W1 --> U["updates panel (own boundary, fixed frame)"]
    W1 --> S["suggestions band"]
    S -.->|only when the fan's shows fall short| W2["wave 2: trending deck (cached instance-wide)"]
    B -.->|browser, a cookie without the claim| PL["loadMyPledges (access token)"]
```

## Working notes

### First paint (2026-10-16)

Reported: the cached HTML shows, then the photos shimmer, then the whole hero flashes a skeleton
before the final version. Measured signed out on testnet (the develop deployment, `bom1` edge,
from Dhaka; headless Chromium, a frame every ~100 ms, DOM mutations logged) and on a local demo
`next build` + `next start`. Three causes:

1. **`/` was a partial prerender resumed on every visit.** The card counts, tickers, trending row
   counts and the activity feed were live holes, so `next build` marked `/` `◐` and each visit ran a
   function. The CDN's static part (391 kB) carried no RSC payload: the resume sent it (1.1 MB raw
   more, 1.5 MB in all) and the page could not hydrate before it ended (testnet: document 1.9–2.7 s,
   `x-vercel-cache: HIT`). Now the numbers and the feed are content tier and `/` is `○` (`5m`/`1d`):
   one CDN document with everything in it.
2. **The hero flashed its skeleton at hydration.** `useSignedOutLightTheme` used
   `useSyncExternalStore` (server `undefined`, browser `"light"` for a signed-out visitor), so React
   re-rendered the providers synchronously right after hydration. The theme context change reached
   the hero's boundary while it was still hydrating (`PickerStage` is a `next/dynamic` island, not
   loaded yet), and React client-rendered it: `HeroSkeleton` replaced the finished hero until the
   island loaded. With a signed-in hint (no mismatch) it never happened, which pinned the cause. Now
   the forced theme arrives in a transition from an effect (the class is pinned in the same effect,
   after next-themes' own), and PostHog's provider client too (page.md §5, §14).
3. **The picker photos waited under their skeleton.** `Art`'s skeleton is `position: absolute`
   before an unpositioned `<img>`, so it painted over the loaded photo until `ArtWatcher` hid it
   after hydration (2.8 s on testnet; the images themselves were CDN hits by 0.6 s). The image is
   `position: relative` now and shows the moment it decodes.

| `/`, signed out | Before | After |
|---|---|---|
| `next build` | `◐ / 1d` | `○ / 5m` |
| Document on Vercel (`HIT`, from Dhaka; testnet vs this PR's preview, same staging data) | 1.5 MB raw in two streams, ends at 1.9–2.7 s | 995 kB in one, ends at 0.63–0.89 s |
| Document (local, raw) | 833 kB, two streams (static part, then the resume) | 554 kB, one |
| Hydration (Vercel) | after the resume: 1.7–3.2 s | 0.8–1.8 s |
| Pending boundaries filled after the static part | 19 (testnet: `S:0`–`S:31` at 2.1 s) | 0 |
| Hero skeleton after hydration | every load: testnet 284–898 ms (5 runs), local 96 ms / 37 ms (1440 / 390) | never (preview 6 runs, local 11 runs, 1440 and 390, signed out and with a signed-in hint) |
| Picker photos on screen | after hydration: testnet 2.8–3.8 s | as they decode, before hydration: preview ~1.1 s |

Not changed: the socket teaser (the LCP element on testnet, 6.6 s) starts cycling after a delay
by design; the hero itself is revealed when the parser reaches its block in the HTML (React outlines
every region, page.md §14), so its arrival is the CDN's speed. `check:skeletons` on this PR's preview
(staging data) passes at 1440 and 390, signed out and with a signed-in hint, CLS 0; on the demo
data it fails `featured` and everything below (the demo has no grid cards, the skeleton reserves
six), before and after alike.

### The nav over the hero (2026-10-15)

The landing's signed-out bar lies over the hero (fixed, no spacer; `hv.wrap` pads 76 px for it).
The landing asks for that in its own markup, `data-nav-overlay` on its root
(`Landing.tsx`), which `siteNav.module.css` reads with `body:has([data-nav-overlay])`; the
path no longer says so (`navVariantFor("/")` is `inline`). Why: `NavPlacement` reads the path
behind `<Suspense>` (page.md §7), and on `/` that boundary is a resumed hole, so the static HTML
shows its `inline` fallback first (held reveals, JavaScript off). With the overlay read from the
path, that fallback put the bar in the flow above the hero, 76 px (64 at 390) of shift:
`check:skeletons` failed all 11 regions, CLS 0.0758 at 390. Now the fallback and the resolved
bar are the same markup. Local `next start`: every region within 1 px at 1440 and 390, CLS 0 /
0.0003 (the cycling hero word); JavaScript off, the hero starts right under the bar.

### Footer payload (2026-10-14)

Local `next build` + `next start`, signed out; flight = the inline RSC text; footer copies = `data-site-footer` in the flight; brotli of the HTML at quality 11. Cause and fix: `docs/features/site-footer/architecture.md`. Two payloads (`cachedNavigations`, accepted), one footer each after.

| `/` | Before | After |
|---|---|---|
| HTML raw / brotli | 2,332 / 75.9 kB | 1,731 / 73.2 kB |
| Flight (both payloads) | 1,695 kB | 1,157 kB |
| Footer copies in the flight (in the HTML) | 6 (1) | 2 (1) |
| `check:skeletons` 1440 / 390 | – | every region within 1 px; footer strip 0 px |

### The waves (two waves per request, 2026-10-22)

The top of the page first (services playbook §4, "Two waves"): the board statement alone in wave 1 (the greeting, the campaigns,
the watchlist), the suggestions statement, the site's updates and the trending deck once it has settled
(`inWave2` in `_lib/loaders.ts`). Measured on the podcast page (warm visits, n = 48 each): the gate alone answered in 94 ms instead of 184 ms beside its five siblings, the hero painted 128 ms sooner (1657 → 1529 ms, p = 0.013), the last region unchanged.

| Uncached first visit (`homeWaves.pglite.ts`) | before | after |
|---|---|---|
| a fan whose shows fill the band: waves / the dashboard's own per wave | 1 / [2] | 2 / [1, 1] |
| a fan who needs the trending top-up: waves | 2 (trending second) | 2 (trending beside the suggestions) |

- **Wave 1:** the board.
- **Wave 2:** the suggestions bundle; the site's updates and the trending deck (both instance-wide,
  cached after the first visit). The trending deck is started for every fan (a cold instance pays one
  statement, a warm one none); the band still shows it only for a fan whose favourite shows hold fewer
  than `HOME_SUGGESTIONS` nominations (`suggestionsModel`). Waiting for the suggestions bundle to ask for
  it would make it a third wave.
- **The board completes on wave 1 alone** (`homeReveal.pglite.ts`).

### The data path: one wave, regions on their own reads (2026-10-21)

**Before** (develop c5fd003dc). `/home` was a static shell; after hydration `ViewerView` called
`loadHomeBoard`, whose `DashboardBoardView` awaited `loadDashboard` and rendered the whole dashboard
as one view. Counted from the code's awaits (`homeWaves.pglite.ts` history, the oracle's runners):

| Region | Awaits | Reveals at |
|---|---|---|
| shell (root, effects host, `DashboardSkeleton`) | nothing | the HTML |
| everything (masthead, next actions, updates, your nominations, episodes or the empty state, suggestions) | hydration → the action's POST → `loadDashboard`: favorites (W1) → their shows and nominees (W2) → per show the board's ranking, money and enrichment, votes + counts, boosts, watchlist, ≤ 6 show rankings (W3, W4) → trending (cached; W4 cold) → one card-activity batch (W5); updates: the team ids, then the feed (cached, 2 waves) | one burst, after ~5 waves and a client round trip |

W3 alone was 3 × shows + 2 + 1 + 1 + min(shows, 6) statements (16 for three favourite shows), past the
10 connections a warm server keeps open.

**Ranked fix list** (all done in this PR):

| # | Await that gates | Rule broken | Fix | Gain |
|---|---|---|---|---|
| 1 | the board waits for hydration and a client action | page.md §6a (the viewer read on the server where the page can) | two `ViewerSlot` server holes (`board`, `band`) in the page's own response | the reads start with the server render |
| 2 | every read after favorites waits for their ids | services.md §4 rule 1 | each bundle reads the favourites as its own CTE | 5 waves → 1 |
| 3 | one view awaits every read | page.md §2 (each boundary awaits only what it renders) | regions: the board (and episodes), the suggestions band | the board no longer waits for recommendations, trending and their tickers |
| 4 | per-show boards (rank + enrichment + money), votes, boosts, watchlist as separate statements | services.md §4 rule 2a, 3 | one board statement per fan, one suggestions statement | ≥ 16 statements → 2 of the page's own |
| 5 | updates: team ids, then the feed | services.md §4 rule 1 | the team as a subquery (the profile agent's `siteActivityFeed`) | 2 → 1 (cached) |

**The bundle map.** Every read is ONE statement built from the owning services' builders
(`services/dashboard`; services playbook §4). The viewer bundles take the verified viewer (the
identity cookie's profile id and address, never a client value) and resolve the fan's favourites
inside the statement (`favs`, `nominationFavoritesQuery` as a CTE). `startHomeReads`
(`_lib/firstWave.ts`, called by the first hole) starts the board, the suggestions and the updates; the
band starts the trending top-up only once the suggestions bundle falls short (2026-10-22); each region
awaits only its own (`_lib/model.ts`).

| Bundle (tier) | Service | Regions | Parts (builder, owning service) |
|---|---|---|---|
| board (viewer) | `getHomeBoard` | board (masthead, next actions, your nominations), episodes or the empty state; the updates panel's campaigns | account (`viewerAccountQuery`, profiles), favourites (`nominationFavoritesQuery`, favorites), the fan's activity page + total (`fanActivityColumns`, discovery), voted pairs + counts (`viewerVotedQuery`, `pairCountsQuery`, votes), this week's signatures (`rankNominationsQuery({ pairs })`, discovery), public pledge totals (`nominationPledgeTotalsQuery`, pledges), paid boost rows (`paidBoostRowsQuery`, boosts), the fan's boosts (`paidBoostsQuery`, boosts), watchlist (`savedEpisodesQuery`, episodes), the favourites' tickers (`tickerQuery`, discovery), the fan's own pledges for a verified backer (`backerPledgeContractsQuery` by `verifiedBackerRef`, pledges) |
| suggestions (viewer) | `getHomeSuggestions` | suggestions band | the first 6 favourite shows (`shows` CTE), ranked by the recommendation rule in SQL (`recommendedNominationsQuery`, discovery: each show's top 8, a `rec` CTE so the ranking runs once), the tickers of the ≤ 8 ranked cards |
| updates (content) | `listSiteActivity` (`loadUpdates`, `"use cache"`) | updates panel (its own boundary) | the site's newest 100 rows, the team left out in the statement |
| trending (content) | `getTrendingWithActivity` (`trendingDeck`, `"use cache"`) | suggestions top-up (started and awaited only when the fan's shows hold fewer than 8) | `listHottestNominations`' ranking as a CTE, its tickers |

`homeWaves.pglite.ts` holds an uncached first visit (layouts and page, every `"use cache"` read run):
a fan whose favourite shows fill the band (`FULL`) takes **1 wave, 4 statements** (the dashboard's own
**2**, board and suggestions, and 2 cached instance-wide: the layout's site-wide bundle and updates) and
no trending read; a fan who needs the top-up (Maya) takes **2 waves**, the second the trending deck alone
(cached instance-wide). A warm server sends 2 either way. Before 2026-10-22 the first wave started the
trending deck for every fan (1 wave, 5 statements). Parity:
`homeBundles.pglite.ts` (the frozen loader `_oracle/dashboard.ts` against the new path for Maya, a rich
fan and an empty fan, `_homeFixture.ts`; through PGlite, node-postgres over the wire and the page's own
`cache()`d entries; every runner turned into a builder against its frozen copy, `_oracle/homeRunners.ts`).

```mermaid
flowchart LR
    viewer[verified viewer: profile id + address + verified Supabase user] --> board["board: account · favourites · activity · votes · facts · money · boosts · watchlist · tickers · own pledges"]
    viewer --> sugg["suggestions: favourite shows · ranked in SQL · 8 cards' tickers"]
    site[nothing: site-wide, cached] --> updates["updates feed"]
    site --> trending["trending + tickers"]
    board --> B[board region]
    board --> U[updates panel]
    updates --> U
    board --> S[suggestions band]
    sugg --> S
    sugg -. short: starts .-> trending
    trending -. only when short .-> S
```

**Reveal order** (`homeReveal.pglite.ts`, round trips set apart: board 500 ms, updates 1000,
suggestions 1500, trending 2100; Maya needs the trending top-up, which starts once her suggestions bundle
answers):

| Region | Awaits | Completes at (2026-10-22) |
|---|---|---|
| board (masthead, next actions, your nominations, episodes) | board bundle | 525 ms (its own read) |
| updates panel (its own boundary inside the board) | board model + the site's feed | 1079 ms (the feed) |
| suggestions band | board model (what the fan backs) + suggestions bundle, then trending when short | 3706 ms (bundle 1544 + trending 2100) |

Accepted folds: the masthead (the page's hero) shares the board statement with the cards because one
island (`DashboardBoard`) owns the state they share (dismissed actions, the fan's pledges); the episodes
shelf reads its part of the same statement, so it reveals with the board. The band's top-up costs a fan
who needs it a second wave on a cold cache, below the fold (the wave rule's wave 2), so a fan who does not
never pays the trending aggregate.

**Behaviour differences.**

- **The updates panel matches by ids.** A site activity row reaches a campaign by the nomination's show
  and nominee ids. Before, the nominee's X handle was compared with the page URL's slug segment, which
  matched only nominees whose slug is their bare handle: the panel was empty for every demo nominee
  (helper B's finding). `homeBundles.pglite.ts` asserts the new updates are a superset and that a
  slug ≠ handle nominee now gets them.
- **This week's signatures and money per favourite, not per show's top 100.** The board read each
  show's top 100 nominations and took the favourite's row from it; a favourite outside them had no
  "this week" delta and no money chips. Each favourite's facts are now read for it.
- **Tickers per card** (2026-10-22). Each card reads its own newest rows (`tickerQuery`: a lateral per
  pair, `tickerRowsPerKind(4)` = 6 of each kind), not a page-wide budget of `max(120, keys × 24)` rows
  that one busy card could spend; the output differs from before only where that budget truncated (more
  lines, never fewer; `tickerBudget.pglite.ts`), and the suggestions read tickers for their ≤ 8 ranked
  cards only (they read every candidate's, up to 48, before).
- **A failed read empties its region.** Each bundle is one statement: a failure renders the region's
  empty shape (logged), where before each of ~9 reads degraded on its own.
- **No rate limit on the dashboard read.** `loadHomeBoard`'s `guard` limited the action to 60 a minute
  per address; the page's own render has none, as every page.

**Skeleton fit** (page playbook §5, "Per viewer"). The static shell holds each region's skeleton
(`_components/dashboard/skeletons.tsx`): the region's own markup and classes with bones for the text,
so every fixed part has its final box at every width. What follows the fan's data is a fit
(`_lib/skeletonFit.ts`) that each region's answer streams beside its content as one `<style>` (never
outlined: under 500 B): the variant (the board, or the onboarding state), how many next actions,
cards and episodes the skeleton shows (rules on the page root, `data-home`), and the lines a text wraps
to (`textFit` at the reference widths, 1440 and 390 px: the greeting's name; on a phone a next action's
and an episode's label; each card's name and show line). The updates panel needs none since 2026-10-22:
it is its own boundary, so its box is fixed (`UPDATE_ROWS` = 8 one-line rows, hidden fillers under the
rows, the empty state inside the frame), and its skeleton (`UpdatesPanelSkeleton`, in the board's skeleton
and as its boundary's fallback) is that box. The defaults are the
reference fan's (the demo's Maya). Nothing painted is resized: until the board's fit lands, what it
sizes (the greeting and everything below it, and the band) keeps its box but is not shown (`--hb-fit`;
the masthead's frame and eyebrow are), and the page root is a screen tall, so the footer stays below the
fold. **The exception to "a fit applies only in place"** (page playbook §5): each fit streams inside the region
it sizes, so in place it would never size its own skeleton; here it applies from React's hidden block on purpose,
and it moves nothing because what it sizes is not shown until it lands (measured 2026-10-22, demo build with a 200 ms
delay per statement, Maya: CLS 0.0003 at 1440, all the shell's top bar, and 0 at 390). The masthead keeps all four greetings in one grid cell and shows one ("Welcome back" from the
server, the time of day after hydration), so the swap changes no box (it shifted the name before). The
busiest case (the rich fan: six cards over five shows, four next actions, eight updates, three episodes)
exists only in the PGlite fixture, so it is proven by `homeSkeletonFit.pglite.ts` (one skeleton row per
item, line counts from `textFit`, nothing for the updates, its fit 231 B), not by the browser check,
which runs on the demo build for Maya and an empty fan (below). `UpdatesPanel.test.tsx` holds the frame:
eight rows whatever the feed holds.

`check:skeletons` on the demo build (2026-10-21, `/home`, signed in by the identity and hint cookies;
skeleton vs final, page px top / height):

| Fan | 1440: board | 1440: band | 390: board | 390: band | CLS 1440 / 390 |
|---|---|---|---|---|---|
| Maya (two campaigns, eight updates) | 56/1315 = | 1371/479 = | 57/1731 = | 1788/466 = | 0.0003 / 0 |
| Maya with one watchlist episode | 56/1504 = | 1560/479 = | 57/2022 = | 2079/466 = | 0.0003 / 0 |
| an empty fan (Dev: nothing backed) | 56/634 = | 690/479 = | 57/900 = | 957/466 = | 0.0003 / 0 |

After the updates panel became its own boundary (2026-10-22, demo build at this branch, same cookies):

| Fan | 1440: board | 1440: updates | 1440: band | 390: board | 390: updates | 390: band | CLS 1440 / 390 |
|---|---|---|---|---|---|---|---|
| Maya (two campaigns, eight updates) | 56/1315 = | 285/583 = | 1371/479 = | 57/1731 = | 707/583 = | 1788/466 = | 0.0003 / 0 |
| an empty fan (Dev: nothing backed, no panel) | 56/634 = | – | 690/479 = | 57/900 = | – | 957/466 = | 0.0003 / 0 |

The frame is 583 px at both widths with eight rows and with the empty state swapped in (screenshots,
light and dark, 1440 and 390: the demo has no fan with campaigns but no updates, so the walk replaced the
rows with the empty-state markup on the demo build; the box did not change). Maya's board keeps the
heights it had (her eight updates fill the frame).

The 0.0003 at 1440 is the shell header's viewer buttons (`div.ml-auto.flex`), the same shift `/explore`
shows signed in; nothing on `/home` moves. Signed out, `/home` is the landing (its first node redirects),
so its signed-out skeletons are the landing's. Walked on the demo build: signed out → `/`; a stale hint
(the hint without an identity) → `/` with the hint cleared; signed in → the board; light and dark at 1440
and 390, skeleton and final.

**The session read in a background prerender.** Other routes' viewer holes hit "Next.js encountered the
unstable value `Date.now()` while prerendering" (`readServerIdentity` → `jsonwebtoken` verify inside a
runtime prerender, the save discarded; a shared viewer-slot issue, its own PR). `/home` is not a saved
page and its holes read the session the same way; no such error for `/home` in the demo servers' logs
(2026-10-21, two runs, every check above).

**Numbers:** measured at the end, by the coordinator, across all pages (the engineer's rule, 2026-10-21).

### Viewer in the browser (PR 12; replaced 2026-10-21)

- Until 2026-10-21 `/home` was a static shell holding `ViewerView`: `loadHomeBoard` (a Server
  Action) read the session after hydration and returned the whole board, after four more waves of
  reads. Now the page's viewer holes read the session on the server (below, "The data path").
- Links to the home (`SiteLink href="/"`: logos, the footer, breadcrumbs) are `HomeLink`s: `/home`,
  not prefetched, once the hint says signed in, so no signed-in prefetch meets the `/` →
  `/home` redirect (it 404'd right after a sign-in, 2026-10-15; [page.md](../playbooks/page.md) §11).

**Architecture v2 (PR 10, 2026-10-10): the landing is built at deploy.** `/` has no params, so
its shell is the page (caching.md §4). `page.tsx` renders `Landing`, a static frame (no
layout/page split any more: the hero no longer re-renders by navigation).

- **Tiers.** Every list and number the sections render is one deploy-tier read, `loadLanding()`
  (`_lib/loaders.ts`: `landingData.ts` over `services/discovery`, the same composition as
  `lib/load-delphi-landing.ts`, whose pure helpers it reuses). A part that falls back inside it (a cut section
  read, the cards' money, a featured card's highlights, a rail's marks) makes the answer
  `Degraded`: this request gets the thinner landing, held for seconds, never baked in for the
  deploy (caching.md §1). The three newest posts are `loadPosts()` in the `daily` tier
  (as `/blog`). The activity band's feed is content tier since 2026-10-16 (`loadSignalActivity()`: `listSiteActivity` +
  the public pledge activity (`listPublicPledgeActivity`, the `get_public_pledge_activity` rule on Drizzle)), with nothing on a
  hidden nomination: `notHidden` in the service, the shared helper on the pledge rows and the
  fallback (docs/routes/browse-indexes.md). The dashboard's updates and suggestions leave hidden
  nominations out the same way. Each card's count
  and ticker and each trending row's "N nominations · M votes" come from `loadLandingNumbers()`
  (content tier since 2026-10-16; live holes before, `sections/browse/live.tsx`). The site totals (stat band) are deploy tier.
- **The hero.** The nominate flow's own picker built at deploy with nothing picked
  (`BuiltPicker` with `hero`, `nominate/_components/VoteStep.tsx`: one `"use cache"` + `deploy`
  component for `/nominate` and the hero, its reads awaited first, a failed one held for seconds).
  The picker's params (`PICKER_PARAMS`) are applied in the browser by `PickerStage` (read once after
  hydration): marks from the rails or `loadPickerMarks`, the pair's count and faces from
  `loadPickerPair` (a pulse meanwhile), another tab or search from `loadPickerRail`
  (`nominate/_lib/pickerActions.ts`). Each change replaces the landing's picker params in place
  (`pickerPatch`, `history.replaceState`) with no server render: picks add no history entries.
  No `SwapRegion`, no `loadHero` (2026-10-21; [nominate](nominate.md), "The picker applies the URL
  in the browser").
- **Regions and skeletons.** Every data section is its own `<Suspense>` with a skeleton
  (`data-skeleton` ids: `hero`, `use-cases`, `featured`, `signal-stats`, `signal-feed`,
  `trending-speakers`, `trending-shows`); the crawler block is a no-space boundary with
  `SiteLink`s.
- **JS.** Below the fold, use cases, the activity feed and the three Why demos are server
  markup (a pure view: `UseCasesView`, `SignalFeedView`, `WhyDemoViews`); `Deferred`
  (the shared `app/_shared/islands/Deferred.tsx`, bound in `islands/lazy.tsx`) swaps in the island that drives the same
  view, through `next/dynamic` in a transition, when the region nears the viewport or is
  pointed at or focused. The featured cards' pills are radios with `:has()` CSS (no JS); the
  carousel (`FeaturedDeck`) stays eager. Numbers: [browse-indexes.md](browse-indexes.md#landing-and-explore-late-islands-images-motion-2026-10-14-local-next-start-staging-data-signed-out).
  The FAQ is native `<details name="faq">` (no island; `/faq` renders the same block, from
  `app/_shared/sections/faq/` with its own `faq.module.css`);
  the demand demo imports its six platform marks instead of the `Icon` registry; the feed's
  avatars render on the server. Images resolve through `renderableImage` (no proxy); the demos'
  `<img>` are `next/image`.

| Region | Tier | In the built HTML |
|---|---|---|
| frame, copy, How it works, FAQ, CTA | static | yes |
| hero (nothing picked) | deploy | yes |
| hero with URL picks | in the browser: a mark entity, the pair's count live, another list deploy / content (the picker's Server Actions) | no (applied after hydration) |
| use cases, featured carousel + grid, stat band, Why demos, trending lists | deploy | yes |
| card counts + tickers, trending row counts | content (since 2026-10-16) | yes |
| activity feed | content (since 2026-10-16) | yes |
| blog posts | daily | yes |
| JSON-LD + sr-only lists | deploy, no-space | yes |

Measurements (2026-10-10, local `next start`, staging data through the pre-Drizzle fallback):

| | Before (PR 9 tip) | After |
|---|---|---|
| `next build` | `◐`; data sections in the shell through `unstable_cache` (300 s), the hero a per-request hole | `◐`; every section built at deploy (posts daily); holes for counts, the feed and URL picks |
| First-load JS (raw / gzip) | 1,124 / 345 kB, 26 chunks | 1,086 / 336 kB, 25 chunks (the FAQ island, the 55 kB icon registry and the 37 kB avatar module out) |
| First byte (browser / Googlebot / GPTBot) | — | 5 ms / 5 ms / 100 ms; whole document 0.84–0.90 s; 260 kB gzip |
| Built HTML | 391 kB | 413 kB |
| `check:skeletons` 1440 / 390 | hero +275 px at 390, use cases +138 / +487, featured +202 / +497, stat band +80 / +104, trending lists +193 / +164 (first PR 10 build) | every region within 4 px |
| CLS (4× CPU, Fast 3G) | — | 0.0017 / 0.0044 (the hero's cycling title) |
| Picks | a navigation per pick (`router.push`) | a swap per pick; `/?guest=…` swaps in on hydration |

**The redirect leaves the proxy (2026-10-21).** The proxy no longer runs on `/` (or any page outside
its matcher, [auth playbook](../features/auth/playbook.md) "The proxy"): `/` is a CDN hit with no
function ahead of it. A signed-in visitor (by the hint, the only signal a static page has) is sent
on by `HOME_REDIRECT_SCRIPT`, the page's first node, with `location.replace` (query and hash kept;
the shell frame above it may paint first, the same frame `/home` shows). A stale hint costs one
round trip: `/home`'s board hole finds no session, clears it and sends the visitor back (`SignedOutHome`); the script also skips a
second hop within 10 s in the same tab. A signed-in visitor without the hint stays on the landing
until the viewer repairs the hint (once per session). Tests: `utils/__tests__/homeRedirectScript.test.ts`,
`app/(app)/home/_components/dashboard/islands/__tests__/SignedOutHome.test.tsx`. A visitor whose hint says signed out never sees the dashboard's frame: `/home`'s first node (`SIGNED_OUT_HOME_SCRIPT`) sends them to `/`.

**Architecture v2 (2026-10-09).** `/` is one static landing for everyone; `proxy.ts` sent a
visitor with a verified identity cookie to `/home` (307, no DB read). The `(home)` layout is the
landing (no cookie fork); in PR 10 the layout/page split went (the hero is a `SwapRegion`). Each landing section's frame and copy are static shell; its `loadHome()` part
streams behind a skeleton of its shape (`DataSections.tsx`). `/home` is the dashboard
(`app/(app)/home/`): viewer tier, a board-shaped skeleton, a client redirect to `/` when signed
out. Pledging gate from `DEPLOYMENT_HOSTNAME`, no Host header. Build: `/` and `/home` are `◐`.
Verified locally: signed-in `/` → 307 `/home`; a forged cookie stays on `/`; `/home` signed out
redirects to `/`.

## Tech debt

### [S4][cleanup] The dashboard's browser pledge read stays as a fallback (2026-10-22)

What: the board reads the fan's pledges on the server only when the identity cookie carries the verified
Supabase user (`sb`, minted by a deep sign-in since 2026-10-22). Cookies minted before (30-day lifetime) or
by the email-only sign-in keep the island's `loadMyPledges` read after hydration, so two paths render the
same cell. Fix: re-mint the identity cookie with the claim where a verified token is already in hand (a
money action's `fanToken` guard), then drop the island's read once no live cookie lacks the claim. Files:
`app/(app)/home/_components/dashboard/islands/DashboardBoard.tsx` (`usePledges`), `utils/serverIdentity.ts`.

### [S4][perf] A card's ticker sorts its pair's rows (no `(podcast, nominee, created_at)` index) (2026-10-22)

What: `tickerQuery` reads each pair's newest rows of a kind through the `(podcast_id, nominee_profile_id)`
indexes, then sorts them by time, so a very busy pair (thousands of signatures) pays a sort per render of
its card; the page-wide budget it replaced walked `created_at` instead. Cheap at today's volumes (every
grid that ticks is cached), unmeasured at volume. Fix (an index, needs a migration): `(podcast_id,
nominee_profile_id, created_at desc)` on `nomination_signatures` and `topics`, making each lateral a top-N
index scan. Files: `services/discovery/feeds.ts` (`tickerQuery`).

### [S4][perf] The landing's numbers wait for the landing's lists (2026-10-21; won't do (2026-10-22): no visitor gain on a deploy-built page)

What: `loadLandingNumbers` (content tier) awaits `landingCached()` (deploy tier: rankings → money →
highlights and rail marks, 3 waves) for the keys it counts, then sends its 4 count reads: 4 waves where
services.md §4 rule 2 wants 1. `/` is static (`○`), so the chain runs only at build and in the 5-minute
background regeneration: no visitor waits on it. The superset fix (count the top 64 pairs, the 7-day shows and the
month's speakers inside one statement) was approved, then dropped (coordinator, 2026-10-22): at best about 70 ms off a
background regeneration (none when the deploy-tier landing body is cached on the instance); it changes what the cards
show (tickers for 64 pairs under one global budget, `max(120, keys × 24)` over the shows × people cross product,
drop lines from quiet cards that show today); it needs a second copy of the "has an X handle" rule (`bareHandle`) in
SQL to match the landing's 64 nominees; and it reads 64 pairs' counts and tickers instead of about 14 every 5 minutes.
Kept as is. Files: `app/(app)/(home)/_lib/loaders.ts` (`readNumbers`).

### [S3][ux] The landing's skeletons are sized for the live site's lists, not each deploy's (2026-10-21)

What: every landing skeleton is static, so a list shorter than the reference changes the page under it.
On the preview (staging data) only Trending podcasts differs: two shows against the skeleton's five,
267 px at 1440 and 390. In demo mode 9 regions differ at each width (the featured grid has no cards: 722 /
365 px; three trending speakers and one show; the stat band's small numbers and the "why" demo's one row at
390; shorter blog titles), the same on develop and at `0e8712418`. CLS stays 0: the page is built at deploy,
so each region's reveal follows its skeleton in the same document. Fix (a new mechanism, needs the
engineer): a landing skeleton fit (page playbook §5) from `loadLanding()` / `loadPosts()` at build time, one
`<style>` under 500 B with the lists' row counts and the featured grid's; or richer demo fixtures.
Files: `app/(app)/(home)/_components/landing/DataSections.tsx`, `app/(app)/(home)/_lib/loaders.ts`.

### [S3][gap] App Router home (App Router: landing + fan dashboard) (2026-09-24)

Taken on knowingly; detail in `docs/routes/home.md`.

- **Pages fan-home shows the fan's own campaigns under "Suggested for you".**
  `useFanHomeData` excludes by `<podcast>:<nominee_profile_id>`, but personalized
  recommendations carry `nominee_profile_id: ""`. The App Router copy also matches page URL and
  show + handle (`dashboardModel.toSuggestions`). Port that, or return the id (page-rpc §7).

### [S3][cleanup] vision landing prototype (`/prototypes/vision`) (2026-09-01)

- **`<body>`'s `overflow-x: hidden` (global.css) makes `position: sticky` inert on
  bare `getLayout` pages.** With that rule body becomes a scroll container that never
  scrolls, so a sticky element sticks to body's box (which moves with the page)
  instead of the viewport. AppLayout routes are unaffected because they scroll inside
  `#app-scroll-container`. The vision page releases body's overflow for its own
  lifetime in a mount effect (`prototypes/vision/components/VisionPage.tsx`); any other
  bare page that wants a pinned section needs the same, or the global rule needs to
  move onto the app's own scroll wrapper.
- **`public/pitch/` is untracked in the main checkout.** The two founder photos the
  vision page renders were copied onto this branch byte-identical at the same path
  (`ankit-bhatia.jpg`, `brian-lowenstein.jpg`), so a later commit of the whole
  directory from the main checkout merges cleanly. The rest of the directory (team
  photos, the pitch deck HTML) is still only on disk.
- **The every.org logo URL builder is duplicated.** `prototypes/vision/components/data.ts`
  restates the Cloudinary transform that lives as a local const in
  `prototypes/host-studio-4/components/data.ts`. If a third consumer appears, lift it
  to `services/pledges/everyOrg.ts`, which already owns the every.org integration.
- **No analytics on the vision page's CTAs** (Explore nominations, Get in touch). Same
  deliberate limitation PR #2033 shipped the landing with; add capture per the
  chokepoint rule if the page graduates past a preview route.
