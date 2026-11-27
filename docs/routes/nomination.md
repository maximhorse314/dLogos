# /podcasts/[slug]/guests/[xHandle]

_Nomination page — App Router / RSC rebuild_

## Architecture

**Status: In progress (Phase 1.1 parity pass + Phase 1.2 refactor, 2026-09-22).** A second implementation
of the guest nomination page at `/podcasts/[slug]/guests/[xHandle]` (files under `app/(app)/podcasts/…`), living beside
the canonical Pages Router page (`legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx`) so
the two can be measured on real data. Shares its server data path with
[nomination-page-ssr.md](../archive/2026-10-app-router-docs/nomination-page-ssr.md).

**It won.** The transferable method — what to copy, what to decide per page, and the traps —
is [app-router-migration.md](../archive/2026-10-app-router-docs/app-router-migration.md); read that before migrating another
page, and this doc only for how *this* page is built.

### Design pillars

1. **Clean per-router implementation, pixel parity verified by diff.** Sections copy the
   canonical markup and class strings exactly; nothing is imported from the Pages
   components (no coupling). Parity is checked by a section-by-section screenshot diff at
   390/768/1440 against the canonical page, not asserted.
2. **Server Components by default; zero JS per section.** Pure-UI reveals are CSS
   (checkboxes + `:has()`/sibling variants), carousels are scroll-snap, tooltips are CSS.
3. **First load renders only what the fan sees first** — every server-rendered element
   is sent twice (HTML + RSC payload), so a hidden tab, a second sort order or a
   "show more" page is never pre-rendered. Tabs, sorts and paging (Supporters, Voices,
   Shape, Catalysts, Updates, rail sort) are one generic island, `islands/SwapRegion.tsx`:
   a `data-swap` tap flips the tab, shows the body's skeleton, and the section's bound
   Server Action (`_lib/sectionActions.tsx`, model rebuilt by `_lib/requestModel.ts`) renders
   the SAME server body for the new state. `data-swap-href` is a param patch
   (`urlState.paramPatch`) merged into the live URL, so reload / `router.refresh()` show
   the same state; a refresh replaces swapped content. Tab bars are shadcn Tabs
   (`islands/SwapTabs.tsx`, Radix, manual activation) that swap through the region's
   context; the region locks its height while loading, commits in a transition (never
   falling back to the section's streaming skeleton) and opts out of scroll anchoring.
   Skeletons are shadcn `Skeleton`-based and shaped per section
   (`primitives/SectionSkeleton.tsx`); one skeleton per region at a time. Bodies already seen are kept per
   state (`data-swap-current`), so going back to a tab is instant with no request. Content the original fetched
   after load (Recent Votes) is server-rendered instead (`unstable_cache`, 60s — it is
   site-wide and non-personal), and its carousel is paginated 6 slides at a time (`islands/MoreSlides.tsx`
   at the track end fetches the next page as the fan swipes towards it); per-chip hover cards are drawn on hover (`islands/FeedHover.tsx`); dialog
   data is read when the dialog opens (`_lib/activityActions.ts`).
4. **Three eager client pieces, all leaves:** the sign form's inputs
   (`islands/VoteForm.tsx`), `islands/PageEffects.tsx` (nav highlight, sticky headers,
   mobile vote bar, deep links; renders `null`) and `islands/ActionHost.tsx` — ONE
   delegated document click listener. Every other control is plain markup tagged with
   `data-share` / `data-action` / `data-dialog` (`primitives/delegated.ts`), or a link: every
   control into the nominate flow is a `SiteLink` to its `flowHrefs` entry (2026-10-22; the
   `data-nominate` kind is retired), so a tap shows the shell's pending bar. ActionHost lazily loads
   what the click needs. Plus small
   leaves where the behaviour itself is JS: `islands/embeds.tsx` (YouTube player; X
   rendered on the server by react-tweet, no client fetch, its images through the optimizer
   (`optimizedImageSrc`) and a video-only tweet's tile our own `voices/islands/TweetVideo.tsx`:
   poster through the optimizer, lazy, the video on tap; TikTok/Instagram/Facebook mounted
   when scrolled near) and the
   mobile vote sheet (`dialogs/VoteSheet.tsx`, signed-out only, lazy).
5. **Writes go through the existing chokepoints.** Vote / pledge / boost / rally / add
   your voice navigate to the App Router nominate flow (`/nominate`, see
   [nominate-app-router.md](nominate.md)) — `_lib/flowHrefs.ts` builds each
   control's flow URL on the server (`flowHrefOf` over the flow's own `nominateFlowHref`, `back=` this
   page; the vote kinds take `pledgeReady` as the pair's pledge offer, so they link the step the flow
   opens, never its door); each control is a link there (ActionHost navigates only for a `#hash`,
   `?engage=` or the sign form's vote). No modal, no prefetch; Close returns. Topic upvote, favorite, catalyst
   rally and suggest-a-topic are Server Actions (`_lib/actions.ts`) that call the services
   the `/api/v2/*` routes call (`services/topics` on Drizzle since the sweep, `nominationFavorites`, `catalystRallies`)
   in process, as the verified cookie identity (`app/_shared/lib/viewerApi.ts`
   `currentViewer`), each under its route's rate limit keyed on the fan's own IP. Shares go
   through `hooks/useShare.ts`'s exported `runShare`. Fresh data after any write is
   `router.refresh()` / `revalidatePath` — no optimistic state.
6. **Each region awaits only what it renders** (page playbook §2). Every read goes through
   `model.data.<read>()` (`_lib/pageData.ts`): `cache()`d getters that every region, swap body
   and Server Action calls — one path, one argument list, no promises passed down. Every
   decision is computed once in `_lib/pageModel.ts`, from the read that answers it: the entity
   model (visibility, order, boost, taxonomy, feed speed, links) synchronously from `core`; the
   pledging decision (`loadPledgeReady`: the cause and the saving switch) is its own helper,
   which the page model adds for the regions that show pledging. The hero, breadcrumbs, the
   pulse's frame and the side effects render from the entity model, so they stream as soon as
   `core` lands; the hero's chip and "Championed by" are nested boundaries on their own reads.
   The live and viewer holes extend the page model (`_lib/liveModel.ts`). Sections render from
   `page_config` order via `_lib/sectionRegistry.tsx`, all at once, each wrapped once in the
   canonical outer `<section>` + error boundary + `<Suspense>` with its own skeleton; a
   usually-empty section whose presence needs a read (catalysts, updates, deep dive, related)
   asks it inside its own boundary behind its slot's skeleton, so no section waits for
   another's read. The wave's reads start in the order the page shows them (`_lib/firstWave.ts`),
   so a wave that spills past the pool spills below the fold.
7. **One canonical section id** for DOM id, anchor, `data-section-ref-key`, list params
   (`?supporters_tab=`, `?voices_page=`, see `_lib/urlState.ts`). The Pages route's
   legacy `?f=media` / `#videos` deep links are mapped in PageEffects.
8. **No client data library.** No TanStack/SWR on the page (the lazily loaded flow brings
   its own). Once a disclosed deviation from CLAUDE.md's data-fetching rule; now the rule (CLAUDE.md §3 rule 8).
9. **Shared pieces live in `app/_shared/`** (swap islands, section shell/skeletons, error
   boundary, `urlState`, `timing`, `viewerApi`, `routes`). **"What People Are Saying" is the
   shared `sections/voices`** (the podcast page's Community Highlights markup), bound here in
   `sections/VoicesSection.tsx`. Deliberate deviation from the Pages route's
   `NominationEmbeddedMediaSection`: no Top/Recent sort, no dLogos tab, the 600px collapse folded into its
   `ShowMoreLess` pager (first Show more expands page 1 in place, then it pages).
   Links are kept: **Others** lists them in a grid, and **All** shows them after the media
   (the Pages route appends every link after the first media page; here they follow once
   the media runs out, so Show more never pushes them down). Platform pills filter the
   loaded pages. As on the Pages route (develop, 2026-09-26) the row offers **every**
   platform as its brand mark from the start, and an empty list is a dashed box with a "+"
   (`VoicesDisplay { filters: "every" }`); "Submit Highlight" and the "+" open the shared
   submit dialog, signed-out visitors signing in first (finalization F6).

### Core components + files

| Concern | File |
|---|---|
| Root `<html>`/`<body>` (note `overflow-x-clip`), fonts, CSS | `app/layout.tsx` |
| Client providers (theme, posthog, pledging host, sonner Toaster) | `app/providers.tsx` |
| Shell for all App Router pages (identity, host; signed-out = production nav `SiteNav` + the shared `SiteFooter` (`app/_shared/sections/siteFooter/`), server-rendered with small lazy islands, no link prefetch; signed-in chrome = Phase 2 step 2) | `app/(app)/layout.tsx`, `app/(app)/_components/shell/*` (a route group, so `/nominate` keeps its own full-screen layout) |
| Page: the static frame (grid, nav frame, back link, region slots) | `.../[xHandle]/page.tsx` |
| Regions (each its own Suspense, awaiting only what it renders: cached ones from the entity or page model, live ones from the live model) and their skeletons | `.../_components/regions.tsx`, `_components/skeletons.tsx` |
| Request-free entity and page models (`pledgeReady` its own helper) / live model (viewer, live counts, the query string) | `.../_lib/pageModel.ts`, `_lib/liveModel.ts` |
| Bundle loaders / gap loaders (Supporters tabs: `services/nominations` `listSupporters`; trending: `listRecentlyVotedNominations`) / per-section loaders, all through `callService` | `.../_lib/loaders.ts`, `gapLoaders.ts`, `loaders/*.ts` |
| Page model, section registry, section contract, URL state | `.../_lib/pageData.ts`, `pageModel.ts`, `sectionRegistry.tsx`, `sectionTypes.ts` (list state is `app/_shared/lib/urlState.ts`) |
| The section pages statement and its parts (the cause, Voices, Shape, Key Catalysts, Updates first pages; `services/nominations` `getNominationSectionPages`, each part its service's builder: `catalystsQuery` is also `listCatalysts`, which the share step's poll and Manage's Key Catalysts read) | `.../_lib/loaders/sectionPages.ts` |
| Server Actions, each `guard` → `callService` (writes via `services/*`; per-section bodies re-read the pair by `getNominationGate`) + the browser router of the `data-action` clicks | `.../_lib/actions.ts`, `sectionActions.tsx`, `recentVotesActions.tsx`, `activityActions.ts`, `viewerActions.tsx`, `viewerRecoveryActions.tsx`, `requestModel.ts`, `pageActions.ts` (`runNominationAction`) |
| Sections (server) / rail (server + VoteForm) | `.../_components/sections/*`, `rail/*` |
| Page primitives: `delegated.ts` (narrows the shared builders) | `.../_components/primitives/*` |
| Page islands: ActionHost, VoteForm, MoreSlides, dialogs | `.../_components/islands/*` |
| Shared: SwapRegion/SwapTabs/SwapSortMenu/SearchFilter/embeds/PageEffects, SectionShell/ShowMoreLess/SectionSkeleton/HoverTip/delegated/avatars/BlinkerArrow/SiteLink/FanStack, SectionErrorBoundary, urlState/timing/viewerApi/flow/routes, `sections/voices`, `sections/shape` (Shape body + loaders; this page binds it in guest mode), `sections/share/ShareButtons`, `sections/activity` (ticker + hover card) | `app/_shared/*` |

### The frame and its regions

The route's App Shell is static (`export const ensureStatic = "shell"`, 2026-10-22): the root prefetch gets the saved page's page segment from the CDN, keyed by the target, no longer a runtime shell (the viewer holes' `cookies()` made it one, a function render on Vercel for a cold source page and device pair); the viewer holes still stream in the page's own response ([caching.md](../playbooks/caching.md) §7, "One shell kind").

```mermaid
sequenceDiagram
    participant CDN as CDN (saved page / App Shell)
    participant Frame as page.tsx (static frame)
    participant Cached as cached regions (page model)
    participant Live as live holes (live model)
    participant Browser

    Browser->>CDN: GET /podcasts/<show>/guests/<nominee>
    alt URL saved (listed pair, or visited before)
        CDN-->>Browser: frame + cached regions (hero, nav, sections) + live skeletons
    else first visit
        CDN-->>Browser: App Shell: frame + every region's skeleton
        Note over Cached: params resolve, cached reads fill (entity / content tier)
        Cached-->>Browser: each region streams into its own skeleton
        Note over CDN: Next renders the URL in the background and saves it
    end
    Note over Live: connection() + the identity cookie, then counts, boards, the viewer's rows
    Live-->>Browser: vote card, banner, Hub, pulse, supporters, pledges, viewer icons
    Browser->>Browser: ActionHost / PageEffects hydrate; SwapRegion applies ?<section>_* state
```

### The waves (two waves per request, 2026-10-22)

The top of the page first (services playbook §4, "Two waves"): the entity statement alone in wave 1
(with the viewer's, signed in: the nav's star and bolt, the vote card's own vote, the hero's `?ref=`
links); everything else once it has settled, on the connections it opened. Measured on the podcast page
(the same rule): the gate answered in 94 ms alone instead of 184 ms beside its siblings, the hero 128 ms
sooner (warm visits, n = 48, p = 0.013), the last region unchanged.

| Uncached first visit (`nominationWaves.pglite.ts`) | before (one wave) | after (two waves) |
|---|---|---|
| waves, signed out / in | 1 / 2 | 2 / 2 |
| the page's own statements per wave, signed out | [5] | [1, 4] |
| the page's own statements per wave, signed in | [6, 1] | [2, 5] |
| the instance-wide reads (saving switch, "You Might Also Enjoy"; cached after an instance's first visit) | wave 1 | wave 2 |

- **Wave 1:** entity (core + og facts); signed in, the viewer's.
- **Wave 2:** content, section pages, live, activity (request render only for the live tier); the saving
  switch and "You Might Also Enjoy"; signed in, the Shape section's viewer read (its rows with the viewer's
  upvotes). Its hole renders inside the section, after the section pages statement, so the viewer model
  starts the read instead (`viewerHoles.tsx` → `startShapeViewerPage`, the default state, through
  `inWave2`); `loadShapePage` is `cache()`d on the subject's primitives, so the hole gets that promise.
- **The hero completes on wave 1 alone** (`nominationReveal.pglite.ts`: `HeroRegion` and
  `BreadcrumbsRegion` before any wave-2 read answers; every wave-2 read sent as the entity answers).

### The bundle map: one statement per region group and tier, two waves per request (2026-10-20, folded 2026-10-21, two waves 2026-10-22)

Every read below is ONE SQL statement (one round trip), built from the owning service's builders
(`db/bundle.ts`, services playbook §4, "The data path"). Every page-load bundle takes the route's two
slugs and resolves the pair inside its own statement (`nominationKeys(ref)`,
`services/nominations/pairKeys.ts`; `NominationKeys`), so none waits for another's ids:
`startPageReads` (`_lib/firstWave.ts`, called by `generateMetadata` and every region) starts the entity
statement as wave 1 (`startWave1`) and every other read, each of which starts once it has settled
(`inWave2` in its loader; on a request render the live tier too, `inRequestRender()`); the viewer holes
start the viewer's statement before they await the model, beside the entity (`liveModel.ts`
`startNominationReads`). Ids (`NominationCore.ids`) are kept for Server Actions and writes. Cache keys are
the slugs (plus the limits), never viewer data. `nominationWaves.pglite.ts` holds an uncached first
visit to **2 waves, signed out and in** ("The waves" below) and the page's own statements per wave to
**[1, 4] signed out, [2, 5] signed in** (each wave fits the 10
connections a warm server keeps open, services playbook §4). Reads of one tier and key that land together share
one statement: the entity statement (core + the og:image facts) and the section pages statement (five
content-tier first pages). Parity with the reads before: `nominationBundles.pglite.ts` (incl. both
folded statements, part by part, against each part's runner and the frozen oracles),
`pledgeBeneficiary.pglite.ts`, `shareCards.pglite.ts`.

| Bundle (tier) | Service | Regions | Reads | Why grouped |
|---|---|---|---|---|
| entity (entity) | `getNominationPageEntity` (`loadNominationCore`, `loadNominationOgPage`) | hero, nav, head, page model, the 404 (`generateMetadata`); `og:image`, JSON-LD image | core: head row (podcast, nominee, metadata, switches) + votes count and first vote, share templates, sponsors, the first two hosts, distinct shares, public pledge totals; og facts (`nominationFactsColumns`): show and person rows, the pair's page row, whether it has a signature, share link alias, CTA config | everything the page decides from, and the og chain's page facts, under one key in one tier; the og part costs nothing at volume (below) |
| content (content) | `getNominationPageContent` | topic chips, Pulse, Champion, Supporters (cached lists), Featured Videos, head tags, footer (more voices, other shows), Dive deeper card | the sections bundle (`sectionsColumns`: statements + questions with totals, supporters all + featured with the signers' money flags as CTEs, videos; section and money switches read in the statement), the discovery footer (`discoveryColumns`, hidden pairs out), the first 6 approved links (`embeddedMediaQuery`) | one tier, one key (the slugs) |
| section pages (content) | `getNominationSectionPages` (`_lib/loaders/sectionPages.ts`) | the Pledges section and its causes (and `pledgeReady`), What People Are Saying, Shape the Conversation, Key Catalysts and Championed by, Updates | the beneficiary inputs (`beneficiaryColumns`: the pledging switch, both assignment tiers, the global default), the Voices first page (`voicesPageColumns`: media first then links, per-kind totals), Shape's default state (`topicRowsJson` + `topicTabCountsQuery`), catalysts (`catalystsQuery`: rows + rally counts + total), updates (`nominationUpdatesQuery`: rows + total) | five content-tier first pages under one key; each part's builder and mapper are its runner's and its swap action's; the sections land together below the fold |
| live (live) | `getNominationPageLive` (`loadNominationLive`, per request) | every live hole: count lines, Supporters and the vote card's list, the Pledges section and its board, the Pulse and Hub money lines | signature count, public pledge totals, supporters all + featured + commented with money flags, boost board, pledge leaderboard, per-cause totals, publishable pledge activity; the money switches read in the statement | every hole's model awaits the count anyway |
| activity (live) | `listPairActivity` | Pulse ticker, Champion Hub | each kind's newest rows on its own index, merged and cut in SQL, then named | heavier than the live bundle, so beside it |
| viewer (viewer) | `getNominationViewer` | every viewer hole | own signature, profile, signer stats, paid boost cents (while `boost_enabled`), the star | one viewer's own state; never cached or shared |

The layouts add one statement of site-wide reads (the footer's strip and constellation, the root
prefetch's saved-page picks: `getDiscoveryBundle`, [caching.md](../playbooks/caching.md) §4 "The App
Shell's site-wide reads"; 7 statements before 2026-10-21, `layoutWaves.pglite.ts`), cached
instance-wide after the first visit. Cold first visits, fresh probe deployments of 93209aa6b vs
the bundle (3 rounds, `scripts/first-visit.mjs`, fetch from Dhaka): hero 2171 / 2458 / 2476 vs 2225 / 2323 /
2349 ms, stream done 3108 / 2887 / 3157 vs 2697 / 2868 / 3013 ms (inside the ±300–500 ms cold noise; no
failed region, no EMAXCONN).

```mermaid
flowchart LR
    slugs[podcast slug + nominee slug] -- wave 1 --> entity["entity: core · og facts"]
    slugs -- wave 1, viewer hole + session --> viewer["viewer"]
    entity -. settled: wave 2 .-> content["content: sections · discovery · deep dive"]
    entity -. settled: wave 2 .-> pages["section pages: beneficiary · voices · Shape · catalysts · updates"]
    entity -. settled: wave 2, request render .-> live["live: count · lists + flags · boards · causes"]
    entity -. settled: wave 2, request render .-> activity["activity"]
    entity -. settled: wave 2, signed in, Shape shown .-> shapeV["Shape: the viewer's default page"]
```

Before (develop): core 2 waves (head, then 6 parallel queries, the pledge totals 1 more); sections 3
waves (`resolvePageIds`, 17 queries, then the flags' 2–4); discovery 2 waves; voices 4 queries;
catalysts 3 in 2 waves; updates 2. The sections bundle also read media, links, catalysts and updates
that no region rendered (their sections read their own lists): gone.

Waves of an uncached first visit (layouts + page + `generateMetadata`, `nominationWaves.pglite.ts`, by
the code's awaits): 4 (content-rich pair) and 9 (pledge pair) before; 1 signed out and 2 signed in
after; 2 and 3 since the two-wave rule (2026-10-22, "The waves" above). Statements in the first wave, 2026-10-21 (before → after the entity and section pages folds):

| First wave (cold instance, uncached) | signed out | signed in |
|---|---|---|
| the root and app layouts' reads (helper W's) | 7 | 7 |
| the page's instance-wide reads (saving switch, "You Might Also Enjoy"; cached for every page after an instance's first visit) | 2 | 2 |
| the page's own: before (core, og, content, beneficiary, voices, Shape, catalysts, updates, live, activity; + viewer) | 10 | 11 |
| the page's own: after (entity, content, section pages, live, activity; + viewer) | **5** | **6** |

On a warm instance only the page's own statements are sent: 5 (6) on the 10 connections production keeps
open (`KEEP_OPEN`), so none waits for a connection. A cold instance's first wave (14 / 15) still spills
past the pool of 10 into a second; the signed-in visit's second wave was the Shape section's viewer read
(its viewer hole: the rows with the viewer's upvotes, after the entity read hands it the pair); since the
two-wave rule it starts in wave 2 from the viewer model ("The waves" above). It stays out of wave 1 by design (2026-10-22, the engineer). Shape paints below the fold at 390 and 1440 px (after the hero, the pulse and the
sections above it), so folding it into the first-wave viewer statement would add below-the-fold work to the
top's wave. Every viewer read that paints the top (the nav's star and bolt, the hero's `?ref=` links, the
rail's vote card) is in the first wave's viewer statement.

EXPLAIN (ANALYZE) at production volume (2026-10-21; demo + live seed, the rich pair scaled to 20k
signatures, `scale.ts`; median of 5, DB time; no sequential scan with `enable_seqscan=off` except the
core's existing `custom_share_templates` read): core 21.9 ms + og page 12.2 ms (2 statements) → entity
25.0 ms (1; core alone 25.1 in the same run): the og facts' pair check is an `exists` now (it counted
every signature: 12.2 → 0.13 ms), so the hero's statement is not slower. Beneficiary 0.4 + voices 2.0 +
Shape 15.2 + catalysts 0.3 + updates 0.6 ms (5 statements) → section pages 21.3 ms (1): the parts that
were fast alone (catalysts, updates, the cause) now answer with Shape's.

Measured locally (2026-10-20): the live client (node-postgres, pool 10, warm) against PGlite behind a
60 ms-RTT TCP proxy, the demo's largest pair, every section on, median of 5. "Before" is the frozen
oracle (the reads as they were), counted per statement sent:

| Read | Before: statements / ms | After: statements / ms |
|---|---|---|
| core | 7 / 217 | 1 / 94 |
| sections | 20 / 452 | 1 / 94 |
| discovery | 3 / 142 | 1 / 78 |
| voices page | 4 / 80 | 1 / 65 |
| catalysts | 3 / 142 | 1 / 78 |
| updates | 2 / 64 | 1 / 68 |

Every read and write of a request, integrated (2026-10-20, same harness: the live client, pool 10,
warm, PGlite behind a 60 ms-RTT proxy, the live seed's richest pair; statements / median wall ms of 5):

| Step | Before | After |
|---|---|---|
| every live read of one request | 32 / 567 | 2 / 93 |
| viewer: all holes | 12 / 279 | 1 / 92 |
| action: supporters All page 2 | 17 / 438 | 1 / 90 |
| action: supporters Comments tab | 9 / 334 | 1 / 82 |
| action: supporters Boosting tab | 7 / 268 | 1 / 83 |
| action: supporters Pledging tab | 7 / 335 | 1 / 84 |
| action: vote card sort | 19 / 455 | 1 / 89 |
| action: voices Show more | 7 / 207 | 1 / 82 |
| action: Shape tab / sort | 5 / 218 | 1 / 81 |
| action: catalysts Show more | 6 / 300 | 1 / 83 |
| action: updates Show more | 5 / 203 | 1 / 67 |
| action: activity dialog | 7 / 216 | 1 / 68 |
| write: a new vote (resolvePair + the vote) | 8 / 519 | 6 / 376 (the pair's lock: 3 of them) |
| write: a repeat vote | 5 / 326 | 3 / 166 |
| write: topic upvote + remove | 3 / 201 | 2 / 144 |
| write: star + unstar | 4 / 265 | 2 / 151 |
| write: catalyst rally | 3 / 198 | 1 / 74 |
| write: page view | 1 / 64 | 1 / 77 |

On Vercel (read-only, 2026-10-20): JRE × Saylor, warm hits, signed out, 9 alternating GETs from Dhaka, the PR's
preview against develop's tip (the `perf/visited-page-navigation` preview): first byte 0.37 vs 0.39 s (median), the
whole stream (its last live hole) 1.35 vs 1.46 s, 600 vs 658 kB. The rest of the wait is the function's region
(iad1, the database in us-west-1: about 60 ms a round trip) and the render, not the query count.
| live: model counts (count + pledge totals) | 2 / 64 | in the live bundle |
| live: supporter lists + comments (flags) | 14 / 224 + 216 | in the live bundle |
| live: boost board (10) | 4 / 153 (slugs) | in the live bundle; by ids alone 1 / 67 |
| live: pledge board (7) | 4 / 210 (slugs) | in the live bundle; by ids alone 1 / 67 |
| live: pledge activity, per-cause totals | 1 / 70, 1 / 63 | in the live bundle |
| live bundle | (the rows above) | 1 / 99 |
| activity marquee (10) | 6 / 158 | 1 / 70 |
| every live read of one request | 32 / 567 | 2 / 98 (live bundle ∥ activity) |

At volume (`SCALE=1`: 40k signatures, 3k boosts on the pair; EXPLAIN ANALYZE, DB time): live bundle
22 statements / 29.7 ms → 1 / 25.3 ms; boost board 4 / 4.9 ms → 1 / 2.3 ms; the activity marquee 6 /
25.6 ms → 1 / 26.3 ms, both dominated by the same scan of the pair's public signatures for the vote
kind (an index proposal under Tech debt). Parity for the live tier: `nominationLive.pglite.ts` (frozen
`_oracle/live.ts`, F's `_oracle/activity.ts`) and `nominationLiveParity.pglite.ts`.

### The Server Actions: one statement each (2026-10-20)

A section's swap (tab, sort, page), the activity dialog and the carousel's next slides read ONE
statement each, by the ids the page bound them to, never a slug, the page model or a bundle again.

- **Bound target** (`_lib/swapView.ts` `SwapTarget`): the pair's ids, the route slugs, the handle
  and `pledgeReady`, from the page's own model (`swapTarget(model)`). The client could alter it, so
  the statement carries the pair's **gate** (`services/nominations` `pairGateQuery`: a nomination
  exists, `hidden`, the show's boost switch, the nomination's pledging switch, the page config) and
  the action re-decides from it (`decide`): no nomination or a hidden page this viewer may not see
  renders nothing (the session and the manager read only for a hidden pair); `pledgeReady` can only
  narrow (bound ∧ switch ∧ deployment); money flags are read over the page's signers and kept only
  where the switch is on. The slugs and handle only shape this client's own links and labels.
- **Reads** (`services/nominations/swaps.ts`), each the owning service's builders beside the gate:
  catalysts (`catalystsQuery`), updates (`nominationUpdatesQuery`), voices (`voicesPageColumns`),
  shape (`topicRowsJson` + `topicTabCountsQuery`; the shared body's per-request path, also the viewer
  hole, is `readTopicsPage`, 2 → 1), Supporters (the active list via `supporterPagesBundle`, All's
  and Featured's totals via `supportersCount`, videos, and only the tab's board), the vote card (All,
  both boards), the activity dialog (boost list, pledge activity). Trending nominees is grouped in SQL
  (`pageRecentlyVotedNominations`, was 3000 rows to JS then 3 lookups) and the slides action reads
  only its slice.
- **Bodies render from the rows they are handed** (`CatalystsBody`, `UpdatesBody`, `SupportersBody` +
  `SupportersSources`, `VoteCardSupportersList`, `VoicesBody`/`ShapeSectionBody` `data`), so first
  paint and the swap are one renderer.

Measured locally (2026-10-20), as above (60 ms RTT, demo's largest pair, cold instance: plain
`use cache` misses, the Vercel norm). Before = the action's whole path on the base (gate by slugs,
the page model's core, beneficiary and saving switch, the live counts, then the body's reads):

| Action | Before: statements / ms | After: statements / ms |
|---|---|---|
| Supporters tab (all p2 / comments / boosting / pledging / media) | 42–48 / 1017–1217 | 1 / 69–80 |
| Vote card sort | 50 / 1182 | 1 / 76 |
| Catalysts page 2 | 17 / 754 | 1 / 64 |
| Updates page 2 | 16 / 667 | 1 / 63 |
| Voices page 2 | 16 / 666 | 1 / 64 |
| Shape tab / sort | 16 / 669 | 1 / 80 |
| Activity dialog | 18 / 670 | 1 / 79 |
| Trending slides | 4 / 131 | 1 / 64 |

EXPLAIN at scale (`scratchpad/explain`, SCALE=1, the rich pair at 20k signatures): no sequential scan
left with `enable_seqscan=off`; Supporters / vote card 10–14 ms, dominated by the totals and the boost
summary over the scaled pair; the gate's `exists` stops at the first signature. Parity:
`services/__tests__/pglite/nominationSwaps.pglite.ts` (every demo pair + the live seed, both drivers).
Pages are "first N·size" (the UI re-renders 1..N), so keyset paging buys nothing here; it fits an
append-only list (the fan activity feed).

### The head (parity with the Pages route)

`generateMetadata` answers `missing` from the gate alone ("Not found"), then awaits only what its
fields use ([page.md](../playbooks/page.md) §10): the entity model (`core` alone, never the page
model's cause and saving reads), then `sections` (degrading to `null`) beside the og:image chain,
which starts from `core`. The same `cache()`d promises `startPageReads` already started, so the head
adds no read. `searchParams` is read for the og:image's `?t=` only. The JSON-LD awaits the same two
reads side by side and, without a `?t=`, shares the head's og read (`loadOgImage`, `cache()`d). Browsers get it streamed. HTML-limited bots wait for it, as they waited for the Pages
route's whole `getServerSideProps`. `unavailable` defers to `core`, as the 404 does. The
builders are pure, copied from the Pages route into `lib/nomination/seo.ts` (the Pages copies
stay; a test transpiles them and checks ours against theirs) and assembled in `_lib/metadata.ts`.

| Field | Source |
|---|---|
| title | `metadata.custom_title` → `${custom} \| dLogos`, else `Get <name> on <podcast> \| dLogos` (`core`) |
| description | vote count + bot-only pledge sentence (`core.pledgeStats`, when pledging is on) + 100 chars of the show's description |
| keywords | name/podcast set + nominee handle + first-page topic and question titles (`sections`) |
| canonical, og:url, twitter/al URLs | `SITE_URL/podcasts/<podcast slug>/guests/<nominee slug>` |
| og:image (+ secure_url, 1200×630, alt, image/jpeg), twitter:image | `loadOgImage` (`app/_shared/share/ogImage.ts`, the registry's chain: `?t=` token or custom slot → SEO default → hero slot 1 → `nomination.default` → avatar → logo; each image HEAD-checked, entity cache) |
| Share images (the nomination's, the show's and the speaker's defaults) | `ShareImageGate` (`app/_shared/share/`): resolves each image's key and hands missing ones to the draw route (share-cards architecture) |
| og:type article, article:section / modified_time / tag | fixed section; latest of podcast, first vote and topic `updated_at`; 5 topics + 5 questions |
| twitter:creator | `@<nominee handle>`, else `@dLogosxyz` |
| robots | `index, follow, max-image-preview:large`; a hidden page (admins only) is `noindex, nofollow` |
| theme-color | page `viewport` export, `#826bff` (merges per key with the root's) |
| JSON-LD | `_components/NominationJsonLd.tsx` in the body, streamed: `GuestSEOHead`'s graph (WebPage + breadcrumb, Person, VoteAction, PodcastSeries, topics `ItemList`) |

Not carried over: `<meta name="title">` and `og:image:url` (duplicates of `<title>` / `og:image`),
and `twitter:url` (not a card tag; setting it would need `other`, which replaces the root's
`other`). A failed `sections` read drops keywords, tags and the topic list, not the head.

**Legacy handle URLs render in place.** Before the wave, `resolveNomineeSlug`
(`_lib/loaders.ts`, `cache()`d so `generateMetadata` and the page share it) turns the
segment into the nominee slug. A segment with a `-` is a slug and costs nothing. One without
(`/guests/sama`) is a handle: a single `profiles` read selecting only `slug`, awaited before
anything else fires. An unknown handle 404s there. A known one renders exactly as its slug
URL, and `islands/CanonicalGuestSegment` swaps the address bar with the native
`history.replaceState` (synced into the router). There's no redirect, so there's no second
round trip.

### Develop parity port (2026-09-29, `d81bcabee..b45e457f8`; 2026-09-30, `..origin/develop`)

What the Pages route gained on develop, and where it lives here (feature doc:
[nomination-champion-hub.md](../features/champion-hub/architecture.md)):

| Pages change | App Router |
|---|---|
| Progress banner above the hero | `islands/ProgressBanner` (renders after mount; a same-height placeholder on the server), mounted by `champion/slots.tsx` `ProgressBannerSlot` behind its own Suspense |
| Champion Hub: rail card (replaced the Rally Toolkit, deleted), section above Supporters, modal; no follow act (2026-09-29) | `champion/ChampionHubCard.tsx` + `ChampionHubSection.tsx` (server markup; acts are links to the page's flow hrefs (`ChampionHubData.flowHrefs`), in-page anchors, shares through the chokepoint; the modal's flow acts are links that close it as they go); the modal is `islands/dialogs/ChampionHubDialog` (`dialog("champion-hub")`, data as `data-hub`) in the welcome's classic layout: the pair marks, number tiles, "Ways to help" tiles and one gold call for `nextChampionAction` (`PairMark` / `ACT_TINTS` live in `app/_shared/welcome/welcomeMarks.tsx`, so the Hub's lazy chunk skips the welcome shell). One `ChampionHubData` per request (`_lib/championHub.ts`); the section is not a registry section (`sectionRegistry.tsx` renders it before `supporters`, no nav pill) |
| Welcome modal (two designs, inviter); the strip loops with no gap, the footer keeps only "Look around first" | `islands/WelcomeHost` (the gate; lazily loads the shared shell `app/_shared/welcome/`, which the podcast and speaker welcomes share); rules in `lib/welcome/` (`marqueeLoop`); inviter is the public inviter route |
| The vote card's supporters list (2026-09-28): the order in its header, a rotating list, the rail's Supporters box gone, `VOTE_CARD_SURFACE` / `VOTE_CARD_PADDING` | `rail/VoteCardSupporters.tsx` in `rail/SignFormCard.tsx` (both card states, both mounts), the original's look: the title names the order, a native select offers Recent / Top boosters / Top backers (backers only with pledging on, `railSupporterSorts`), rows are `buildRailSupporters` (the original's `supporterRows`: public signatures + boosts + pledge board, max 6) with one line under the name (`supporterDetail`: "Voter #N" on Recent, else the amount). A voter's money is stamped with its own time, never the vote's: the signer flags carry each signer's latest pledge `created_at` and boost `paid_at` (`pledged_at` / `boosted_at`, BLD-2578), read by the flag builders (`boostedCentsQuery`, `pledgedCentsQuery`) inside the supporter lists' statement (`supporterPagesBundle`), no read of their own. Server-driven: the select is `data-swap-select`, so the order is `?supporters_sort=` + `SwapRegion` + `loadVoteCardSupportersBody`; the rotation (three rows, one step per 1.2s, held under pointer/focus, off under reduced motion) is the one leaf `islands/SupportersRotator`, around server rows. The rail does not scroll here, so the card's shadow was never clipped; the rail takes `space-y-14` so the next card clears it |
| The rail as its own scroller (2026-10-08): sticks under the section nav, capped to the window below it, scrolls under the pointer with no visible scrollbar; padded for the vote card's shadow. Replaced `islands/RailSticky` (2026-10-07), which let a tall rail ride the page and hid the card's top on the way back up | `rail/RailScroller.tsx` |
| Updates timeline | `sections/UpdatesSection.tsx` |
| Topics & Questions: one section with the podcast page (subject = the pair), pill tabs, numbered rows | `app/_shared/sections/shape` (`sections/ShapeSection.tsx` binds it) |
| Supporters in the page's look: section pill tabs (`primitives/pillTabs`), pill search, ink hairline rows | `sections/SupportersSection.tsx` |
| Nav bolt outline until boosted | `sections/SectionNav.tsx` (`boostCents` of the viewer bundle, `getNominationViewer`) |
| Voices: every platform as an icon, "+" empty states | `app/_shared/sections/voices` `display` |
| Live band (page play) | `sections/PulseSection.tsx`: the shared `app/_shared/sections/play/LiveBand` under the stats card (or alone), votes read "voted", "All activity" opens the activity dialog; the ticker left the card ([page-play.md](../features/page-play/architecture.md)) |

Signed-out fans whose vote is only in localStorage are recovered for the Hub parts too
(`recoverVotedPart` parts `hub` / `hub-card`); the banner and the welcome read the same keys.
Deviations: "Pick a share card" jumps without the glimmer; the bolt/Hub read the viewer's boost
from the server only (see tech-debt).

"View as a fan" (develop `0060f6a1f`) needs nothing page-side: this page paints no admin
controls on the server (no `isAdmin` on the model), the Admin Hub button and the welcome's "never
for an admin" read `useIsAdmin`, which honours the mode, and the hidden-page gate keeps reading
the real admin (access, not controls), as the original's does.

### Trade-offs

- **The 404 lives in `generateMetadata`** (the cheap gate, `loadNominationGate`): a real 404 for
  HTML-limited bots, which wait for metadata; 200 + `noindex` for a browser, whose hero region
  calls `notFound()` too. There is no page-wide fallback and no route-level `loading.tsx` (it
  made unknown nominations 200 + `noindex` for everyone until 2026-09-24): the static frame and
  each region's own skeleton are the loading UI.
- **Server markup is paid twice** (HTML + RSC payload) — inherent to the App Router, not
  fixed in Next 15/16. Mitigations: render only the visible state (pillar 3), minimal
  marquee copies, `<symbol>`/`<use>` for the hexagon outline, ticker icons and the
  `BlinkerArrow` chevrons (server copy in `primitives/BlinkerArrow.tsx`), fixed-size
  avatar images, CSS-module classes for repeated rows/cards (`*.module.css`, dark via
  `:global(.dark)`). Our HTML markup alone is now smaller than the Pages route's; the
  RSC copy is the remaining overhead (see Measurements).
- **Tabs / sorts / paging round-trip**: a tap shows a skeleton (or dims for paging) while
  the server renders that state (the Pages route preloads every tab and switches instantly).
- **One page size for every device** (catalysts 12, the activity feed 10): the saved page is
  the same for every visitor, so no list reads the User-Agent.
- **React outlines every region** (see Working notes): the saved HTML carries each cached
  region's content, but in a hidden segment that React's inline script moves into place.
  Readers without JavaScript see the frame and the skeletons.
- **CSS approximations of JS behaviour** (disclosed in `docs/tech-debt.md`): marquee
  width and "show more" overflow are estimated server-side; carousels have no autoplay;
  a proxy-returned placeholder image can draw over initials (no `onLoad` check).

### Feedback & improvements (lessons from the parity pass)

- **A default state must never depend on `:has()`.** Chromium can leave a `:has()`
  rule unapplied for elements that arrive via Suspense streaming until the input is
  toggled. Default visibility/active styles are plain classes; `:has()` only switches
  away from the default. Radios go first in DOM order, in a `[hidden]` wrapper.
- **`overflow-x: hidden` on `<html>` AND `<body>` breaks every sticky element** in the
  App Router tree (body becomes a non-scrolling scroll container). `app/layout.tsx` sets
  `overflow-x-clip` on `<body>`; the Pages app scrolls in its own container and never hit it.
- **tailwind-merge drops `leading-*` placed before a font-size class** — keep the
  canonical order (`text-[22px] … leading-[1.15]`) or don't `cn()` it.
- **Lone UTF-16 surrogates** (emoji names sliced with `[0]`) cause hydration mismatches
  (HTML encoder vs RSC payload); initials go through `_lib/text.ts` `wellFormed`.
- **`content-visibility: auto` moves scroll targets** as sections paint; programmatic
  scrolls lay them out first (the Pages route's force-mount, in CSS).
- **Cross-router links:** a `next/link` to a Pages route prefetches `?_rsc` and 404s;
  use `<a>` or `prefetch={false}`.
- **Site-wide, non-personal reads are cached** even on a dynamic route: recent votes
  (`unstable_cache`, 60s) was the response's 2.6–5.4s tail.
- Open: RPC re-bundling after Phase 3 (per-key `bytes` in `[nomination:q]` logs);
  RPC fixes for media/links gating + submitter + video voter shape (currently in TS
  loaders); more CSS-module trimming (Related, Supporters rows, SectionNav).
- Shape's Top votes sort is the original's votes-only comparator again (it moved to
  `app/_shared/sections/shape` for the podcast page); the port's recency tie-break had
  reordered equal-vote rows.
- Shape is the podcast page's section with the pair as subject (product owner, 2026-09-30): its
  default sort is now Top votes (was Most recent), counts are the pair's true totals (head
  counts, not the loaded lengths), and Show more reads past row 50. Supporters wears the page's
  pill tabs and ink hairline rows instead of the underline bar and grey rows.
- The canonical "Nomination created on" uses the earliest of the *loaded* signatures page;
  ours uses the nomination's real first vote (`first_vote_at`) — dates can differ.

### Measurements (2026-09-22, local prod build, staging data, signed out)

| | RSC route | Pages route |
|---|---|---|
| First-load JS | 203 kB | 993 kB |
| Document, gzip (rich / sparse nomination) | ~93 kB / ~61 kB (was ~168 / ~98) | ~59 kB / ~42 kB |
| Document, brotli q5 (rich / sparse) | ~58 kB / ~38 kB | ~44 kB / ~29 kB |
| of which markup (rich, gzip) / RSC payload | 47 kB / 53 kB | 44 kB / 15 kB (`__NEXT_DATA__`) |
| TTFB (typical) | 0.3–0.7 s | 0.6–2.2 s |
| Section heights at 390/768/1440 | match (diffs: images, animation phase, font swap) | — |

Chrome is a stand-in (Phase 2) and every number must say so.

### Strengths & weaknesses

**Strengths:** ~5× less JS; server-first data with correct 404s; crawler-complete HTML;
real writes through existing chokepoints; structural parity verified by diff.

**Weaknesses:** the RSC copy of the markup (~1.3–1.6× the Pages document compressed); interactions that were JS (autoplay,
measured overflow, native share detection) are approximated or dropped; tab/sort/page switches
round-trip; inline admin tooling is not on this page — an admin gets the lazy Admin Hub button
last in the section nav (finalization F3).

## Working notes

### Live parts (2026-10-21)

Each live hole awaits only the live parts it renders (`data.tally()`, the lists, the boards, the
feed, the viewer's row); the live model awaits none. Measured per region (last `$RC`/`$RS` of each
region's boundary):

- **Demo build, 60 ms per statement, pool 10, the live statement slowed by 400 ms** (throwaway probe,
  5 pairs × 3 visits): signed in, 4 boundaries that render no live part (the click host, the mobile
  vote bar and the viewer spots that still built the live model) moved from the live statement's
  burst (~550 ms) to the cached wave (~130 ms); signed out, 1 (the mobile vote bar). Every hole that
  renders a live part still lands with the statement, as designed (one statement).
- **Previews (iad1 → us-west-1, 6 pairs × 3 visits from Dhaka), signed out**: the live regions'
  median reveal after the hero (first visit) 174–194 ms before, 182–207 ms after; on the saved page
  968–1083 ms after first byte before, 1046–1054 ms after (noise: Dhaka to bom1). Signed out every
  live region renders a part of the one live statement, so they still reveal together: the burst is
  that statement's own latency, not an await chain.
- Splitting the statement (counts, boost board and pledge activity for the banner, the pulse and the
  Hub; the supporter lists, pledge board and per-cause totals for the vote card, Supporters and
  Pledges) would add a statement to the page's own first wave (5 of the 10 connections kept open since 2026-10-21; it was 10 of 10 then, 19–21 statements with the layouts,
  `nominationWaves.pglite.ts`). Not done: it needs the parts' production cost first (an `EXPLAIN` of
  `getNominationPageLive` at production volume, per part).


### Develop merge (2026-10-15): what develop added to this page

- **Featured-video permalink.** Each Featured Videos tile carries a copy-link button (`CopyVideoLinkButton`,
  through the share chokepoint as `share_v1:content_share`, `contentType: video`) for
  `…?video=<id>` (`_lib/videoPermalink.ts`); `ActionHost` opens that video's dialog on arrival.
- **Championed by** under the hero: champions only (claimed, or marked by ops: `supported`), faces linking to
  their catalyst page `/c/<handle>` through `SiteLink` (docs/routes/catalyst-claim.md); `catalyst_path` and
  `claimed_at` come with each catalyst row (`services/catalysts` `listCatalysts`).
- **Pledging per nomination, on by default.** The core read applies `nomination_pledge_enabled`'s rule in
  Drizzle (`nominationPledgeEnabled`: the nomination's own `podcast_nomination_metadata.pledge_enabled`, else the
  show's JSON-boolean switch, else `app_configs.pledge_enabled_by_default`), so `core.pledgeEnabled` and the
  pledged-signer flags follow it; content tier, so a switch shows within its five minutes.
- **Cause sheet.** A cause's full description opens in a sheet from the Pledges section (`pledges/CauseSheet.tsx`,
  markdown stripped by `causeDescription.ts`), with the cause backdrops.
- **Rail tooltips** (Pledge, Boost) anchor to their own button so they stay inside the rail.

### Footer payload (2026-10-14)

Local `next build` + `next start`, signed out; flight = the inline RSC text; footer copies = `data-site-footer` in the flight; brotli of the HTML at quality 11. Cause and fix: `docs/features/site-footer/architecture.md`. Measured on the prerendered pair (JRE × Saylor), two payloads (`cachedNavigations`, accepted), one footer each after.

| JRE × Saylor | Before | After |
|---|---|---|
| HTML raw / brotli | 2,769 / 96.0 kB | 2,169 / 93.3 kB |
| Flight (both payloads) | 1,937 kB | 1,398 kB |
| Footer copies in the flight (in the HTML) | 6 (1) | 2 (1) |

### Reveal order: each region on its own read (2026-10-21)

Before, every cached region began with `await loadNominationPageModel` (core, then the cause and the
saving switch), the section list awaited every usually-empty section's read (`presentSections`:
catalysts, updates, the content bundle) before rendering any, and every live hole awaited the live
model (the whole live statement): the regions revealed in three bursts, each after its slowest gate.
Now each region awaits only what it renders (page playbook §2):

| Region | Awaits | Before |
|---|---|---|
| hero, breadcrumbs, head, pulse frame, side effects, section list | the entity statement (`core`; the og facts ride along); the hero's chip and "Championed by" are nested boundaries on content / section pages | core + cause + saving switch; the list also catalysts, updates, content |
| nav, entity skeleton fit, click host | `core` + `pledgeReady` (its Pledges pill and button, the pledges slot): the section pages statement (the cause) + the saving switch | same |
| context, sponsor, featured videos, deep dive, related, share | `core` + its own read (content bundle for videos, links, discovery) | the whole list's gate |
| voices, shape, catalysts, updates | the section pages statement (all five first pages, one statement: accepted 2026-10-21, they land together below the fold) + `pledgeReady` (bound into the swap target), inside its own boundary | its own read; before that the whole list's gate |
| catalysts / updates presence, Pledges presence | the section pages statement (`Present`), behind its slot's skeleton | its own read; before that the whole list's gate |
| deep dive / related presence | the content bundle (`Present`), behind its slot's skeleton | the whole list's gate |
| banner, vote card, Hub, pulse numbers, supporters, pledges | the live parts each renders (M2: `data.tally()`, lists, boards) + the content bundle where it shows voters | the whole live statement + the page model |
| viewer holes (star, bolt, hero `?ref=`, video prompt, click host) | the session + the viewer read (M3; the click host also `pledgeReady`) | the live model |
| pulse numbers | the live entity model: the tally, the activity feed, the content bundle (M2) | the live model + the page model |

Wave order (`_lib/firstWave.ts`): entity, live, content, section pages (the cause, which the nav's
pledging decision needs, and the sections' first pages), the saving switch, activity, the site-wide list.
Five statements of the page's own (six signed in) since 2026-10-21, so on a warm server nothing spills.

Checks: `nominationReveal.pglite.ts` (each tier's round trip set apart: the entity statement 500, the
section pages statement + saving switch 1100, live 1700, viewer 2300 ms) — HeroRegion,
BreadcrumbsRegion, HeadRegion, SectionsRegion and the context, sponsor, featured videos and related
sections complete at 522-532 ms (before M: 1420), the nav and the voices, shape and catalysts sections
at the section pages statement (1154-1170), the live holes at the live read, the viewer's at the viewer
read (2026-10-21, after the folds).
`npm run check:reveal` reads the same from a real stream. `nominationWaves.pglite.ts` measures a visit
with a late answer (machine load) again, up to three times, and counts only an exact one; its budgets
are unchanged.

Measured on Vercel (read-only, uncached first visits from Dhaka, fresh pairs, the #2555 preview vs this
branch's, 8 pairs each, ms after the resumed render's first chunk, median): before, hero 188, the
section list 194 (context) to 375 (voices, shape), banner 191, vote card 373; after, hero 190,
context 195, voices 196, shape 198, banner 369, vote card 378, related and featured videos 376. A
server timeline (a throwaway probe branch, never merged) shows why bursts remain: on an instance whose
pool emptied, every read waits 76–204 ms for its connection (ten opened at once), then `core`, the
sections' first pages and the cause answer together (115–215 ms); the live statement (227–976 ms) and
the content bundle (283–940 ms) are the slow ones, and the regions that render them (the vote card,
banner, Hub, pulse numbers, supporters, featured videos, related) reveal when they land. Production
(`dlogos.xyz`, whole page per request) sends the hero with its first byte at 0.94–1.22 s; a first visit
here shows the shell at 0.6–0.8 s and the hero at 1.1–2.3 s (the resumed render starts 0.7–1.1 s after
the shell). Proposals (tech debt below): split the content bundle so the vote card's voters do not
wait for discovery; keep the pool's connections across idle gaps.

### No proxy ahead of the page (2026-10-21)

The nomination page is outside the proxy's matcher ([auth playbook](../features/auth/playbook.md)
"The proxy"): no function runs before the CDN answers. Measured on two fresh preview deployments of
the same staging infra (Dhaka, R's `first-visit.mjs` and Q's `check:reveal`; before = 7f3dba3eb,
after = the proxy split), medians:

| | before | after |
|---|---|---|
| Cold first request (fetch): first byte / hero | 3038 / 5761 ms | 1423 / 4043 ms |
| Fresh pair, fetch: first byte / hero | 886 / 1867 ms | 604 / 1541 ms |
| Fresh pair, browser 1440 / 390: first byte | 649 / 594 ms | 382 / 369 ms |
| Fresh pair, browser 1440 / 390: hero | 1655 / 1688 ms | 1701 / 1626 ms |
| check:reveal fallback shell: headers / hero (4 pairs) | 533 / 1629 ms | 320 / 1371 ms |
| Saved page (HIT): headers = hero, first flush (4 pairs) | 589 ms | 395 ms |

The first byte gains 200–270 ms everywhere and the saved page's hero 195 ms (it is in the first
flush). On a fallback shell the shell-to-hero gap stays about 1.0–1.1 s: the proxy ran once ahead of
both the shell and the resume, so its removal moves both earlier; what is left of the gap is the
resume itself (other agents' work).

### Payload (2026-10-20)

Every resume re-renders and re-sends the page's whole RSC payload (twice: the page's and the embedded
runtime prefetch, `docs/tech-debt.md`), so what the flight carries is paid in function CPU, transfer
and parse on every visit. The rendered output did not change (same text and elements; skeleton
geometry and CLS identical to before at 1440/390, signed out and in). What was cut:

- **Bones as one class** (`SectionSkeleton.module.css`): ~830 skeleton bones in the two payloads each
  carried a 53-character tint + pulse string and a `"style":"$undefined"`.
- **One boundary per viewer hole**: the banner, both vote cards, the mobile bar, the Hub card, the
  Champion Hub and the welcome had a `<Suspense>` inside their `ViewerSlot` with the slot's own
  skeleton (7 boundaries, each skeleton sent and streamed twice).
- **Same object, sent once** (page.md §9): a slot's signed-out default (`SignedOutDefault`; the Shape
  body was in the payload twice), each section skeleton (list fallback and section fallback), the
  banner's and welcome's activities and Hub data, the two vote cards' supporters list, the ticker's
  copies, the cards' arrow, the promo placeholders.
- **A tweet's copy button gets its four fields**, not the whole tweet (~3.6 kB a tweet).

Measured with a flight analyzer (decode `self.__next_f`, split the embedded stream, walk the rows by
section, count duplicated subtrees ≥ 400 B), warm saved page, signed out:

| JRE × Saylor, preview (real data), develop-merged branch vs same + G | Before | After |
|---|---|---|
| HTML raw / gzip / brotli | 1,980 / 282 / 195 kB | 1,688 / 262 / 180 kB |
| Inline flight (decoded) / of it the embedded prefetch | 1,251 / 539 kB | 1,013 / 442 kB |
| Page payload alone (per resume, without the prefetch) | 713 kB | 571 kB |
| Duplicated subtrees in the flight | 265 kB | 76 kB |
| Boundaries (`$RC`) / streamed segments (`S:`) | 47 / 110 | 40 / 84 |
| Hydration, 4× CPU, 1440 (task / script, median of 10) | 3.96 / 0.88 s | 3.86 / 0.87 s |

| JRE × Carmack, local demo build | Before | After |
|---|---|---|
| HTML raw / gzip | 1,296 / 175 kB | 1,087 / 164 kB |
| Inline flight / embedded prefetch | 811 / 338 kB | 644 / 271 kB |
| Duplicated subtrees | 172 kB | 35 kB |
| Boundaries / segments | 39 / 41 | 36 / 38 |

Hydration time did not move: it follows the DOM, which is the same. Left (proposals, not done here):
the embedded prefetch (the largest item, a site-wide switch), the shell's own payload (the footer's
rider pool and strip, the closed mobile menu's rows: `docs/tech-debt.md`), the marquee's DOM copies,
the hover cards' data (`FeedHover`, loaded with the page), the `?promo=1` sponsor variant (hidden but
in every payload; one hole that renders it only when asked would drop it).

### Email-only vote on an existing account (2026-10-14)

- `VoteForm`'s Vote with a typed email that already has a profile mints no shallow identity: the
  server sent that address its email code, and `SignInDialog` opens on the code step
  (`codeSentTo`); once the code checks out the quick flow opens as that profile. A new email signs
  in as before. [Auth playbook](../features/auth/playbook.md#the-email-only-sign-in).

### The viewer's own state: server viewer holes (PR 12)

- The live regions render the signed-out version (`loadLiveModel(..., null)`); each region that
  shows the viewer's own state sits in a `ViewerSlot` (`NominationBody`, `app/_shared/lib/viewer/slots.tsx`),
  a `<Suspense>` whose hole reads the session on the server and streams the visitor's version in
  the same response: `action-host` and `welcome` (nothing while pending), `banner`,
  `vote-card-mobile`, `vote-card-rail`, `hub-card`, `champion-hub` (each region's skeleton),
  `mobile-sticky` (nothing; out of the flow), `star`, `boost`, `video-prompt`, `shape` (the
  default, invisible), `hero-share` (the default stays: only its `?ref=` differs).
  `nominationViewerHoles` (`_lib/viewerHoles.tsx`) renders the same regions with `live.viewer`
  set. The click host takes `isSignedIn` from its hole. Each hole awaits only its own tier
  ([page.md](../playbooks/page.md) §2): one viewer model per request (`cache()`: the entity model,
  for the hidden gate and the facts a spot shows, beside the viewer read, which starts at the first
  hole the session answers). The click host, star, bolt and video prompt render from it and never
  await the live counts; the click host and the bolt also await the page model (`flowCtx`). The
  live regions (banner, vote cards, mobile bar, Hub) render whole, so they await the counts they show. Section swap actions `guard` their bound
  slugs and state (per-IP `nomination-section-swap`), re-read the pair (`getNominationGate`: a hidden
  pair renders only for an admin or the show's manager) and pass the session they read
  (`loadRequestModel(target, viewer)`).
- A hidden page is a 404 in every render, `generateMetadata` included. `not-found.tsx` holds
  `HiddenPreview`: signed in, it asks `loadHiddenNominationPreview`, which authorizes (admin or
  the show's manager) and returns the page (`NominationBody` with the viewer) in place of the 404.
  Its head is the site 404's (`NOT_FOUND_METADATA`, "Page not found | dLogos", `noindex`): Next
  takes a 404's metadata from the deepest `not-found`, which had none until 2026-10-15 (an empty
  `<title>`, no `noindex` on the browser's 200). A browser may log React #419 here, harmless
  ([page.md](../playbooks/page.md) §10).
- `generateMetadata` reads no user agent and no cookie (the share image comes from the stored
  cards, `services/shareCards`).

**Architecture v2 pilot (PR 6, 2026-10-09).**

- **The gate is a Drizzle service** (`services/nominations/gate.ts`): one round trip (both slugs,
  the signature count and `page_config.hidden` as correlated subqueries), cached in the entity
  tier; a miss is held seconds. `generateMetadata` calls `notFound()` on a missing gate or an unknown
  handle: Twitterbot and GPTBot get 404, a browser 200 + `noindex` (the hero region 404s too).
- **Saved pages.** `generateStaticParams` returns `SAVED_PAGES.nomination.params()`: the most-voted
  pair, picked at build, or the not-found sample when the pick fails (caching playbook §4).
- **Server-side capture.** The favorite toggle's `nominations_v1:favorite_toggle` is captured by
  `withCapture` in the action.

**Frame first (follow-up, 2026-10-09).** The pilot wrapped the whole route body in one Suspense
under a page skeleton; its fallback was the saved page and no section showed its own skeleton.
Now `page.tsx` is a synchronous static frame and every region is its own boundary that awaits
`params` inside it (`_components/regions.tsx`):

| Region | Tier | Boundary (fallback) |
|---|---|---|
| Section nav: frame, progress line | static | none |
| Back link | static (params) | the `/podcasts` link |
| Nav pills and buttons | entity, cached | `nav` skeleton |
| Favourite star, boost bolt | viewer slot | the unfilled icon (invisible while a signed-in viewer waits) |
| Progress banner | live hole in a viewer slot | `banner` placeholder |
| Hero (+ presenting sponsor; "to discuss" chip and "Championed by" row nested, content tier) | entity, cached | `hero` |
| Hero carousel's `?ref=` | viewer slot | the cached carousel |
| Vote card (rail, mobile), mobile sticky bar | live hole in a viewer slot | `vote-card`, `vote-card-mobile`; none (fixed, hidden) |
| Champion Hub rail card, Hub section | live hole in a viewer slot | `hub-card`, `champion-hub` |
| Pulse: stats card + live band | live hole inside a cached frame | `pulse` (its frame knows which of the two show) |
| Section list (order, visibility, the empty checks) | entity, cached | the default layout's section skeletons |
| context, voices, catalysts, updates, shape, featured_videos, deep_dive, related, share, sponsor | content, cached | each section's skeleton |
| supporters, pledges | live hole | each section's skeleton |
| Breadcrumbs | entity, cached | `breadcrumbs` |
| You Might Also Enjoy | content (site-wide, in the App Shell) | cards |
| JSON-LD, the legacy-handle address swap | entity, cached | none (no output) |
| ActionHost, the welcome modal | viewer slot | the anonymous host; none (first-visit modal) |
| Taxonomy seed, share cards | per request (`connection()`) | none (no output) |

- **Two models.** `loadNominationEntityModel(slug, segment)` builds the shared model from the
  params and `core` alone, synchronously (the hero, breadcrumbs, the pulse's frame, the side
  effects); `loadNominationPageModel(slug, segment)` adds `pledgeReady` (`loadPledgeReady`: the
  beneficiary and saving switch, read only where pledging can show) for the regions that show
  pledging (nav, sections' swap targets, the click host, the live holes); pledging is decided
  from `DEPLOYMENT_HOSTNAME`, links from `SITE_URL`. A live hole
  calls `loadLiveModel(params, searchParams, viewer)` (viewer null in a render; the page model) or,
  rendering nothing of pledging (the pulse), `loadLiveEntityModel` (the
  entity model; its pledge parts wait for `loadPledgeReady` themselves): `connection()`, the model and
  the query string, and **no live read awaited**. The live parts are getters on `model.data` over the
  promises the first wave started (`startLiveReads`, by the slugs), and each hole awaits only the parts
  it renders: the counts (`data.tally()`: the vote count and, where pledging shows, the pledge totals,
  the saved page's on a failed read; the live model's `core` has no counts, by type), the supporter
  lists, the boards, the pledge activity, the activity feed (`data.activity()`), the viewer's row
  (`data.viewer()`). A hole that renders no live part (the mobile vote bar, the click host) streams
  with its model (the viewer's spots read the viewer model, `_lib/viewerHoles.tsx`). The count, the pledge
  totals, the supporter lists, both boards, the per-cause totals and the pledge activity are still ONE
  statement per request (`loadNominationLive`, `services/nominations` `getNominationPageLive`), so the
  holes that render any of them reveal together when it lands (measured 2026-10-21, Working notes,
  "Live parts"); their `sections` is the cached bundle with the live supporter lists. The bundle
  map, "live".
- **Loaders by tier.** `core`, the handle lookup, beneficiary, saving switch (entity); sections,
  discovery, catalysts, updates, recent votes, the shared voices and shape reads (content, through
  their `*Cached` variants) are `"use cache"` with `cache()` outermost, a failure held seconds inside
  (`nullOnFailure`; `core` and the handle lookup box their miss, `{ core: null }`, and throw outside
  on a failure, never a 404) and the degrade outside.
  Every catch calls `rethrowNextErrors` (`unstable_rethrow` + a prerender's fetch abort, which
  the Supabase client returns as a plain error): the build log has no "fetch() rejects…" line
  for this route, nor does the server at runtime (before: 360 such lines and 100
  `[nomination] RPC returned error` over the same curls). Relative
  times ("2h ago") are computed inside the cached reads, so a saved page is deterministic.
- **URL state on hydration.** Cached sections render their default tab and page;
  `SwapRegion`'s `urlState` applies `?voices_*`, `?shape_*`, `?catalysts_page`,
  `?updates_page` on hydration through the section's action, and `viewerState` re-renders Shape
  once for a signed-in fan (own rows, upvotes). Supporters and the vote card's sort are live, so
  they read the query string directly. `?promo=1` (the sponsor pitch) is rendered hidden and
  shown by `PageEffects` (`data-url-flag`).
- **Hidden pages.** Every cached region of a hidden page renders behind `SeesHidden` (the
  cookie, so never saved); the hero region 404s for everyone but an admin or the show's
  manager, and `generateMetadata` 404s too. No hidden pair exists on staging to curl.
- **Skeletons measured.** `data-skeleton` / `data-skeleton-target` on every region, the
  sponsor section, "You Might Also Enjoy" and the footer strip included;
  `npm run check:skeletons` (`scripts/check-skeletons.mjs`). The list's fallback is generated
  from the registry: every section a rich page renders (JRE × Saylor: the default layout plus
  sponsor and share; `deep_dive` has a hidden slot), in the default order, each section's bones
  filling its measured body. Since 2026-10-14 a skeleton fit orders, hides and sizes them per
  nomination (Working notes, "Skeleton fit"); before it, Saylor's own order (share above
  related) moved those two by 430 / 559 px and a sparse nomination collapsed below the fold.
- **React outlines every region.** React streams a completed boundary larger than 500 B as a
  hidden `<div hidden id="S:…">` plus an inline `$RC` reveal once the HTML already sent passes
  12,800 B (`progressiveChunkSize`; Next does not expose it). This page's shell is ~75 KB, so
  every region is outlined even in the saved page: the content is in the static HTML and appears
  at once with JavaScript, but not without it. Reproduced in a two-route app (a 20 KB shell
  outlines a cached region). In-place HTML needs regions outside Suspense, i.e. awaiting
  `params` above them (no App Shell for unsaved URLs): a decision, recorded in Tech debt.

Measured (`next start`, staging data, signed out; before = the one-boundary pilot):

| | Before | After |
|---|---|---|
| Saved pair (JRE × Saylor), browser first byte | 4–5 ms | 6–24 ms |
| Saved page: hero / context / voices text, bytes into the HTML | 605 KB / later (rendered per request, after every hole) | 103 / 246 / 257 KB (the saved prelude, outlined) |
| Unsaved pair (Alice Johnson): first visit / after ~12 s, hero text at | n/a | 744 KB (App Shell, streamed) / 107 KB (saved) |
| JS off: visible h1 / region content | none (page skeleton) | none (frame + region skeletons; see above) |
| check:skeletons, Saylor 1440 / 390 | no markers | every region within 2 px except related / share (Saylor's own order swaps them: 430 / 559 px); was sponsor and share missing from the list skeleton (catalysts on 971 / 1637 px lower) and "You Might Also Enjoy" 66 / 632 px off |
| CLS, 4× CPU + Fast 3G, saved Saylor 1440 / 390 | 0.0023 / 0.0146 | 0 / 0.0001 |
| CLS, other pairs 1440 / 390 | 0.0348 / 0.0147 (Elon Musk) | 0.0001 / 0.039 (Ibram X. Kendi), 0 / 0.022 (Bryan Johnson): the mobile vote card, see Tech debt |
| Missing pair: Twitterbot / GPTBot / browser | 404 / 404 / 200 + noindex | 404 / 404 / 200 + noindex |

### Live holes (2026-10-17)

Before, every live hole awaited the live count (one round trip) before any of them started its own
read, and their `sections` re-ran the whole first-page bundle per request (`resolvePageIds`, then 17
queries: topics, questions, media, links, catalysts, updates, videos and both supporter lists, then
the money flags) where they use only the two supporter lists. Now `loadLiveModel` starts the holes'
shared reads beside the count (`startLiveReads`, page renders only; the section actions keep their
own reads), and the live `sections` is the content-tier bundle with All and Featured read per
request in one service call (`listSupporterPages`: 4 queries, one flags read over both pages; a
failed read keeps the cached lists). Topics, questions and videos in the live holes (the stats card,
the welcome's counts, Supporters' Media tab) are now the content tier's, up to 5 minutes old, like the
rest of the page's sections. The boost and pledge boards look up the two slugs in one round trip.

Measured on Vercel (functions iad1, database us-west-1, Next 16.4.2), warm hits of JRE × Saylor,
signed out, from Dhaka; server side from a timing probe on a preview (`perf/detail-holes-probe`,
never merged):

| | Before (develop) | After |
|---|---|---|
| Service reads in the holes | 9 (≈ 40 queries) | 9 (≈ 27 queries) |
| Last read settled, after render start | 1.22–1.37 s | 0.81–0.96 s |
| The sections read / the slowest read | 0.98–1.09 s / boosting 1.06–1.17 s | supporter lists 0.68–0.77 s / boosting 0.85–0.87 s |
| Last live hole in the stream (median of 9, alternating) | 2.41 s (2.24–4.27) | 2.27 s (1.76–2.56) |

The client-side gain is smaller than the server one: the function's output starts about 1 s after the
CDN's first byte (the edge → iad1 leg, about 0.3 s for an empty function from Dhaka, plus the resume
re-rendering the page's 1.3 MB RSC payload, 0.2–0.4 s of CPU), so the reads now overlap more of
that. What remains is query count × round trip: about 125 ms per parameterised query from iad1 (two
round trips with prepared statements off; a `select 1` is 60 ms) in waves of five connections.
Signed in, the viewer holes add about 14 queries in 4–5 sequential steps (the viewer bundle, the
viewer's boost, the star): locally (demo, PGlite) signed in costs 10–30 ms more than signed out, so on
Vercel the difference is those round trips, an estimated 0.5–0.7 s (not measured there: no sign-in on
real data). Since 2026-10-20 the viewer holes read ONE statement (`getNominationViewer`, by the ids
`core` resolved: signature, profile, signer stats, boost cents, star), started beside the live count
instead of after it: 12–13 queries in 4–5 sequential steps (`resolvePageIds` → own signature ‖
profile → name backfill → own stats row → 3 counts; the boosting read's 2 slug lookups → totals ‖
mine; the star) became 1 statement, 1 round trip, overlapping the count's. Parity with the reads
before: `services/__tests__/pglite/nominationViewer.pglite.ts`. The hidden-page manager check
(`seesHiddenNomination`, hidden pages only) stays its own read before the holes.
EXPLAIN ANALYZE at scale (PGlite, 40k signatures on the pair's show, helper F's tool): a voted fan's
statement 16–19 ms against the old reads' 23–33 ms summed over 12 statements (the profile's own row is
an indexed lookup; the address rule, which filters the pair's rows, runs only when that finds nothing);
a signed-in fan who has not voted 10–13 ms against 8–16 ms over 7. What remains is the pair's
signature total for the stats (an index count, the old read's too) and, for a fan who has not voted,
the address filter: an index on `lower(email)` would remove it (proposal, not added).

### Reads on Drizzle, islands on Server Actions (PR 16)

- (Superseded in its read counts by "The bundle map", 2026-10-20.) The four page bundles read through `services/nominations`: **core** (entity; slugs + metadata in
  one query, then count + first vote, share templates, sponsors, the first two hosts when `hero_speaker_overlay`
  shows, distinct shares when `stats` shows, pledge totals through `getPublicPledgeStats` (`services/pledges`) when pledging
  is on), **sections** (content; topics through `listTopicsWithStats`, media, links, the supporter and featured
  pages, catalysts with rally counts, updates, videos, then one money-flag read over both pages' signers),
  **discovery** (content; other nominees, other shows, never a hidden nomination) and **viewer** (own signature, profile, signer stats). The
  RPC fallbacks went on 2026-10-16 (Drizzle only); pledging and boosting are Drizzle reads too
  (`services/pledges` `getNominationPagePledging`, `services/boosts` `getNominationPageBoosting`, through `callService`). The money flags are best-effort now (off on a failed read).
- The welcome's inviter is `loadInviter` (`_lib/actions.ts`, `services/votes` `findPublicInviter`, by the pair's ids);
  page views are `recordPageView` (`services/nominations`, profile-keyed); a vote cast without a login cookie is
  recovered by `recoverVotedPart` (`votes.findSignatureByHints`). The loaders run every read through `callService`;
  a miss (unknown handle, no gate, no core) is cached for `MISS_LIFE`, a failed read for seconds (P1, 2026-10-16).
- Implied indexes (record only): `nomination_signatures (podcast_id, nominee_profile_id, created_at DESC)` and its
  `WHERE is_featured` twin, `(nominee_profile_id, podcast_id)`, `lower(email)`; `podcast_embedded_media
  (podcast_id, nominee_profile_id, asset_type, "order", created_at DESC)` partial on approved and shown;
  `podcast_hosts (podcast_id, position, created_at)`; `custom_share_templates (entity_type, podcast_id, profile_id, slot)`.

### Skeleton fit: each nomination's own skeletons (2026-10-14)

The pattern is the podcast page's (page playbook §5, `app/_shared/lib/skeletonFit.ts`); the
nomination's values are `_lib/skeletonFit.ts`. The list's fallback is a flex column of slots
(`fitSlotStyle`: order and display) whose gap is the column's `space-y-16`; the supporters slot holds
the Champion Hub's skeleton above it, as the page does.

- **`SkeletonFitEntityRegion`** (the cached `core`): the `page_config` order and what it hides, the
  sponsor and pledges where `core` leaves them out (an empty sponsor frame takes no gap: its margins
  collapse), the hero (presenting sponsor `--sk-d-hsp`; title lines `--sk-tt-m/-d`, wrapped at
  spaces; chip rows `--sk-ch-m/-d`; the guest » show pairing when there are no share cards,
  `--sk-d-car` / `--sk-d-pair`), the breadcrumbs' date line, the Champion Hub's height from its
  acts, milestone and title lines (`--sk-hb-m/-d/-i`, `buildChampionActions` with nothing done), the
  pulse (`--sk-d-pulse`, `--sk-d-stats`, `--sk-d-band`: the band waits for a first vote) and the vote
  card (`--sk-vh`: the count headline unless pledging leads it; `--sk-d-vb`: the Pledge / Boost row).
- **`SkeletonFitContentRegion`** (the sections' cached reads, `presentSections`), two holes
  (`chunk` 0 and 1, `chunkFitVars`: each `<style>` under 500 B): the sections with nothing to
  render, deep dive when it has links, the body boxes that follow their words and rows
  (`--sk-<key>-m/-d/-i`: catalysts from each card's parts; Related from its lists' headings; and,
  since 2026-10-20, each as the whole section minus the skeleton's frame and heading: Context from
  its title, subtitle, hook and clipped "why" or its empty box, `cx`; Voices from its header and page
  one's cards laid out as the masonry does, clipped at 600 px, or its empty box, `vo`; Shape from its
  header and first three rows, the "Suggested" label and the empty state, `sh`; Supporters from its
  header and the tab it opens on, `su`; Deep dive from its links, `dd`), Pledges' phone delta
  (`--sk-pl-m`), the hero's "to discuss" and "Championed by", the vote card's supporters list
  (`--sk-vr`, `--sk-d-vr`: its rows from the cached voters) and the stats card's vote counts (`--sk-d-psub`).
- **Lines are measured, not guessed by length** (since 2026-10-20): `app/_shared/lib/textFit.ts`
  wraps a string at spaces with each face's advance widths, measured in Chromium by
  `scripts/fit-glyphs.mjs` (DM Sans, Author, and the system `ui-sans-serif`, Segoe UI on the
  measuring machine), at each width's real column (342, 924, 860 px); a word that overruns its box
  by any amount wraps, as in the browser (a Shape title 0.17 px over its 187 px box is a third line).
  Catalysts' "why"s (in their cards' 244 / 263 / 241 px) and Related's headings are measured since
  2026-10-21; the hero title and Pledges still use the older per-length guesses (they were within 4 px).
- **Signed in at 1440** the shell's sidebar narrows the column from 924 to 860 px: a body that wraps
  differently gets `--sk-<key>-i`, read under `html[data-auth=in]` (the layout hint), and the sponsor
  and pledges skeletons carry their narrow heights. The rail's vote card skeleton is the prefilled
  form's when signed in (one row for the name and address).

Each `<style>` stays under 500 B (`_lib/__tests__/skeletonFit.test.ts` pins the busiest, spread
over the content holes, and checks the formulas give the measured bodies: Saylor's catalysts and
Related, the demo's Carmack and Jensen Huang for the rest). Context cards reserve three blurb lines and the
breadcrumb trail is one line (the names truncate), so both keep one height.

| `check:skeletons`, `next start`, staging, 1440 / 390 | Before | After |
|---|---|---|
| JRE × Saylor (stored layout: share above related), signed out | related / share 430 / 559 and −849 / −841 px off | every region within 4 px; CLS 0 / 0.0001 |
| JRE × Saylor, signed in | not measured | within 4 px; CLS 0.0004 / 0.0002 |
| Modern Wisdom × Bryan Johnson (default layout, no sponsor or updates, no share cards, one-line title, seven Hub acts), signed out | 39 failures: hero 377 / 115 px short, sponsor and updates "gone", catalysts 588 / 103 px short, the rest up to 2,542 / 2,802 px off | within 4 px; CLS 0 / 0 |
| Modern Wisdom × Bryan Johnson, signed in | not measured | within 4 px; CLS 0.0004 / 0.0001 |

Found while measuring signed in: the Champion Hub's viewer hole rendered outside the region's
measured box (now inside it).

| `check:skeletons`, demo (`next start`), 1440 / 390, signed out and signed in (2026-10-20) | Before | After |
|---|---|---|
| JRE × John Carmack (stats, hook, clipped "why", YouTube voices, one deep-dive link, 12 votes) | 14 / 13 failures each auth state: pulse 119 / 114 px short (the stats card was never in the default skeleton), context 70 / 117, voices −171 / 0, supporters −45, deep dive −54 / −142, vote card 40, the rest moved by them | every region within 4 px; CLS 0 |
| Acquired × Jensen Huang (no context, no voices, no Shape rows, one vote) | 11 / 11 failures each: context −178, voices −486 / −462, Shape 252 / 272 (the empty state), vote card −68, Hub −25 at 390 | every region within 4 px; CLS 0 |
| Modern Wisdom × Bryan Johnson (preview, real data, signed out) | 14 / 15 failures: the vote card 54 px tall (its list opens on the two public backers), Pledges 38 px tall (two "Latest pledges" rows), the rest moved by them | every region within 4 px; CLS 0 / 0.0001 |
| JRE × Saylor (preview, real data, signed out) | 1440: 0; 390: 19, all from the progress banner (20 px taller: its two-line "Latest: …" line); CLS 0 / 0.016 | since the one-line banner (2026-10-21): every region within 4 px; CLS 0 / 0.0002 (Bryan Johnson 0 / 0.0001) |
| Lex Fridman × Sam Altman (the pledge showcase: two-line "why"s, three-line Shape titles, one Related list; 2026-10-21) | 14 failures signed out, the same at K's merge (`0e8712418`) and on develop: catalysts −40 at 1440 (each "why" guessed three lines, two), Shape +23 at 390 (a title line 0.17 px over its box), Related −25 at 390 (its heading guessed two lines, one), the rest moved by them | every region within 4 px signed out and signed in (a fan who has not voted); CLS 0 / 0.0003 |
| JRE × Sam Altman (two Related lists; M's 2026-10-21 run) | 4 failures signed out: Related −26 at 390 (a heading guessed two lines, one) and the three regions under it | every region within 4 px signed out and signed in (a fan who has not voted); CLS 0 / 0.0003 |

The progress banner's line under the headline is the browser's (the clock, "since you last looked" from
storage) over the live activity feed, so the fit cannot know its length. Since 2026-10-21 (the engineer's
call) it is one line at every width, truncated with an ellipsis and whole in its `title`, so the banner
keeps its skeleton's height (`BANNER_MIN_H`). Checked on the demo's Lex Fridman × Sam Altman (a second
look: "Nothing new since you last looked. Latest: …", 405 px of text in 244 px at 390) and with a 300-character
line injected at 390 and 1440: one 19 px line, the banner 158 / 93 px, its skeleton's.

### Deliberate differences recorded by the parity audit (PR 18)

- **Related cards link to the nomination** instead of voting in place: a vote goes through the
  nominate flow from that nomination's page (pillar 5).
- **`?from=nominate` (the BridgeModal walkthrough) is dropped**: the App Router flow ends on
  `/nominate/done`, which does that job; nothing emits `from` any more.
- **`?boostpreview=1` is dropped**: a non-prod QA aid for the boosted share card; the hub's Share
  Cards section previews every card.
- **`?engage=voice|rally`** opens the flow on arrival, as the fan dashboard's next-step rows expect
  (`ActionHost`); the retired sub-pages (`comment`, `share`, `next-step`, `voices`) redirect to
  the page (`voices` to `?f=voices`, `next.config.js`).
- **Podcast art is the shared `ShowArtwork` tile** (2026-10-15): the hero, the context card, the
  Related and Recent Votes plates show the show's initials in the purple border when the artwork is
  missing or fails. The originals pointed at files that do not exist (`/podcasts/placeholder.webp`,
  `/placeholder-podcast.jpg`, `/images/fallback.png`). The progress banner's 22 px show badge is
  `ShowArtwork` too (one initial, the tile's dark palette); it used to vanish without art.

## Tech debt

### [S3][bug] The server logs "unstable value `Date.now()` while prerendering" for a nomination (2026-10-22)

What: in a demo `next start`, a run with the strict full-flow walk logs this error for
`/podcasts/[slug]/guests/[xHandle]` 7–8 times (on `189eb1571` and on `cb6da44a7` alike); a run of page
loads and taps without the walk logged none. The walk passes and the pages render. A clock read sits
above a boundary on some render the walk triggers; not traced. Fix: find the read (the stack points into
the route's server chunk) and move it behind a boundary or a cached read, as the profile sample's entry
in docs/tech-debt.md.
Files: `app/(app)/podcasts/[slug]/guests/[xHandle]/**`.

### [S3][bug] A failed core read throws instead of degrading (2026-10-21)

What: `loadNominationCore` throws when the entity statement fails (`[nomination] core failed`), so
`generateMetadata` throws and, for a browser, the streamed head's error ends in `error.tsx` (the hero's
`SectionErrorBoundary` only isolates the hero). page.md §2 now says a failed gate is never an error
page: the head from the URL alone (never `noindex`), the hero's failed state, a runtime save still
failing. Fix: as the blog post does (`app/(app)/blog/[slug]`, `unavailableMetadata`): `core` returns
`unavailable`, the metadata degrades, each region renders its failed state. Files: `_lib/loaders.ts`,
`_lib/pageModel.ts`, `page.tsx`, `_components/regions.tsx`.

### [S2][perf] The content bundle holds the vote card's voters behind discovery (2026-10-21)

What: on a first visit the content statement (sections, discovery, deep dive in one) answers at
283–940 ms on Vercel, the slowest read with the live one; the vote card's voter list, Supporters, the
pulse, featured videos and related all wait for it, though the vote card needs only the supporter lists.
Proposal: read the above-the-fold part (topics for the hero chip, the supporter lists) apart from the
footer's discovery, inside the pool budget (`nominationWaves.pglite.ts`). Files: `services/nominations`
(the content bundle), `_lib/loaders.ts`.

### [S2][perf] A first visit after an idle gap reopens every pool connection (2026-10-21)

What: a server probe (throwaway branch) shows every read of a first visit waiting 76–204 ms for its
connection: ten open at once, though the pool kept `KEEP_OPEN` (7 then; 10 since 2026-10-21) between visits. The connections
are gone after an idle gap (the pooler or the suspended instance closes them), so the first wave pays
TCP, TLS and auth from iad1 to us-west-1 before any read. Proposal: measure which closes them; the
function region next to the database (sfo1, the existing entry above) removes most of the cost. Needs
the engineer (the lead's review for any infra change). Files: `db/client.ts`.

### [S4][ux] A repeat backer who never voted shows their first pledge's time (2026-10-20)

The rail's backers who reach it through the pledge board (no public vote) carry the board's
`first_pledged_at`; a voter's pledge carries their latest pledge. A backer who pledged twice and never
voted reads older than they are on Top backers and Recent. Fix: give `getPledgeLeaderboard` a latest
time beside `first_pledged_at` (it is parity-tested against `get_nomination_pledge_leaderboard`, so
assert the extra field outside the RPC comparison) and use it in `buildRailSupporters`. Files:
`services/pledges/public.ts`, `_lib/railSupporters.ts`.

### [S2][perf] A first visit's content waits for the whole render on Vercel (2026-10-16)

What: the root layout's shell prefetch makes the first tap to a never-visited nomination commit its
shell at once, but its hero lands at 3.5–6 s: on Vercel a soft navigation to a URL with no saved
page carries no postponed state, so Next renders the whole page (the save) before its first byte
(TTFB 3.1–4.8 s, then 730–935 kB). A hard load streams (hero 1.6–4.1 s). Most of the render is
database reads across regions (functions iad1, database us-west-1). Fix: functions in the
database's region (`sfo1`) (dashboard, after the lead's review); re-measure after Next upgrades. Numbers:
caching.md §7.

### [S3][perf] The activity feed's vote kind scans the pair's signatures (2026-10-20)

What: the nomination marquee's vote kind (`listActivity`, public signatures of the pair, newest first)
reads every public signature of the pair and sorts them: at 20k signatures on one pair, about 23 ms of
its 26 ms (before and after the one-statement feed). Proposal (needs the engineer, no index added): a
partial index on `nomination_signatures (podcast_id, nominee_profile_id, created_at desc, id desc) where
is_public`, so the page is a top-N on the index. Files: `services/discovery/activity.ts`.

### [S3][perf] Every resume re-reads the gate (2026-10-17)

What: the probe on a warm hit shows one cached body (`{podcastSlug, nomineeSlug}`, one round trip:
the gate that `generateMetadata` reads) running at request time, so the saved page's resume data
cache does not answer it. Not on the critical path (it runs beside the count) but it holds a pool
connection. Fix: confirm with `NEXT_PRIVATE_DEBUG_CACHE=1` + `cacheMaxMemorySize: 0` locally which
key it is and whether the metadata render reads the resume data cache. Files: `_lib/metadata.ts`, `_lib/loaders.ts`.

### [S3][seo] Regions are outlined: no content without JavaScript (2026-10-09, accepted)

What: React outlines every boundary over 500 B once the shell passes 12.8 KB, so the saved
page's content sits in hidden segments revealed by an inline script; crawlers that do not run
JavaScript and no-JS readers see skeletons. Decided 2026-10-09: keep the instant shell and
per-section streaming; nothing moves outside Suspense (page playbook §5). Revisit if Next
exposes `progressiveChunkSize` or a crawler we care about ignores hidden text.

### [S2][perf] Live holes rebuild the page model per request (2026-10-09)

What: `loadLiveModel` builds the shared model before the live reads, so every request reads
`core` from the per-instance `"use cache"` memory, and a cold instance pays the RPC. Fix: a
thin live subject (ids + gates) from the gate service, cached separately. Files: `_lib/liveModel.ts`.

### [S3][ux] The skeleton fit estimates some parts (2026-10-09, updated 2026-10-21)

What: the fit sizes each nomination (Working notes, "Skeleton fit"). Line counts come from measured
glyph widths (`textFit.ts`), but the system face (`ui-sans-serif`) is the measuring machine's, so on
macOS or Linux a line can wrap differently; the hero title and Pledges' subtitle still use per-length
guesses; a tweet's card is react-tweet's parts estimated (not
measured: the demo has no tweets and the preview 404s), and TikTok / Instagram / Facebook embeds a
constant; Supporters ignores video rows and names that wrap (a 50-character name adds 48 px at 390); the vote card's list counts the cached voters (boosters and
backers who never voted are live); the band waits for a first vote (the activity feed is live);
sponsors and updates keep Saylor's heights; a voted viewer's vote card and 640–1023 px were not
measured. Measured 2026-10-21 (`check:skeletons`, demo, identical before and after the reveal-order work):
a voted viewer's vote card differs from its signed-in skeleton by -33 px (rail) / +85 px (phone) for
one demo voter and +66 px (rail) for another, moving the Hub and everything below it on a phone
(Related on JRE × Sam Altman at 390 px, 26 px shorter than its fit, is fitted since 2026-10-21: its
heading is measured). CLS under throttling stays 0 signed
out and 0.0003 signed in at 390 px (the swap lands inside the skeleton's frame). A voted viewer's card
needs the per-viewer fit (page playbook §5, "Per viewer"). Fix: measure a tweet-heavy pair on a preview
and size those parts from it if it drifts; fit the voted card from the viewer hole.
Files: `_lib/skeletonFit.ts`, `app/_shared/lib/textFit.ts`, `_components/skeletons.tsx`, `_lib/sectionRegistry.tsx`.

### [S3][gap] Small behaviour changes from frame first (2026-10-09)

What: catalysts page by 12 on desktop (was 6); the JSON-LD image is the default card (no
`?t=` / user-agent pick); `?promo=1` shows the Sponsors pill and pitch only after hydration;
a missing pair's background render logs "Unexpected cache miss after cache warming" (its
seconds-lived miss). Fix: revisit each if it matters.

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

### [S1][security] nomination-page SSR: activity feed folded to 1 RPC, single wave achieved (2026-09-17)

Continuation of the 2026-09-16 SSR-bundle entry above, prompted by a reported ~2.1s
function execution and a Vercel trace showing 10 external-API round trips.

**Measured, not guessed: the page is latency/payload-bound, not query-bound.**
`get_nomination_page_sections` looked like the slow bundle (~286ms) but every statement
inside it runs in <10ms standalone; the cost tracks response payload size (34KB), not row
count — confirmed by a plain `nomination_signatures?select=*` table read (no plpgsql at
all) showing the identical cliff once its body crosses the same size threshold. Real DB
time for the whole page is ≈100ms. Don't re-run a query-tuning pass on this; instrument
first (below) and look at payload/round-trips, not statement cost.

**Fixed:**
- `get_podcast_activity_feed` (new migration, `SECURITY INVOKER`) replaces
  `assemblePodcastActivity`'s six sequential PostgREST calls (three source queries, then
  three profile lookups that depended on their ids) with one round trip. `INVOKER`, not
  `DEFINER`, is why this is safe — it runs as the caller's role, so
  `nomination_signatures`' own RLS (`is_public = true` for anon) still applies, unlike
  every other nomination-page bundle, which is `DEFINER` and could not read this table
  without re-implementing the privacy check. (Superseded: since the sweep's P3 every activity feed
  is `services/discovery` `listActivity`, on Drizzle.)
- **`Server-Timing` instrumentation** (`lib/ssrTiming.ts`, wired into every RPC call in
  this page's gSSP) — attributes gSSP's total time to each RPC by name instead of leaving
  it as one opaque number, which is what let the `sections` mis-diagnosis above happen in
  the first place. Read it via `curl -D-` on a testnet/preview deploy, or the
  `[nomination-ssr]` log line.
- **Stopped swallowing RPC errors.** `rpcData()` used to turn any `{error}` into a silent
  `null`; a reported trace had a POST returning 400 with nobody the wiser. It now logs the
  RPC label and error/rejection reason.
- **A real bug, found while working on the item below:** the pledge-board and beneficiary
  SSR reads were calling `supabase.rpc("get_nomination_pledge_leaderboard", …)` and
  `resolveBeneficiary(supabase, …)` with the **anon** client
  (`createBackendSupabaseClient()`) — the same one used for the public bundle RPCs. Both
  are `REVOKE ALL … FROM anon, authenticated`-locked (payment/beneficiary data), so every
  call failed permission-denied, silently, inside `Promise.allSettled` — the pledge board
  and beneficiary card were never actually seeding, contrary to what the 2026-09-17
  "Pledges section" entry above describes. Fixed by using
  `createBackendServiceRoleClient()` for those two reads specifically, matching what the
  live `/pledge-leaderboard` and `/beneficiary` API routes already do. No test caught this
  because this page's gSSP doesn't load in Jest's sandbox (source-level regex tests only
  assert the call *shape*, not which client makes it) — **worth a regression test that can
  actually exercise client selection**, not just grep for it.

**UPDATE, same day: the single wave was finished after all — without the risky path.**
The paragraph originally here said the wave count stopped at 2 because finishing it meant
changing `get_nomination_pledge_leaderboard`'s contract (slug path, self-gate,
RAISE→graceful-empty) on a payment-critical, founder-detection-and-backer-privacy RPC this
environment has no way to test a change to. That reasoning held — the leaderboard function
was never touched — but the conclusion was wrong: a **new** function,
`get_nomination_page_pledging` (`20260917110000`), gets the same outcome by *delegating* to
the untouched leaderboard function instead of becoming it or having its logic duplicated.
It resolves `podcast_id`/`nominee_id` from slugs, self-gates on `pledge_enabled` (same
`podcasts.page_config` field `core` already reads), and — only when both resolve and
pledging is on — calls `get_nomination_pledge_leaderboard(id, id, null, limit)` directly, a
single plain function call. `SECURITY DEFINER` makes that call work despite the leaderboard
function being service-role-only, via the same owner-implicit-privilege chain that function
already relies on to call `pledge_on_leaderboard`.

`resolveBeneficiary` had no SQL sibling to delegate to (its multi-tier resolution — nomination
assignment → podcast default → verified global default, S21 eligibility — has never been
ported to SQL), so it stays exactly as-is, unmodified TypeScript — just chained off
`get_nomination_page_pledging`'s resolved ids (`pledgingPromise.then(...)`) instead of off
`core`'s, so it no longer needs `core` to resolve first either.

`activity_chiron` gating: rather than self-gating `get_podcast_activity_feed` (which would
have needed to distinguish its two callers — this page's single-nominee context vs. the
podcast detail page's whole-podcast context, where "activity_chiron" doesn't even apply),
the gate was removed from the CALLER instead. Confirmed the client independently re-checks
`page_config` before rendering the chiron (`showActivityChiron` in the component reads
`localPageConfig?.sections` directly, never the fetched data) — matching how
`sections`/`discovery`/media/catalysts already work: always fetched, gated by render, not
by the caller deciding whether to fetch. Activity is now slug-addressed
(`assemblePodcastActivity` gained `podcastSlug`/`nomineeSlug` options) and fires
unconditionally.

**Current state:** ONE `Promise.allSettled` — `core`, `sections`, `discovery`, `viewer`,
`activity`, `pledging`, and `beneficiary` (chained off `pledging`, still inside the same
wave) all fire together. The 404/hidden-page decision moved to *after* the wave (it needs
`core`'s `page_config`), so a 404 now costs the whole wave (~7 queries) instead of one —
the explicit, accepted price of one wave instead of three. Total round trips for the
pledging-enabled + signed-in case: ~7 (down from ~13 once the pledges branch's reads are
counted), in exactly 1 serial wave (down from 3).

The general pattern is worth naming for next time: **when a sensitive existing function
blocks a structural change and you can't test a modification to it, write a new function
that calls the old one, rather than modifying it or duplicating its logic.** The
"duplication" traded in is cheap and low-risk (identity resolution, a boolean gate) — the
sensitive logic itself stays in exactly one place, unmodified.

**Also not done, correctly out of scope here:** payload trimming (`select *` → explicit
field lists on `core`/`sections`, which ship 19KB/34KB), the shared `STABLE`
slug→id resolver to collapse the now ~15+ duplicated `podcasts`/`profiles`/
`podcast_nomination_metadata` reads across the six bundles (`core`, `sections`,
`discovery`, `viewer`, `activity`, `pledging` each independently resolve identity — one
more than before, now that `pledging` self-gates too), and re-enabling edge caching
(`origin/main` still has a working conditional `s-maxage` cache this branch's ancestor
deleted — merging as-is regresses a 185ms CDN hit to an uncached render on every request;
intentionally deferred per product decision, not an oversight, but must be a deliberate
call before this reaches `main`).

### [S1][security] context section's trailing margin leaks 12px out of its box (2026-08-26)

`NominationContextSection` ends with a bottom margin that collapses out of the
section box now that the page wrapper's `pb-8 sm:pb-14` is gone, so the gap above
the Pledges hairline measures 52px where every other gap is 64. Remove the trailing
margin at its source (containing it with `flow-root` overshoots to 76). Cosmetic,
one section, worth folding into the next context-section edit.

### [S2][perf] Nomination page: what limits mobile Lighthouse (2026-10-02)

Measured in the same experiment. On the experiment runner `/terms` (a 31 KB-gz document, no images) scores
89 mobile (FCP 1.5 s, LCP 3.7 s): every page ships ~270 KB of JS, 77 KB of fonts and 48 KB of CSS, which is
the floor, so 95 on a content page needs a lighter baseline, not page-level tuning. First-load JS is ~210 KB
React + Next of 313 KB; the document's flight is 90 KB gz, markup 68 KB gz, with no single large piece.
CDN-cached signed-out HTML needs `cacheComponents` and a per-viewer split (`app-router-caching.md`), not a
header. Full list of what was tried, kept and dropped: `app-router-performance.md` §10.

### [S2][bug] "Voter #N" is not the voter's position — new votes fixed, old rows and other writers open (2026-09-29)

`nomination_signatures.signature_number` is computed by each write path on its own: the original
sign RPC's `MAX + 1` keyed on `x_handle`, the vote-migration inserts, ops-runner's people writer
(`nextNumber`). The newer paths (bulk upload, add-voters, imports) don't set it. So a nomination
with 1,049 votes shows its newest voter as "Voter #42" (vote card's recent votes, "You are voter
#N", Champion Hub, the nominate flow's Voter #N share card, Spin / Swipe voter numbers) on both
routers.
Fixed for new votes (2026-10-20): a first vote now takes the pair's transaction-scoped advisory lock
in its own flight (BEGIN + `pg_advisory_xact_lock`) and writes in the next statement, so its `MAX + 1`
sees every number committed before it (`services/votes` `recordSignature`; a lock inside the one write
statement cannot work: READ COMMITTED fixes a statement's snapshot when it starts, measured 8–9 of 20
distinct). Real Postgres (embedded-postgres 17, the live client, 20 first votes on one pair at once,
5 rounds): 20/20 distinct numbers every round, every vote lands, codes distinct; develop's transaction
gave 4–8 of 20. A first vote is 4 round trips (267 ms through a 60 ms-RTT proxy; develop 6, 401 ms), a
repeat 1 (66 ms; develop 200 ms). Still open, for the engineer: the duplicates already stored (a
backfill is a migration) and the paths above that never set a number; an index `(podcast_id,
nominee_profile_id, signature_number)` makes the locked `MAX` a one-row lookup (it scans the pair
today, ≈ 20k rows at the largest); long-term, a unique index plus retry (migration) or numbering by
position at read time would drop the lock.

Deferred fix (no migration in the App Router cutover PR): one `BEFORE INSERT` trigger on
`nomination_signatures` that assigns `COALESCE(MAX(signature_number), 0) + 1` per
`(podcast_id, nominee_profile_id)` under a per-nomination `pg_advisory_xact_lock`, named to fire
after `sync_nominee_profile` (triggers fire in name order; that one resolves
`nominee_profile_id`), overwriting whatever a caller passes; plus an index on
`(podcast_id, nominee_profile_id, signature_number DESC)`. **No backfill** (decision
2026-09-29): existing numbers stay as they are; only new votes are numbered correctly. Readers
stay plain column reads — no per-view position counting (too expensive for what it shows).

### [S2][perf] the 75.4 KB CSS Lighthouse called "93.6% unused" isn't a purge bug (2026-09-17)

Checked whether Tailwind's tree-shaking was misconfigured, since Lighthouse flags the
shared stylesheet as mostly unused on the guest nomination page. It isn't: Tailwind is
`^3.4.18` (JIT engine — the only mode since v3, generates classes matched by `content`,
nothing else), `content` was correctly scoped to real source dirs, no `safelist` forcing
extra classes, and the only three CSS files in the app (`fonts.css`, `global.css`,
`blog-prose.css`, all imported once in `legacy/to-port/_app.tsx`) are all Tailwind-processed —
no rogue third-party stylesheet bypassing the scan. Cleaned up two harmless leftovers
found along the way: `content` had dead `./app/**` / `./src/**` globs (this is Pages
Router only, neither directory exists) misleadingly implying App Router content gets
scanned, and `postcss.config.js` carried a fully commented-out `@fullhuman/postcss-purgecss`
block — v2-era dead config, redundant with v3's JIT even if uncommented. Neither changes
output bytes.

**The real, structural reason:** `content` spans **1,897** `.tsx`/`.ts` files across
`pages/`, `components/`, `prototypes/` — every class any of them ever reference lands in
ONE shared stylesheet loaded on every route (`css/…` under "First Load JS shared by all"
in the build output), and no single page uses more than a fraction of it. That's not a
config defect to fix; it's the cost of one global utility sheet with no per-route CSS
splitting. Actually shrinking it would mean either (a) critical-CSS extraction per route
group, or (b) reducing the underlying design-token/utility surface itself (fewer bespoke
one-off variants) — both bigger, more speculative initiatives than anything else in this
audit, out of scope here.

### [S2][bug] correction: the vote-box flash was `get_nomination_signer_stats`, not the identity cookie (2026-09-17)

Traced a report that the nomination page's sticky vote box still shows the unsigned
"Vote" state for a moment before flipping to "Voted"/"Share" for a user who is signed in
and already voted — after `36bcf9e80` (this same day) already fixed the adjacent
OAuth-chip shape flip. First pass here (below, now corrected) wrongly blamed a missing/
stale `dlogos_user` identity cookie, reasoned from a live anon-key RPC probe against the
linked project that only proved the function *exists*, not that it *succeeds* for a real
signer. A real `getServerSideProps` log line from the reporter's own run gave the actual
answer:

```
[getServerSideProps] RPC returned error: { label: 'viewer', error: {
  code: '42703', message: 'column nsh.invite_code does not exist' } }
```

**Root cause.** `get_nomination_signer_stats` (rewritten in this branch's
`20260916120002_get_nomination_page_discovery_viewer.sql`, profile-keying pass) computes a
`share_views` stat that is really a referral count: how many other signatures named this
signer's invite_code as their `referrer_code` (original, correct query at
`20260116000001_petition_style_nominations.sql:532-535`:
`SELECT COUNT(*) ... FROM nomination_signatures ns WHERE ns.referrer_code = v_signature.invite_code`).
The rewrite instead queried `FROM nomination_shares nsh WHERE nsh.invite_code = ...` —
`nomination_shares` tracks share *actions* (keyed by `sharer_id`/`platform`,
`20260107180000_create_nomination_shares.sql`) and has never had an `invite_code` column.
`get_nomination_signer_stats` only runs (from `get_nomination_page_viewer`) when the caller
already has an invite code — i.e. **only for a signer who has already voted** — so the
error threw for every already-voted caller, `get_nomination_page_viewer` propagated it,
`viewerResult` rejected, and `ssrUserSignature` came back `null` for a genuinely-voted
signed-in visitor. The client-side fallback (`directUserSignature` fetch, localStorage
`invite_code`) then flips the CTA after mount — the exact flash, and exactly why it only
hit already-voted visitors while `36bcf9e80`'s sibling fix (unsigned-state chip shape)
tested clean.

**Fixed** in the same migration file: restored the `nomination_signatures.referrer_code`
query. No app-code change was needed — `hasSigned`'s SSR-first ordering
(`guests/[xHandle]/index.tsx` ~2577) was already correct; it just never got a chance to see
a viewer bundle that hadn't errored out.

**Lesson for next time:** an anon-key RPC probe with a dummy/nonexistent slug only proves a
function *exists* — it short-circuits (`IF v_podcast_id IS NULL THEN RETURN NULL`) before
reaching the buggy branch. Proving a viewer-scoped RPC actually *works* requires exercising
the already-voted path, which needs a real signature row — a probe this environment can't
safely construct against a shared dev project. Read `getServerSideProps`'s own
`[getServerSideProps] RPC returned error` log line before reasoning further upstream (e.g.
into cookie/identity plumbing) next time a seeded value comes back unexpectedly null.

### [S2][bug] Nomination-page SSR bundle: what it left behind (2026-09-16)

Logged while building the nomination page's four slug-keyed SSR bundle RPCs
(`docs/archive/2026-10-app-router-docs/nomination-page-ssr.md`). Two of the four gaps found during that
work were FIXED in it and are not listed here: `nomination_sponsors` gained its
`nominee_profile_id` FK (migration `20260916110000`, so an X-less nominee can finally
have a sponsor), and the hero overlay's read of `reserved_profiles` — a table dropped
in `20260610100016`, failing silently on every render — is gone with the old
`getServerSideProps`. What remains:

- ~~**A podcast's hosts have no profile FK, so the hero badge is the one handle lookup left.**~~
  **Resolved 2026-10-07 (BLD-2543):** hosts are `podcast_hosts` rows (profile FK);
  `get_nomination_page_core.host_profiles` reads them by position. See
  [podcast-hosts](../features/podcast-hosts/architecture.md).

- **Recent-supporter identities are not `is_public`-gated, but the signatures list is.**
  `get_podcast_votes` returns the voter profile's name/avatar for every signature
  regardless of `nomination_signatures.is_public`, and `get_nomination_page_core`
  reproduces that deliberately (a perf change must not quietly alter what renders).
  Meanwhile `get_nomination_page_sections` DOES redact non-public rows in its
  projection, matching the signatures API. So a signer who asked not to be named can
  still appear in the hero strip while being "Anonymous" in the list below it. The two
  surfaces should agree and the privacy-respecting one is the right target — but that
  changes what renders, so it needs a product call.

- **`get_podcast_page_bundle` hardcodes its section ids and defaults in plpgsql.**
  Its five `v_show_*` COALESCEs restate what `DEFAULT_V3_SECTIONS` owns, so the registry
  and the RPC can drift with nothing to catch it. The nomination bundles avoid this by
  taking `p_section_defaults` (from `SECTION_VISIBILITY_DEFAULTS` in
  `lib/nomination/sections.ts`) and iterating it, so SQL never names a section id.
  Worth retrofitting the same parameter onto the podcast bundle next time it is touched.

- **The nomination page still mostly reads through SWR.** `useNominationSponsors` has
  moved to TanStack as the pattern-setter: it keys on the same
  `guestPageKeys.nominationSponsors` entry SSR seeds, so it reads the hydrated cache
  directly and the disabled bridge query that used to shuttle that value into SWR's
  `fallbackData` is gone. **Eleven of those bridge queries remain** on the page
  (`useQuery({ …, enabled: false })` purely to read a seeded entry and hand it to an SWR
  hook) — each one collapses the same way when its hook migrates. Three more hooks
  (`useNominationCatalysts`/`Updates`/`Videos`) take an `ssrFallback` prop as an interim
  step. **Migrated so far:** sponsors, shares count, page-views count, custom share
  templates. **Still SWR here:** signatures, topics, boost summary, host profiles,
  embedded media, `usePodcast`, `useAuth`. ~115 files repo-wide.

- **Two count endpoints still accept `x_handle` alongside `nominee_profile_id`.**
  `/api/v2/nomination-shares/count` and `/api/v2/nomination-page-views/count` gained
  the profile-id parameter so the migrated hooks can address a nominee canonically,
  but the legacy handle parameter is still accepted for callers that have not moved.
  Drop it once nothing sends it.

- **`usePodcastNominationVotesCount` should now be deletable.** Its nomination-page call
  sites are dead (discovery carries `votes_count` inline), and it reads the deprecated
  `podcast_nomination_votes` table. Check for remaining callers elsewhere and remove it.

- **Edge caching is off on this route** (`private, no-store`), deliberately, to make the
  rewrite's uncached latency measurable. It must be reintroduced as a decision, and
  `Vary: User-Agent` has to come back with it — the two are only safe together, which
  the SSR shape test now enforces.

### [S3][cleanup] App Router nomination page: develop parity port leftovers (2026-09-29)

- **"Pick a share card" jumps to Share without the gold glimmer.** The Pages route glimmers the
  share carousel for a few seconds (`NominationShareSection` `highlight`); the App share section
  has no highlight state. Add a `data-highlight` the Hub can set on `#share` if it is wanted.
- **The nav bolt and the Hub read the viewer's boost from the server only.** The Pages route
  takes `max(server, readLocalBoostCents)`, so right after checkout (before the webhook) it
  already reads "boosted"; the App shows it once the webhook has landed.
- **One `ChampionHubData` is serialized several times** (the progress banner, the welcome, and
  the Hub dialog's `data-hub` on two triggers), and the activity rows twice. Cheap today; if the
  document grows, let the dialog and the welcome read one serialized copy.

### [S3][dx] Nomination page: helpers the removed rail Supporters box left behind (2026-09-28)

The rail's separate Supporters box (sort select + rows) moved into the vote card's list
(`components/nomination/RecentVotesList.tsx`). Its Topics/Questions tabs had been commented out
since BLD-1959 and went with it, which leaves `topSidebarTopics` and `handleSidebarUpvote` in
`legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx` referenced by nothing. Delete both when the
page is next touched (the `upvoteSidebar*` / `removeSidebar*Vote` handlers they call are still
used elsewhere on the page).

### [S4][cleanup] Every tweet repeats react-tweet's layout (2026-10-15, widened 2026-10-20)

`EmbeddedTweet` hard-wires its `TweetMedia`, whose video tile puts a raw `pbs.twimg.com` poster on
`<video poster>`, and its `TweetActions` hands the whole enriched tweet (~3.6 KB of RSC per tweet)
to its client copy button; so `voices/cards.tsx` (`TweetWithVideoTile`) composes every tweet from
react-tweet's exported parts in `EmbeddedTweet`'s order, with our `voices/islands/TweetVideo.tsx`
for a video-only tweet and `TweetActions` given the four fields it reads (`actionsTweet`). A
react-tweet upgrade can drift from it (check the order of the parts and the fields `TweetActions`
and `TweetActionsCopy` read after an upgrade). Drop it if react-tweet makes both overridable.

### [S4][cleanup] Hand-rolled gold rings and show plates beside the shared marks (2026-10-15)

`RelatedSection` and `RecentVotesSection` keep their own CSS-module ring/plate frames (now filled by
`NomineeAvatar` / `ShowArtwork`), and other pages hand-roll `PodcastGradientBorder` contents. Move
them to the shared marks (`primitives/avatars.tsx`) when each is next touched.

### [S3][gap] Nomination App Router — Phase 1.1 parity pass (2026-09-22)

Supersedes the 2026-09-20 entry's per-section drop list and the Phase 1.5 Vote
Server Action (deleted; voting now opens the existing nominate flow). Design and
lessons: `docs/routes/nomination.md`.

**Deliberate differences from the Pages route** (visual parity holds; behaviour differs):
- Carousels (hero share templates, related, recent votes, bronze sponsors) have no
  autoplay/loop; marquee width and "show more" overflow are estimated server-side.
- Hero rotating topic shows the top item statically; catalyst subtitle stays on phrase 0.
- Voices has one "Show more" (+6 media); the canonical 600px collapse and its Show
  more/less are dropped. Tweets are server-rendered (no client skeleton).
- Embeds are client leaves now (YouTube inline, IG/FB/TikTok); third-party ones mount
  when scrolled near rather than on load. TikTok is untested (no TikTok *video* voice on
  staging; photo posts are skipped by `extractMediaType` in both routes).
- Tabs, sorts and paging (Supporters, Voices, Shape, Catalysts, Updates, rail sort) render
  only the active state; other states load via a Server Action behind a skeleton
  (`SwapRegion`) instead of switching instantly. Switching a Shape tab resets it to 3 rows.
  Supporters search box is an inert placeholder.
- Catalysts page by 12 on every device (the saved page is the same for everyone).
- Recent Votes loads when it nears the viewport (as the original fetches it after load)
  and pages its carousel 6 slides at a time; the dots reflect all 20, so a dot beyond the
  loaded slides scrolls to the loaded end first.
- "Nomination created on" uses the real first vote; the canonical uses the earliest
  signature in its loaded page (a canonical bug — dates can differ).
- "Share this nomination" shows the nomination's stored cards (the five tones from the registry, then the
  uploaded slides) in `NominationShareCarousel`: the first is looked up once the section is in view, any
  other once the fan moves to it, and shown when stored (no draw is asked for). A card not made yet shows
  "This card isn't made yet"; a tap asks the server to draw it and the slot shows its skeleton until the
  new file is in storage (failure state with a retry at the cap). Addressed by slugs, so an X-less
  nominee has them too.
- Tooltips are CSS-only; some are pinned left/right to avoid the rail's scroll clip.
- Avatars can't detect the proxy's fallback PNG (canonical uses `onLoad` dimensions).
- Admin controls (inline editing, candidate tray, feature/delete) are not on this page.

**Open items:**
- The nominate flow was brought in from `perf/nominate-app-router` as an uncommitted
  snapshot (commit 9cbc98103); later work in that worktree must be reconciled with it.
- `nominations_v1:topic_upvote` / `nominations_v1:catalyst_rally` fire only from the App
  Router page; the Pages route never tracked these actions.
- RPC fixes owed (done in TS loaders for now, `_lib/loaders/*`): sections RPC gates
  `media` on `context` and `links` on `deep_dive`, has no submitter join, and returns a
  video's voter as `nomination_signatures.signer.image_url`. Revise with the RPC phase.
- Server-rendered tweets (no client skeleton) add ~40 kB raw per copy to the Voices
  section; revert to client fetch if payload matters more than the second skeleton.
- Document weight: ~1.5× the Pages route gzip / ~1.3× brotli (markup alone is at parity;
  the RSC copy is the overhead). Next targets: CSS-module classes for Related cards,
 , Supporters rows, SectionNav.
- Keyboard access to CSS toggles: step/tab radios sit in a `[hidden]` wrapper (so a
  streamed `:has()` default works — see the doc), which makes them unfocusable.
- `lib/pledging/hostname.ts` now owns `isPledgingUiHost` (re-exported from
  `pledgingUi.ts`) so a Server Component can import it.
- 37 Jest suites fail identically on the base commit (pre-existing; unrelated).

### [S3][gap] nav pills can outlive their section (Catalysts, Updates) (2026-08-26)

`NominationCatalystsSection` and (since the spacing round) `NominationUpdatesSection`
return null for fans when they have nothing to show, but their pills stay in the
section nav — the pill scrolls to a hairline-only spot. `sponsor` and `pledges` are
already gated in `navigationSections` (legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx);
the same gate for these two needs `updates`/`isLoadingUpdates` and the catalysts
emptiness signal, both declared after that `useMemo` — a hook reorder deferred out of
the spacing fix. Gate them the next time the nav memo is touched.
