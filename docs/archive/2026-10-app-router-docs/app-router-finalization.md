> **Archived 2026-10-09.** Folded into `docs/playbooks/` (page, caching, services, actions) with the architecture v2 rollout. Kept for its measurements and history; not maintained. Current rules: `CLAUDE.md` and `docs/playbooks/`.

# Finalizing the App Router migration

**Status: Active — the cutover (F12) is done; F1–F8 are still owed.** The register of everything the page migrations deliberately **deferred**,
and the recipe for each item, so that closing the migration is a checklist rather than an
archaeology dig. [app-router-migration.md](app-router-migration.md) owns how a page is
built; this doc owns what is still owed **across all App Router pages** before the cutover
(migration §21) can happen.

**Rule for page sessions:** when you defer something that more than one page will need, add a
row here (and, for a gap in the database contract, a pointer in
[page-rpc-redesign.md](page-rpc-redesign.md) §7). Don't write a per-page workaround. When a
row is built, move its recipe into the migration playbook and mark the row done.

## Design pillars

1. **One implementation per concern, applied to every page.** Each item below is built once
   (usually in `app/_shared/`) and then adopted by each App Router page. It is never solved
   page by page.
2. **Nothing here blocks a page migration.** Pages ship to the App Router under `noindex` +
   `no-store` without these. Everything here **blocks the cutover**.
3. **Measured, not assumed.** Every item states how to verify it, and a claim a
   measurement overturns is recorded (the crawler item below started as one).

## The register

| # | Item | Why deferred | Done when | Pages |
|---|---|---|---|---|
| F1 | [Crawlers get in-order HTML](#f1-crawlers-get-in-order-html) | Found 2026-09-24; not visible under `noindex` | Bot UAs get zero `B:` templates; browsers unchanged | all |
| F2 | [Share-image minting](#f2-share-image-minting) | Was minted in the browser | `pd.jpg` / `gd.jpg` exist before any crawler or share asks for them | **done** 2026-10-08: drawn on the server (podcast, nomination, speaker) |
| F3 | [Admin Hub entry point](#f3-admin-hub-entry-point) | Inline admin tools are removed from App Router pages (migration §15); the Pages routes still serve admins | An admin on any App Router page can open the hub for that entity | entry point **done** on podcast, nomination, profile (speaker + fan); the dropped tools' hub coverage is still open |
| F4 | [Analytics capture audit](#f4-analytics-capture-audit) | Captures moved from hooks to delegated handlers / Server Actions page by page | Every action in `docs/analytics-events.md` fires from its App Router page, verified in PostHog | all |
| F5 | [Signed-in chrome](#f5-signed-in-chrome-done-2026-09-29) | The App Router shell rendered signed-out chrome for everyone ("Phase 2 step 2") | Signed-in viewers get the sidebar / signed-in top bar at parity | **done** 2026-09-29 (`/podcasters` and `/about-us` are standalone since 2026-10-06: no shell for anyone, as on Pages) |
| F6 | [Submit Highlight dialog](#f6-submit-highlight-dialog) | The shared Voices section links to the Pages route's modal | "Submit Highlight" opens a lazy island in place | **done** on podcast and nomination (2026-09-29) |
| F7 | Error reporter | Sentry removed (largest chunk on every page) | Every `error.tsx`, `global-error.tsx`, `SectionErrorBoundary` reports | all (tech-debt) |
| F8 | Caching | Designed, not built ([app-router-caching.md](app-router-caching.md)) | Its §7 build order complete | all |
| F9 | v2 RPCs | Designed from page caller specs ([page-rpc-redesign.md](page-rpc-redesign.md)) | Pages' TS loaders collapse onto the v2 contract | all |
| F10 | Class-string sweep | Payload work after parity (perf playbook §4e) | Repeated long class strings in CSS modules on every page | all |
| F11 | Site-wide JS hygiene | Out of any one page's scope | `initPosthog()` once; `@stripe/stripe-js` → `/pure` everywhere (tech-debt) | all |
| F12 | Cutover | Last step (migration §21) | App Router at the real paths, Pages parked under `/pages/`, header rules per path | **done** 2026-09-29 (migration §21). Pages routes are parked, not retired; `/admin*` stays on Pages by decision |
| F13 | [Real HTTP 404s](#f13-real-http-404s-done-2026-09-24) | Found 2026-09-24 | Unknown slugs return 404 to browsers and bots | **done** on nomination + podcast; the recipe applies to every new page |
| F14 | [Server-side reads of our own API routes](#f14-server-side-reads-of-our-own-api-routes) | Found 2026-09-24 (podcast leaderboard) | No App Router loader calls a rate-limited route over HTTP | all (a rule, checked per page) |
| F15 | [Native sign-in, onboarding and search](#f15-native-sign-in-onboarding-and-search-done-2026-09-29) | Found 2026-09-27: a develop change put `next/router` in the Pages sign-in dialogs and the unbridged App Router mounts crashed into `global-error` | No App Router sign-in, onboarding or search mounts a Pages component; a test keeps it so | **done** |
| F16 | Signed-in QA of the account pages | Built without a signed-in browser session (account-pages-app-router.md) | Notifications (rows, realtime, mark-read), pledges (real pledges, renew / revoke / retry, Stripe card update, `complete`), settings saves verified signed in on staging | notifications, pledges, settings |
| F17 | App Router imports from the Pages side | The first cutover commit still mounted Pages dialogs through a Pages-router bridge and imported data / copy / CSS modules from `components/**` and `prototypes/**` | **done** 2026-09-29: every component the App renders is App Router code (share `app/_shared/share/`, dialogs `app/_shared/islands/dialogs/`, shell, onboarding search/favourites, nominate flow); pure modules moved to `lib/` with re-export shims at the old paths; the bridge is kept only for the Admin Hub (F3; `ADMIN_HUB_HOSTS` in `pagesRouterReach.test.ts`), which fails on any other `app/` import from `components/**` (except `ui`) or `prototypes/**`. Allowed and kept: the shared auth / money hooks in `hooks/` and the `useShare` chokepoint | all |

## F1. Crawlers get in-order HTML

**The problem (measured 2026-09-24, Next 16.3.6, `next start`, Saylor/JRE nomination).**
Next 16 holds the response only for bots on its `htmlLimitedBots` list (Twitterbot,
Slackbot, Bingbot, facebookexternalhit, LinkedInBot, …), and only until `generateMetadata`
resolves. Googlebot is treated as a JS-rendering bot. GPTBot, ClaudeBot and PerplexityBot
aren't listed at all. Every section that resolves after the shell ships as three pieces:

- a `<template id="B:n">` placeholder (with the skeleton) where the section belongs;
- the real HTML in a `<div hidden id="S:n">` near the end of the document;
- a `$RC` script that swaps them.

| UA | First byte | Boundaries sent as fallbacks (of 22) |
|---|---|---|
| Browser | 350 ms | 22 |
| Googlebot | 10 ms | 22 |
| GPTBot | 10 ms | 22 |
| Twitterbot | 2.75 s (held) | 20 |

Googlebot runs the swap script. A no-JS crawler or unfurler reads skeletons in place and the
sections hidden at the bottom: Voices sat at byte 744k of 1,017k, inside a hidden div.

**The recipe (build once, adopt per page):**

1. `app/_shared/lib/bots.ts` — `isBotRequest(userAgent)`: Next's own bot check (`userAgent()`
   from `next/server`) **plus** the no-JS AI crawlers (GPTBot, ClaudeBot, PerplexityBot, …).
   One list, used by every page.
2. The page model carries `isBot` (read once, like `isMobile`).
3. The page's section registry wraps each section in `<Suspense>` **only when `!model.isBot`**.
   For a bot, `page.tsx` awaits the wave before returning the tree. React then has every
   section's data when it renders, and completes each section in place before the shell
   flushes.
4. `next.config.js` `htmlLimitedBots`: extend the default with the same AI crawlers, so their
   `<head>` is blocking too. This option *overrides* the default list, so it must copy the
   default in (`HTML_LIMITED_BOT_UA_RE` in `next/dist/shared/lib/router/utils/html-bots.js`).
5. The in-page `<Suspense>` a page keeps around its slow `core` tree (the nomination page's
   `PageSkeleton`, F13) is dropped for bots the same way, so the whole page renders in place.

**Verify:** `curl -A <ua> -H 'Accept-Encoding: identity'` for Googlebot, GPTBot, Twitterbot →
`grep -c 'id="B:'` is 0, and the sections appear in document order. A browser UA still streams
(first byte well under a second, fallbacks present). Record first byte for bots: they now
wait for the slowest read, which is the accepted trade.

## F2. Share-image minting

`useEnsureShareImages` (Pages) drew `pd.jpg` / `gd.jpg` on a canvas on first visit and
uploaded it. App Router pages shipped no client effect for it, so a show or nomination first
seen on the App Router could have no stored card, and `og:image` fell back to the artwork.

**Done 2026-10-08: drawn on the server.** Each page renders `ShareImageGate`
(`app/_shared/share/ShareImageGate.tsx`): podcast → `pd`, speaker view → `sd`, nomination →
`gd` + `pd` + `sd`. It renders nothing and fires `ensureShareCardsInBackground`
(`services/shareCards`), never awaited: one storage check per card, and a draw on
`@napi-rs/canvas` (the same candidates register, no browser) only for a card that is due. No
client code, no wait on the visitor's device. Votes, the share sheets and the hub reach the same
service. See [share-cards.md](../../features/share-cards/architecture.md); remaining costs in [tech-debt.md](../../tech-debt.md).

## F3. Admin Hub entry point

Migrated pages drop every inline admin tool (migration §15); the tools live in the per-page
Admin Hub ([admin-hub.md](../../features/admin-hub/architecture.md)).

**Entry point — done (2026-09-29)** on podcast, nomination and profile (speaker nav; fan view
beside Back), each where the Pages route mounts its pencil + hub:

- The page builds its `HubEntity` on the server (`components/admin/hub/pageEntity.ts`, the
  Pages route's inputs) and renders `app/_shared/islands/AdminHub.tsx` for everyone. The
  island is **hidden by default**: nothing in the server HTML or the first client render; a
  signed-in viewer's island asks `GET /api/v2/admin/hub/access` after mount, and the button
  appears only for an ok `"admin"` / `"manager"` answer. Signed out, a stale session (no
  token, a 401) or "View as a fan" on: no button, and in the first and last case no request
  (admin-hub.md, "App entry"; `app/_shared/__tests__/adminHubIsland.test.tsx`).
- The first press downloads `AdminHubHost` — `AdminHubMount` **unchanged**, inside
  `PagesDialogFrame` (the bridge gives it `next/router` for `?hub=` and a `QueryClient`) —
  which takes over the spot with the same button and opens the hub through `useAdminHub`. A
  `?hub=` deep link loads it on arrival, as on the Pages route.
- No `toolHost`: there is no pencil on the App Router, so the Tools section announces instead of
  opening a pencil modal. That is the table below.

Each page doc inventories its dropped tools with their hub destination; a tool the hub lacks
is a gap in admin-hub.md, not an inline port.

**Tools dropped so far, and where they must land:**

| Page | Tool | Hub destination |
|---|---|---|
| podcast | Layout editor, pencil menu, `AdminHubMount` | Hub (Manage / Seed) |
| podcast | Inline title / host / description / categories edits, social-links modal, hero image | Hub Manage (verify coverage) |
| podcast | Featured-episode picker + insights + AI seed | Hub gap: record in admin-hub.md |
| podcast | Section seed dialogs (clips, categories & similar pods, dive deeper), bulk topics | Hub Seed (verify coverage) |
| podcast | Embedded-media managers (media, links), similar-pods editor + its empty state | Hub Manage (verify coverage) |
| podcast | Leaderboard status editor (`NominationStatusBadge` popover: contacted / scheduled / appeared) | Hub gap: record in admin-hub.md |
| podcast | Topic rows: feature / edit / delete menus; always-visible Featured tab | Hub Manage (verify coverage) |
| nomination | (inventory in its doc when brought to the template) | — |
| profile (speaker) | Inline name (custom title) editor | Hub Manage (verify coverage) |
| profile (speaker) | `AdminEditButton` pencil: seeding, speaker photo replace (+ share-card regeneration), media / links managers, layout editor, `AdminHubMount` | Hub (Manage / Seed / Tools) |
| profile (fan) | `AdminHubMount`, "Replace photo" | Hub Tools |
| episode | "Generate breakdown" card (queues the transcript → breakdown → factcheck jobs) | Hub gap: recorded in admin-hub.md |

## F4. Analytics capture audit

Moving a CTA from a hook to a delegated `data-*` handler or a Server Action is exactly where a
capture goes missing (migration §17.10). The shares are safe by construction (`runShare`
fires `share_v1:*`). Everything else was re-wired per page.

**Recipe:** a page's doc lists each user action, its chokepoint on the App Router and its
`ANALYTICS_EVENTS` key (the podcast page: podcast-app-router.md "Writes and dialogs"; every
`data-action` result carries its capture through `useDelegatedClicks`), and its
key. Close the audit across all pages at once: trigger each action on
staging and confirm the event in PostHog with `surface`. Page views are included: confirm
`$pageview` fires on App Router navigations (the providers' lazy PostHog init), not only on
Pages loads.

## F5. Signed-in chrome — done (2026-09-29)

`AppShell` (`app/(app)/_components/shell/`) forks on the verified identity cookie on the
server, so the right chrome is in the first byte: signed in = production's `AppShell`
(`SiteSidebar` + `SiteTopBar` at md+, `SiteMobileBar` below md), signed out = the site
`SiteNav`. The one `(app)` layout mounts it for every app page (the `(home)` layout inside it
forks landing vs fan dashboard); `(standalone)` (nominate, spin, swipe, `d`, `og`) is
chromeless, as in production. The dark persona pages in `(standalone)` (/podcasters,
/for-guests) mount `SiteNav` themselves, signed out, in its dark tone
(`app/(standalone)/_components/PersonaNav.tsx`). A testnet build shows `AppShell`'s banner above
either chrome (`TestnetBanner`).

**Verified** against the parked Pages routes with a minted `dlogos_user` cookie plus the
`userInfo` localStorage row (a dLogos admin and a fan), at 390 / 768 / 1440, on explore, the
home dashboard, a podcast, a nomination, a profile, blog, FAQ, podcasters and notifications:
sidebar items (Explore, Podcasts, Speakers, Polls, Spin, Activity), collapse / expand,
favorites (filters, search, sort, views, "+" → onboarding); top bar (house → `/explore`,
⌘K search, Admin menu for dLogos emails with Prototypes behind its flag, the rotating CTA →
`/nominate`, Feedback, Help, theme, the bell with the server unread count for deep-login
viewers, profile menu with "My pledges" behind the pledging-UI gate and Settings by slug);
the mobile bar and its sheet (same rows as `MobileMenu`, minus Learn More → Website: `/home` and `/for-fans` are retired and redirect to `/`).
Ported from develop in the same pass: Author face + Discord invite in Help / Feedback; the
signed-out mobile sheet order (QA-19); onboarding carries no `z-50` override (it must clear the
nominate modal) and finishing leaves the fan on the page instead of going home (this
supersedes F15's "finishing goes to the home").

Ported 2026-09-30: **View as a fan** (develop `0060f6a1f`) — the Admin menu and the mobile
sheet carry "View as a fan", the admin rows hide while it is on, and the exit banner sits at
the top of the signed-in content column (`shell/islands/ViewAsFan.tsx`); `AppShell` reads the
cookie (`lib/admin/viewAsFanCookie.ts`) so the first byte matches the mode, and the islands
follow it live (a switch from the hub header reaches them without a refresh). The ⌘K **empty
state's trending rows** (develop `de2a28384`) — fetched in the island
(`shell/islands/searchEmptyState.ts`, cached per page load), no TanStack.

**Deliberate differences.** The mobile bar scrolls with the document (production's `sticky`
never engaged; its `<main>` scrolled). Favorites "Recents" sorts podcasts by the favorite's own
timestamp (production sorts them all to "now"). **Not verifiable without a real Supabase
session:** the bell's realtime updates / refetch and Sign out.

## F6. Submit Highlight dialog — done (2026-09-29)

The shared Voices section (`app/_shared/sections/voices`) takes `submitAttrs` (a page whose
`ActionHost` opens the dialog) or `submitHref` (a link to the Pages route). Both pages pass
`submitAttrs = dialog("submit-highlight")`, which mounts the shared App Router
`app/_shared/islands/dialogs/SubmitHighlightDialog` through the page's `ActionHost`; signed-out
visitors get `app/_shared/auth/SignInDialog` first (the host's `SIGN_IN_FIRST` gate) and the form
once signed in; a submission refreshes the page. The podcast page keeps the defaults
(`show_on_podcast`). The nomination page passes the original's placement (the guest's
`speakerXHandle`, `showOnPodcast` + `showOnSpeaker` + `showOnNomination`), and its empty states'
"+" opens the same dialog. `submitHref` is now unused.

## F14. Server-side reads of our own API routes

A loader may call one of our `/api/v2/*` routes over HTTP (`callOwnApi(path, { method: "GET",
asViewer: false })`) when the route owns logic worth not copying — the podcast page reads
`/episodes-rss` this way (table-first, live-RSS fallback, background catalog sync). **Only when
the route has no `withPublicReadApi` limiter.** That limiter keys on the client IP, in memory
per instance; a server-side call arrives from the function's egress IP (Vercel overwrites
`x-forwarded-for`), so every visitor would share one 30–60/min budget and the section would
start failing under real traffic. For a limited route, the loader reads the database directly,
mirroring the route (the podcast leaderboard: `/nominations`; topics: `/topics`), and the
duplication is a v2-RPC gap in [page-rpc-redesign.md](page-rpc-redesign.md) §7.

**Verify per page:** list every `callOwnApi` GET and confirm its route has no
`withPublicReadApi` / `rateLimit`. When the Pages routes retire (F12), the copies collapse
onto the v2 RPCs (F9).

## F15. Native sign-in, onboarding and search — done (2026-09-29)

**Sign-in.** `app/_shared/auth/SignInDialog.tsx` (+ `signIn.module.css`) is the only sign-in on
App Router: the nav, every page's `auth` dialog (podcast, profile, episode), search and the nominate
comment step mount it. It wears production's landing sheet (`SignInModal`: same copy, six-box
code via the `OtpInput` atom, X above Google) as a portal + CSS module. Auth itself stays in
the shared hooks (`useOtpVerification`, `useTwitter`, `useGoogle` → `useAuth` → `/api/v2/auth`),
so both routers run one implementation. Escape is taken in the capture phase, so it closes the
sheet and not what opened it. The nomination page's sign form and the pledge step sign in
through their own islands on the same hooks.

**Onboarding.** `app/_shared/onboarding/` holds the App Router copy of `OnboardingFlow` and its aha
deck (`SuggestionDeck`, links to the App Router nomination by slug). `trigger.ts` keeps the URL
contract: `?auth=<method>` opens onboarding on any `(app)` page (`AppShell`'s
`OnboardingLauncher`), with a per-tab pending record (`sessionStorage`) for exits no link carries.
The `(standalone)` nominate flow never opens it; it carries `auth` in its URL state to every exit,
so a sign-up there is onboarded over the page the fan exits to (Close, the hand-back, Back).
No page is exempt. Finishing and closing both stay on the page (2026-10-01; see onboarding.md).

**Search.** `shell/islands/SearchOverlay.tsx` is the App Router copy of ⌘K: results open their
App Router page (`lib/routes`), else hard-navigate to Pages; "Vote for a guest" and a web result
open the App Router nominate flow instead of the Pages engage modal.

**Guard.** `app/_shared/__tests__/pagesRouterReach.test.ts` walks the import graph from `app/`
and fails when any `next/router` module is reachable from `app/` — the check jest's global
`next/router` mock made impossible per component — and when an `app/` file imports from
`components/**` (except `components/ui/**`) or `prototypes/**`. The Pages-router bridge is
kept only for the Admin Hub, which the admin's staying on Pages makes the one exception (F3, F17).

## F13. Real HTTP 404s — done (2026-09-24)

A route-level `loading.tsx` starts the response before the page runs, and Next 16 streams
`generateMetadata` for browsers, so a `notFound()` in the page becomes 200 + `noindex`. The
nomination route returned 200 for unknown nominations to browsers and Twitterbot.

**Recipe** (migration §7.6): no route-level `loading.tsx`. `page.tsx` awaits the gate first
and calls `notFound()` before any `<Suspense>` (on `unavailable`, it awaits `core` there
instead). The tree that needs a slow read sits behind an in-page `<Suspense>` whose fallback
is the old loading skeleton.

**Done on both pages.** Nomination: `loading.tsx` became `_components/PageSkeleton.tsx`,
wrapped around `NominationBody`. Podcast: built that way. **Verified:** unknown guest, unknown
podcast and unknown podcast slug → 404 for browser and Twitterbot UAs; a known nomination →
200, first byte ≈0.66 s, the body streaming behind the skeleton.
Every new page follows the recipe.

## Order

```mermaid
flowchart LR
    P[Page migrations<br/>land at the App Router] --> F1[F1 crawler HTML]
    P --> F3[F3 hub entry]
    P --> F5[F5 signed-in chrome]
    P --> F6[F6 submit dialog]
    P --> F13[F13 real 404s]
    P --> F14[F14 own-route reads]
    P --> F15[F15 native sign-in,<br/>onboarding, search]
    F1 & F3 & F5 & F6 --> F4[F4 capture audit<br/>once UI is final]
    F13 --> F12
    F14 --> F12
    F15 --> F12
    F2[F2 share minting] --> F12
    F7[F7 error reporter] --> F12
    F4 --> F12[F12 cutover]
    F8[F8 caching] -.after or with.-> F12
    F9[F9 v2 RPCs] -.independent.-> F8
```

F8–F10 can land before or after the cutover. F1–F7 must land before it (F13 is done; F14 is a rule each page is checked against).

## Trade-offs

- **One register vs. per-page notes.** Per-page docs still record what *that* page dropped
  (they're the evidence), but the fix lives here once. A page doc that finds a new
  cross-page gap adds a row rather than fixing it locally.
- **F1 costs bot latency.** A bot waits for the slowest read; that is the price of in-order
  HTML and is fine for crawlers.

## Feedback & improvements

- The crawler finding overturned a playbook claim measured on Next 14. Re-measure platform
  behaviour after every major Next upgrade (performance playbook §8).
