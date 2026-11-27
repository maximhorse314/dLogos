# App Router parity and architecture conformance

The register behind CLAUDE.md §3 rule 1: the App Router serves every page without the Pages Router,
at full feature parity with the retired Pages pages, and follows the architecture everywhere. It is
the result of the PR 18 audit (2026-10-13): every App Router page compared with its retired Pages
copy (`legacy/pages-router/pages/**`, or `origin/develop` where the page lived there), and every page, service and
API route group checked against CLAUDE.md §3 and the playbooks. Update a row when its page changes.

**Statuses.** Feature rows: `parity` (also "parity (by decision)" and "parity (in Admin Hub)" for
inline admin tools that moved to the hub, rule 12), `gap (contained|large)`, or `intentionally dropped`
with the decision it cites. Conformance rows: `ok` or `non-conformant (contained|large)`. A gap's
outcome is in the [gap register](#gap-register): **fixed** in PR 18, or **logged** in the route or
feature doc's tech debt, where PR 19 picks it up.

## Summary

<!-- summary:begin -->
The audit (before any fix): 52 App Router pages in 33 tables, plus the retired pages with no
App Router counterpart and the root files.

| | Count |
|---|---|
| Feature rows at parity (incl. by decision, in the Admin Hub) | 195 |
| Feature gaps | 41 (31 contained, 10 large) |
| Intentionally dropped, with the decision cited | 30 |
| Conformance rows ok | 156 |
| Conformance rows non-conformant | 60 (47 contained, 13 large) |

Outcome in PR 18 ([gap register](#gap-register)): 21 items **fixed**, 1 found not to be a gap, the
rest open for PR 19 (each route doc's tech debt points at its section of the register). Fixed:
the Supabase cron route and every admin route the Admin Hub calls are App Router route handlers or
Server Actions; the event pages are soft links; the retired URLs redirect (nomination sub-pages,
the Host Dashboard, `/podcasts/nominate`, `/auth/verify`); podcastshaper.com keeps the nominate
steps; `?engage=` opens the flow; the favourites nudge arms on a first vote; internal links go
through `SiteLink`; link-X falls back to `/home`; the undocumented differences are recorded.

**Also confirmed** (PR 16 and the root files):

1. PR 14's "work still owed" allow-list group is empty: no loader calls `.rpc` outside the frozen
   money reads, no island fetches `/api/v2` outside the commented HTTP-only entries, and `/spin`,
   `/swipe` and the play sections are off TanStack (`eslint.config.mjs`, `npx eslint app`: 0
   errors). `PagesRouterBridge` is gone.
2. Still fetching their routes from `app/**` (logged for PR 19): plain feedback
   (`FeedbackDialog`), the web-people mint (`app/_shared/search/webPeople.ts`), the
   notifications inbox, the owner pledges strip and the fan dashboard's pledges.
3. The root files (`app/layout.tsx`, `app/not-found.tsx`, `app/global-error.tsx`, `proxy.ts`) import
   nothing from `legacy/to-port/_app`, `_document`, `404` or `_error`. Only `_app`'s `BrandProvider`
   (podcastshaper.com branding) has no App Router counterpart (open, large).
4. A `DEMO_MODE` build still needs `STRIPE_SECRET_KEY` and `SUPABASE_SERVICE_ROLE_KEY` placeholders:
   route handlers create their clients at module load (PR 15; open, docs/features/demo-mode/tech-debt.md).
<!-- summary:end -->

## The Pages switch-off

<!-- switchoff:begin -->
**The Pages Router is off (2026-10-13, PR 19, amended).** `pages/` no longer exists, so Next builds
the App Router only. What was left in it (`/admin`, the prototypes, the API routes they call,
`/api/v2/metrics/**` included, `_app`, `_document`, `_error`) and the 21 `app/api` routes only they
called moved to `legacy/to-port/`, the porting queue (its README lists every page and route with what
it does and what calls it). `/admin` and `/prototypes` answer the App Router's 404 (`/prototypes/speakers`
is an App Router page and stays); the shell's admin menus no longer link them. No route went offline
with a live caller outside `/admin` and the prototypes: the outside callers (Stripe, Mux, cron,
Supabase functions and migrations, ops-runner, worker, emails, share links, the blog agent, the Admin
Hub island) were checked first. The nomination sponsor route followed once its `NominationSponsor`
type moved to `services/nominations/types.ts` (only the admin's sponsors modal names it), and on
2026-10-14 the seven frozen pledge routes `hooks/usePledges.ts` and `hooks/usePodcastPledge.ts` name
followed once the per-pledge screens read through Server Actions (148 API routes wait there now).
Only `undici` became removable (the metrics route was its last importer); the
packages the PR 18 table names are still imported by code outside `legacy/` (see the table below).
The metrics service is not extracted: it moves with the admin's port (S2 entry in docs/tech-debt.md).

**Done in PR 19 (2026-10-13).** `pages/` was moved to `legacy/pages-router/` (kept, never built,
linted, tested, uploaded or imported: `__tests__/legacyBoundary.test.ts`); `/admin`, `_app`,
`_document`, `_error`, the prototypes (back at `/prototypes/*`) and the API routes those call that
`app/api` does not serve (`/api/v2/admin/**`, the prototypes' routes and 39 others) came back to
`pages/`. No URL is served by both routers. The 20 type errors of the rehearsal were 10 once the
admin's and prototypes' routes came back; they were the retired pages' tests, which moved to
`legacy/`. Ten `app/api` routes only the retired pages called went to `legacy/` with their tests;
six frozen pledge routes with only retired callers stayed (rule 4; retired with
`pledges/organizations/suggest` on 2026-10-13, their tests moved to `services/pledges`) and seven of the rehearsal's 23
gained a live caller through the prototypes. With `/admin` and the prototypes live, most packages of
the table below are imported again; PR 19 removed `axios`, `form-data` and
`@tanstack/react-table`. The rehearsal below is the record of PR 18.

**The rehearsal (2026-10-13, PR 18; input for PR 19).** Procedure: [page.md](../playbooks/page.md)
§17. `pages/` was set aside except `legacy/to-port/admin/**`, `_app.tsx`, `_document.tsx` and
`pages/api/v2/admin/**`; `rm -rf .next && next build`; then restored exactly (`git status`
clean).

1. **The app compiles** (Turbopack, every App Router page and route handler).
2. **Type check fails on 20 files**, none of them App Router code:
   - 17 Jest suites that import the Pages modules set aside (the parked pages' tests, and route
     tests under `__tests__/pages/api/**` and `legacy/app-router/__tests__/services/speakerRoutesXless.test.ts`). They go
     with their modules.
   - `legacy/to-port/components/admin/metrics/CoreCards.tsx` and `legacy/to-port/components/metrics/MetricChartDialog.tsx` import
     types from `legacy/to-port/api/v2/metrics`: the admin's metrics tab depends on a route outside
     `/api/v2/admin` (move the types to a service, the routes under the admin's).
3. **With type errors ignored the build completes** (exit 0) and `next start` serves `/`,
   `/podcasts`, `/explore`, a podcast and a nomination page, `/nominate`, `/spin`, `/blog` (200),
   `/admin` (200), `/api/v2/admin/hub/overview` (403 signed out) and `/api/v2/admin/episodes/sync-watched`
   (405 on GET). The two `/d/beyond-tomorrow*` prerender warnings are the same as on a normal build.
4. **What the switch-off removes** (route ledger): 71 `pages-only` Pages routes with no admin
   caller and 26 deprecated ones go with `pages/`; 25 `app/api` route handlers whose only callers
   are parked pages lose them (mark deprecated). **19 Pages routes outside `/api/v2/admin` are called
   by `/admin`** (`/api/v2/metrics/*`, `add-voters`, petitions, …): keep them with the admin or move
   them under `/api/v2/admin` in PR 19, or `/admin` loses those tabs.

**Packages that become removable once `pages/` is off** (an import walk over what remains:
`app/**`, `legacy/to-port/admin/**`, `_app`, `_document`, the admin and deprecated API routes, `proxy.ts`,
the configs, `scripts/`, `mocks/`, `db/`), compared with today's whole tree:

| Package | Why it goes |
|---|---|
| `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-link`, `@tiptap/extension-placeholder`, `tiptap-markdown` | only the parked petition and blog editors |
| `@tanstack/react-virtual` | only Pages components |
| `react-confetti`, `react-day-picker` | only Pages components |
| `@vercel/og`, `puppeteer-core`, `@sparticuz/chromium` | only Pages API routes that go (the old share-image and infographic renderers; cards are drawn by `services/shareCards`) |
| `@radix-ui/react-alert-dialog`, `-progress`, `-radio-group`, `-slider`, `-toast` | only their `components/ui` wrappers, which no remaining code renders (drop them with their wrappers unless the design system keeps them) |

**They stay:** `@tanstack/react-query` and `swr` (the Admin Hub and `/admin`, which still use
`hooks/usePledges`); `resend` (the newsletter, on the server, by decision; ops-runner has
its own); `formidable` (the admin's uploads). Unused today already, independent of the switch-off:
`axios`, `cheerio`, `form-data` (and `postcss-safe-parser`, `tailwindcss-animate`, `typescript`,
`@types/formidable` are build or type tooling the walk cannot see).
<!-- switchoff:end -->

## Pages

### Nomination page

#### `/podcasts/[slug]/guests/[xHandle]` — `app/(app)/podcasts/[slug]/guests/[xHandle]/page.tsx` vs `legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

Paths below are relative to `app/(app)/podcasts/[slug]/guests/[xHandle]/` (written `D/`) unless they start with a repo-root dir. Route doc: `docs/routes/nomination.md`.

| Feature | Status | Notes |
|---|---|---|
| Sections from `page_config` (context + episode cards, voices, sponsor, catalysts, updates, shape, pledges, supporters, featured_videos, deep_dive, related, share) | parity | `D/_lib/sectionRegistry.tsx:74-146` covers every `case` of the old switch (`index.tsx:4997-5361`); "saying" was commented out in the old one too |
| Hero, breadcrumbs, presented-by strip, championed-by row, pulse + live band, recent votes | parity | `D/_components/sections/*`; carousel autoplay and rotating topic are logged deviations (route doc, Tech debt "Phase 1.1 parity pass") |
| Progress banner, Champion Hub (card, section, modal), welcome modal + inviter | parity | `D/_components/champion/*`, `islands/WelcomeHost.tsx`; "Pick a share card" has no glimmer and the boost is read from the server only. Both are logged ("develop parity port leftovers") |
| Section nav: pills, back link, favorite star, share, boost bolt, pledge coin | parity | `D/_components/sections/SectionNav.tsx`; favorite is a Server Action with `withCapture` (`D/_lib/actions.ts:57`) |
| Vote / pledge / boost / rally / add your voice | parity (by decision) | navigates to `/nominate` (`D/_lib/flowHrefs.ts`, `islands/ActionHost.tsx:93`); route doc pillar 5. The inline email sign, the confetti and the in-page `NominateModal` belong to the flow now |
| OAuth / X sign resume, local vote recovery | parity | `islands/VoteForm.tsx` (`utils/pendingNominationSign`), `islands/LocalVoteRecovery.tsx`, `app/(app)/auth/_components/*Callback.tsx` |
| New-OTP-user onboarding (`?auth=otp`) | parity | `app/_shared/auth/SignInDialog.tsx:63` `requestOnboarding("email")` |
| Topic upvote, suggest topic, catalyst rally, submit highlight, video, activity dialogs | parity | `D/_components/islands/ActionHost.tsx:34-42`, `D/_lib/actions.ts` |
| Deep-link hashes `#vote #comment #rally #pledge #boost` | parity | `islands/ActionHost.tsx:52-58,107-111` (`#pledge` gated on `pledgeReady`, as `useEngageHashTrigger`) |
| `?f=<section>` and legacy ids (`media`, `videos`) | parity | `app/_shared/islands/PageEffects.tsx:243-250` + `D/_components/NominationBody.tsx:34` |
| `?promo=1` sponsor pitch | parity | `data-url-flag` (`D/_lib/sectionRegistry.tsx:195-207`, `SectionNav.tsx:143`); applied only after hydration (logged, "Small behaviour changes from frame first") |
| `?t=` share image, `?ref=` attribution | parity | `D/_lib/metadata.ts` (`resolveGuestOgImage`); ref comes from the recorded landing (`app/_shared/votes/voteInBrowser.ts:12`) and the welcome (`WelcomeHost.tsx:132`) |
| `?hub=` | parity | `app/_shared/islands/AdminHub.tsx` |
| **`?engage=voice` / `?engage=rally`** | **gap (contained)** | Old page opened Add Your Voice / the rally flow on arrival (`index.tsx:3356-3388`). Nothing on the App page reads `engage`. The App home dashboard still emits it on every "next step" row (`app/(app)/home/_components/dashboard/lib/fanLogic.ts:135-138`), so those rows land on the plain page. Fix: in `D/_components/islands/ActionHost.tsx:107`, next to the hash check, read `new URLSearchParams(location.search).get("engage")`, map `voice→"voice"` and `rally→"rally"`, strip the param and `router.push(ctx.flowHrefs[kind])` (~8 lines) |
| **Page-view recording** (`useNominationPageViewTracker` → `POST /api/v2/nomination-page-views`) | **gap (contained)** | Old page counted every load (`hooks/useNominationPageViewTracker.ts`). Nothing in `app/` or `services/` records a view (grep `nomination-page-views` / `nomination_page_views`). The page still shows the count (`PulseSection.tsx:78`, the welcome's `pageViews`), so after the cutover it is frozen. Fix: move the route's body (`legacy/pages-router/api/v2/nomination-page-views/index.ts`) into a service, and call it from `D/_components/regions.tsx:233` `SideEffectsRegion` in `after()`. That region already runs per request after `connection()`. Decide whether bots count, since the old count was JS-only |
| Favorites-sidebar nudge armed on first vote (`armFavoritesNudgeOnFirstSign`) | gap (contained) | Old page armed it on sign (`index.tsx:3430`). In `app/`, only the reader exists (`app/(app)/_components/shell/sidebar/FavoritesPanel.tsx:80`) and no code arms it, so the gold ring never shows. Fix: call `armFavoritesNudgeOnFirstSign()` in `app/_shared/votes/voteInBrowser.ts:21` `afterVoteInBrowser` when `!vote.alreadySigned` |
| Related nominations: inline "Vote for X" | gap (contained, undocumented deviation) | Old card voted in place, with an auth pending action (`index.tsx:5330`, `related_vote` in `index.tsx:3529-3570`). The App card is a link to that nomination (`D/_components/sections/RelatedSection.tsx:12-16,110`). The only explanation is that code comment, with no route-doc or debt entry. Fix: record it under the route doc's deliberate differences, or make the CTA a `/nominate?entry=quick` flow link (`nominateFlowHref` per card in `D/_lib/relatedCards.ts`) |
| `?from=nominate` → `BridgeModal` walkthrough | gap (contained, undocumented) | Old page opened it (`index.tsx:1738-1746`). The only producer left is the retired Pages flow (`legacy/pages-router/components/podcast/nominate/RallyStepContent.tsx:317`) and the App `/nominate` flow never emits it, so it is dead with no recorded decision. `lib/welcome/welcomeLogic.ts:43` still lists `from`. Fix: record the drop in the route doc (and drop `from` from `DEEP_LINK_PARAMS`), or emit it from `/nominate/done` and add a lazy dialog |
| `?boostpreview=1` (non-prod QA aid for the boosted share card) | gap (contained, undocumented) | `index.tsx:2735-2738`; no App equivalent and no decision. Fix: record it as dropped in the route doc (QA aid) or add it to the share section's boosted variant |
| Inline admin tooling (pencil `AdminEditButton`: Seed with AI, layout, context edit, paste from Claude, updates modal, section-title edit, manage sponsors) | parity (in Admin Hub) | Hub Seed + Manage cover seeding, layout and titles, why-this-matters, tags, topics, embedded media, updates, catalysts and seed comments (`components/admin/sections/registry/nomination/index.ts:13`, `components/admin/hub/sections/ManageSection.tsx`) |
| **Hub "Tools" on this page** (deep-dive links, manage hosts, manage sponsors, replace photo, add votes, enable pledges/boost) | **gap (large)** | `app/_shared/islands/AdminHubHost.tsx:18-25` mounts the hub with no `toolHost`, so `components/admin/hub/data/live.ts:503` lists every tool and each press only toasts "Opens X on the live page." These tools are in the hub on no page and inline on no page. That breaks rule 12, and the admin-hub playbook ("a tool the hub lacks is a hub gap: record it") wants it recorded, but there is no entry in `docs/features/admin-hub/tech-debt.md`. Fix: hide the Tools section when there is no host (contained), record the debt, and build hub-native editors per tool (large) |
| Candidate tray, feature/delete on rows | intentionally dropped | route doc, Tech debt "Phase 1.1 parity pass" ("Admin controls … are not on this page") + rule 12 |
| Analytics: `favoriteToggle`, `championHubOpen`, welcome view/action, `share_v1:*` | parity | server `withCapture` (favorite), `ChampionHubDialog.tsx:135`, `WelcomeHost.tsx:179,231`, `useShare` |
| SEO: title, description, keywords, canonical, og/twitter, robots, theme-color, JSON-LD | parity | `D/_lib/metadata.ts`, `NominationJsonLd.tsx`; route doc "The head". The JSON-LD image is the default card (logged) |
| Legacy handle URL | parity (by decision) | renders in place + `history.replaceState` (`islands/CanonicalGuestSegment.tsx`) instead of the old 308 (`index.tsx:874-893`); route doc "Legacy handle URLs render in place" |
| 404 (missing pair, unknown handle, hidden page) and hidden-page preview | parity | `page.tsx:49-65`, `not-found.tsx` |
| Empty / error states | parity | per-region `SectionErrorBoundary` + `SectionFailed`; empty sections return null |
| Supporters search | parity | `D/_components/sections/SupportersSection.tsx:234-327` (filters the rendered rows) |
| Retired sub-page `…/[xHandle]/comment` (post-vote comment) | intentionally dropped | `docs/archive/2026-10-app-router-docs/app-router-migration.md:178` ("nomination sub-pages … retired"); replaced by `/nominate/comment` (`docs/routes/nominate.md:15`). The URL now 404s: no redirect in `next.config.js:199-232` |
| Retired sub-page `…/[xHandle]/share` (post-vote share) | intentionally dropped | same decision; replaced by `/nominate/rally` (`docs/routes/nominate.md:19`) + the page's Share section. 404s, no redirect |
| Retired sub-page `…/[xHandle]/next-step` (cross-sell) | intentionally dropped | same decision; replaced by `/nominate/done` (NextUpDeck, `app/(standalone)/nominate/_components/Steps.tsx:188`) + the page's Related section. 404s, no redirect |
| Retired sub-page `…/[xHandle]/voices` (all media, statically generated) | intentionally dropped | same decision; folded into the page's Voices section (`?f=media` / `#voices`). It was a crawlable static page; old shared links now 404. Optional, contained: add `next.config.js` redirects `/podcasts/:s/guests/:g/(comment\|share\|next-step)` → `/podcasts/:s/guests/:g` and `…/voices` → `…/:g?f=voices` (temporary, like the old voices redirects) |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | detail route: not in `PAGE_CLASSES` (by design), in `MIGRATED` (`app/_shared/lib/routes.ts:22`), `SAVED_PAGES.nomination` (`app/_shared/lib/savedPages.ts`) + `generateStaticParams` (`page.tsx:68`) |
| Cache tiers / nothing awaited above first `<Suspense>` | ok | `page.tsx:73` is synchronous; every region is in its own `<Suspense>` (`NominationBody.tsx`). Only `generateMetadata` awaits, which is allowed. The back link resolves `params` inside a Suspense |
| Viewer handling | ok | `ViewerHoles` + `ViewerSlot` (`page.tsx:76`, `D/_lib/viewerHoles.tsx`); no session read outside holes found |
| Skeletons, no `loading.tsx` | ok | every region has a sized skeleton (`D/_components/skeletons.tsx`); no `loading.tsx`. The sizing is tuned to a rich page (logged "[S3][ux] Skeletons are sized for JRE × Saylor") |
| Only-main-CTA loading | ok | dialogs are `next/dynamic` in `islands/ActionHost.tsx:34-42`; the hub is lazy (`AdminHub.tsx:34`) |
| `SiteLink` for internal links | non-conformant (contained) | raw `<a>` to App pages: `D/_components/sections/RelatedSection.tsx:110` (nomination), `RecentVotesSection.tsx:159` (nomination), `CatalystsSection.tsx:122,130` (profile). They do full reloads into the app shell. Fix: swap to `SiteLink` (detail pages don't prefetch, so there is no prefetch cost) |
| `next/image` | non-conformant (contained) | `<img>` in `D/_components/islands/ProgressBanner.tsx:71,79` (speaker and podcast avatars, external) and `D/_components/sections/SupportersSection.tsx:559` (Mux thumbnail) and `:632` (same-origin SVG). Fix: `next/image` with `fill`/sizes, through `getProxiedImageUrl` for the external ones |
| Server Actions for writes; no client data library | ok | no `fetch(`, swr, @tanstack or zustand in `D/` (the Admin Hub reads through Server Actions and its own read cache, `hubResource.ts`) |
| Server-side capture (rule 13) | non-conformant (contained) | topic upvote and catalyst rally return `analytics` to the client, which fires `captureEvent` (`app/_shared/lib/topicActions.ts:96`, `D/_lib/actions.ts:99` → `app/_shared/islands/useDelegatedClicks.ts:231-233`). `withCapture` has landed (favorite uses it, `D/_lib/actions.ts:57`). Fix: wrap both service calls in `withCapture` and drop the client capture |
| No RPC in loaders/actions | non-conformant (contained) | direct `.rpc(` in page loaders: `D/_lib/gapLoaders.ts:122,127,217,249` (boosted/pledged ids, public pledge activity, totals by cause) and `D/_lib/loaders/viewerBoost.ts:20` (`get_nomination_page_boosting`). These are frozen pledge-engine RPCs (rule 4), but other frozen calls already go through `services/pledges` (then `services/pledgeStats/nominationPage.ts`). Fix: move these five behind that service. The Supabase gate fallback is logged ("[S2][dx] Two gate implementations") |
| Imports | ok | nothing from `pages/**`, `prototypes/**`, `next/router` or `next/head`; `components/**` only `components/ui/**` (`Grid`) plus the Admin Hub exception (`app/_shared/islands/AdminHub*.tsx`). From `hooks/**` only types, plus `useShare` (the mandated chokepoint) and `useIsAdmin` (`WelcomeHost.tsx:6`) |

### Podcast, episode and event pages

`P` = `app/(app)/podcasts/[slug]`, `E` = `app/(app)/podcasts/[slug]/episodes/[episodeSlug]`.

#### `/podcasts/[slug]` — `app/(app)/podcasts/[slug]/page.tsx` vs `legacy/pages-router/pages/podcasts/[slug]/index.tsx` (→ `legacy/pages-router/components/podcast/v3/V3PodcastPage.tsx`)

| Feature | Status | Notes |
|---|---|---|
| `<head>`: title, description, canonical, og/twitter, artwork favicon + apple-touch-icon | parity | `P/_lib/metadata.ts` mirrors `V3PodcastPage.tsx:1307-1323`; og:image from `loadPodcastShareImage` (same `resolveSeoDefaultVariant` → `pd` → artwork → logo chain) |
| JSON-LD (PodcastSeries + breadcrumb + top-nominees ItemList) | parity | `P/_components/PodcastJsonLd.tsx` from the board's cached first page |
| 404 (missing slug) | parity | `generateMetadata` `notFound()` (real 404 for bots) + `HeroRegion` `notFound()`. Pages also 404'd on *any* SSR error; App falls back to the bundle, then the section error boundaries (better) |
| `Vercel-Cache-Tag: podcast-<slug>` header | intentionally dropped | docs/routes/podcast.md:210 ("caching is F8"); nothing invalidates by rule 6 |
| Claim banner + Claim dialog | parity | `ClaimBanner.tsx`, `dialogs/ClaimDialog.tsx`; `podcasters.claimSubmitted` server-captured (`app/_shared/islands/dialogs/claimActions.ts:49`), `bookDemo` client |
| Section nav: pills, Back to Podcasts, share, favourite star | parity | `SectionNavFrame` + `SectionNav.tsx`; star is a viewer slot |
| Favourite: signed-out → "Sign in to favorite", then the favourite goes through | parity | `P/_lib/actions.ts:49-79` `authPrompt.retry` |
| Favourite failure capture `podcast_v1:favorite_fail` | gap (contained) | Pages fired it (`hooks/usePodcastFavorite.ts:259`). `P/_lib/actions.ts:49-79` `togglePodcastFavorite` is a private copy over `callOwnApi` that never captures the failure and captures the success on the client. The shared Server Action `app/_shared/favorites/actions.ts:77-104` `setPodcastFavorite` already does both on the server (`withCapture` + `captureServerEvent(favoriteFail)`). Fix: call `setPodcastFavorite({ podcastId, favorite: !isFavorited, podcastName, source: "podcast_section_nav" })` from `runPageAction` and map its result; delete the copy |
| Hero: artwork, name, hosts, chips, description, socials, CTA, stats line, podium, topics card, fans card | parity | `P/_components/hero/HeroSection.tsx`; develop-parity port documented (podcast.md:188-210) |
| Pledge-summary line | parity | `hero/PledgeSummaryLine.tsx` |
| Saylor featured-campaign card on JRE (`V3PodcastPage.tsx:1490-1500`, `SaylorHeroCard`) | intentionally dropped | commit `a251c2cde` "comment out the hard-coded featured-nomination card", code removed in `1540506a2`. podcast.md:176 and :276 still describe the card: stale doc lines |
| Kairon live band + "All activity" dialog | parity | `sections/PlaySections.tsx`, `dialogs/ActivityDialog.tsx` |
| Spin, Swipe | parity | `app/_shared/sections/play/*` |
| Guest leaderboard (sort, category, pages, voters "+N" dialog, share, vote → `/nominate`) | parity | `sections/LeaderboardSection.tsx`; deviations listed in podcast.md:151-163 |
| Leaderboard admin status editor (contacted / scheduled / appeared) | gap (large) | Admin tool, not in the hub: "Hub gap" in finalization F3 table (`docs/archive/2026-10-app-router-docs/app-router-finalization.md` F3) |
| Topics & Questions: tabs, sort, Featured tab, upvote (+ share after), suggest (AI suggestions), share | parity | `sections/TopicsSection.tsx` → `app/_shared/sections/shape`; `nominations_v1:topic_upvote` server-captured (`app/_shared/lib/topicActions.ts:211-220`) |
| Topics: the **owner's** Edit / Delete menu on their own topic or question | gap (large) | Pages: `components/nomination/ShapeDiscussionSection.tsx:1282-1314` (owner Edit, owner/admin Delete). App `app/_shared/sections/shape/ShapeBody.tsx:222-280` renders only the upvote. Not a dropped admin tool (F3 lists only the admin feature/edit/delete menus), no decision found. Fix: `services/topics` update/delete (none exist: `services/topics/{index,reads,legacy}.ts`), two Server Actions with `withCapture`, a lazy menu island on owner rows (viewer hole already knows `viewerProfileId`). Shared with the nomination page |
| Topics admin: feature, paste-from-Claude, always-visible Featured tab | parity (in Admin Hub, coverage "verify") | finalization F3 table |
| Community Highlights: tabs, load more, Submit Highlight (signed-out → sign-in → form) | parity | `sections/HighlightsSection.tsx`, `dialogs/SubmitHighlightDialog.tsx` |
| Featured episode (spotlight) | parity | develop-parity redesign (`EpisodeHero` compact + `BreakdownGlance`), podcast.md:63-78 |
| Latest episodes: pages, hearts, share, AI badge | parity | `sections/EpisodesSection.tsx`; `episode_v1:save_toggled` |
| Featured fans | parity | `sections/FeaturedFansSection.tsx` |
| Share section (platform grid via `useShare`) | parity | `sections/ShareSection.tsx` |
| Similar pods ("You Might Also Like") | parity | `SimilarPods.tsx` |
| Share sheets (rally for show / nominee / topic / episode / fan / highlight; link sheet otherwise) | parity | `dialogs/ShareDialog.tsx`; on the canonical URL now, so podcast.md:180, :260 (F12, "shares the App Router URL") are stale |
| Event banner (next event taking questions) | parity (App-only feature) | `panel/PanelWidget.tsx`, live hole |
| First-visit welcome (+ `welcomeView` / `welcomeAction`) | parity | `PodcastWelcome.tsx` → `app/_shared/welcome/PageWelcomeHost.tsx` |
| `#vote` deep link → nominate flow | parity | `islands/ActionHost.tsx:68-72` (pair-only hashes don't apply to a show, as in `useEngageHashTrigger`) |
| `#topics`, `#highlights`, `#community`, section anchors | parity | `PODCAST_SECTION_ALIASES` via `PageEffects` |
| `?pledge=success|cancelled` | parity | deleted on the Pages route too (P5-R9 comment, `index.tsx:79`) |
| sr-only crawlable nominee / topic lists | intentionally dropped | podcast.md:183, :263 ("Decided": every first page is server-rendered) |
| Auto-seed (taxonomy, empty-show topics ensure) | parity | server side in `SideEffectsRegion` (`regions.tsx:149-163`) |
| Stored share card `pd.jpg` | parity | `ShareImageGate` (rule 15) |
| Inline admin tools (pencil, layout, title/description/categories/socials/image, seed dialogs, media managers, similar-pods editor, featured picker) | parity (in Admin Hub) | podcast.md:140-143, F3 table; admin island `SectionNav.tsx:30` |
| `GuestSuggestionModalV2` | n/a | dead on the Pages route (no `setShowSuggestionModal(true)` anywhere in `V3PodcastPage.tsx`) |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `MIGRATED` `/^\/podcasts\/[^/]+$/` (`routes.ts:21`); detail page (not in `PAGE_CLASSES`); `SAVED_PAGES.podcast` + `generateStaticParams` (`page.tsx:51-53`) |
| Cache tiers / nothing above first Suspense | ok | `page.tsx` synchronous frame; every region awaits `params` in its own Suspense; live/viewer reads after `connection()` |
| Viewer handling | ok | `ViewerHoles` + `ViewerSlot`s (`_lib/viewerHoles.tsx`) |
| Skeletons | ok | each visual region has a final-size skeleton; no-output regions have none; no `loading.tsx`. JRE's shapes, fitted per show by a sub-500 B style (podcast.md, "Skeleton fit") |
| Only-main-CTA loading | ok | every dialog `next/dynamic` in `ActionHost.tsx:25-33` |
| `SiteLink` | ok | raw `<a>` only for `#hash` anchors and external links (`HeroSection.tsx:257-333`, `LeaderboardSection.tsx:594`) |
| `next/image` | ok | no `<img>` |
| Server Actions for writes | ok | no `fetch('/api/…')`, no swr / tanstack / zustand |
| No RPC / own-API in loaders/actions | non-conformant (contained) | `P/_lib/actions.ts:62` favourite over `callOwnApi` (fix above, the shared in-process action exists); ~~`P/_components/regions.tsx:161` `getOwnApi(…/episodes-rss)` for the catalog sync trigger~~ **fixed (2026-10-15)**: `services/episodes.refreshEpisodeCatalog` in `after()` |
| Server-side capture (rule 13) | non-conformant (contained) | favourite captured on the client via `result.analytics` (`app/_shared/islands/useDelegatedClicks.ts:231`); same fix as above |
| Imports | ok | only `@/hooks/useAuthState` (`dialogs/SuggestTopicDialog.tsx:13`), an allowed shared auth hook (F17); Admin Hub bridge is the F3/F17 exception |
| Route doc freshness | non-conformant (contained) | `docs/routes/podcast.md:7-15` still says "parallel phase", "beside the canonical Pages route … not touched"; :176/:276 Saylor card; :180/:260 V3ShareModal App URL (F12). Fix: rewrite the status paragraph, drop the stale lines |

##### Retired `legacy/pages-router/pages/podcasts/[slug]/admin/index.tsx` — where did it go?

Password-gated "Host Dashboard" (`components/podcast/HostDashboard.tsx`, 1,387 lines: nominations,
signatures, topics, outreach, `GuestResearchModal`), hardcoded password `AGI2032` in the client
bundle (`admin/index.tsx:13`), `?password=` accepted in the URL. Added in `ba0b25689`; parked by the
cutover `30afb6d64` (migration §21: "every non-API Pages route except `/admin*`" — this path does
not start with `/admin`, so it was parked, not kept). Result: `/podcasts/<slug>/admin` now hits the
root `app/not-found.tsx` (404); the page survives only at `/pages/podcasts/<slug>/admin` (noindex,
no-store). No App Router page, no redirect in `next.config.js`, no doc or tech-debt entry, no link
to it anywhere in `app/`, `components/`, `lib/`. Its job is now the Admin Hub's (managers via
`podcast_managers`, admin-hub architecture.md:167, :216).

| Feature | Status | Notes |
|---|---|---|
| `/podcasts/[slug]/admin` Host Dashboard | gap (contained, decision) | Undocumented retirement. Fix: record the decision (retired in favour of the Admin Hub; podcast.md "Admin tools removed" + tech-debt), add a `next.config.js` redirect `/podcasts/:slug/admin → /podcasts/:slug?hub=…` (or to the parked page if hosts still use it), and delete the parked page with its hardcoded password when the parked pages go |

#### `/podcasts/[slug]/episodes/[episodeSlug]` — `app/(app)/podcasts/[slug]/episodes/[episodeSlug]/page.tsx` vs `legacy/pages-router/pages/podcasts/[slug]/episodes/[episodeSlug].tsx`

| Feature | Status | Notes |
|---|---|---|
| `<head>`: title, description (160), canonical, og/twitter, image | parity | `E/_lib/metadata.ts:13-30` |
| `?t=` moment: "— moment at m:ss" title + moment-card og:image (`[episodeSlug].tsx:226-240`) | gap (contained) | Logged: docs/routes/episode.md:338-345 "[S2][seo] `?t=` moment links lost their own title and card". Fix: read `searchParams.t` in `generateMetadata` (`page.tsx:35-41`), pass to `episodeMetadata`, add the file to `serverSessionExceptions.ts` |
| `?t=` seeks / `?play=1` / `?description=1` | parity | `WaveformPlayer` (`fromUrl`), `PageEffects` |
| JSON-LD `PodcastEpisode` (+ AggregateRating) | parity | `E/_lib/metadata.ts:33-55`, `regions.tsx:96-107` |
| 404 | parity | `generateMetadata` + `HeroRegion` `notFound()`; unknown episode syncs only on a stale catalog (deviation, episode.md:186) |
| Nav: back to the show, pills (only sections with content), share, favourite star | parity | `regions.tsx:41-58` |
| Favourite / listen later (signed-out → sign-in) | parity | `episode_v1:save_toggled` |
| Hero (art, meta, player, summary, description, stats strip, rating chip, campaign line) | parity | `app/_shared/sections/episode/EpisodeHero` |
| Takeaways, fact check, chapters, transcript, Ask, reviews, discussion, follow-ups, more episodes | parity | `E/_lib/sectionRegistry.tsx`; Discussion actually works (Pages route broken, episode.md:183) |
| Rail: rate, share card, share moment | parity | `E/_components/Rail.tsx` (rendered once) |
| Comment post / reply / like / report | parity | report is a dialog (deviation, episode.md:195) |
| Nav share sheet | parity | `ContextShareDialog`, canonical URL (episode.md:203 "App Router URL until cutover" is stale) |
| Analytics: save_toggled, transcript_expanded, ask_submitted, comment_reported, share_v1 | parity | same event set as `components/episode/**` |
| Admin "Generate breakdown" card | gap (large) | Hub gap for non-featured episodes, logged (episode.md:172-179, F3 table "Hub gap: recorded in admin-hub.md"); featured episodes have it in Manage |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `MIGRATED` (`routes.ts:23`); `SAVED_PAGES.episode` + `generateStaticParams` |
| Cache tiers / nothing above first Suspense | ok | `page.tsx` synchronous frame, regions in `regions.tsx` |
| Viewer handling | ok | `episodeViewerHoles` (`_lib/viewerHoles.tsx`) |
| Skeletons | ok | nav / hero / column / rail skeletons; no `loading.tsx`. `page.tsx:28` says "throws to error.tsx": the route's own `error.tsx` was removed in `4cc760530`; `app/(app)/error.tsx` catches it (stale comment only) |
| Only-main-CTA loading | ok | dialogs lazy in `islands/ActionHost.tsx`; moment popover lazy |
| `SiteLink` | ok | raw `<a>` only external (`sections/Breakdown.tsx:108` source link) |
| `next/image` | ok | one raw `<img>` in `app/_shared/sections/episode/islands/MomentPopover.tsx:112`, justified inline (canvas capture, `crossOrigin`) |
| Server Actions for writes | ok | no client fetch to `/api`, no client data library (transcript pages on a Server Action since PR 16) |
| No RPC / own-API in loaders/actions | non-conformant (large) | every write calls its route over HTTP: `E/_lib/actions.ts:47,55,72,82,104` + `app/_shared/lib/episodeSaveAction.ts:32` (`callOwnApi`); ~~`regions.tsx:130` `getOwnApi(episodes-rss)`~~ (fixed 2026-10-15: `refreshEpisodeCatalog` in `after()`). Logged: episode.md:241-242, :368-371 (extract `services/episodeEngagement`) |
| Server-side capture (rule 13) | non-conformant (contained) | save, report captured on the client from `result.analytics`; ask on the client (`islands/AskEpisode.tsx:28`); rating, comment post, comment like not captured at all (same as Pages). Fix: `withCapture` in `episodeSaveAction.ts`, `E/_lib/actions.ts` (+3 registry keys in `constants/analyticsEvents.ts` and `docs/analytics-events.md`) |
| Imports | ok | nothing from `components/**` (non-ui), `prototypes/**`, `pages/**`, `next/router`, `next/head` |

#### `/podcasts/[slug]/live`, `/podcasts/[slug]/live/responses`, `/podcasts/[slug]/events/[eventKey]`, `/podcasts/[slug]/events/[eventKey]/responses`

App-only pages: born on the App Router (`3353f7428` live form + responses, 2026-10-06; `0cfc35890`
events registry). No Pages counterpart on `origin/develop` (no `pages/**/live*` or `events` file ever
existed). Driven by `constants/podcastEvents.ts`; short links `app/(standalone)/d/beyond-tomorrow{,-debate}`
redirect here. No route doc: the only write-ups are the constants file's header, podcast.md:99
(banner read) and `docs/features/admin-hub/tech-debt.md:219-229` ("[S3][gap] Podcast event forms are a
hardcoded registry"). **Not in `MIGRATED`** (`app/_shared/lib/routes.ts:14-45`).

| Feature | Status | Notes |
|---|---|---|
| Form page (art, title, when/where, on stage, question + involvement form, OTP code step, thanks) | n/a (no counterpart) | `panel/EventFormPage.tsx`, `PanelForm.tsx`, `PanelAfterSubmit.tsx`; `?preview=code|thanks` |
| Form submit capture `podcast_form_v1:submitted` | ok | server, `withCapture` (`P/_lib/actions.ts:110`) |
| Metadata | ok | noindex; responses `EVENT_RESPONSES_METADATA` noindex |
| 404 for unknown event / show | ok | `notFound()` in the page body (whole page blocks, so the status is real) |
| Responses: access for admins + the show's managers, Questions / Everyone tabs, CSV, 10 s refresh | n/a | `EventResponsesPage.tsx`, `EventResponsesBody.tsx` via `ViewerView` |
| Responses, signed out: "Sign in … then reload this page" with no sign-in control | gap (contained) | `EventResponsesBody.tsx:38-49`. Fix: render the shared sign-in dialog button there; `AutoRefresh`/`refreshViewer` already re-reads after sign-in |
| Responses tabs (`?view=all`) navigate with a full page load | gap (contained) | `EventResponsesBody.tsx:77-78` `SiteLink` → `linkKind` "hard" because the path is not in `MIGRATED`. Fix: add `/^\/podcasts\/[^/]+\/(live|events\/[^/]+)(\/responses)?$/` to `MIGRATED` (`routes.ts:21-23`) |
| Admin Hub entry to the responses | gap (large) | logged in admin-hub tech-debt.md:219-229 (planned: events set up from the hub) |

**Architecture conformance** (all four pages)

| Check | Result | Notes |
|---|---|---|
| Classification | non-conformant (contained) | missing from `MIGRATED` (rule 9: "a new page is classified in routes.ts in the same PR"); every `SiteLink` to them is a hard `<a>`. Fix: the regex above |
| Cache tiers / nothing above first Suspense | non-conformant (contained) | `export const instant = false` (codemod opt-out) and the default exports `await Promise.all([params, searchParams])` + `loadPodcast` at the top with no `<Suspense>`: `events/[eventKey]/page.tsx:10,32-36`, `events/[eventKey]/responses/page.tsx:10,22-28`, `live/page.tsx:10,31-35`, `live/responses/page.tsx:10,21-27`. The form page reads `searchParams` only for `?preview=` (a dev affordance). Fix: synchronous frame, the body in a Suspense with a form-size skeleton, `?preview=` read in `PanelForm` (`useSearchParams`) or dropped, responses `view` read the same way; remove `instant = false` (docs/playbooks/caching.md:8-9: "a page's own PR removes it") |
| Viewer handling | ok | form: client `useAuthState` in the island; responses: a server viewer hole (`responsesHoles.tsx`) reading the verified cookie (a `ViewerView` until 2026-10-22) |
| Skeletons | non-conformant (contained) | form page: no boundary at all (fixed by the row above); responses: `ResponsesSkeleton` ok |
| Only-main-CTA loading | non-conformant (contained) | `PanelForm.tsx:13` statically imports `PanelCodeStep` / `PanelThanks` (secondary steps, `PanelAfterSubmit.tsx` 133 lines, OTP input, toaster); `OnboardingFlow` inside is already `dynamic`. Fix: `next/dynamic` the two steps |
| `SiteLink` | ok | raw `<a>` only for the CSV download (`/api/…?format=csv`) and `mailto:` |
| `next/image` | ok | |
| Server Actions for writes | ok | `submitPanelForm` (in process, `services/podcasts` `panelForms.ts`) |
| No RPC / own-API | ok | |
| Imports | ok | `@/hooks/useAuthState`, `@/hooks/useOtpVerification` (shared auth hooks, F17 allowance) |
| Route doc | non-conformant (contained) | no page doc for four routes (CLAUDE.md §4 / page playbook §15). Fix: a short "Event pages" section in docs/routes/podcast.md (registry, the four paths, short links, access, the `MIGRATED` entry) |

### Profile, landing, fan dashboard and account pages

#### `/profiles/[slug]` — `app/(app)/profiles/[slug]/page.tsx` vs `legacy/pages-router/pages/profiles/[username].tsx` (`ProfileLayout` → `KOLProfileView` / `FanProfileView`)

| Feature | Status | Notes |
|---|---|---|
| Title / description / keywords (speaker "Vote for X" + totals; fan) | parity | `_lib/metadata.ts:190-209`, same copy; follows the rendered view (profile.md Deviations) |
| Canonical, og/twitter, `profile:*`, robots, appleWebApp | parity | `_lib/metadata.ts:212-240`; canonical by slug (profile.md "Slug first") |
| og:image speaker: custom → `sd` card → avatar → logo | parity (reachability check dropped, profile.md:218) | `_lib/loaders.ts:141-155` |
| og:image on a FAN profile | gap (contained) | `loaders.ts:150` always names the speaker `sd` card at the slug, but the card is only ensured for the speaker view (`regions.tsx:203` returns early for fans), so a fan's og:image can point at a missing file; Pages checked reachability and fell back to the avatar. Fix: skip the card candidate when `model.view === "fan"` (`page.tsx:68`), or ensure the card for both views |
| JSON-LD Person + ProfilePage | parity | `regions.tsx:307-323` |
| sr-only summary + `<noscript>` show list | intentionally dropped | profile.md:220 |
| 404 unknown; username / handle → 308 to slug | parity (improved): an unknown address is a real 404 for every visitor from `proxy.ts` (PR 19), not only for HTML-limited bots | `proxy.ts` (`missingProfile`), `page.tsx:59-64`, `_lib/legacyAddress.ts` |
| `?view=fan` (ProfileLayout.tsx:26) | intentionally replaced by `?v=` (profile.md:199) — but old inbound links and one live Pages emitter (`components/podcast/v2/NominationSupportersSection.tsx:784`) now render the default view | gap (contained, optional): alias `view` in `requestedView` (`_lib/liveModel.ts:18-20`), or say "not honoured" in profile.md |
| `trackSpeakerVisit` (localStorage recently-visited) | dropped, no effect | nothing reads `getRecentlyVisited*` (`utils/recentlyVisited.ts` only) |
| `profile_v1:details_view` (signed in, `is_own_profile`) | parity | `islands/ActionHost.tsx:367-371`, adds `view`, `view_source` |
| Speaker: section nav, Overview pill, active tracking, star, Share speaker | parity | `regions.tsx:213-230`, `actions.ts:41-75` (`speakers_v1:favorite_toggle`) |
| Speaker: nav pills for EMPTY sections (Topics / Media / Share) hidden | gap (contained) | Pages hid them (`KOLProfileView.tsx:1591-1598`). App `navSections` (`pageModel.ts:141`) is layout visibility only; `sectionRegistry.tsx:119` returns `null` for a section with no content, so `app/_shared/islands/PageEffects.tsx:103` (`!!el && el.childElementCount === 0`) finds no element and the pill stays, scrolling nowhere (most speakers have no campaigns). Fix: render `<section key={id} id={id} data-section-ref-key={id} hidden />` instead of `null`; same at `app/(app)/podcasts/[slug]/_lib/sectionRegistry.tsx:145` |
| Speaker hero (avatar, socials, hosts, chips, bio, stats line, podium, pledge line, Saylor card, Donate `donate_to_campaign:click`) | parity | `hero/SpeakerHero.tsx`, `islands/DonateToCampaign.tsx` |
| Speaker hero Vote (NominateModal + confetti), board Vote / Rally / mobile share | intentionally changed | links into `/nominate` (profile.md:159, :209) |
| Kairon, Spin, Swipe, Topics + campaign vote, Board (search, sort, table/cards, money badges, load more, Shape), Media, Activity, Featured fans, Share grid, Find more, owner Sign out, welcome | parity | `sections/*`, `islands/CampaignVote.tsx`, `dialogs/ShapeDialog.tsx`, `hero/SpeakerWelcome.tsx` |
| Dive Deeper section | intentionally dropped | profile.md:204 |
| Campaign cards link to `/petitions/<slug>` | gap (contained, doc only) | dropped in code (`sections/SpeakerSections.tsx:58`, "petition page is retired"); Pages `components/campaign/CampaignTopicCard.tsx:74`. Add a Deviations line to profile.md |
| Board load error "We couldn't load the leaderboard" + Try again | gap (contained) | Pages `KOLProfileView.tsx:676-696`; App generic `SectionFailed`, no retry (`sectionRegistry.tsx:124-128`). Fix: retry (`router.refresh`) in `SectionFailed`, or document the shared pattern |
| Admin pencil, title editor, photo replace (both views), media managers | in Admin Hub | profile.md:189-195; `AdminHub` in `SpeakerNav` and beside the fan Back (`FanView.tsx:52`) |
| Fan: Back (falls back to `/speakers`), hero, stat rail, Vote now (→ `/nominate`), Share fan, owner Settings / View my pledges / pledges strip / sign-out | parity | `fan/FanView.tsx`, `islands/OwnerPledges.tsx`, `islands/BackButton.tsx` (profile.md:217) |
| Fan favourites: 4 quadrants, See all / Show less, owner Add podcast / speaker, remove nomination ✕, episodes Favourites/Watchlist, empty states | parity | `fan/FanFavorites.tsx`, `dialogs/AddFavoriteDialogs.tsx`, `actions.ts:78-95` (`nominations_v1:favorite_toggle`), `episode_v1:save_toggled` `profile_shelf`; the episode control only removes (Pages could re-toggle in place) |
| Fan Activity / Comments tabs + `profile_v1:profile_tab_click` | parity (improved: `?activity_tab`/`?activity_page` URL state) | `fan/FanActivity.tsx:69,95-115` |
| Fan activity "Load more" | parity | **fixed (2026-10-15)**: reads only the next page, appended in place (`islands/ActivityMore.tsx`, `_lib/sectionActions.tsx` `loadFanActivityPages`), with no cap: it appends until the feed ends, as Pages (`FanProfileView.tsx:505-528`). A `?activity_page=N` link reads pages 2..N in one request, N clamped to 20 (`_lib/loaders/fan.ts` `ACTIVITY_LINK_MAX_PAGE`) |
| Fan activity row links (votes, shares, topics, favourited speakers) | intentionally dropped (profile.md:211-213) — functional loss | feed returns handles, no slugs (`FanActivity.tsx:374-396`). Optional interim: link `/podcasts/<slug>/guests/<handle>` (308s to slug) as Pages did; real fix is page-rpc-redesign §9 |
| Fan petition / pledge / referral row links | gap (contained, doc only) | `FanActivity.tsx:378-381` returns `#` (petitions retired); no profile.md line |
| Episode comments, Ratings & reviews | parity | `fan/EpisodeActivity.tsx` |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `MIGRATED` `/^\/profiles\/[^/]+$/`; `SAVED_PAGES.profile`, `generateStaticParams` (`page.tsx:88`) |
| Cache tiers | ok | synchronous frame; every region awaits `params` inside its own Suspense (`page.tsx:98-148`); gate entity, sections content, counts live |
| Viewer handling | ok | `ViewerHoles` + `ViewerSlot`s (`regions.tsx`, `_lib/viewerHoles.tsx`) |
| Skeletons | ok | nav / hero / section-list skeletons; no-output regions without fallback. Known debt: speaker-shaped skeletons, Kairon skeleton too tall (profile.md Tech debt) |
| Only-main-CTA loading | ok | dialogs `next/dynamic` (`ActionHost.tsx:350-356`) |
| `SiteLink` | ok | no raw `next/link` / `<a href="/` |
| `next/image` | ok | no `<img>` |
| Server Actions for writes / reads | non-conformant (contained) | `islands/OwnerPledges.tsx:32` browser `fetch("/api/v2/pledges")`; reuse `loadPledgesDashboard(token)` (`app/(app)/pledges/_lib/actions.ts`) |
| No own-API in actions | ok | **fixed**: the star runs the shared `setSpeakerFavorite` (`app/_shared/favorites/actions.ts`) over `services/favorites` in process, same messages, 30/min bucket and server-side capture (`_lib/actions.ts` `toggleSpeakerFavorite`) |
| Server-side capture (rule 13) | non-conformant (contained) | `actions.ts:64-73`, `:90-93` return `analytics` that `app/_shared/islands/useDelegatedClicks.ts:231-233` fires in the browser; wrap in `withCapture` like `voteForCampaignSpeaker` (`actions.ts:133`). Shared pattern, likely on other pages too |
| Imports | ok | only `components/ui/**`; `@/hooks/useAuthState` in client `ShapeDialog.tsx:15` |

#### `/profiles/[slug]/edit` — `app/(app)/profiles/[slug]/edit/page.tsx` vs `legacy/pages-router/pages/profiles/[username]/edit.tsx`

| Feature | Status | Notes |
|---|---|---|
| Title "Account Settings \| dLogos", noindex, canonical | parity (improved) | `page.tsx:43-53` (Pages had none) |
| Unknown slug | parity (improved) | real 404 (account-pages.md Deviations) |
| `/profiles/<username\|handle>/edit` | gap (contained) | 404s (`page.tsx:58`); the profile page 308s legacy segments. Fix: before `notFound()`, `loadLegacyProfileSlug(routeSlug)` (`_lib/loaders.ts:99`) → `permanentRedirect` to `/profiles/<slug>/edit` |
| Access Denied (visitor / signed out), Verification Required, Authentication Required | parity (improved) | `_lib/actions.tsx:70-79`, `SettingsGate.tsx:135-240` |
| Avatar, names, bio, is_public rules, email change, X link/unlink, slug-change URL replace | parity | `UserSettingsForm.tsx`, `SettingsGate.tsx:196-202`; the wallet add-email was retired with the wallet login (2026-10-14; an account with no email sees a note, no control) |
| Shell "Settings" link with no slug | gap (contained) | `app/_shared/lib/viewer/reads.ts:115` falls back to `/profiles` (no page). Fix: hide the item, or `/speakers` |
| Profile freshness after save | note | profile gate is entity-cached, nothing invalidates (rule 6); old name/avatar until the lifetime ends (Pages refetched) |
| Analytics | parity | none on either side |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `MIGRATED` `/^\/profiles\/[^/]+\/edit$/` |
| Nothing awaited above first Suspense | non-conformant (contained) | `page.tsx:13` `instant = false`; `page.tsx:56-59` awaits `params` + `loadProfileGate` with no `<Suspense>`. Fix: gate inside a region under `<Suspense fallback={<SettingsSkeleton />}>`, `notFound()` from there, drop `instant` |
| Viewer handling | ok | a server viewer hole, `settingsViewerHoles` (`ViewerView` until 2026-10-22) |
| Skeletons | ok | `SettingsSkeleton` |
| Only-main-CTA loading | ok | form lazy (`SettingsGate.tsx:17`) |
| Server Actions for writes | non-conformant (large, documented) | form writes `profiles` from the browser Supabase client (RLS); account-pages.md weaknesses |
| Imports | ok | client hooks `useAuthState`, `useTwitter`, `useAuth` |

#### `/` — `app/(app)/(home)/page.tsx` vs `legacy/pages-router/pages/index.tsx` (landing branch)

| Feature | Status | Notes |
|---|---|---|
| SEO head (`PAGE_SEO.home`) | parity | `page.tsx:6` `pageMetadata(PAGE_SEO.home)` |
| JSON-LD WebSite + trending podcasts + speakers | parity | `Landing.tsx:63-87` |
| sr-only crawler ranked lists | parity | `Landing.tsx:88-113` (SiteLink; speaker href by slug) |
| Sections: hero, How it works, Use cases, Featured, Signal band, Why, Trending, Blog, FAQ, Steps CTA, footer | parity | `Landing.tsx:42-57` (same order as `LandingPage.tsx:65-78`) |
| Hero picker (Lock, Shuffle, Vote now, teaser) | parity | nominate flow's `PickerStage` hero mode (home.md pillar 3) |
| `landing.ctaClicked` (hero start/open, featured, grid, blog, steps, footer) | parity | `PickerStage.tsx:671,686` data-track-*; `DataSections.tsx` `tracked(...)` |
| `landing.viewed` | parity | `islands/LandingEffects.tsx` |
| `landing.newsletterSubscribed` | parity | shared footer `NewsletterForm` |
| Landing Nav `sign_in` / `explore` CTAs | parity | shell `SiteNav.tsx:112,154`, `NavControls.tsx:126` |
| Signed-in visitor gets dashboard at `/` | intentionally dropped | now `proxy.ts:146` 307 → `/home` (home.md "Architecture v2 (2026-10-09)") |
| `useChromeAuthSignal` hold while a flow is open | intentionally dropped | flow lives on `/nominate`; hero links out (home.md pillar 3) |
| `<img>` How-it-works glyphs | non-conformant (see below) | `StaticSections.tsx:31` |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `PAGE_CLASSES["/"]` static, `MIGRATED` `/^\/$/` |
| Cache tiers | ok | `Landing` frame static; `loadLanding` deploy, posts daily, counts/feed live holes (home.md PR 10) |
| Viewer handling | ok | no session read; `proxy.ts` cookie redirect only |
| Skeletons | ok | each data section own Suspense + skeleton (`Hero.tsx:36`, `DataSections.tsx`); no `loading.tsx` |
| Only-main-CTA loading | ok | motion islands only |
| `SiteLink` | ok | no raw `next/link` / `<a href="/` |
| `next/image` | non-conformant (contained) | `StaticSections.tsx:31` `<img>` for same-origin SVG (eslint-disabled, justified: SVG not optimised). Fix: `next/image` with `unoptimized`, or record as an allowed exception |
| Server Actions for writes | ok | no writes (newsletter is the footer's action) |
| No RPC / own-API in loaders | ok | `services/discovery`; legacy fallback without pooler (home.md) |
| Imports | ok | none from `components/**` (non-ui), `prototypes/**`, `pages/**` |

#### `/home` — `app/(app)/home/page.tsx` vs `legacy/pages-router/pages/home.tsx` (+ the signed-in branch of `legacy/pages-router/pages/index.tsx` → `prototypes/fan-home`)

| Feature | Status | Notes |
|---|---|---|
| Old `/home` = 301 → `/for-fans` (→ `/`) | intentionally dropped | `/home` is now the dashboard (home.md "Architecture v2"); signed out it redirects to `/` from its first node (`SIGNED_OUT_HOME_SCRIPT`), a stale hint from its board hole (`SignedOutHome`), not a server 301 |
| Title "Your dashboard \| dLogos", `noindex, nofollow` | parity | `page.tsx:19` |
| Masthead greeting, tagline, stat rail → StatModal | parity | `DashboardBoard.tsx:186-240`, StatModal lazy |
| Next actions dismiss / restore / "Dismissed (n)" | parity | `DashboardBoard.tsx:128-311` |
| Your nominations: cards/table, 12 per page, Load more, step tracker tooltips | parity | `DashboardBoard.tsx:512-566` |
| Updates, Episodes on watchlist, Suggested carousel, Empty state | parity | `sections.tsx` |
| Pledges cell | parity (deviation logged) | "Soon" until the browser read lands (home.md Deviations) |
| Cards: in-place quick vote, "Voted" state, money hovers | intentionally dropped / logged | vote = flow link; "Voted" + hovers logged as open features (home.md "Deviations", "Open, and why") |
| `?state=empty` preview, seeded sample | intentionally dropped | home.md Deviations |
| Analytics | parity | Pages fan-home fired none; card shares via `BrowseActionHost` (`share_v1:*`) |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `PAGE_CLASSES["/home"]` viewer |
| Cache tiers | ok | static shell; board and suggestions in server viewer holes (one statement each, viewer tier); updates and trending content tier |
| Viewer handling | ok | `ViewerSlot` server holes (`homeViewerHoles`) |
| Skeletons | ok | `DashboardSkeleton` (masthead-shaped) |
| Only-main-CTA loading | ok | `StatModal` via `next/dynamic` (`DashboardBoard.tsx:52`) |
| `SiteLink` | ok | |
| `next/image` | non-conformant (contained) | `DashboardBoard.tsx:463` `<img>` 16 px podcast badge. Fix: `next/image` `width/height=16` |
| Server Actions / no client data lib | non-conformant (contained) | `DashboardBoard.tsx:85` browser `fetch("/api/v2/pledges")`. `/pledges` already reads the same list through `loadPledgesDashboard(token)` (`app/(app)/pledges/_lib/actions.ts`); call that action with the token instead |
| No RPC / own-API in loaders | ok | services in process (`loaders.ts`) |
| Imports | ok (note) | `loaders.ts:14`, `lib/dashboardModel.ts:3` import a TYPE from `@/hooks/useHottestNominees`; move `HottestNomination` next to `services/discovery` |

#### `/notifications` — `app/(app)/notifications/page.tsx` vs `legacy/pages-router/pages/notifications.tsx` (`components/notifications/NotificationsPage.tsx`)

| Feature | Status | Notes |
|---|---|---|
| Title "Notifications · dLogos" | parity | `page.tsx:21`; now `noindex` + real canonical (account-pages.md Deviations) |
| Deep-login gate → `/` | parity (improved) | server redirect in `_lib/actions.tsx:48-51` plus the Pages client check (`NotificationsInbox.tsx:78-81`) |
| Header, unread pill, Mark all as read | parity | `NotificationsInbox.tsx:193-201` |
| Filter pills (client-side over loaded rows) | parity | `:204-218` |
| Buckets Today / This Week / This Month / Earlier | parity | `:17-41` |
| Row: copy, mark, unread dot, link (or button), mark-read on click | parity | `NotificationRow.tsx:94-99` (`SiteLink`, keepalive PATCH) |
| Show older (cursor) | parity | `:241-245` |
| Realtime + focus refetch | parity | `inboxApi.ts:324-348` |
| Empty state (Lottie), filtered-empty line | parity | `EmptyState.tsx`, `:239` |
| Bell in step with inbox | parity (deviation logged) | bell follows via realtime (account-pages.md Deviations) |
| Failure feedback (read / mark-read fails) | gap (contained), inherited | read failure shows the empty inbox (`NotificationsInbox.tsx:96-100`), mark-read failures only `console.error` (`:136-139`, `:156-159`); Pages equally silent. Fix: an error line / `sonner` toast on each catch |
| Analytics on mark read | parity | none on Pages either (account-pages.md Writes) |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `PAGE_CLASSES["/notifications"]` viewer |
| Cache tiers | ok | static shell, nothing cached |
| Viewer handling | ok | `ViewerView load={loadNotificationsInbox}` |
| Skeletons | ok | `InboxSkeleton` |
| Only-main-CTA loading | ok | Lottie and realtime client lazily imported |
| `SiteLink` | ok | |
| `next/image` | ok | no `<img>` |
| Server Actions for writes | conformant (2026-10-15) | `_lib/inboxActions.ts`: the read and both writes are Server Actions over `services/notifications` that take and verify the fan's Supabase token (account-pages.md pillar 1) |
| No RPC / own-API | ok | |
| Imports | ok | copy registers now in `lib/notifications/*` |

#### `/pledges` — `app/(app)/pledges/page.tsx` vs `legacy/pages-router/pages/pledges.tsx` (`legacy/pages-router/components/pledges/PledgesDashboard.tsx`)

| Feature | Status | Notes |
|---|---|---|
| Title "Pledges \| dLogos" | parity | `page.tsx:19`, plus `noindex` |
| Pledging-UI client gate → `/` | parity | `PledgingUiGate.tsx` |
| List, empty / signed-out notices, selection | parity | `PledgesDashboard.tsx:191`, list rows |
| `?pledge=<id>` deep link | parity (improved) | `PledgesDashboard.tsx:89`; selection sticks (account-pages.md Deviations) |
| Detail: timeline, fee tooltip, window notice, nomination link, episode link | parity | `:349-363`, `:415`, `:426-429` |
| Change pledge / Start a new pledge | intentionally dropped (as takeover) | navigates to `/nominate` pledge step (account-pages.md Deviations) |
| Revoke (confirm dialog, toast, `clearLocalPledge`) | parity | `:162-179`, `RevokeDialog` lazy; `pledges_v1:revoked` server capture |
| Receipt dialog (communications) | parity | `ReceiptDialog` lazy |
| Renewal panel: renew / reaffirm / reactivate, Update card, Complete the charge, terms | parity | `PledgeRenewalPanel.tsx:158-160,194,202,224`; captured on server |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `PAGE_CLASSES["/pledges"]` viewer |
| Cache tiers | ok | static shell `○`, reads in Server Actions |
| Viewer handling | ok (documented) | token-proven Server Actions after hydration (account-pages.md pillar 1, 3) |
| Skeletons | ok | `PledgesDashboardSkeleton` |
| Only-main-CTA loading | ok | dialogs `next/dynamic` (`:39-42`) |
| `SiteLink` | ok | |
| `next/image` | ok | |
| Server Actions for writes | ok | `_lib/actions.ts` (`revokePledgeAction`, `affirmPledgeAction`) |
| No RPC / own-API | ok | `services/pledges` (frozen engine's functions) |
| Imports | ok | `@/hooks/useAuthState` only |

#### `/pledges/[id]/complete`, `/pledges/[id]/update-card` — vs `legacy/pages-router/pages/pledges/[id]/complete.tsx`, `update-card.tsx`

Frozen by rule 4 (the pledge engine's Stripe screens). Deviations below are noted as frozen, not gaps.

| Feature | Status | Notes |
|---|---|---|
| Back to pledges, retry / read headers, Stripe confirm, links to update-card and `?pledge=` | parity | copies `CompletePledge.tsx`, `UpdateCard.tsx`, `PledgeCardUpdateForm.tsx` |
| Titles; `noindex` | parity | `generateMetadata` in each `page.tsx` (Pages set `<title>` client-side; account-pages.md) |
| Unknown / foreign id → 200 "We couldn't find that pledge." | parity | account-pages.md Deviations |
| URL shape `/pledges/<id>/update-card` (decline email contract) | parity | |
| "Loading" until hydrated | frozen deviation | account-pages.md Deviations |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | param routes (not in `PAGE_CLASSES`), `MIGRATED` `/^\/pledges\/[^/]+\/(complete\|update-card)$/` |
| Cache tiers / nothing awaited above Suspense | frozen deviation | `complete/page.tsx:9`, `update-card/page.tsx:9` `export const instant = false` (codemod opt-out) and `await params` with no `<Suspense>`. Contained if unfrozen: move the island into a `<Suspense>` taking `params`, drop `instant` |
| Viewer handling | ok | the fan's token, verified by the `/pledges` Server Actions (`_lib/pledgeScreen.ts`) |
| Skeletons | frozen deviation | no Suspense / skeleton |
| No client data library | ok (2026-10-14) | reads are Server Actions (`usePledgeDetail`, `waitForPledgeConfirmation`); the `[id]` layout's `QueryClientProvider` is gone |
| Imports | ok | no `hooks/**` (the money hooks are deprecated) |

### Browse indexes, blog, polls, content and marketing pages

`origin/develop` (`419967c5f`), where they already lived in `app/(standalone)/`.

Shared facts for this group:
- `pageMetadata(PAGE_SEO.x)` (`app/_shared/lib/metadata.ts`) emits SEOHead's title, description,
  keywords, canonical, og and twitter tags, so every `PAGE_SEO` page has metadata parity by construction.
- Import grep over every page dir in this group (`@/components/` other than `ui/`, `@/pages`,
  `@/prototypes`, `next/router`, `next/head`, swr/@tanstack/zustand, `.rpc(`, `callOwnApi`,
  `fetch('/api`, `loading.tsx`) finds nothing. `@/hooks/useFocusTrap` in
  `sponsors/_components/islands/Estimator.tsx:5` is a `hooks/` import, which the rule list doesn't forbid.
- No-space `<Suspense>` boundaries (CrawlerBlock, HeadRegion, LiveNumbers) are all listed in
  `app/_shared/__tests__/noSpaceBoundaries.ts`.

#### `/podcasts` — `app/(app)/podcasts/(index)/page.tsx` vs `legacy/pages-router/pages/podcasts/index.tsx`

| Feature | Status | Notes |
|---|---|---|
| Hero h1 + 4 totals | parity | `HeroStatsSection`, deploy tier |
| Grid: sort / categories / show-all | parity | Pages kept this state in `useState`. App also puts it in the URL (`?grid_sort/_domain/_all`, applied after hydration, browse-indexes.md "[S3][seo]") |
| Search (Elasticsearch) | parity | `searchBrowse` Server Action replaces `useRemoteSearch` GETs |
| Shelves (top-5 domains), Up-and-coming rail, closer | parity | |
| "Nominate them" / vote | parity | Opened the engage dialog on Pages; now links into `/nominate` (browse-indexes.md pillar 5) |
| Suggest a podcast | parity | `suggestPodcast` action, `podcast_v1:suggestion_sent` via `withCapture` (`app/_shared/sections/browse/actions.ts:86`) |
| Share a card | parity | `share_v1:*` through `ActionHost` |
| Card "Voted" state | gap (large), logged | browse-indexes.md Tech debt "[S2][seo] … Cards show no Voted state". Needs a viewer overlay over the cached grid |
| Top backers / boosters money hover | gap (contained–large), logged | Same tech-debt entry. Bring it back as a lazy island |
| Toolbar "Clear" also clearing the typed query | intentionally dropped | browse-indexes.md Deviations "Search Clear" |
| Page view `podcasts.pageView` | parity | `page.tsx:41`, `user_signed_in` from `html[data-auth]` |
| SEO: title/desc/canonical, PodcastList + Breadcrumb JSON-LD, sr-only list | parity | `_components/sections.tsx:129-160` |

#### `/speakers` — `app/(app)/speakers/page.tsx` vs `legacy/pages-router/pages/speakers/index.tsx`

| Feature | Status | Notes |
|---|---|---|
| Hero + totals, grid, derived categories, rails (Trending, Where they're wanted), Add a speaker, closer | parity | rail "this month" is now the 30-day count (browse-indexes.md working notes) |
| Search, share, suggest (`speakers_v1:suggestion_sent`) | parity | |
| `speakers.pageView` | parity | `page.tsx:34` |
| Card Voted state / money hovers | gap (large), logged | as /podcasts |
| SEO: SpeakerList + Breadcrumb JSON-LD, sr-only list | parity | Pages emitted it only when the list was non-empty; App always emits it (harmless) |

#### `/explore` — `app/(app)/explore/page.tsx` vs `legacy/pages-router/pages/explore.tsx`

| Feature | Status | Notes |
|---|---|---|
| Hero (CyclingWord tail, no counters), grid, top-3 shelves, 4 rails, closer | parity | develop port 2026-09-29 (browse-indexes.md) |
| Search "everything" | parity | |
| Mini pair teaser | intentionally dropped | off upstream (browse-indexes.md "Ported from develop") |
| Page view | parity | none on either side |
| Card Voted state / money hovers | gap (large), logged | as /podcasts |
| SEO: WebSite + PodcastList JSON-LD, sr-only rising list | parity | `_components/sections.tsx:162-195` |

**Architecture conformance (the three browse indexes)**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `PAGE_CLASSES` static (`routes.ts:94-96`), `MIGRATED` |
| Cache tiers | ok | page synchronous; regions are deploy tier; counts are live holes |
| Viewer handling | ok | no session read; page view reads `html[data-auth]` |
| Skeletons | ok | each region has a sized skeleton; CrawlerBlock is a no-space boundary |
| Only-main-CTA loading | ok | category menu, results and dialogs load on intent |
| SiteLink | ok | |
| next/image | ok | no `<img>` |
| Server Actions for writes | ok | |
| No RPC / own-API in loaders | ok | via `services/discovery`, Drizzle only (the `lib/load-*` fallback went on 2026-10-16) |
| Imports | ok | |

#### `/blog` — `app/(app)/blog/page.tsx` vs `legacy/pages-router/pages/blog/index.tsx`

| Feature | Status | Notes |
|---|---|---|
| Hero, category pills, featured, grid, pagination, empty state | parity | |
| `?category=` / `?tag=` / `?page=` | parity | Applied in the browser via `SwapRegion` + `loadBlogBody`, so crawlers get the default list (blog.md working notes) |
| SEO title/description | parity | canonical/og:url are now `/blog` (Pages pointed at home; blog.md Deviations) |

#### `/blog/[slug]` — `app/(app)/blog/[slug]/page.tsx` vs `legacy/pages-router/pages/blog/[slug].tsx`

| Feature | Status | Notes |
|---|---|---|
| Draft banner, breadcrumb, pills, title, deck, byline, cover | parity | |
| ToC (scroll-spy), body, CTA card, author bio | parity | ToC rendered on the server (blog.md Deviations) |
| Keep reading (3 related) | parity | streamed |
| Share X / LinkedIn / copy, `share_v1:content_share` (`content_type: blog`, `surface: blog_post`) | parity | `data-share` + `ActionHost` (`regions.tsx:69`) |
| Metadata: title, desc fallback chain, canonical, og:image = cover, og:type article, draft noindex | parity | `_lib/metadata.ts` |
| BlogPosting + Breadcrumb JSON-LD (none on drafts) | parity | |
| 404 on unknown slug | parity | `generateMetadata` → `notFound()`. Real 404 for HTML-limited bots, 200 + noindex for browsers (page.md §10) |

**Architecture conformance (blog)**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `/blog` static; `SAVED_PAGES.blogPost` + `generateStaticParams` |
| Cache tiers | ok | daily; drafts/misses held for seconds |
| Viewer handling | ok | none needed |
| Skeletons | ok | hero/body/related bones; HeadRegion no-space |
| Only-main-CTA | ok | ToC island + one ActionHost |
| SiteLink / next/image | ok | `renderableImage` + `next/image` (blog.md still says "`getProxiedImageUrl` on covers", which is stale; doc-only fix) |
| Writes / RPC / imports | ok | |

#### `/polls` — `app/(app)/polls/page.tsx` vs `legacy/pages-router/pages/polls/index.tsx`

| Feature | Status | Notes |
|---|---|---|
| Hero, search, category pills, Shows/Speakers menu, sort, Answered | parity | `PollsBoard` island (same controls, `PollsBoard.tsx:178-263`) |
| Vote (anon + signed in), `polls.voted` | parity | `votePoll` action, captured on the server. A failed vote now toasts (polls.md Deviations) |
| Share `share_v1:*` | parity | lazy `PollShareDialog` |
| `polls.pageView` | parity | `page.tsx:51` |
| Metadata | parity | twitter/og image added (pageMetadata defaults) |

#### `/polls/[slug]` — `app/(app)/polls/[slug]/page.tsx` vs `legacy/pages-router/pages/polls/[slug].tsx`

| Feature | Status | Notes |
|---|---|---|
| Back link, subject line, categories, card, related ≤3 | parity | |
| Viewer's own vote | parity | viewer hole `ViewerSlot id="votes"` |
| Anonymous vote after reload | gap (contained), logged; parity with Pages | polls.md "[S3][gap]". Fix: read `readMyPollVotes` in `app/_shared/sections/polls/islands/PollCard.tsx` |
| `polls.pollView` | parity | `HeadRegion` |
| Metadata + QAPage JSON-LD | parity | og:image made absolute (polls.md Deviations) |
| 404 | parity | `generateMetadata` → `notFound()` |
| Single footer (Pages stacked two) | intentionally changed | polls.md Deviations |

**Architecture conformance (polls)**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `/polls` static; `SAVED_PAGES.poll` |
| Cache tiers | ok | daily + live + viewer holes |
| Viewer handling | ok | `ViewerHoles` on the permalink, `PollViewerVotes` (hint-gated action) on the index |
| Skeletons | ok | |
| Only-main-CTA | ok | the per-card island is the main CTA; share is lazy |
| List state in URL | ok (documented exception) | search/filters/sort are client state (polls.md pillar 2: one in-hand page of ≤48) |
| SiteLink / next/image / writes / RPC / imports | ok | |

#### `/faq`, `/terms`, `/privacy`, `/learn/*` — `app/(app)/{faq,terms,privacy,learn/*}/page.tsx` vs `pages/pages/{faq,terms,privacy,learn/*}.tsx`

| Feature | Status | Notes |
|---|---|---|
| /terms, /privacy copy, links, "Return to Home" | parity | Line diff shows only Link→SiteLink, Button asChild→`buttonVariants`, SEOHead→metadata |
| /learn ×2 copy, Article / HowTo JSON-LD, cross-links | parity | Same diff result |
| /faq FAQPage JSON-LD | parity | Built from `FAQ_ITEMS` |
| /faq content (old `data/faqData`, "Last updated" line, `<details>` list) | intentionally dropped | Replaced by the landing's FAQ block (content-pages.md table: "content replaced: now the landing's FAQ block"; pillar 5 "One FAQ") |
| Analytics | parity | none on either side (content-pages.md) |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | static ×5 |
| Cache tiers / viewer / skeletons | ok | no reads, no Suspense needed |
| SiteLink / next/image / writes / RPC | ok | |
| Imports | ok (fixed PR 19) | `FaqSection` lives in `app/_shared/sections/faq/` with its own `faq.module.css`; `/` and `/faq` import it from there and `/faq` no longer loads `landing.module.css` |

#### `/about-us` — `app/(standalone)/about-us/page.tsx` vs `legacy/pages-router/pages/about-us.tsx` (+ `legacy/pages-router/pages/about.tsx`)

| Feature | Status | Notes |
|---|---|---|
| Whole page (old LandingLayout about, timeline, values, dot nav) | intentionally replaced | Redesign: about-us.md "Replaces the 2026-09-29 App Router copy …; the parked Pages twin … is untouched" |
| `/about` (legacy/pages-router/pages/about.tsx) | intentionally dropped | `next.config.js:222` permanent redirect `/about` → `/about-us` |
| vs origin/develop: all 8 sections, totals, 9 live nominations (3 shown, rotating), market stage | parity | `sections.tsx` diff only splits Totals/LiveList into their own Suspense with skeletons |
| Analytics `about.pageView`, `about.bookCall`, `landing.ctaClicked` | parity | Same event set as develop |
| Metadata, Breadcrumb + AboutPage JSON-LD | parity | |

#### `/podcasters` — `app/(standalone)/podcasters/page.tsx` vs `legacy/pages-router/pages/podcasters.tsx`

| Feature | Status | Notes |
|---|---|---|
| Whole page (delphi `PodcastersView`) | intentionally replaced | Redesign: podcasters.md "Replaces the delphi /podcasters copy …; the Pages twin … is untouched" |
| Find your show + claim dialog | parity | `findShows` action (`_lib/actions.ts`) + shared `ClaimDialog` via next/dynamic |
| Events `podcasters.pageView`, `podcastSelected`, `bookDemo`, `claimSubmitted` | parity | claim is captured on the server (`app/_shared/islands/dialogs/claimActions.ts:49`) |
| vs origin/develop: every section | parity | Section/component inventory unchanged; reads moved into Suspense |
| SEO: Breadcrumb + FAQ JSON-LD | parity | |

#### `/for-guests`, `/sponsors`, `/for-beneficiaries` — App-only, vs origin/develop

| Feature | Status | Notes |
|---|---|---|
| Section inventory (each `_components/sections.tsx`) | parity | Only Suspense wrappers + skeletons added; nothing removed |
| for-guests "Find your page" | parity | `findSpeakers` action keeps `matchesQuery`, 12→5, facts in one round trip |
| sponsors brief | parity | `sendSponsorBrief` action (was a browser POST to `/api/v2/feedbacks`). Now `withCapture(sponsors.briefSubmitted)`, same limit key; pageUrl/UA from request headers |
| sponsors estimator | parity | `EstimatorHost` loads it via next/dynamic |
| Analytics events | parity | Same `ANALYTICS_EVENTS` set as develop on each page |
| Metadata | parity | unchanged from develop |

#### `/links` — App-only, vs origin/develop

| Feature | Status | Notes |
|---|---|---|
| Every link, socials, field, tracking (`landing.ctaClicked`) | parity | Only diff: `dynamic = "force-static"` removed |
| `<img>` in `_components/field/Marks.tsx:46` | non-conformant (contained, doc) | content-pages.md:204 lists two `<img>` on /links (wordmark, founder). The orbit marks (`roster.ts:38`, hand-built `/_next/image` URLs and Cloudinary) are a third, with no reason recorded. Fix: add a line to the doc, or switch to `getImageProps` |

**Architecture conformance (persona pages: about-us, podcasters, for-guests, sponsors, for-beneficiaries, links)**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `PAGE_CLASSES` static (`routes.ts:97-102`) |
| Cache tiers | ok | Pages are synchronous; loaders run in the deploy tier inside Suspense; `revalidate`/`force-static` removed |
| Viewer handling | ok | `PersonaNav` reads no request: both bars are rendered and `html[data-auth]` CSS picks one; `AuthHintCheck` |
| Skeletons | ok | Totals/Live/Finder/FanRow skeletons |
| Only-main-CTA | ok | ClaimDialog, Estimator and DesktopField use next/dynamic |
| SiteLink | non-conformant (contained) | Raw `<a href="/vision">` at `about-us/_components/sections.tsx:140`, `podcasters/_components/sections.tsx:74`, `for-guests/_components/sections.tsx:58`, `sponsors/_components/sections.tsx:85`, `for-beneficiaries/_components/sections.tsx:56`. Fix: `<SiteLink href="/vision">` (renders a hard `<a>`, as `/links` already does at `links/page.tsx:191`) |
| next/image | ok (documented) | `<img>` for sprites and committed art: Vercel firewall image budget (podcasters.md "Image budget", for-guests.md:35, for-beneficiaries.md:52, about-us.md:212). Exception: /links Marks (above) |
| Server Actions for writes | ok | brief, claim, finders |
| No RPC / own API | ok | services via `app/_shared/lib/showcase.ts` / discovery |
| Imports | ok | `PersonaNav` imports `app/(app)/_components/shell/SiteNav`, the shell folder that ~20 app modules already share. Not flagged |

#### `/prototypes/speakers`, `/prototypes/speakers/[speaker]` — App-only prototype (classification only)

| Check | Result | Notes |
|---|---|---|
| Classification | excluded | `PAGE_CLASSES["/prototypes/speakers"]` = excluded "a prototype" (`routes.ts:134`). Not in `MIGRATED`, so `SiteLink` hard-links it. `[speaker]` has no `SAVED_PAGES` entry. Preview-gated (`_lib/gate.ts`, real 404 on prod) and noindex |
| Rendering | dynamic | Both pages set `instant = false` (codemod opt-out) and `[speaker]` awaits `params`/`searchParams` at the top. Acceptable for a gated demo |
| Links | documented exception | Raw `next/link` + `LinkPendingReporter` in `_components/SpeakerCard.tsx:1,20,41`, with a comment saying why |
| Data | mock + committed research JSON | No DB reads |

### Flows, flow pages, retired pages and the root files

Decision sources cited below:
- **§2a**: `docs/archive/2026-10-app-router-docs/app-router-migration.md` §2a table (last row: "everything else (petitions, `/for-fans`, `/metrics`, prototypes, nomination sub-pages, …) — retired: parked under `/pages/…`").
- **§21**: the same doc, §21 "The cutover" (redirects; "A root `app/not-found.tsx` answers every unmatched URL").

#### `/nominate` (+ 6 step routes): `app/(standalone)/nominate/**` vs `legacy/pages-router/pages/nominate.tsx`, `pages/pages/podcasts/{nominate,ask,rally,next}.tsx`

Context: `legacy/pages-router/pages/nominate.tsx` was preview-gated (`getStaticProps` 404 unless `NEXT_PUBLIC_PREVIEW_ROUTES`), so production never served it. The production predecessors were the `/podcasts/nominate` wizard (vote → ask → pledge → rally → done, podcastshaper.com's homepage) and the `NominateFlow` modal.

| Feature | Status | Notes |
|---|---|---|
| Picker (pair, rails, search, web-people search, shuffle, category menu, favourites) | parity | `_components/VoteStep.tsx`, `islands/PickerStage.tsx`; walked in docs/routes/nominate.md "Walked" |
| Vote write + side effects + `engage_quick_vote:created` (server, `surface: nominate_flow`) | parity | `_lib/actions.ts` `castVoteAction` under `withCapture` |
| Words on an existing vote (`nominations_v1:vote_comment_saved`) | parity | `saveVoteCommentAction` |
| Pledge and boost steps | parity | Frozen pledge engine hosted unchanged (nominate.md pillar 5) |
| Rally (share cards, catalysts, `useShare`) and Done (next-up deck) | parity | `RallyStepIsland`, `NextUpDeck` |
| Wizard's "Ask" step (topic/question suggestions via `useTopics`) | intentionally dropped | Replaced by Shape (words on the vote). `/podcasts/ask` → `/nominate` at `next.config.js:223`; §21 |
| `/podcasts/next` "what's next" page (mock trending campaigns + contribution summary) | intentionally dropped | Replaced by `/nominate/done`; nomination sub-pages retired by §2a. Visitors get the podcast 404 (`app/(app)/podcasts/[slug]/not-found.tsx`), since `next` is read as a podcast slug |
| `/podcasts/ask`, `/podcasts/rally` old URLs | parity (redirect) | `next.config.js:223-224` → `/nominate` |
| `/podcasts/nominate` old URL (the wizard; podcastshaper's homepage until 2026-09-29; indexable, canonical in `lib/seo.ts:172`) | **gap (contained)** | No redirect, so it is read as a podcast slug and 404s, while its `ask`/`rally` siblings do redirect. Fix: add `{ source: '/podcasts/nominate', destination: '/nominate', permanent: false }` at `next.config.js:224` (and delete `PAGE_SEO.nominate` in `lib/seo.ts:166-177` once the parked page goes) |
| Legacy wizard query params (`podcast_slug`, `speaker_handle`, `podcast_id`, JSON `podcast`/`speaker`, `step=ask`) carried by the `/podcasts/ask|rally` redirects | **gap (contained)** | `_lib/state.ts:156-174` reads only `podcast`/`guest` (slugs), so an old link lands on an empty picker and the pair is lost. Fix: map `podcast_slug` → `podcast` in `readState`. A handle-only guest can't map ("slugs only"), so at most this recovers the show side |
| Old preview `/nominate?speaker=&show=` seed params | n/a | Never served in production (preview-gated) |
| `?step=X` deep link | parity | `legacyStepHref` → X's route |
| SEO: title, description, `noindex` | parity | `layout.tsx:5-9`; noindex is the doc's decision (nominate.md Trade-offs: "the flow is `noindex`") |
| SEO: og/twitter image, canonical | **gap (contained)** | `layout.tsx:5` is a raw `Metadata` without `pageMetadata`, so a shared `/nominate?…` link (podcastshaper.com's root included) unfurls with no image. The wizard had `logo_meta.jpg`. Fix: `metadata = pageMetadata({ title, description, url: \`${SITE_URL}/nominate\`, robots: "noindex,nofollow" })` |
| `theme-color` `#fbf6f0` (old page) | **gap (contained)** | No `viewport` export in `nominate/layout.tsx`, so the root's `#8B5CF6` applies. Fix: `export const viewport: Viewport = { themeColor: "#fbf6f0" }` (as `/swipe` does) |
| podcastshaper.com: flow stays on the host | **gap (contained)** | `proxy.ts:108` lets only `pathname === "/nominate"` through. Since PR 13 every step is its own route, so `/nominate/comment`, `/pledge`, `/rally` … (their RSC fetches and Server Action posts included) are 302'd to dlogos.xyz mid-flow, and the fan loses the host's session cookie. The proxy comment (lines 98-102) still describes `?step=` state. Fix: `pathname === "/nominate" \|\| pathname.startsWith("/nominate/")` |
| podcastshaper.com brand (Podcast Shaper logo, forced dark, own og image via `BrandProvider` in `_app`) | **gap (large) / undecided** | The App tree has no brand fork (`app/providers.tsx:30`), so the domain shows dLogos branding. Commit `05e0ee524` moved the domain to `/nominate` but recorded no brand decision; `docs/features/pledging/tech-debt.md:127` (stale) still says "decide its future". Fix: record the decision (dLogos-branded, or retire the domain). Brand by Host would make the shell dynamic |
| Error boundary | parity | `nominate/error.tsx` (no reporter, as Pages `_error`) |
| OAuth pending-flow loss cases, Favorites-tab shuffle, catalyst HTTP | gap (logged) | Already in nominate.md Tech debt (S2/S3 entries); not re-counted |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `MIGRATED` `routes.ts:20`; `PAGE_CLASSES` `/nominate` flow, prefetch false (measured), steps `NOMINATE_STEP`. Doc drift: nominate.md's table says "`flow`, prefetched" for `/nominate`, but `routes.ts:116-121` and the doc's own working notes say prefetch is off. Fix the table row |
| Cache tiers / nothing awaited above Suspense | ok | `StepPage.tsx:25-34`: sync page, two holes |
| Viewer handling | ok | `ViewerSwap` + `loadNominateViewerPart`; no `cookies()`/identity read outside actions (only `headers()` for IP in `webPeopleActions.ts:26`) |
| Skeletons / no `loading.tsx` | ok | `skeletons.tsx`; no `loading.tsx` anywhere in `app/` |
| Only-main-CTA loading | ok | `islands/lazy.tsx` (recorder, sign-in, beat, sonner, category menu) |
| `SiteLink` | non-conformant (contained) | `islands/PledgeSteps.tsx:1120` raw `<a href="/terms" target="_blank">`. Fix: `SiteLink` with `target` |
| `next/image` | non-conformant (contained) | `PledgeSteps.tsx:108` beneficiary logo is a raw `<img>`, with no reason in the route doc (page.md §9 requires one). `PickerStage.tsx:768,1060` (shuffle frames), `RallyStep.tsx:533,545` (canvas `data:`/`blob:` cards) and `teaser.tsx:141` have inline reasons but none in nominate.md. Fix: `next/image` + `onError` for the logo; list the remaining exceptions in nominate.md |
| Server Actions for writes | ok (documented exceptions) | `useBoostCommit.ts:127` (boost-checkout), `useNominationBeneficiary.ts:155`, `usePledgeCommit` → `usePodcastPledge` (`swr/mutation`), `useQuickVote` (`swr`): frozen pledge engine (`docs/tech-debt.md` "guard allow-list") |
| No RPC / own-API in loaders | ok | Reads via `_lib/data.ts` services (fallback debt logged S2); `pledgeReads.ts` frozen |
| Imports | ok | Nothing from `components/**` (non-ui), `prototypes/**`, `pages/**`, `next/router`, `next/head`. `@/hooks/*` (`useAuthState`, `useShare`, `useMediaRecorder`, `useWhisperTranscription`, `useOtpVerification`, frozen `useQuickVote`/`usePodcastPledge`) are allowed by the rules |
| Known bug | logged | `FlowProviders` second `ThemeProvider` script error (nominate.md S2) |

#### `/spin`: `app/(standalone)/spin/page.tsx` vs `legacy/pages-router/pages/spin.tsx`

| Feature | Status | Notes |
|---|---|---|
| Pool (committed pool re-pointed per database + admin top-up) | parity | `loadSpinPool` (content tier); Pages: ISR 1h plus a client fetch of the top-up |
| Pull / pass / lock / reveal / say-why / vote / share / summary / More like this | parity | Event names identical (`spin.pageView/pull/pass/shareOpen`, plus a new `spin.lock`); vote via `castVoteAction` `surface: "spin"` |
| URL state `?cat=&speaker=&show=` | parity | `lib/spin/spinUrl.ts` shared |
| SEO: title, description, `noindex,follow`, theme-color `#0b0814`, Semibold preload | parity | `page.tsx:21-29,35` |
| Admin "generate pairings" panel (`SpinAdminPanel`) | **fixed (PR 19: Admin Hub → Tools → Spin pairings, `generateSpinPairingsAction` over `services/spin/generate.ts`)** | Was: not on the page (rule 12) and not in the Admin Hub (no hub reference to `spin/generate`). Logged in docs/routes/spin.md Tech debt S3 ("needs an Admin Hub entry"). Fix: a hub tool over `POST /api/v2/spin/generate` |
| Close-X returns to the last screen | gap (logged) | App shell records no screen trail (spin.md S3 "No site-wide screen trail"); falls back to `/` |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `MIGRATED` `routes.ts:44`; `PAGE_CLASSES` flow, no prefetch |
| Cache tiers | ok | sync page; `Arena` awaited inside `<Suspense>` |
| Viewer handling | ok | no session read server-side |
| Skeletons | ok | `SpinSkeleton` (measured 0 px off, spin.md); deleted 2026-10-22, the arena is inline (spin.md) |
| Only-main-CTA loading | ok | panels after reveal via `next/dynamic` (spin.md PR 16 notes) |
| `SiteLink` | ok | `SpinArena.tsx:626` |
| `next/image` | non-conformant (contained) | Raw `<img>`: `PledgePanel.tsx:244` (cause logo), `VoicePanel.tsx:293` (fan face), `SpinSettings.tsx:171,450,472` (reel covers/faces with load/error state). No reason recorded in spin.md. Fix: `next/image` with `onLoad`/`onError`, or record the reason in spin.md |
| Server Actions for writes | ok | votes `castVoteAction`; settings search GETs `dlogosSearch.ts:89,96` are the documented typeahead (actions.md §6) |
| No RPC / own-API in loaders | ok | |
| Imports | ok | only `components/ui` and `hooks/*` |
| Doc drift | non-conformant (contained) | spin.md "Core components" still points at `prototypes/spin/components/SpinArena.tsx` etc. and `legacy/pages-router/pages/spin.tsx` `getStaticProps`; the App files are `app/(standalone)/spin/_components/*` and `app/_shared/sections/play/*`. Fix: update the table |

#### `/swipe`: `app/(standalone)/swipe/page.tsx` vs `legacy/pages-router/pages/swipe.tsx`

| Feature | Status | Notes |
|---|---|---|
| Preview gate (404 unless `NEXT_PUBLIC_PREVIEW_ROUTES`) | parity | `page.tsx:38` `notFound()` vs GSP `notFound` |
| Deck, vote, skip, rewind, filter, shuffle, room, share | parity | identical `ANALYTICS_EVENTS.swipe.*` set; `surface: "swipe"` |
| Failed read | improved | Falls back to `SwipeMini`'s "couldn't load" frame (`page.tsx:33`) |
| SEO: title, description, `noindex,nofollow`, theme-color `#fbf6f0` | parity | |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | flow, no prefetch |
| Cache tiers / skeleton | ok | `Deck` in `<Suspense fallback={<SwipeSkeleton/>}>` |
| Viewer / SiteLink / next/image / writes / imports | ok | `EndOfDeck.tsx:80` uses `SiteLink`; no `<img>` |

#### Flow pages: `/og`, `/d/[alias]`, `/d/beyond-tomorrow(-debate)`, `/password-login`, `/auth/*-callback` vs `pages/pages/{og,password-login}.tsx`, `legacy/pages-router/pages/d/[alias].tsx`, `pages/pages/auth/*-callback.tsx`

| Feature | Status | Notes |
|---|---|---|
| `/og` tones, `customText`, 404s, 1200×630 pixels | parity | flow-pages.md Verification (0 differing bytes) |
| `/og` MetaPixel skipped, Vercel `<Analytics/>` still counts a pageview | gap (logged) | flow-pages.md Deviations + `docs/features/pledging/tech-debt.md:130` |
| `/d/[alias]` lookup, 307, query passthrough, 404 | parity | Cache-Control deviation decided (flow-pages.md Deviations) |
| `/d/beyond-tomorrow`, `/d/beyond-tomorrow-debate` | parity | `d/_lib/eventShortLink.ts`; no Pages twin under `legacy/pages-router/pages/d/` (App-only) |
| `/password-login` gate copy, `?redirect=`, cookie | parity (open redirect fixed) | flow-pages.md Deviations |
| Google / X / link-X callbacks: `returnTo`, pending vote resume, `?auth=`, events `auth_v1:google_signin_success`, `auth_v1:x_link_success` | parity | Leaves with `location.replace` (decided, flow-pages.md Deviations) |
| link-X fallback destination `/me` | **gap (contained), pre-existing** | `auth/_components/LinkXCallback.tsx:130,150` (copied from Pages `link-x-callback.tsx:123,151`). No `/me` route exists on either router (`pages/me.tsx` is gone on develop), so `/me` → rewrite `/profiles/me` → 404 when `returnTo` is missing. Fix: fall back to `/home` (or the viewer's settings page) |
| Robots `noindex, nofollow` on all flow pages | parity+ | decided (flow-pages.md Deviations) |

**Architecture conformance**

| Check | Result | Notes |
|---|---|---|
| Classification | ok | `/og`, `/password-login`, `/d/beyond-tomorrow*` excluded; callbacks viewer; `/d/[alias]` has URL params (not in `PAGE_CLASSES` by rule) |
| Cache tiers / nothing awaited above Suspense | non-conformant (contained) | `password-login/page.tsx:26-33` awaits `searchParams` at the top under `instant = false` (codemod "temporarily allows blocking"). The three callback pages carry the same `instant = false` (`auth/*/page.tsx:7`) with nothing to block on. Fix: drop the opt-out on the callbacks; the gate is an excluded page, so either record it as an exception or put the form under `<Suspense>` |
| Viewer handling | ok | callbacks are client islands over `useAuth`/`useProfile` (decided, flow-pages.md pillar 3) |
| Skeletons | ok | callbacks render `CallbackScreens` pending state |
| `SiteLink` / `next/image` | ok | `/og`'s raw `<img>` is documented (chromedp pixel parity, `GuestShareTemplate.tsx:1`) |
| Server Actions for writes | non-conformant (contained) | `password-login/_components/PasswordForm.tsx:24` POSTs `/api/verify-password` from an App Router page (rule 14). Fix: a Server Action that checks the password and sets `site-access`; keep the route only if something else calls it. Callbacks POST through `useAuth`/`useProfile` to `/api/v2/auth`/`profiles`: decided (flow-pages.md pillar 3, F15) |
| No RPC / Drizzle services | non-conformant (contained) | `d/[alias]/_lib/resolveAlias.ts:14-21` and `d/_lib/eventShortLink.ts:16` read Postgres with supabase-js directly from the page, not through a `services/` Drizzle read (rules 3–4). Fix: `services/shareLinks` (Drizzle) with `lookupAlias` moved there. `/og` is ok (`services/podcastNominations`) |
| Imports | ok | `@/hooks/useAuth`, `@/hooks/useProfile` only |

#### Retired Pages pages with no App Router counterpart

What a visitor to the old real path gets today. The catch-all rewrite is `next.config.js:292-295`; its exclusion list matches by **prefix** (no `$`), so `new…`, `metrics…`, `about…`, `auth…`, `logo…`, `nft-verify…`, `petitions…`, `prototypes…` are never treated as usernames.

| Old path (file) | Today | Status |
|---|---|---|
| `/about` (`about.tsx`) | 308 → `/about-us` (`next.config.js:222`) | intentionally dropped (redirect; §21) |
| `/for-fans` (`for-fans.tsx`) | 308 → `/` (`next.config.js:221`) | intentionally dropped (redirect; §21) |
| `/new` (`new.tsx`, already a "Feature retired" stub) | excluded from the catch-all → root `app/not-found.tsx` 404 | intentionally dropped (§2a) |
| `/metrics` (`metrics.tsx`, admin-ish dashboard) | excluded → 404 | intentionally dropped (§2a names `/metrics`) |
| `/onboarding-demo` | not excluded → rewritten to `/profiles/onboarding-demo` → profile 404 | intentionally dropped (§2a "everything else"). `lib/navigation/lastScreen.ts:17` still skips it (dead entry) |
| `/start-petition` | not excluded → `/profiles/start-petition` → profile 404 | intentionally dropped (§2a petitions). Only the Pages `legacy/pages-router/components/Navbar.tsx:167` still links it |
| `/auth/verify` (`auth/verify.tsx`, email verification with `?email=&redirect=`) | excluded (`auth`) → 404 | intentionally dropped (§2a), **but** `supabase/functions/nomination-signatures-email-sender/index.ts:162` mailed `/auth/verify?…&redirect=<nomination>` links until migration `20260625120000_drop_nomination_signatures_email.sql`. Old inbox links now 404 instead of landing on the nomination. Optional contained fix: redirect `/auth/verify` → `/` (the `redirect=` value can't safely be forwarded by a config redirect) |
| `/auth/verify-account` (redirected to `/petitions?verify_account=true`) | 404 | intentionally dropped (§2a petitions); its only sender is the petitions `signatures-email-sender` function |
| `/logo/[id]` (stub "no longer available") | excluded → 404 | intentionally dropped (§2a); only the Pages `components/Notifications.tsx:379` links it |
| `/nft-verify/[logoId]` (stub) | excluded → 404 | intentionally dropped (§2a) |
| `/petitions/**` (`index`, `new`, `[slug]/{comment,edit,pledge,schedule,share,share-pledge,voices}`) | 404; `/campaigns/*` 308 → `/petitions/*` → 404 (`next.config.js:214-218`); `/petitions/<uuid>` first runs a **DB lookup in the proxy** (`proxy.ts:184-208`, `getPetitionSlugById`) and then redirects to a 404 | intentionally dropped (§2a petitions). **Non-conformant (contained):** page.md §10 says "no existence lookup in `proxy.ts`", and the lookup serves only a dead page. Fix: delete `proxy.ts:184-208` and the `lib/load-petitions` import; drop or point the `/campaigns` redirect; delete `app/api/sitemap-campaigns.xml` + its rewrite (`next.config.js:282-285` (rewrite at 283-284)), which still emits `/petitions/<slug>` URLs that 404 (not in the sitemap index or robots, so low impact) |
| `/sitemap-campaigns.xml` (`legacy/pages-router/api/sitemap-campaigns.xml.ts`, then `app/api`) | rewrite removed; excluded from the profile catch-all (`next.config.js`), so the App Router's 404 (without the exclusion the profile route answered a streamed soft 404 with status 200) | retired 2026-10-13: it listed nothing once the petitions went; it was in neither the sitemap index nor `robots.txt`, so a search console that still holds it sees one 404 and drops it. Handler kept in `legacy/pages-router/api/` |
| `/prototypes/**` (whole folder) | 404 for everything except the App page `/prototypes/speakers` | waiting to be ported (`legacy/to-port/prototypes/`, since 2026-10-13) |
| `/admin`, `/admin/share-cards` | 404 (the App Router's) | waiting to be ported (`legacy/to-port/admin/`, since 2026-10-13); the Admin Hub on each page is unaffected |

#### 404 / error / root wiring

| Feature | Status | Notes |
|---|---|---|
| Unmatched URL → 404 page | parity | `app/not-found.tsx` (AppShell + `PageNotFound`, title "Page not found \| dLogos", noindex) answers every unmatched URL (§21). `legacy/pages-router/404.tsx` only serves Pages routes that 404 (`/admin*`, parked `/pages/*`) |
| Error page | parity | `app/global-error.tsx` + `(app)/error.tsx`, `(standalone)/error.tsx`, `nominate/error.tsx` copy `_error.tsx`'s text; no reporter on either side (Sentry removed, logged) |
| `global-error.tsx` link | non-conformant (contained) | `app/global-error.tsx:4,40` uses raw `next/link`. Fix: `SiteLink`. It also renders without `app.css` guaranteed (its own `<html>`), so Tailwind classes may not apply; acceptable for a last-resort screen |
| Root layout depends on `_app`/`_document`/`404`/`_error`? | ok | `app/layout.tsx`, `app/not-found.tsx`, `app/global-error.tsx`, `proxy.ts` import nothing from them |
| Global CSS | ok | `styles/app.css` @imports `global.css`; `blog-prose.css` imported by `blog/[slug]/page.tsx:15` |
| Fonts | ok | `fontVariables` on `<html>` (vs `_app`'s `:root` style) |
| Meta defaults (application-name, format-detection, theme-color, fb verification, og site_name/type/locale, twitter site/card, favicon) | parity | `app/layout.tsx:36-60` |
| `<meta name="fragment" content="!">` | intentionally dropped (no citation) | Deprecated AJAX-crawling hint (Google retired it in 2015), no effect today. Not worth a fix |
| Viewport `shrink-to-fit=no` | negligible | Safari-9-only flag |
| Vercel Analytics, Meta Pixel | parity; Meta Pixel off by decision 2026-10-14; Vercel Speed Insights added (App Router only) | root layout (Vercel Analytics and Speed Insights in `RootDocument`; the `MetaPixel` mount is commented out, [analytics tech debt](analytics/tech-debt.md)) |
| PostHog init (`_app`, on every page) | parity | `initPosthog` via `Providers` (AppShell) and each standalone page's effects island (`FlowProviders`, `PlayPageEffects`, about/for-*/links/podcasters). `/og` and `/d` have none (bot/redirect: intended). `configureSessionRecording` runs inside `initPosthog` |
| `BrandProvider` (podcastshaper) | gap | see `/nominate` brand row |
| `recordScreen` trail (`_app`) | gap (logged) | spin.md S3 "No site-wide screen trail" |
| SWR / TanStack / Supabase `SessionContextProvider` | intentionally dropped | rule 8; `app/providers.tsx:20-33` |

## Architecture conformance: services and API routes

**Superseded for services and routes (2026-10-16).** The Architecture revision sweep rebuilt every
service, Server Action and kept route on the new design (CLAUDE.md §3 rules 3, 13, 14) and retired the
rest to `legacy/app-router/`. The tables below record the 2026-10-13 audit; current status lives in the
[route ledger](api/route-ledger.md) and [services.md](../playbooks/services.md). Where the modules named
here went:

| Retired module | Now |
|---|---|
| `nominationCatalysts`, `catalystResearch` | `services/catalysts` |
| `speakerFavorites`, `podcastFavorites`, `nominationFavorites`, `nominationFavoriteService.ts` | `services/favorites` |
| `episodeSaves`, `featuredEpisodes`, `lib/episodes/*`, the proposed `episodeEngagement` | `services/episodes` |
| `hottestNominations`, `exploreFeaturedNominations.ts`, `nominationRecommendationService.ts`, `nominateTeaser`, `globalActivity`, `profileActivity`, `showcase` | `services/discovery` |
| `nominationSearchService.ts`, `nominationTextSearch.ts`, `profileSearch` | `services/search` |
| `embeddedMedia` | `services/media` |
| `lib/voteProcessing.ts`, `nominations/signatures.ts`, `voteStatus`, `nominationSupporters`, `lib/nomination/voteSideEffects.ts` | `services/votes` |
| `nominationPageViews`, `podcastNominations` | `services/nominations` |
| `pledgeStats`, `boostSummary`, `lib/pledging/service.ts` | `services/pledges`, `services/boosts` |
| `aiPrompts`, `admin/seedJobs.ts`, `admin/saveService.ts` | `services/seeding` |
| `podcastFormResponsesService` | `services/podcasts` (`panelForms.ts`) |
| `shareImages`, `admin/hub/shareOverrides.ts` | `services/shareCards` |
| `urlAliases` | `services/shareLinks` |
| ops-runner's `people/nominationSignatures.ts` (2026-10-16, #2519) | `services/votes` (`castPublicVote`) |

Against CLAUDE.md §3 rules 3, 4, 14, `docs/playbooks/services.md` §0–§2, §6, §7, `docs/features/api/playbook.md` and
`docs/features/api/route-ledger.md` (343 routes: 81 app, 162 pages-only, 28 keep, 47 frozen, 25 deprecated;
128 on the App Router, 215 on Pages).

Method: inventoried `services/**` (callers grepped by `@/services/<name>`), measured every route file
(`app/api/**/handler.ts|route.ts`, `pages/api/**`) for line count, direct `.from(`/`.rpc(` calls and
service imports, joined to the ledger status, and grepped `ops-runner/src`, `worker`, `supabase/functions`,
`supabase/migrations`, `scripts`, `.github/workflows`, `vercel.json` for `/api/` callers.
"Inline DB" = the route file itself calls `.from(`/`.rpc(`.

### 1. Services

| Service / route group | Result | Notes |
|---|---|---|
| `services/nominations` (Drizzle: core, sections, discovery, viewer, gate, signatures) | non-conformant (large) | Shape, `Db` arg and `ServiceResult` are right. But `castNominationVote` (`signatures.ts:108`) is the third copy of the vote write: the Server Action kept a Supabase copy (`castVoteLegacy`, deleted 2026-10-16) and the still-`app` route has its own (`legacy/app-router/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/handler.ts:320-500`, 615 lines). |
| `services/podcasts`, `podcastNominations`, `profiles`, `episodes` (gate/counts), `discovery`, `showcase`, `topics/reads`, `polls/db`, `blog`, `feedback`, `shareTemplates` (Drizzle) | ok | `db: Db` first argument, `ServiceResult`; Drizzle only (the `legacy.ts` fallbacks and `hasDb()` went on 2026-10-16). Duplicates with routes listed under the routes (blog, feedback). |
| `services/topics` | conformant (2026-10-16) | Drizzle, throws; no read of `podcast_nomination_votes` (`createTopic` never sets the FK column `topics.nomination_id`, tech debt). |
| `services/podcastFavorites` | non-conformant (contained) | Reads deprecated `podcast_nomination_votes` (`index.ts:122`). The Server Action does not call it; it HTTP-calls its own route (`app/(app)/podcasts/[slug]/_lib/actions.ts:62` via `callOwnApi`). |
| `services/speakerFavorites`, `nominationFavorites` | non-conformant (contained) | Services exist and take the client; the sidebar loader calls both lists (fixed 2026-10-15: `app/_shared/lib/viewer/favorites.ts` `loadSpeakers` / `loadNominations`, speakers with `withMetrics: false`). The kols favorite action goes through HTTP (`app/(app)/profiles/[slug]/_lib/actions.ts:58`). |
| `services/episodeSaves` | non-conformant (contained) | Only `listWatchlist`. The save/unsave write lives in the route (`legacy/app-router/api/v2/episodes/[id]/saves/handler.ts:68-83`) and the Server Action calls it over HTTP (`app/_shared/lib/episodeSaveAction.ts:32`). |
| `services/nominationCatalysts` | non-conformant (contained) | **fixed (2026-10-15):** the route GET calls `listNominationCatalysts` (`withProfile`, no limit) instead of its own copy. Still throws instead of `ServiceResult` (left for the throwing-services pass). |
| `services/feedback` | non-conformant (contained) | `storeFeedback` (`storeFeedbackViaSupabase` deleted 2026-10-16) duplicated by `legacy/to-port/api/v2/feedbacks.ts:53-60`, which also swallows the insert error (`:64-67`, silent failure). |
| `services/blog` | conformant (2026-10-16) | One gate (`getBlogPostGate`); the agent's reads and writes moved in from the route handlers; by-slug retired to `legacy/app-router/`. |
| `services/nomineeProfileService.ts` (flat, 542 lines) | non-conformant (large) | Used by 13 app/api handlers, 11 pages/api routes and 2 app files. No client argument: 8 functions call `createBackendServiceRoleClient()` (`:55,68,80,114,195,219,264,400`). No `ServiceResult` (throws). `createNominationSignature` (`:261-290`) is one of three wrappers of the `create_nomination_signature` RPC (also `lib/voteProcessing.ts:443`, `ops-runner/src/people/nominationSignatures.ts:78`). **Resolved for the wrappers (#2511, #2519): all three are gone; every vote goes through `services/votes`, and the RPC is no longer called (it stays in the database).** |
| `services/nominationSearchService.ts` (572), `elasticsearchService.ts` (1034), `nominationRecommendationService.ts`, `nominationTextSearch.ts` | non-conformant (contained) | Module singletons fixed 2026-10-15 (clients are arguments); recommendation and text search are run by both a route and app code without `ServiceResult`. |
| `services/spin` | non-conformant (contained) | `scope.ts:35,74,167` create the service-role client inline; route + app both run it, no `ServiceResult`. |
| `services/profilePhotoService.ts`, `services/shareCards` | ok (minor) | Client is an optional argument with a singleton default (`profilePhotoService.ts:83`, `shareImages/ensure.ts:94`); acceptable. |
| `services/catalystResearch`, `nominateTeaser`, `exploreFeaturedNominations.ts` | non-conformant (contained) | Take the client (or deps) but return bare values/outcomes while both a route and app code run them (no `ServiceResult`). |
| `services/pledges`, `pledgeStats`, `boostSummary` | ok | §7: the dashboard's Server Actions call `revokePledge` (its cancel-later route waits in `legacy/to-port`, 2026-10-14); the renew, reaffirm, reactivate and communications routes went to `legacy/` on 2026-10-13 (no live caller). |
| `services/partnerTokens` | non-conformant (contained) | `auth.ts:1` imports `NextApiRequest`: HTTP concern inside a service, ties it to the Pages runtime. |
| `services/admin`, `opsRunner`, `seeding`, `aiPrompts`, `appConfig` | ok | Admin service is the documented follow-up target (services.md §0). |
| `services/profileService.ts`, `frontendAuthService.ts` | non-conformant (large) | Browser singletons under `services/`. App client components write `profiles` directly from the browser with them, bypassing any service/Server Action: `app/(app)/profiles/[slug]/edit/_components/UserSettingsForm.tsx:277,328`, `app/_shared/onboarding/OnboardingFlow.tsx:1005,1086`, `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/islands/VoteForm.tsx:257`, `app/(app)/auth/_components/XCallback.tsx:115`. Same profile write in 4+ places, plus the `/api/v2/profiles` route (407 lines, 15 queries). |
| `legacy/pages-router/services/podcastService.ts`, `legacy/pages-router/services/podcastProviders/`, `services/ai.ts` | non-conformant (contained) | Zero callers, not marked deprecated (services.md §0). |
| `services/nominationFavoriteService.ts` | ok (minor) | One-line re-export shim of `nominationFavorites`; delete at zero callers. |
| App loaders outside `services/` | non-conformant (large) | 111 direct `.from(`/`.rpc(` sites in 37 `app/**` (non-api) files, e.g. `app/_shared/sections/episode/reads.ts` (15; comments list `:294-308` duplicates `legacy/app-router/api/v2/episodes/[id]/comments/handler.ts:126-165`), `app/_shared/lib/viewer/favorites.ts` (10), `app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/gapLoaders.ts` (9). The `.rpc(` ones are frozen pledge/boost reads (allowed). |
| ops-runner ↔ app | **resolved (#2519, 2026-10-16)** | ops-runner now imports `@/services` and `@/db` directly and calls them through `callService`; the duplicates below are gone. As audited (history): ops-runner could not import app services (only contract files), so logic was re-implemented: milestone config reads (`legacy/pages-router/api/v2/admin/hub/milestones.ts:296-299` vs `ops-runner/src/services/milestones/load.ts:108-139`), signature creation (`ops-runner/src/people/nominationSignatures.ts:78`). Rule 3 ("reused by ops-runner and the worker") had no mechanism yet. |

### 2. API routes

Thin = no inline DB and ≤120 lines. Per status: app 26/81 thin (52 inline DB, 36 with no service import at all);
keep 6/28 thin; frozen 19/47 thin; pages-only 32/161 thin; deprecated 5/25 thin.

| Service / route group | Result | Notes |
|---|---|---|
| `/api/v2/admin/**` (100 routes, Pages, 14.6k lines; 25 app, 23 frozen, 1 keep, 49 pages-only, 2 deprecated) | non-conformant (large) | Stays on Pages by decision until the admin service. Fat: `admin/pledges/beneficiaries` 609, `admin/hub/milestones` 440 (12 queries), `admin/pledges/nominations/[key]/close` 423. 25 `app`-status admin routes (18 `admin/hub/*`, `ai-prompts`, `manage`, `seed`, `podcast-candidates`, `share-card-cta`, `podcasts/[id]/featured-episodes`) are called from the App Router Admin Hub island but live under `pages/api`. `seed-nomination/why-this-matters.ts:125` fetches another of our own routes over HTTP. |
| `/api/v2/admin/pledges/**` (22 frozen, Pages) | non-conformant (large) | Frozen, and called from the Admin Hub (`hooks/usePledges.ts`, status-column caller `app`), but under `pages/api`; must move (verbatim, `pagesRoute`) before a Pages switch-off. |
| `/api/v2/admin/episodes/sync-watched` (keep, Pages) | non-conformant (contained) | Only external caller of a Pages route: Supabase function `supabase/functions/episode-video-sweep-trigger/index.ts:51`. Must be an `app/api` handler. |
| `/api/v2/podcasts/**` (53 routes, 10.4k lines; 19 app, 10 frozen, 18 pages-only, 6 deprecated) | non-conformant (large) | Biggest fat `app` routes, all verbatim-moved handlers: `.../[xHandle]/catalysts` 669, `.../[xHandle]/signatures` 615, `podcasts` 434, `.../metadata` 404, `.../updates` 364, `.../videos` 347, `[id]/episodes-rss` 330. `[id]/favorites` is called by a Server Action over HTTP although `services/podcastFavorites` exists. Pages-only fat: `infographic-figma-topics` 505, `infographic-figma` 423, `research` 421. |
| `/api/v2/episodes/**` (10; 8 app) | non-conformant (contained per route) | `rating` (175), `comments` (261), `comments/[id]/like`, `comments/[id]/report`, `saves`: no service; the episode page's Server Actions reach them through `callOwnApi` (`app/(app)/podcasts/[slug]/episodes/[episodeSlug]/_lib/actions.ts:47,55,72,82`), the shared-IP rate-limit bucket services.md §9 warns about. `ask` (100) likewise. |
| `/api/v2/profiles/**` (11; 4 app) | non-conformant (large) | `profiles` 407/15 queries (app, `hooks/useProfile.ts`), `profiles/[username]` 369. Pages-only `profiles/add-fans` 793 (largest Pages route). |
| `/api/v2/feedbacks/**` (1 app) | fixed (2026-10-15) | Plain feedback is the shell's `sendFeedback` Server Action (`inquiries.ts` `sendSiteFeedback`); the plain route went to `legacy/to-port/api/`. `with-attachments` retired to `legacy/app-router/` (2026-10-16): attachments go straight to Storage through signed URLs (`prepareFeedbackAttachments`). |
| `/api/v2/notifications/**` (1 app) | fixed (2026-10-15; native route 2026-10-16) | `services/notifications` (Drizzle); the inbox calls it through Server Actions, `[id]` went to `legacy/pages-router/api/`. The bell's unread-count poll keeps `GET /api/v2/notifications` (a native `guardRequest` route, HTTP by design, eslint `APP_ALLOW`); PATCH dropped. |
| `/api/v2/kols/**`, `/api/v2/nominations/**`, `/api/v2/search/**`, `/api/v2/speakers/**`, `/api/v2/spin/**`, `/api/v2/polls/**` | ok (mostly) | Thin, service-backed (`nominations` 6 routes 0 inline DB; `kols/favorites` 73 lines over `speakerFavorites`). Several remain `app` only because client islands/hooks fetch them (search overlay, onboarding); they can become Server Actions. |
| `/api/v2/pledges/**`, `/api/v2/stripe/webhook`, boost/pledge checkout (frozen, App Router) | ok (frozen) | Moved verbatim. Fat by inheritance and frozen: `stripe/webhook` 1927, `podcasts/[id]/boost-checkout` 406 (`pledges/[id]/consent` and `podcasts/[id]/pledge` went to `legacy/to-port` on 2026-10-14). |
| `/api/v2/campaigns/**` (27; 25 pages-only), `/api/v2/petitions/**` (8 pages-only), `/api/v1/**` | non-conformant (large, but parked) | Fat and inline (`petitions/[slug]` 597/17 queries, `campaigns/[slug]/add-signatures` 345) but only parked pages call them; they become deprecated at Pages switch-off. |
| `/api/v2/metrics/**` (to port, `legacy/to-port/api/v2/metrics/`) | non-conformant (contained), offline | Business logic exported from a route module and imported by sibling routes and components: `queryPostHog` from `legacy/to-port/api/v2/metrics` (`metrics/nominations.ts:7`, `metrics/vote-share-summary.ts:7`), types imported by `legacy/to-port/components/admin/metrics/CoreCards.tsx:14`, `legacy/to-port/components/metrics/MetricChartDialog.tsx:28`; `legacy/to-port/components/pledges/PledgeObservabilityPanel.tsx:13` imports from `legacy/to-port/api/v2/admin/pledges/observability`. | Moved with the admin on 2026-10-13; `services/metrics` is extracted when the metrics tab is ported (docs/tech-debt.md, "Port /admin, the prototypes and the metrics service").
| Webhooks: `mux/webhook` (keep, 233, 6 queries), `n8n/webhook` (keep, 85), `stripe/webhook` (frozen) | ok / minor | On the App Router. Mux inline DB with no service. |
| `/api/v2/auth` (keep) | ok | thin over `services/auth` (sign-in logic moved, 2026-10-14). `/api/v2/auth/web3` retired 2026-10-14 to `legacy/pages-router/api/v2/auth/web3.ts` (the wallet login could verify no one) |
| `/api/v2/blog/**` (2 keep for the blog agent, 3 pages-only) | conformant (2026-10-16) | Native `guardRequest` routes behind the agent's API key over `services/blog`; by-slug retired. |
| Partner / product / orchestrator APIs (7 keep) | ok (minor) | App Router; `product/speakers/from-web` is service-backed (0 inline DB); `product/nominations/[slug]/[handle]` 251/7 inline. |
| Sitemaps + `llms-full.txt` (9 keep) | ok | App Router, small; a few inline reads. |
| `/api/dev/reset`, `verify-password`, `generate-jwt` | ok | Rewritten natively. |
| Deprecated (25) | ok | Marked and kept; not audited for thinness. |
| External callers of `pages/api/**` | non-conformant (contained) | Only `supabase/functions/episode-video-sweep-trigger/index.ts:51` → `/api/v2/admin/episodes/sync-watched`. Clean: no `net.http_post`/`cron.schedule` in `supabase/migrations` targets `/api/`; `vercel.json` has no crons; no workflow calls `/api/`; ops-runner/worker call no app route. Scripts call App Router routes only (`scripts/generate-nomination-infographic.js:312` → `/api/v2/podcasts/[id]/nominations`, `scripts/podcasters/snapshot-wall.mjs:40` → `/api/v2/podcasts`, `/api/v2/image-proxy`); those keep a non-app caller after switch-off. |

### 3. App Router routes whose only callers are parked pages (30)

Ledger rows with Router `app` and only `parked:` callers. At Pages switch-off they lose their last caller
and become `deprecated` (12 of them are frozen pledge routes, which would need a frozen-system decision).

| Route | Status | Parked callers |
|---|---|---|
| `/api/v2/activity` | pages-only | `hooks/useGlobalActivity.ts`, `prototypes/fan-home/components/useFanHomeData.ts` |
| `/api/v2/autoseed` | pages-only | `components/AtomicTopics.tsx`, `hooks/useAutoSeedMissingInfo.ts` |
| `/api/v2/batch-vote-status` | pages-only | `prototypes/fan-home/.../useFanHomeData.ts`, `prototypes/swipe/.../usePriorVotes.ts` |
| `/api/v2/campaigns/[slug]/speakers/[speakerId]/vote` | pages-only | `components/campaign/CampaignSpreadModal.tsx`, `CampaignSpreadSection.tsx`, `hooks/useSpeakerCampaigns.ts` |
| `/api/v2/embedded-media/submit` | pages-only | `components/podcast/v3/SubmitHighlightModal.tsx` |
| `/api/v2/episodes/[id]/transcript` | pages-only | `hooks/queries/useEpisodeTranscript.ts` |
| `/api/v2/nominations/favorites` | pages-only | `hooks/useNominationFavorite.ts` |
| `/api/v2/pledges` | to port (2026-10-14) | `hooks/usePledges.ts` (`useUserPledges`) |
| `/api/v2/pledges/[id]` | to port (2026-10-14) | `hooks/usePledges.ts`, `hooks/usePodcastPledge.ts` |
| `/api/v2/pledges/[id]/cancel-later` | to port (2026-10-14) | `hooks/usePledges.ts` |
| `/api/v2/pledges/[id]/communications` | retired to legacy (2026-10-13) | `components/pledges/usePledgeCommunications.ts` |
| `/api/v2/pledges/[id]/consent` | to port (2026-10-14) | `hooks/usePodcastPledge.ts` |
| `/api/v2/pledges/organizations` | to port (2026-10-14) | `hooks/usePledges.ts` (`useVerifiedOrganizations`) |
| `/api/v2/pledges/[id]/reactivate` | retired to legacy (2026-10-13) | `components/pledges/PledgeRenewalPanel.tsx` |
| `/api/v2/pledges/[id]/reaffirm` | retired to legacy (2026-10-13) | `components/pledges/PledgeRenewalPanel.tsx` |
| `/api/v2/pledges/[id]/renew` | retired to legacy (2026-10-13) | `components/pledges/PledgeRenewalPanel.tsx` |
| `/api/v2/podcast-suggestions` | pages-only | `components/podcast/SuggestPodcastModal.tsx` |
| `/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/[catalystId]/rally` | pages-only | `hooks/useCatalystRally.ts` |
| `/api/v2/podcasts/[id]/nominations/[xHandle]/inviter` | pages-only | `hooks/queries/useNominationInviter.ts` |
| `/api/v2/podcasts/[id]/pledge` | to port (2026-10-14) | `hooks/usePodcastPledge.ts` |
| `/api/v2/podcasts/[id]/pledge-activity` | retired to legacy (2026-10-13) | `hooks/queries/useNominationPledgeActivity.ts` |
| `/api/v2/podcasts/[id]/pledge-status` | to port (2026-10-14) | `hooks/usePodcastPledge.ts` |
| `/api/v2/polls/[slug]/vote` | retired to legacy (`legacy/pages-router/api/v2/polls/`) | none live: App Router pages vote through `app/_shared/sections/polls/islands/usePollVote.ts` → the `votePoll` Server Action |
| `/api/v2/profiles/[username]/campaigns` | pages-only | `hooks/useSpeakerCampaigns.ts` |
| `/api/v2/recent-pledges` | retired to legacy (2026-10-13) | `hooks/useRecentPledges.ts` |
| `/api/v2/speaker-suggestions` | pages-only | `components/profile/SuggestSpeakerModal.tsx` |
| `/api/v2/spin/pool` | pages-only | `prototypes/spin/components/SpinArena.tsx` |
| `/api/v2/spin/scope` | pages-only | `prototypes/spin/components/useSpinScope.ts` |
| `/api/v2/swipe/deck` | pages-only | `prototypes/swipe/components/useSwipeDeckQuery.ts` |
| `/api/v2/topics/[id]/votes` | pages-only | `legacy/pages-router/components/podcast/v3/universal-share/StepShape.tsx`, `hooks/useTopics.ts`, `hooks/useTopicsInfinite.ts` |

Note: `/api/v2/pledges/[id]/{renew,reaffirm,reactivate,communications}` shared one implementation with
the `/pledges` Server Actions; on 2026-10-13 they went to `legacy/` with `pledge-activity`,
`recent-pledges` and `pledges/organizations/suggest`, and only the actions remain.

## Gap register

Every gap and non-conformance, with its outcome. An item not marked **fixed** is open, and each
route doc's tech debt points here ("Parity and conformance gaps open after PR 18"); PR 19 fixed the
contained items it could verify and lists the rest in its PR body.

### Nomination page

- **fixed (PR 18)** [contained] /podcasts/[slug]/guests/[xHandle]: `?engage=voice|rally` ignored; the home dashboard's next-step rows (`app/(app)/home/_components/dashboard/lib/fanLogic.ts:135-138`) land on the plain page. Where: `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/islands/ActionHost.tsx:107`. Fix: map `engage` to the `voice`/`rally` flow href and push it, as the hash handler does.
- **fixed (PR 19: `services/nominationPageViews`, `PageViewRecorder` + `recordPageView`)** [contained] /podcasts/[slug]/guests/[xHandle]: page views are no longer recorded, so the Views stat and the welcome count are frozen. Where: `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/regions.tsx:233`. Fix: extract `legacy/pages-router/api/v2/nomination-page-views/index.ts` into a service and call it in `after()` from `SideEffectsRegion`.
- **fixed (PR 18)** [contained] /podcasts/[slug]/guests/[xHandle]: the favorites-sidebar nudge is never armed after a first vote. Where: `app/_shared/votes/voteInBrowser.ts:21`. Fix: call `armFavoritesNudgeOnFirstSign()` in `afterVoteInBrowser` for a new vote.
- **fixed (PR 18: recorded in the route doc)** [contained] /podcasts/[slug]/guests/[xHandle]: the Related card's inline vote became a link, with no recorded decision. Where: `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/sections/RelatedSection.tsx:110`. Fix: record it in docs/routes/nomination.md, or point the CTA at a quick-entry `/nominate` href.
- **fixed (PR 18: recorded as dropped)** [contained] /podcasts/[slug]/guests/[xHandle]: the `?from=nominate` BridgeModal is dead, with no recorded decision. Where: `legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx:1738`, `lib/welcome/welcomeLogic.ts:43`. Fix: record the drop and remove `from` from `DEEP_LINK_PARAMS`, or port it.
- **fixed (PR 18: recorded as dropped)** [contained] /podcasts/[slug]/guests/[xHandle]: the `?boostpreview=1` QA aid was dropped without a record. Where: `legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx:2735`. Fix: record the drop in the route doc.
- **contained part fixed (PR 18: Tools says the tools are not in the hub yet); the editors are logged in admin-hub tech debt** [large] /podcasts/[slug]/guests/[xHandle]: the Admin Hub Tools (deep-dive links, hosts, sponsors, replace photo, add votes, pledge/boost toggles) only toast "Opens X on the live page", so these tools are reachable on no App page. Where: `app/_shared/islands/AdminHubHost.tsx:18`, `components/admin/hub/data/live.ts:503`. Fix: hide Tools with no host (contained), log it in `docs/features/admin-hub/tech-debt.md`, and build hub-native editors (large).
- **fixed (PR 18: redirects)** [contained] /podcasts/[slug]/guests/[xHandle] retired sub-pages (`comment`, `share`, `next-step`, `voices`) 404 with no redirect. Where: `next.config.js:199-232`. Fix (optional): temporary redirects to the nomination page (`voices` → `?f=voices`).
- **fixed (PR 18)** [contained] /podcasts/[slug]/guests/[xHandle]: raw `<a>` instead of `SiteLink` for internal links. Where: `_components/sections/RelatedSection.tsx:110`, `RecentVotesSection.tsx:159`, `CatalystsSection.tsx:122,130`. Fix: use `SiteLink`.
- **fixed (PR 19)** [contained] /podcasts/[slug]/guests/[xHandle]: `<img>` instead of `next/image`. Where: `_components/islands/ProgressBanner.tsx:71,79`, `_components/sections/SupportersSection.tsx:559,632`. Fix: `next/image` (proxied for external hosts).
- **fixed (PR 19)** [contained] /podcasts/[slug]/guests/[xHandle]: topic upvote and catalyst rally are captured on the client, not with `withCapture`. Where: `app/_shared/lib/topicActions.ts:96`, `_lib/actions.ts:99`. Fix: wrap the service calls in `withCapture` and drop the returned `analytics`.
- **fixed (PR 19: `services/pledgeStats/nominationPage.ts`)** [contained] /podcasts/[slug]/guests/[xHandle]: page loaders call frozen pledge RPCs directly. Where: `_lib/gapLoaders.ts:122,127,217,249`, `_lib/loaders/viewerBoost.ts:20`. Fix: route them through `services/pledgeStats/nominationPage.ts`.

### Podcast, episode and event pages

- **fixed (PR 19)** [contained] /podcasts/[slug]: favourite failure not captured (`podcast_v1:favorite_fail`) and success captured on the client — `app/(app)/podcasts/[slug]/_lib/actions.ts:49-79` — call the shared `setPodcastFavorite` (`app/_shared/favorites/actions.ts:77`) and delete the private `callOwnApi` copy
- [large] /podcasts/[slug] (+ nomination page): owner Edit / Delete of one's own topic or question is gone — `app/_shared/sections/shape/ShapeBody.tsx:222-280` vs `components/nomination/ShapeDiscussionSection.tsx:1282-1314` — add `services/topics` update/delete, two `withCapture` Server Actions, a lazy owner menu island
- [large] /podcasts/[slug]: leaderboard admin status editor has no hub home — finalization F3 table — build it in the Admin Hub Manage page
- **fixed (2026-10-15)** [contained] /podcasts/[slug]: catalog-sync trigger over `getOwnApi` — `app/(app)/podcasts/[slug]/_components/regions.tsx:161` — move the trigger into `services/episodes` (already logged, podcast.md:449)
- **fixed (PR 19)** [contained] /podcasts/[slug]: stale route doc (parallel phase, Saylor card, F12 App URL) — `docs/routes/podcast.md:7-15, 176, 180, 260, 276` — rewrite status, drop stale lines
- **fixed (PR 18: redirect to the hub, decision in podcast.md; the parked copy goes with the Pages switch-off, PR 19)** [contained] /podcasts/[slug]/admin: Host Dashboard silently retired (404 at the real path, parked with a client-side hardcoded password) — `legacy/pages-router/pages/podcasts/[slug]/admin/index.tsx:13` — record the decision (Admin Hub replaces it), add a redirect in `next.config.js`, delete with the parked pages
- **fixed (PR 19)** [contained] /podcasts/[slug]/episodes/[episodeSlug]: `?t=` moment title + moment card lost — `app/(app)/podcasts/[slug]/episodes/[episodeSlug]/page.tsx:35-41`, `_lib/metadata.ts:13` — read `searchParams.t` in `generateMetadata`, list in `serverSessionExceptions.ts` (logged, episode.md:338)
- [large] /podcasts/[slug]/episodes/[episodeSlug]: Generate breakdown for non-featured episodes has no hub home — episode.md:172-179, F3 — add it to the hub (episode entity) or the podcast Manage page
- [large] /podcasts/[slug]/episodes/[episodeSlug]: every write over `callOwnApi` — `_lib/actions.ts:47-104`, `app/_shared/lib/episodeSaveAction.ts:32` — extract `services/episodeEngagement` (logged, episode.md:368)
- **fixed (PR 19: `withCapture`, three new registry keys)** [contained] /podcasts/[slug]/episodes/[episodeSlug]: rule 13 — save/report/ask captured on the client; rate, comment, like untracked — `_lib/actions.ts`, `app/_shared/lib/episodeSaveAction.ts:34-38`, `islands/AskEpisode.tsx:28` — `withCapture` around each action, 3 new registry keys + analytics-events.md
- **fixed (PR 19)** [contained] /podcasts/[slug]/episodes/[episodeSlug]: stale comments/doc lines — `page.tsx:28` (route `error.tsx` gone), `docs/routes/episode.md:203` (F12 App URL) — fix the text
- **fixed (PR 18)** [contained] /podcasts/[slug]/{live,events/[eventKey]}{,/responses}: not in `MIGRATED`, so `SiteLink`s to them (the responses tabs) are hard navigations — `app/_shared/lib/routes.ts:21-23` — add `/^\/podcasts\/[^/]+\/(live|events\/[^/]+)(\/responses)?$/`
- **fixed (PR 19: `panel/eventRoutes.tsx`)** [contained] same four pages: `instant = false` + top-level `await params/searchParams/loadPodcast`, no Suspense, no skeleton — `events/[eventKey]/page.tsx:10,32`, `events/[eventKey]/responses/page.tsx:10,22`, `live/page.tsx:10,31`, `live/responses/page.tsx:10,21` — frame first: body in a Suspense with a skeleton, `?preview=` / `?view=` read in the islands, drop `instant = false`
- **fixed (PR 19)** [contained] event form: secondary steps not lazy — `app/(app)/podcasts/[slug]/_components/panel/PanelForm.tsx:13` — `next/dynamic` `PanelCodeStep` / `PanelThanks`
- **fixed (PR 19: `ResponsesSignIn`)** [contained] event responses, signed out: no sign-in control ("sign in, then reload") — `panel/EventResponsesBody.tsx:38-49` — add the sign-in dialog button
- **fixed (PR 18: podcast.md section)** [contained] event pages: no route doc — `docs/routes/podcast.md` — add an "Event pages" section
- [large] event pages: events and their responses are not in the Admin Hub (hardcoded registry) — `constants/podcastEvents.ts` — already logged, docs/features/admin-hub/tech-debt.md:219

### Profile, landing, fan dashboard and account pages

- **fixed (PR 19)** [contained] /profiles/[slug]: nav pills for empty sections never hide — `app/(app)/profiles/[slug]/_lib/sectionRegistry.tsx:119` (+ `app/_shared/islands/PageEffects.tsx:103`) — render an empty `hidden` section with `data-section-ref-key` instead of `null`; same at `app/(app)/podcasts/[slug]/_lib/sectionRegistry.tsx:145`
- **fixed (PR 19)** [contained] /profiles/[slug]: fan og:image names a speaker card never drawn for fans — `_lib/loaders.ts:150`, `page.tsx:68`, `_components/regions.tsx:203` — skip the card for the fan view, or ensure it for both
- **fixed (2026-10-15)** [contained] /profiles/[slug]: fan activity Load more capped at 50 rows — `_lib/loaders/fan.ts:33` — cap dropped; each Load more reads only the next page; a `?activity_page=` link is clamped to page 20
- **fixed (PR 19: documented in profile.md, as every section's failure)** [contained] /profiles/[slug]: board load error lost "Try again" — `_lib/sectionRegistry.tsx:124-128` — retry in `SectionFailed` or document
- **fixed (PR 19: alias)** [contained] /profiles/[slug]: `?view=fan` ignored (live emitter `components/podcast/v2/NominationSupportersSection.tsx:784`) — `_lib/liveModel.ts:18-20` — alias `view`, or document
- **fixed (PR 19: documented)** [contained] /profiles/[slug]: campaign cards and fan petition/pledge/referral rows unlinked without a doc line — `_components/sections/SpeakerSections.tsx:58`, `_components/fan/FanActivity.tsx:378-381` — add Deviations lines to profile.md
- **fixed (PR 19)** [contained] /profiles/[slug]: speaker favourite via own API — `_lib/actions.ts:58` — `services/speakerFavorites` in process
- **fixed (PR 19)** [contained] /profiles/[slug]: favourite toggles captured in the browser — `_lib/actions.ts:64-73,90-93` — `withCapture` on the server
- **fixed (PR 19: `loadMyPledges`)** [contained] /profiles/[slug]: owner pledges strip fetches `/api/v2/pledges` — `_components/islands/OwnerPledges.tsx:32` — `loadPledgesDashboard(token)` action
- **fixed (PR 19)** [contained] /profiles/[slug]/edit: legacy username/handle segment 404s — `edit/page.tsx:58` — `loadLegacyProfileSlug` + `permanentRedirect`
- **fixed (PR 19)** [contained] /profiles/[slug]/edit: `instant = false`, gate awaited above any Suspense — `edit/page.tsx:13,56-59` — gate in a Suspense region with `SettingsSkeleton`
- **fixed (PR 19: the row hides)** [contained] shell Settings link falls back to `/profiles` (no page) — `app/_shared/lib/viewer/reads.ts:115` — hide or `/speakers`
- [large] /profiles/[slug]/edit: settings writes from the browser (no Server Action / service / capture) — `edit/_components/UserSettingsForm.tsx` — server-trusted session + `services/profileSettings` (documented)
- **fixed (PR 19: `loadMyPledges`)** [contained] /home: dashboard pledges via browser `fetch("/api/v2/pledges")` — `app/(app)/home/_components/dashboard/islands/DashboardBoard.tsx:85` — `loadPledgesDashboard(token)` action
- **fixed (PR 19)** [contained] /home: `<img>` badge — `DashboardBoard.tsx:463` — `next/image` 16x16
- **fixed (PR 19)** [contained] /home: type import from `hooks/` — `dashboard/loaders.ts:14`, `dashboard/lib/dashboardModel.ts:3` — move `HottestNomination` beside `services/hottestNominations`
- **fixed (PR 19: the reason is on the disable, the img rule)** [contained] /: `<img>` How-it-works SVGs — `app/(app)/(home)/_components/landing/StaticSections.tsx:31` — `next/image unoptimized` or record the exception
- **fixed (PR 19)** [contained] /notifications: silent failures (read → empty inbox, mark-read → console), inherited — `app/(app)/notifications/_components/NotificationsInbox.tsx:96-100,136-139,156-159` — error line / toast
- **fixed (2026-10-15)** [large] /notifications: browser `fetch` to `/api/v2/notifications` — the inbox's Server Actions take the fan's token (`_lib/inboxActions.ts`)
- **fixed (2026-10-14)** [contained] /pledges/[id]/complete, /update-card — `instant = false`, `await params` without Suspense — frame first, the id read inside the screen's `<Suspense>` behind its fitted skeleton (`SAVED_PAGES` sample), `◐`

### Browse indexes, blog, polls, content and marketing pages

- [large] /podcasts, /speakers, /explore: cards show no per-viewer "Voted" state — `app/_shared/sections/nominationCard/NominationCard.tsx` (server card) — viewer overlay batching `(podcast_id, nominee_profile_id)` → voted after hydration (logged: browse-indexes.md Tech debt [S2][seo])
- [large] /podcasts, /speakers, /explore: no top-backers / top-boosters hover on money figures and closer badges — `app/_shared/sections/nominationCard/*`, `sections/browse/CloserBand` — lazy island on hover (logged, same entry)
- **fixed (PR 19: `useMyPollVotes`)** [contained] /polls/[slug]: anonymous voter's vote not shown after reload (Pages parity) — `app/_shared/sections/polls/islands/PollCard.tsx` — read `readMyPollVotes` as `PollsBoard` does (logged polls.md [S3][gap])
- **fixed (PR 19: `app/_shared/sections/faq/`)** [contained] /faq: imports another route's private section and stylesheet — `app/(app)/faq/page.tsx:6-7` — move `FaqSection` (+ its CSS rules) to `app/_shared/sections/faq/`, point `/` and `/faq` at it (page.md §8)
- **fixed (PR 18)** [contained] /about-us, /podcasters, /for-guests, /sponsors, /for-beneficiaries: raw `<a href="/vision">` — `about-us/_components/sections.tsx:140`, `podcasters/_components/sections.tsx:74`, `for-guests/_components/sections.tsx:58`, `sponsors/_components/sections.tsx:85`, `for-beneficiaries/_components/sections.tsx:56` — use `SiteLink` (hard `<a>` for a non-migrated path, as `/links` does)
- **fixed (PR 19: the reason is on the disable)** [contained] /links: undocumented plain `<img>` for the orbit marks — `app/(standalone)/links/_components/field/Marks.tsx:46` — record the reason in docs/routes/content-pages.md:204 (static roster, budgeted `/_next/image` URLs) or render with `getImageProps`
- **fixed (PR 18)** [contained, doc-only] /blog: blog.md says covers use `getProxiedImageUrl`, but code uses `renderableImage` + `next/image` — docs/routes/blog.md "Copied components" and "Deviations" rows — update the doc

### Flows, flow pages, retired pages and the root files

- **fixed (PR 18)** [contained] /nominate: podcastshaper.com step routes are 302'd to dlogos.xyz mid-flow, losing the host's session — `proxy.ts:108` — also allow `pathname.startsWith("/nominate/")` and fix the comment at lines 97-102
- **fixed (PR 18: redirect)** [contained] /podcasts/nominate (old wizard, previously indexable) 404s while `/podcasts/ask|rally` redirect — `next.config.js:223-224` — add `/podcasts/nominate` → `/nominate`
- **fixed (PR 19)** [contained] /nominate: legacy wizard params (`podcast_slug`, …) carried by the ask/rally redirects are ignored, so the pair is lost — `app/(standalone)/nominate/_lib/state.ts:161` — accept `podcast_slug` as an alias of `podcast`
- **fixed (PR 19)** [contained] /nominate: no og/twitter image or canonical — `app/(standalone)/nominate/layout.tsx:5-9` — build with `pageMetadata` (keep noindex)
- **fixed (PR 19)** [contained] /nominate: theme-color reverts to `#8B5CF6` (old `#fbf6f0`) — `app/(standalone)/nominate/layout.tsx` — add a `viewport` export
- [large] /nominate on podcastshaper.com: no Podcast Shaper branding (logo, dark, og) since `_app`'s `BrandProvider` has no App counterpart — `app/providers.tsx:30`, `proxy.ts:89-118` — decide dLogos-branded vs retire the domain, record it, and drop the stale `docs/features/pledging/tech-debt.md:127` entry
- **not a gap (`target="_blank"`, page.md §11)** [contained] /nominate: raw `<a href="/terms">` — `app/(standalone)/nominate/_components/islands/PledgeSteps.tsx:1120` — `SiteLink`
- **fixed (PR 19: every remaining `<img>` carries its reason)** [contained] /nominate: raw `<img>` beneficiary logo with no recorded reason — `PledgeSteps.tsx:108` — `next/image` + `onError`; list the other deliberate `<img>`s (PickerStage:768,1060; RallyStep:533,545; teaser:141) in nominate.md
- **fixed (PR 13 merge: the table says not prefetched)** [contained] nominate.md table says `/nominate` is "prefetched" — `docs/routes/nominate.md` Architecture table — say "no prefetch (measured)", matching `routes.ts:116-121`
- **fixed (PR 19: Admin Hub → Tools → Spin pairings, a Server Action over `services/spin/generate.ts`; the route stays retired)** [contained] /spin: admin "generate pairings" panel neither on the page nor in the Admin Hub (already logged in spin.md S3) — `app/(standalone)/spin/page.tsx:18` — add an Admin Hub tool over `POST /api/v2/spin/generate`
- **fixed (PR 19)** [contained] /spin: raw `<img>` without a recorded reason — `app/(standalone)/spin/_components/PledgePanel.tsx:244`, `VoicePanel.tsx:293`, `SpinSettings.tsx:171,450,472` — `next/image` with `onLoad`/`onError`, or document why in spin.md
- **fixed (PR 19)** [contained] spin.md "Core components" points at the `prototypes/spin` and `legacy/pages-router/pages/spin.tsx` files — `docs/routes/spin.md` — repoint at `app/(standalone)/spin/_components` and `app/_shared/sections/play`
- **fixed (PR 18)** [contained] /auth/link-x-callback: fallback `/me` 404s (pre-existing, copied from Pages) — `app/(app)/auth/_components/LinkXCallback.tsx:130,150` — fall back to `/home` or the settings page
- **fixed (PR 19: `verifySitePassword`)** [contained] /password-login: writes through `fetch('/api/verify-password')` — `app/(app)/password-login/_components/PasswordForm.tsx:24` — Server Action that sets `site-access`
- **fixed (PR 19: frame first; the callbacks' opt-out dropped)** [contained] /password-login awaits `searchParams` above any Suspense under `instant = false`; the callbacks carry a pointless `instant = false` — `app/(app)/password-login/page.tsx:9,26-33`, `app/(app)/auth/*/page.tsx:7` — remove the callbacks' opt-out; record the gate as an exception or put it under Suspense
- **fixed (PR 19: `services/shareLinks`, `services/podcasts`)** [contained] /d/[alias], /d/beyond-tomorrow*: direct supabase-js reads in the page's `_lib`, not a Drizzle service — `lib/urlAliases/resolveAlias.ts:14-21`, `app/(standalone)/d/_lib/eventShortLink.ts:16` — move to `services/shareLinks` on Drizzle
- **fixed (PR 19: lookup and redirect gone; the sitemap answered empty, then was retired to `legacy/` on 2026-10-13 and 404s)** [contained] retired /petitions: proxy still does a DB existence lookup to redirect UUIDs to a 404 page; `/campaigns` redirects into 404s; orphan `sitemap-campaigns.xml` lists 404 URLs — `proxy.ts:184-208`, `next.config.js:214-218,282-285`, `app/api/sitemap-campaigns.xml/` — delete all three
- **fixed (PR 18: redirect)** [contained, optional] retired /auth/verify: links in nomination emails sent before 2026-06-25 now 404 — `next.config.js` redirects — add `/auth/verify` → `/`
- **fixed (PR 19)** [contained] `app/global-error.tsx` uses raw `next/link` — `app/global-error.tsx:4,40` — `SiteLink`
- **fixed (PR 18)** [contained] dead `onboarding-demo` entry — `lib/navigation/lastScreen.ts:17` — remove

### Services and API routes

Module names are as audited on 2026-10-13; where each one went: the map under
[Architecture conformance](#architecture-conformance-services-and-api-routes).

- [large] Vote write implemented three times — `services/nominations/signatures.ts:108`, `app/_shared/votes/actions.ts:56-90` (`castVoteLegacy`, incl. the signer-link update at `:64`), `legacy/app-router/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/handler.ts:320-500` (same link update at `:339-343`) — make the route POST call `castNominationVote`; `castVoteLegacy` was deleted on 2026-10-16 (Drizzle only).
- [large] **Resolved (#2511, #2519): all three wrappers gone, every vote goes through `services/votes`; the RPC is no longer called and stays in the database until a migration drops it.** As audited: `create_nomination_signature` wrapped in three places — `services/nomineeProfileService.ts:273`, `lib/voteProcessing.ts:443`, `ops-runner/src/people/nominationSignatures.ts:78` — retire with the RPC (services.md §6) behind the one vote service; ops-runner needs a shared path (admin/ops-runner service).
- [large] `nomineeProfileService.ts` uses a module singleton in 8 functions and throws instead of `ServiceResult`, while 24 routes and app code run it — `services/nomineeProfileService.ts:55-400` — convert to `services/nominees/` taking the client, returning `ServiceResult`.
- [large] Browser-side `profiles` writes from client components (no service, no Server Action) — `app/(app)/profiles/[slug]/edit/_components/UserSettingsForm.tsx:277,328`, `app/_shared/onboarding/OnboardingFlow.tsx:1005,1086`, `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/islands/VoteForm.tsx:257`, `app/(app)/auth/_components/XCallback.tsx:115` — one `services/profiles` write + `updateProfileAction`.
- [large] 111 inline Supabase queries in 37 `app/**` loaders/actions instead of services — e.g. `app/_shared/sections/episode/reads.ts` (comments `:294-308` duplicate `legacy/app-router/api/v2/episodes/[id]/comments/handler.ts:126-165`), `app/_shared/lib/viewer/favorites.ts`, `app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/gapLoaders.ts` — move per feature into `services/<feature>/reads.ts`.
- **fixed (PR 18) for the hub: access, seeding, notes and managers are Server Actions over `services/admin`; the other hub routes moved verbatim to `app/api`. The admin pledge routes are counted through `hooks/usePledges.ts`; no App Router page calls its admin hooks** [large] 25 `app`-status admin routes and 22 frozen admin pledge routes called from the App Router Admin Hub live under `pages/api` — `pages/api/v2/admin/hub/*`, `admin/{ai-prompts,manage,seed,...}`, `admin/pledges/**` (callers `components/admin/hub/data/live.ts`, `hooks/usePledges.ts`) — admin service (planned), or move verbatim to `app/api/**/handler.ts` behind `pagesRoute` before any Pages switch-off.
- [large] Fat `app`-status route handlers with business logic inline (moved verbatim) — `.../[xHandle]/catalysts/handler.ts` 669, `.../[xHandle]/signatures/handler.ts` 615, `legacy/app-router/api/v2/podcasts/handler.ts` 434, `app/api/v2/profiles/handler.ts` 407 (15 queries), `.../metadata` 404, `.../updates` 364, `.../videos` 347, `legacy/app-router/api/v2/podcasts/[id]/episodes-rss/handler.ts` 330 — extract services; replace the app callers with Server Actions.
- [large] Fat `keep` routes — `blog/posts/[id]` 349, `blog/posts` 331, `mux/webhook` 233 — extract services (blog writes, episode ingest; auth done 2026-10-14: `legacy/app-router/api/v2/auth/handler.ts` is thin over `services/auth`, `auth/web3` retired).
- [large] ops-runner re-implements app reads/writes (no shared service path) — `legacy/pages-router/api/v2/admin/hub/milestones.ts:296-299` vs `ops-runner/src/services/milestones/load.ts:108-139` — the admin/ops-runner service (services.md §0 follow-up).
- **fixed (PR 18: `app/api` route handler, same URL)** [contained] Only `keep` route still on Pages, with an external cron caller — `pages/api/v2/admin/episodes/sync-watched.ts` ← `supabase/functions/episode-video-sweep-trigger/index.ts:51` — `git mv` to `app/api/v2/admin/episodes/sync-watched/handler.ts` + 1-line `route.ts` (`pagesRoute`) + contract test.
- [contained] Server Actions HTTP-call our own routes (shared-IP rate-limit bucket) — `app/(app)/podcasts/[slug]/episodes/[episodeSlug]/_lib/actions.ts:47,55,72,82`, `app/(app)/podcasts/[slug]/_lib/actions.ts:62`, `app/(app)/profiles/[slug]/_lib/actions.ts:58`, `app/_shared/lib/episodeSaveAction.ts:32` — call `services/podcastFavorites` / `speakerFavorites` directly (exist); add `saveEpisode`/`unsaveEpisode` to `services/episodeSaves` (write today only at `legacy/app-router/api/v2/episodes/[id]/saves/handler.ts:68-83`); episode rating/comments/like/report need a `services/episodeEngagement` (per-route contained).
- **fixed (2026-10-15: the route GET calls the service; `ServiceResult` left for the throwing-services pass)** [contained] Catalyst list duplicated — `legacy/app-router/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/handler.ts:247-275` vs `services/nominationCatalysts/index.ts:45-72` — route GET calls the service (and the service returns `ServiceResult`).
- **fixed (PR 19 for the route; 2026-10-15 for `FeedbackDialog`, now a Server Action)** [contained] Feedback insert duplicated and the route swallows the failure — `legacy/to-port/api/v2/feedbacks.ts:53-67` vs `services/feedback/index.ts:19-36` — route calls `storeFeedback*`; `FeedbackDialog` posts via the existing `app/_shared/lib/inquiries.ts` action.
- **fixed (2026-10-15: `loadSpeakers` / `loadNominations` call `listSpeakerFavorites` (`withMetrics: false`) / `listNominationFavorites`)** [contained] Sidebar favorites re-implement the favorites services — `app/_shared/lib/viewer/favorites.ts:175-193,227-240` vs `services/speakerFavorites/index.ts:130`, `services/nominationFavorites/index.ts:72` — call the services.
- **fixed (PR 19: the route calls `getBlogPostGate`, as the page does; `lib/load-blog.ts` deleted 2026-10-16)** [contained] Blog post-by-slug read in three places — `services/blog/index.ts:71`, `lib/load-blog.ts:24`, `legacy/app-router/api/v2/blog/posts/by-slug/[slug]/handler.ts:44` — route calls `getBlogPostGate`.
- **fixed (PR 19) for `podcastFavorites`; `topics` stays: `topics.nomination_id` is a foreign key to that table** [contained] Services read deprecated `podcast_nomination_votes` — `services/podcastFavorites/index.ts:122`, `services/topics/index.ts:49` — read `nomination_signatures`.
- **moved (2026-10-13: with the admin to `legacy/to-port/`; the components that imported the route types went with it)** [contained] Route module used as a library (`queryPostHog` in the metrics route). `services/metrics` is part of the S2 entry "Port /admin, the prototypes and the metrics service" in docs/tech-debt.md.
- [contained] Route fetches another of our routes over HTTP — `legacy/to-port/api/v2/admin/seed-nomination/why-this-matters.ts:125` — call the generator function directly.
- **fixed (2026-10-15: every exported function takes its client; `getElasticsearchClient()` in `services/elasticsearchClient.ts` is the one Elasticsearch factory, null in demo mode; `nominationTextSearch` and `nominationRecommendationService` thread the clients; routes, loaders and actions pass factory clients. Still calling the factories inside: `podcastCatalog`, `profileSearch`, `nomineeProfileService`, `podcastHosts`, at their Elasticsearch call, until those services take `es` too)** [contained] Module singletons in services — `services/nominationSearchService.ts:129..399`, `services/elasticsearchService.ts:42`, `services/spin/scope.ts:35,74,167` — take the client as the first argument.
- [contained] Services run by a route and app code without `ServiceResult` — `services/nominationRecommendationService.ts:38`, `services/nominationTextSearch.ts:25`, `services/catalystResearch/index.ts:26`, `services/nominateTeaser/index.ts:97`, `services/exploreFeaturedNominations.ts:50`, `services/spin` — wrap in `serviceOk`/`serviceFail`.
- **fixed (PR 19)** [contained] HTTP type inside a service — `services/partnerTokens/auth.ts:1` (`NextApiRequest`) — take headers/token string instead.
- **fixed (PR 19)** [contained] Dead, unmarked services — `legacy/pages-router/services/podcastService.ts`, `legacy/pages-router/services/podcastProviders/index.ts`, `services/ai.ts` (zero importers) — add the DEPRECATED header (delete in its own PR); drop the `services/nominationFavoriteService.ts` shim.
- **fixed (2026-10-15)** [contained] `app` routes whose only app caller is a client island/hook that could be a Server Action — notifications (inbox → Server Actions; the bell's poll stays HTTP), `notifications/[id]`, `feedbacks`, `nominations/hottest`, `nominations/recommended` (Server Actions; routes retired to `legacy/`); `profiles/search` and `search/nominations` stay HTTP by design (typeahead, and one avatar lookup per transcript speaker), reasons in eslint `APP_ALLOW`.
