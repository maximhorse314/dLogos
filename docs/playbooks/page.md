# Playbook: pages

How an App Router page is built and optimised. Read with the route's doc
(`docs/routes/<route>.md`) and, for data, [services.md](services.md); for caching tiers,
[caching.md](caching.md); for writes and swaps, [actions.md](actions.md). Rules here are
the mechanics behind CLAUDE.md §3 rules 1, 2, 5, 7, 9, 10, 11, 12, 16, 18. Bringing an existing
page up to the nomination page's standard: §19.

Status of the recipe: proven on the nomination page (PR 6): a static frame, one boundary per
region, a page model built from params and cached reads only, the gate in `generateMetadata`
with `notFound()`, one prerendered pair, no `instant = false`. The pilot first wrapped the
whole route body in one Suspense under a page skeleton; that put the skeleton, not the
content, in the saved page and hid every section's own skeleton (§14). A page that has not
been converted still follows the older gate-first shape; its route doc says which.

## 1. Files

```
app/(app)/<real path>/            # (standalone)/ for pages without the shell
  page.tsx            # renders the shell; nothing awaited above the first <Suspense>
  not-found.tsx       # only when the copy differs from PageNotFound
  _lib/
    loaders.ts        # cache()-wrapped reads over services, primitives-only args
    pageData.ts       # createPageData: every read, one place
    firstWave.ts      # startPageReads: the top's statement in wave 1 (startWave1), every other read keyed by the route's slugs
    pageModel.ts      # the decisions the entity read answers, built synchronously from it (§2)
    sectionRegistry.tsx  # section id → component, skeleton, title (typed against the registry)
    sectionActions.tsx   # "use server": one action per swappable section body
    requestModel.ts   # rebuild the model inside a Server Action from the bound subject
    actions.ts        # "use server": the page's writes
    viewerHoles.tsx   # viewer slot kind → what its server hole renders for a signed-in viewer (§6a)
    metadata.ts       # generateMetadata helpers
  _components/        # sections/, rail/, islands/, primitives/
app/_shared/          # used by 2+ pages: sections/, islands/, primitives/, boundaries/, lib/
```

No `loading.tsx`. The page's own shell is its loading state (§5). `error.tsx` lives once per
route group; a route adds its own only to override the copy (§12).

**Every page is an App Router page; there is no Pages Router** (no `pages/` folder since
2026-10-13). A prototype goes in `app/(app)/prototypes/`. Promoting one to a real page means copying its design and components into the route's files and rewriting them to these playbooks as if from scratch (never importing from `prototypes/**`); after that, production changes are not mirrored back into the prototype. `/admin` and the old Pages prototypes
are offline until they are ported: they wait, unbuilt, in `legacy/to-port/` with the API routes
they call (its README lists every one). The retired pages are kept, unbuilt, in
`legacy/pages-router/` (§17). No backwards-compat work for Pages routes.

## 2. The page shape

```tsx
export default function Page({ params, searchParams }: RouteProps) {
  return (
    <PageFrame>                                   {/* static: frame, nav slots, section boxes */}
      <Suspense fallback={<HeroSkeleton />}>
        <Hero params={params} />                  {/* awaits params, then only its own read, INSIDE the boundary */}
      </Suspense>
      <Suspense fallback={<RailSkeleton />}>
        <Rail params={params} />
      </Suspense>
      <SectionList params={params} searchParams={searchParams} />  {/* registry: one boundary per section */}
    </PageFrame>
  );
}
```

- **Nothing is awaited above the first `<Suspense>`.** `params` and `searchParams` are read
  inside a boundary. One top-level await makes the whole route dynamic and delays the shell for
  everyone. **Only viewer holes read the session** (`ViewerSlot`, §6a); nothing else in a render
  reads cookies, headers or the identity (`noServerSession.test.ts`).
- **No page-wide fallback.** The frame (back link, section nav, grid, section frames and
  titles) is plain JSX outside every boundary. Each region (hero, banner, rail card, each
  section) awaits `params` inside its own boundary with its own skeleton. A boundary around
  the whole body is banned: its fallback becomes the saved page for bots and JavaScript-off
  readers, and no section ever shows its own skeleton.
- **The page model is request-free.** It is built from `params` and cached reads only.
  Identity, device, host and `searchParams` never enter it: the viewer comes from the page's
  viewer holes (§6a), the host from `DEPLOYMENT_HOSTNAME`, the device from CSS
  breakpoints, the query string from the holes that read it.
- **The hero reads only params and its own cached read.** A boundary whose component awaits
  `searchParams` or a live read saves only its skeleton, so a route body that starts with them
  puts nothing but the page skeleton in the saved HTML. Render the gate, head and hero from
  `params` plus cached reads; give every live read (counts) its own hole with a skeleton and
  every viewer-dependent spot a `ViewerSlot` (§6a). The hero paints from the smallest read that
  answers it (the entity row); a part of it that needs another read (the nomination's "to
  discuss" chip and "Championed by" row, the carousel's `?ref=`) is a nested boundary inside the
  hero, so the hero never waits for it. Check: the saved page's HTML for a plain browser request
  contains the hero's name.
- **The waves start once.** `generateMetadata` and the first component inside a boundary call
  `startPageReads(<the route's slugs>)` (`cache()`d, so it runs once per request): it starts the top's
  statement as wave 1 (`startWave1`) and every other read, each of which starts once wave 1 has
  settled (`inWave2` in its loader; [services.md](services.md) §4, "Two waves"). Loaders are
  `cache()`-wrapped so every section awaits the same promise. Never pass a promise as a prop; sections
  call `model.data.<x>()`.
- **Each boundary awaits only what it renders.** A region awaits `params`, then, in one
  `Promise.all`, the reads its own markup shows: never a page-wide model, another region's read
  or a decision it does not render. Starting every read up front is half the rule: one await
  shared at the top of every region serializes them again, and every region reveals at once,
  after the slowest read behind that await (check: §13, "Reveal order").
- **Every page-level decision is computed once, from the read that answers it.** `pageModel.ts`
  holds what the entity read answers (names, layout, visibility, links) and is built
  synchronously from it. A decision that needs a further read (the nomination's `pledgeReady`:
  the cause and the saving switch) is its own `cache()`d helper, awaited only by the regions that
  show it. Sections receive answers, not inputs.
- **A hole awaits only its own tier.** A live hole awaits its live read, never the viewer's; a
  viewer hole awaits the session and the viewer read, never the live counts (a count beside it is
  the live hole's); a cached region awaits neither. One live or viewer model awaited by every hole
  makes the holes reveal as one burst after its slowest read.
- **A list region renders its sections without awaiting them.** It maps the layout (order,
  visibility) to section boundaries at once; each section awaits its own read inside its boundary
  and renders its designed empty state, or nothing where the layout drops an empty section, and
  the skeleton fit (§5) sizes the empty ones. A list that awaits every section's content check
  first holds every section for the slowest.
- **The gate** (does this entity exist, what is its title and image) is the smallest indexed
  read, run from `generateMetadata` and the hero. A missing entity calls `notFound()`
  there: HTML-limited bots get a real 404, browsers 200 + `noindex` (§10). A failed read is
  never a 404 and never an error page: it logs, `generateMetadata` returns the head the URL alone
  gives (a title from the slug, the canonical path; never `noindex`, which can drop the page from the
  index, and never a throw, which ends in `error.tsx` for browsers too), the hero shows its failed
  state (`SectionFailed`) in its own box, and a runtime save still fails (caching.md §1). Reference:
  the blog post (`app/(app)/blog/[slug]`); the nomination page still throws (tech debt).
- **No read is fatal.** Every other loader degrades to its empty shape and logs. One failing
  section renders empty, never a 500.

## 3. The section registry

One registry per page type in `lib/<page>/sections.ts` (nomination, podcast, profile,
episodes). It is the only place a section's identity lives:

| Field | Drives |
|---|---|
| `id` | DOM `id`, `#anchor`, `data-section-ref-key`, analytics `surface`, URL param prefix (`?<id>_tab=`) |
| `configKey` | the key stored in `page_config.sections`; maps to `id` |
| `seedKeys` | the seeding sections that fill it |
| `defaultVisible`, `order`, `pinned` | layout defaults |
| `nav` | nav-pill label, or absent |
| `params` | the URL state it owns (`tab`, `sort`, `page`) with defaults and allowed values |
| `aliases` | legacy hashes and params that must still land here |
| `scroll` | scroll margin for scroll-to and scroll-from-URL |
| `shared` | the `app/_shared/sections/*` implementation, if any |

The page's `sectionRegistry.tsx` maps `id → { Component, skeleton, title }` and is typed
`Record<SectionId, Entry>`, so a missing component is a type error. Layout resolution dedupes
ids first-wins (stored configs can hold an id twice). A section shared across pages uses the
same `id` on every page.

## 4. Data

- **Two waves per request.** Wave 1 is the top of the page (the gate / entity statement; a viewer
  statement only where it paints above the fold); wave 2 is every other read, started once wave 1 has
  settled. No read waits on another's answer for its keys: each bundle takes the route's slugs (a
  viewer bundle also the verified viewer) and resolves the ids inside its own statement (`IdRef`). A
  third wave only as an exception recorded in the route doc. The data-path rules and their reasons:
  [services.md](services.md) §4, "The data path".
- **Loaders call services** ([services.md](services.md)), never a table or RPC directly.
  Arguments are primitives (`cache()` keys on identity; an object literal misses).
- **Bundle by region and tier** ([services.md](services.md) §4). Nothing above the fold waits on a
  read that also carries below-the-fold data. A slow slice becomes its own service call, started
  in wave 2, awaited by its own section.
- **First page only.** Every list reads its first page from one limits registry per page
  (`lib/<page>/pageLimits.ts`), device-aware where the saving is real. Totals: page first, count
  separately ([services.md](services.md) §4, rule 5). Hidden sections are not rendered, so not read.
- **Viewer data is its own read**, never mixed with shared data (§6a).
- **`Promise.all` inside a section**, never stacked awaits.
- **Log bytes next to milliseconds** (`[<page>:q] {label, ms, bytes}`, `app/_shared/lib/timing.ts`).
  These pages are payload- and latency-bound, not query-bound.

## 5. Suspense and skeletons

- **One boundary per section**, applied by the registry: `<section>` → `SectionErrorBoundary`
  → `<Suspense>` → component. Error isolation is the client class component
  `SectionErrorBoundary`, not `error.tsx`, which replaces the whole segment. Use it per card
  where one bad row can throw.
- **Every `<Suspense>` has its own skeleton fallback, the size and shape of what replaces it.**
  Loading UI is the shell plus each Suspense component's own skeleton, streaming in
  independently. Nothing else: no `loading.tsx`, no page-wide fallback, no spinners or
  loading messages. The only boundaries without a fallback hold things that take no space
  (JSON-LD, side effects, the click host, a first-visit modal, an admin- or owner-only island,
  a view swap over cached content already on screen, such as a `?v=` view); each says so
  in a one-line comment on the boundary and has an entry (file, first child, reason) in
  `app/_shared/__tests__/noSpaceBoundaries.ts`. `suspenseFallbacks.test.ts` scans `app/**/*.tsx`
  and fails on any other boundary with no `fallback`, `fallback={null}` or
  `fallback={undefined}`. A line that renders nothing on most pages is not an exception: give
  it a skeleton, or render it outside Suspense from cached data. shadcn `Skeleton`
  via `SectionSkeleton` (`app/_shared/primitives/`), the component's size and shape, enough
  detail to read as that component and no more, never nested inside another skeleton. The
  skeleton reserves the final height: CLS 0 signed out and signed in.
- **Anything asynchronous loads inside Suspense, on the server and in the browser.** A section
  whose data arrives later (a server component awaiting a read, or a client component waiting on
  a Server Action) renders in a `<Suspense>` with its own skeleton; no `isLoading` / `pending`
  state branches and no spinners. In the browser: start the action once, keyed by its inputs,
  in a small cache outside render (React discards state of a tree that suspends before its first
  commit, so a promise made in render or `useState` is made again on retry), and read it with
  `use(promise)` in a child of the boundary. The viewer's state-based swaps (`ViewerSwap`,
  `ViewerView`) are owed a conversion (tech debt) and are still the mechanism for viewer regions
  (§6a); no other island adds an `isLoading` branch.
- **Cached components inside a boundary still land in place.** Once a URL is saved, the
  boundary never shows its fallback for a cached component. The boundary matters only on
  the very first visit and for live holes.
- **Cached content is in the saved HTML, revealed by React.** React sends a finished
  section as a hidden block plus a reveal script (§14), so a reader without JavaScript sees
  the frame and the skeletons. Decided 2026-10-09: keep it; never patch `node_modules` to change it. SEO-critical content stays inside
  its section's Suspense; nothing moves outside Suspense to be inline, and there is no outer
  skeleton. Google renders JavaScript; the instant shell and per-section streaming win. Check:
  the saved page's HTML contains each entity and content section's text.
- **A list region's fallback comes from the section registry** and includes every section a
  rich page renders (the reference page in the route doc), in the default order, each as its own
  section skeleton, including sections that render only when they have data. A sparser page
  collapses below the fold when the list streams in; that beats a page that grows under the
  reader. A hand-kept list of skeleton sections drifts; generate it.
- **A page whose sections vary per entity (order, hidden sections, variable heights) keeps static
  Suspense skeletons and fits them per entity with a sub-500 B style hole
  (`app/_shared/lib/skeletonFit.ts`), cached at the entity tier; never a skeleton list rendered
  inside a boundary (React sends it hidden, §14).** Approved 2026-10-14. Each page pins its busiest
  fit under the limit in a test. A height that follows text counts its lines with `textFit` at the box's
  real width (never characters per line: a guess passes the pairs it was tuned on and misses the next),
  and the fit is checked on every reference entity the route doc names, not only the ones it was built on. Reference: the podcast page (`docs/routes/podcast.md`, "Skeleton fit").
  **Per viewer** (a page whose shape is the viewer's own data: `/pledges` and its per-pledge
  screens, `/notifications`), the fit is the page's one viewer hole, `fit` (a `ViewerSlot` in the page's
  `ViewerHoles`; a page without URL params is listed in `VIEWER_FIT_ROUTES`, one with params has its
  `SAVED_PAGES` sample), uncached and in the same response. It writes layout
  numbers only, never the data, and arrives after the static shell, so signed in the fitted part is
  not shown (`display` or `visibility` from a variable every answer of the hole sets) until it
  lands, inside a frame at least a screen tall: nothing painted is resized. Reference:
  `docs/routes/account-pages.md`, "Skeleton fit".
- **A fit rule applies only once its `<style>` is in place, because a streamed `<style>` takes effect
  before its reveal.** On a first visit with no saved page, the fit streams in React's hidden block
  (`<div hidden id="S:…">`) and React reveals it in a batch with the regions it sizes (`$RC` waits a frame, or
  up to 300 ms). A `<style>` applies as soon as it is parsed, so a rule on the root alone resized skeletons on
  screen just before the content replaced them (the blog post: CLS 0.05 locally, 0.28 on a preview). So
  `SkeletonFitStyle` takes an `id` per hole and writes its rule on `html:not(:has([hidden] #<id>)) <root>`:
  the root once this fit's own `<style>` has left the hidden block, wherever the hole sits (before the root,
  inside it, beside an ancestor). A saved page carries the `<style>` inline, so nothing changes there. Unlike
  `style~[data-…]`, it ignores other `<style>`s (another fit already in place, a page's own CSS). The
  `:has()` only switches away from the defaults (the trap below): a browser without `:has()` drops the rule
  and shows the default skeletons, the reference entity's shapes, never a broken layout. Each page's fit test
  pins it (the rule doesn't match while the `<style>` waits in the hidden block). Consequence: `check:skeletons`,
  which holds every reveal, would report the defaults on an unsaved URL, so it first visits each URL once
  (a warm GET that saves the page) and measures the saved page; `--first-visit` skips that. Exception:
  `/home`, whose fit streams inside the region it sizes (docs/routes/home.md, "Skeleton fit").
- **A page read per visit (no saved page, no entity-tier read: `/c/[identifier]`) cannot fit per entity**: its
  first read is the hero's own. Size the hero's skeleton to the common case, measured, and keep nothing below it
  in the shell (later regions nest inside it, sized from its read), so its arrival moves nothing: CLS 0 by
  construction. Reference: [catalyst-claim.md](../routes/catalyst-claim.md), "Skeleton fit".
- **A skeleton fills its box with bones, never blank space.** Its shapes (rows, cards, lines)
  are enough to reach the measured height at each breakpoint; a heading and five rows over
  1,200 px of empty page is a wrong skeleton even when its height is right.
- **Shell pieces reserve their height too.** A streamed piece of the shell (the footer's
  nominations strip) falls back to its own element and class at its final height.
- **A skeleton has its section's final size.** The same wrapper, padding and margins as the
  section at each breakpoint, measured, never a guessed `h-64`. Skeleton primitives carry
  `data-skeleton="<id>"` and sections `data-skeleton-target="<id>"`;
  `npm run check:skeletons -- <url>` fails when one differs by more than 4 px.
- **Each skeleton gives way when its own region's data lands, not with the page's** (§2). The same
  `data-skeleton` / `data-skeleton-target` ids name the regions for the reveal-order check (§13).
- **`loading.tsx` is not used.** It wraps every route below its folder and turns a `notFound()`
  into 200 + `noindex` for everyone. A build-time test
  (`app/_shared/__tests__/loadingBoundaryScope.test.ts`) fails if one covers a child page.
- **A default state never depends on `:has()`**; Chromium can leave it unapplied on streamed
  elements.

**Nothing moves after first paint: CLS 0 signed out and signed in.** The one statement of the
layout-shift rules; the skeleton rules above are its main mechanism.

- **Every boundary, hole, island and swap reserves its final size**: a `<Suspense>` skeleton
  (above), a `ViewerSlot` `pending` (the default `hidden` keeps the default's box), a `ViewerSwap`
  `pending`, a `ViewerView` `fallback`, `SwapRegion`'s height lock (§6), a `next/dynamic` skeleton
  shaped like what opens (§7), a shell island's same-size fallback (§7). Sizes that vary per entity
  come from the skeleton fit; per viewer, from the fit hole (above).
- **What differs signed in is picked before paint by CSS on the hint**: Tailwind
  `[html[data-auth=in]_&]:` (the nomination's section sizes in `_lib/sectionRegistry.tsx`,
  `IN_ONLY` / `OUT_ONLY` in `pledges/_components/PledgesSkeleton.tsx`, the shell's
  `SIGNED_IN_ONLY`). Never JavaScript reading the hint during render (a hydration mismatch, §6a).
- **Nothing appears or disappears after hydration outside a reserved box.** A value only the
  browser knows (storage, theme, a media query, the clock) is read after hydration
  (`useSyncExternalStore(noop, () => true, () => false)`, §14) into a box of the same size; what
  mounts later takes no space in the flow (a dialog, mounted on open) or fills a reserved one.
- **Nothing above a boundary updates synchronously during hydration.** A provider or other
  ancestor of a `<Suspense>` that changes right after hydration (a `useSyncExternalStore` whose
  browser value differs from the server's, a `setState` in a layout effect) does it in a
  `startTransition` from an effect (`useSignedOutLightTheme`, `app/providers.tsx`). A sync update
  reaches every boundary still hydrating, and React client-renders one whose code (a
  `next/dynamic` island) or data is not in yet: its skeleton replaces finished HTML (§14).
- **Media and type hold their box**: `next/image` with `width`/`height` or a sized box, fonts only
  through `lib/fonts` (§9); carousels render visible from the server's first paint
  ([design-system](../features/design-system/playbook.md#carousel)).
- **Check**: `npm run check:skeletons -- <url>` (`scripts/check-skeletons.mjs`: skeleton vs final
  geometry, and CLS under throttling) at its default 1440 and 390 px, signed out and signed in
  (`--cookie=` with the identity and hint cookies).

## 6. Tabs, sorts and paging

Every tabbed, sorted or paged list goes through `SwapRegion` (`app/_shared/islands/`). The
server renders the section's default state from cached reads (reading `searchParams` would
make it a live hole); a URL that names another state is applied by `SwapRegion` on hydration
through the section's action, with the height locked. The body renders only the active
state's first page; a control carries `data-swap="<state>"` and
the section's bound Server Action returns the new body ([actions.md](actions.md) §3).
Controls outside the region (a sticky toolbar) swap it over its `bus` (`emitSwap`) and follow
the state it commits (`swap:<bus>:state`); a page whose URL params carry no section prefix (the
`/blog`'s list) passes `urlState={{ section: null, keys }}`.
Shareable state (tab, sort, page, filter) lives in the URL (`paramPatch` → `replaceState`);
reload renders the same state. Plain `<Link scroll={false}>` paging is fine where a full
navigation is acceptable. Lock the height while loading and release it in the same commit as
the new body; `overflow-anchor: none`; reduced motion respected.

## 6a. The viewer: signed in and signed out

The one place for how a page or component shows who is looking (CLAUDE.md §3 rule 5). The shell's
mechanics: [caching.md](caching.md) §3; the cookies: [auth](../features/auth/playbook.md).

**Never:**

- **No render outside a viewer hole reads the request.** Layouts, the shell, static pages,
  `generateMetadata` and every `"use cache"` body read no `cookies()`, `headers()`, identity or
  session (`noServerSession.test.ts`, `staticPageRegistry.test.ts`; Next rejects request data in a
  cached function). The session is read only by `readSessionViewer`
  (`app/_shared/lib/viewer/session.ts`), from Server Actions and the viewer-hole module. It awaits
  `connection()` before it verifies the token, so no runtime prerender (the per-URL save) reads the
  clock ([caching.md](caching.md) §1); never read the cookie around it.
- **No viewer in shared data.** No viewer field in a page model, a cached read or a live read (a
  `has_voted` inside a list makes the list uncacheable); the viewer's state is its own uncached read.
- **No flash of the wrong state.** A signed-in visitor never sees a spot's signed-out version
  first. Before the viewer is known a spot shows its invisible default or its skeleton (table
  below), never a guess; in the browser a hint that says signed out shows the signed-out version at
  once, with no viewer call.
- **No sign-in branch in client render** from `useAuthState` (`hooks/useAuthState.ts`, it starts
  signed out), `localStorage` or `document.cookie`. `useAuthState` only hands a handler the stored
  user's details (a write's token, a prefill). Geometry that differs signed in (the signed-in shell
  narrows the column) is CSS on the hint, `[html[data-auth=in]_&]:` (§5).
- **The hint is layout, never security.** `dlogos_signed_in` (`utils/authHint.ts`) picks the frame
  and the pending state before paint; every action and hole authorizes on its own.

**The browser tier** is not a guess: the shell's chrome may draw the viewer's own last answer,
kept in their browser for their profile, before the call answers, while the hint says signed in
(its rules, keys, clearing and revalidation: [caching.md](caching.md) §11, "Browser tier"). It
picks no frame and branches no sign-in: the hint does both.

**Where the viewer is read** (the engineer, 2026-10-22):

- **Every page that belongs to one visitor reads the viewer in server holes**, like `/home`: a static shell
  plus `ViewerSlot` server holes, one per region, each with its region's skeleton as `pending`. `ViewerView`
  (the browser loads it after hydration) stays only where the identity cookie cannot authorize the page's
  read; each such page is named below with its reason.
- **Pages built at deploy (the landing, `/explore`, `/podcasts`, `/speakers`, `/nominations`, the blog, …)
  and the shell keep their small viewer spots after hydration** (`ViewerProvider` / `ViewerSwap`), so the
  page stays a CDN file.

| Page | Mechanism | Before the viewer is known |
|---|---|---|
| detail (a `SAVED_PAGES` route) | `ViewerSlot` server holes, in the page's own response | the slot's `pending`: the invisible default (default), nothing, the default, or a skeleton |
| static page and the shell | `ViewerProvider` → `loadViewerAction` after hydration, only when the hint says signed in; spots read `useViewer()` | skeleton or invisible default while the hint says signed in; the signed-out version at once when it says out |
| a static page's region whose signed-in version differs | `ViewerSwap load={action.bind(…)} pending={<RegionSkeleton />}` | the region's skeleton while the hint says signed in |
| a page that belongs to one visitor (`/home`, settings `/profiles/[slug]/edit`, an event's `/responses`), and `/c/[identifier]` (read per visit, never saved) | static shell + `ViewerSlot` server holes, one per region (`ViewerHoles`; a route outside `SAVED_PAGES` is listed in `VIEWER_FIT_ROUTES`), each with its region's skeleton as `pending`: the reads start on the server render, in the page's own response. A variable-size answer streams its fit beside it (§5); a signed-out answer is the slot's default | the region's skeleton (picked by the hint where the signed-out answer differs) |
| a page whose read the identity cookie cannot authorize, by name: `/notifications` (the inbox is proven by the fan's Supabase token, which only the browser holds: notifications are addressed to the Supabase user, and the cookie can be minted by the email-only sign-in), `/pledges` and its per-pledge screens (money ownership: the same token, CLAUDE.md §3 rule 4) | static shell + the browser load with the token (`ViewerView load fallback`, the dashboard's actions), plus one `fit` viewer hole of layout numbers (§5) | its skeleton, fitted |
| outside the shell, shows nothing of the viewer | `AuthHintCheck` | n/a |

**A component whose output depends on the viewer** (Vote, a follow or favourite star, a Voted
mark, a rating, an owner's control, a composer gated on sign-in):

1. **Split it.** The static part (label, layout, the live count) stays in its cached or live tier;
   the viewer part is the smallest spot that differs, never the whole section.
2. **The static part is the signed-out default**, in the saved HTML, in a box that fits either version.
3. **Detail page:** the viewer part is a server component the page's `HoleRenderers` call; an
   island inside it gets `isSignedIn` / `isOwner` / its state as props from the hole, never from
   `useViewer()`. **Static page:** a client spot reads `useViewer()` and follows the table.
4. **Counts are the same for everyone** (a live hole); the writer's own +1 is `useOptimistic`
   ([actions.md](actions.md) §4), never a viewer mixed into the count's read.
5. **Owner controls** are viewer slots. **Admin controls are never on the page:** the Admin Hub
   island only (rule 12, `adminOnlyInHub.test.ts`); the one other admin behaviour is a hidden
   page's preview (below).

**A detail page reads it on the server, in viewer holes.** Its cached HTML and live holes render
the signed-out version; each spot that differs for a signed-in viewer (voted, favourite and
saved stars, their rating, Ask and thread, owner-only controls, the click host, a welcome that
skips followers) is a hole that streams the visitor's version in the same response:

- **Mark the spot**: `<ViewerSlot id="<kind>[:<key>]" args={…} pending={…}>{signed-out
  default}</ViewerSlot>` (`app/_shared/lib/viewer/slots.tsx`, a server component). It renders a
  `<Suspense>` whose fallback is the same for every visitor, then the hole: it reads the session
  once per request (`readSessionViewer`) and renders the default signed out, or the page's
  renderer for that kind signed in. `pending` is the fallback: `hidden` (default: the default's
  box, invisible: a star, a Vote button, a thread), `none` (nothing: a first-visit modal, the
  click host, anything out of the flow), `default` (the default itself, only where the viewer's
  version looks the same: a share link's `?ref=`, the Ask form), or the region's skeleton. `id`
  is unique on the page (`vote:<id>:m` per row); `args` are the few scalars a row's markup needs.
- **Answer it**: the page wraps its frame in `<ViewerHoles render={xViewerHoles(route)}>`, and a
  section action that renders a body with slots wraps that body the same way
  ([actions.md](actions.md) §3). `xViewerHoles` (`_lib/viewerHoles.tsx`) resolves the subject
  from the route, re-decides every gate (a hidden nomination answers only an admin or the show's
  manager), builds one viewer model per request (`cache()`: the session and the viewer read, never
  the live counts, §2), and renders each kind from the
  page's `HoleRenderers` (`renderHole`): the same server components the page uses, given the
  viewer (`model.viewer`, or `live.viewer` on the nomination page). A renderer **calls** its
  server component (`ViewerStar({ model })`) and returns `null` to keep the default.
- **Sign-in state** for an island (a click host gating a dialog, Ask, the rating form, the
  composer) is step 3 above: the island is the slot's content, its props come from the hole.
- After a write, `refreshPage(router)` re-renders the page's holes with it.

**A static page and the shell load it in the browser**, by the table above (caching.md §3).
References: the shell's slots (`viewerSlots.tsx`), `/polls`' "your vote" (`PollViewerVotes`), the
nominate step's comment box, Rally and the Favorites tab (`ViewerSwap`). A `ViewerView` or
`ViewerSwap` action authorizes and returns server-rendered UI (or redirects). Both swap on state,
not Suspense (owed a conversion, §5); new browser-loaded viewer regions still use them, so the
conversion lands in one place.

**A control shown by role is a server gate** (CLAUDE.md §3 rule 19): a small server component,
rendered where the viewer is already known (a viewer hole, a `ViewerSwap` part), asks `podcastRole`
for the viewer and returns the client control or nothing, inside `<Suspense fallback={null}>`. It
streams in with the rest of the render or never appears: no client role check, no hook, no skeleton
(it sits beside existing content, so it moves nothing). The client control is passed down as a slot
and split into its own chunk (`dynamic`, from a client module); what it does comes from a context the
island provides, since a server slot carries no callbacks. The control's action re-checks with the
same allow list in its `guard`. Reference: `app/_shared/share/AddCatalystGate.tsx` (Rally's +, 2026-10-21).

**Security**: actions and holes authorize on their own; what the browser holds only changes what
is shown. A hidden page is a 404 in every render; an authorized viewer gets it from a preview
action (`not-found.tsx` on the nomination route).

**A page-level variant is a hole that swaps, not a branch in the model** (the profile's `?v=`
view). The cached regions render the default from the request-free model and mark their output
(`data-profile-view`); a hole renders the variant only when the request asks for it and hides the
default with a `<style>`. Nobody else pays for it. A variant that depends on the viewer (the
owner's own page) is a viewer slot around the default instead, so the owner never sees the
visitor's version first.

## 7. The interactivity budget

Target: **three eager client leaves plus one delegated click listener.**

1. Controlled form inputs (sign form, search).
2. `PageEffects` (nav highlight, sticky headers, deep links from the registry's `aliases` and
   `scroll`). Renders `null`.
3. `ActionHost`: one document-level listener (`useDelegatedClicks`), bound to the page's
   actions and dialogs. Everything else is server markup with a `data-*` attribute from
   `primitives/delegated.ts`.

- **In an interactive section only the main CTA or action buttons load with the page.** Every
  other control (secondary buttons, menus, dialogs, recorders, uploads, the Admin Hub) loads
  with `next/dynamic` inside a `"use client"` module (calling it from a Server Component does
  not split), on intent or after idle, behind a skeleton shaped like what opens.
- **CSS-first for pure UI behaviour** (checkbox reveals, scroll-snap, CSS tooltips). Accept the
  limits or make it an island; never half-hydrate.
- **A `data-action` control inside a `<Link>` follows the link**; put it beside the link
  (`[data-row]` + `a[data-row-link]`).
- Mount dialogs on open, not hidden while closed. One `LazyToaster`.
- **A client island in the app shell that reads the URL (`usePathname`, `useSearchParams`) sits
  behind `<Suspense>` with a same-size fallback** (`null` for an effect, the inactive state for
  a nav), so a page whose param was not built at deploy still prerenders its shell (approved
  2026-10-15; e.g. `NavDepthTracker`, `ReturnScroll`, `SidebarNav`, `NavPlacement`). Any page
  can show the fallback first, built ones too (`/` does), so geometry the fallback can't know
  comes from the page's own markup, not the path (the landing's `data-nav-overlay`).

## 8. Shared sections

A section on two pages is one implementation in `app/_shared/sections/<section>/`
(`Body.tsx` renders one state; `load.ts` keyed by **subject**; `index.ts`). The page passes a
small serializable subject (`{ podcastId, nomineeProfileId | null }`), its section `id`,
titles and a bound swap action. The section never branches on page type. Extract on second
use: move the first App Router implementation to `_shared`, point both pages at it. Existing:
`voices`, `shape`, `activity`, `sectionNav`, `share`, `saylor`, `siteFooter`, `browse`,
`nominationCard`, `episode`, `play`, `polls`, `faq`; primitives `pillTabs`, `ShowMoreLess`, `FanStack`,
`SearchFilter`, `OverflowProbe`.

## 9. Payload, images, CSS, fonts

Server markup is paid twice (HTML + RSC payload). Rules that held under measurement:

- **Images are `next/image`**, always. External hosts are allowed by `remotePatterns`; a stored
  URL goes in through `imageUrlOr` / `renderableImage` (`lib/images/renderable.ts`), which also
  unwrap an old stored `…/image-proxy?url=` value (`unwrapProxiedImage`, the only reader of it;
  the proxy is retired and `noImageProxy.test.ts` fails on any live file naming its route). Any
  other read of a stored image URL (metadata, JSON-LD, canvas, the server draw) unwraps through
  `unwrapProxiedImage` too. A fixed-size image gets
  `width`/`height` and no `sizes` (a `sizes` on a fixed box emits a 17-URL srcset). `sizes`
  must be the real rendered box. The LCP image is `fetchPriority="high" loading="eager"` and
  preloaded from the shell with `ReactDOM.preload` + `getImageProps()`. `display: none` does
  not cancel a request. Modal images count on a first visit. Mind the `/_next/image`
  per-visitor rate limit on avatar-heavy pages. No `unoptimized` on an external image: it loads
  raw from the host.
- **A picture that fails falls back, through one path.** `ImageFallbacks` (mounted once in
  `RootDocument`) hides any failed `<img>` with a `<style>` keyed by its `src` (it never touches
  the markup, so no hydration mismatch). So every person or show mark draws its designed fallback
  UNDER the picture, in the same box: `GoldRingAvatar`, `NomineeAvatar`, `HexagonVoterAvatar`,
  `ShowArtwork` (`primitives/avatars.tsx`), the browse marks. No per-image `onError` state and no
  fallback file path (a missing picture is `null`, which draws the placeholder).
- **Warm pictures only through `app/_shared/islands/warmImages.ts`** (approved 2026-10-15): near the
  viewport, when idle, at most 4 in flight, no retry; warm only what the first move needs.
- **A plain `<img>` only where `next/image` cannot work**, and the disable comment says why:
  `// eslint-disable-next-line @next/next/no-img-element -- <reason>`. `no-img-element` and
  `dlogos/img-reason` (`eslint.config.mjs`) are errors in `app/**`, so an `<img>` without a reason
  fails lint. Reasons that hold: a canvas-drawn `data:`/`blob:` URL; an element captured to a canvas
  (`crossOrigin`, a fixed box); a src that is already an optimizer URL (`getImageProps`,
  `optimizedImageSrc`); the exact URL an animation preloaded (spin reels, the swipe deck); a
  committed static file served as is to stay under the `/_next/image` rate limit; markup a library
  owns (react-tweet); a `<noscript>` pixel. "The old page used `<img>`" is not a reason.
- **Fonts** only through `lib/fonts/` (`display: "swap"`, `adjustFontFallback`); at most two
  preloads; no Google Fonts `<link>`. Author's fallback is the generated
  `lib/fonts/author-fallback.css` instead (its variable default is Bold, which skews
  `adjustFontFallback`); re-run `scripts/author-fallback.mjs` when the font or its weights change.
- **CSS**: the app tree has its own Tailwind content set (`styles/app.css`); `prebuild` fails if
  a class lost its rule; runtime-assembled classes go in `SAFELIST`. A `_shared` module never
  imports a page's stylesheet. Never `@apply dark:` or `@apply group-…:` in a CSS module (write
  `:global(.dark) .x`). Grep the built CSS on a clean build (`rm -rf .next`).
- **Repeated long class strings** (over ~100 chars, 3+ uses) become CSS-module classes; it
  helps parse and payload, less so gzip. `<symbol>`/`<use>` for repeated SVG.
- **Render only the state being viewed.** Other tabs and pages come through swaps.
- **Send a repeated thing as one object.** React's RSC encoder sends an element or object it has
  already sent as a reference, but only the same object, and only where it meets it as a prop or
  child (a server component's own return value is always sent again). So: a skeleton that is both
  a list's fallback and a section's fallback is one element (`sectionRegistry.tsx` `SKELETONS`);
  two islands that show the same data get it from one `cache()`d read per request (the banner and
  the welcome); a repeated card part or a marquee's copies render one element (array) again
  (`ActivityFeed`, the cards' arrow); a viewer hole hands its signed-out default back through the
  `SignedOutDefault` client passthrough, so the default in the slot's fallback is not sent twice.
  Check: count the duplicated subtrees in the inline flight (`docs/routes/nomination.md`, "Payload").
- **A region inside a `ViewerSlot` needs no `<Suspense>` of its own.** The slot's boundary covers
  the session read and the region; a second one with the same skeleton only sends the skeleton twice.
- **Boundary files stay light.** A `not-found.tsx` is serialized into the payload of every page
  below it (the root one into every page, and under Turbopack into the first-level route group's
  boundary too), so none that wraps pages mounts the shell (§12).
- **Third-party scripts wait for the visitor**: PostHog, analytics and share prewarm start
  after `load`, never on idle (not yet: the share prewarm in
  `app/_shared/islands/useDelegatedClicks.ts` waits only for idle; docs/tech-debt.md).

## 10. SEO, bots and 404s

- **Metadata** at parity for every entity page: title, description, `alternates.canonical` to
  the real path, og/twitter image (the server-drawn stored card), JSON-LD. HTML-limited bots get
  it blocking in `<head>`, browsers streamed.
- **`generateMetadata` awaits only what its fields use**: the gate (the 404) and the entity read
  (title, description, image), plus `searchParams` or the user agent only as a listed exception
  ([caching.md](caching.md) §3). Never the page model's further reads (a cause, a switch) or a
  section's read it does not print: its wait is an HTML-limited bot's first byte and every
  visitor's 404. A read it uses but can do without (the nomination's topics and supporter total,
  from the sections bundle) degrades to `null`, never failing the head.
- **Everything a crawler should read lives in a cached tier** (hero, description,
  leaderboards, voices). Once a URL is saved it is in the HTML for every visitor, inside
  React's hidden blocks (§5, §14). Only counts and the viewer's own state (§6a) are read per
  request. No user-agent branching in pages or the proxy; a detail page's `generateMetadata` may
  pick its share image from `searchParams` or the user agent, as a listed exception
  ([caching.md](caching.md) §3).
- **`htmlLimitedBots`** (`next.config.js`) is Next's default list plus every known AI crawler.
  They get the whole page rendered before the first byte (nothing streams), blocking
  metadata and real 404s. The body's sections still arrive as hidden blocks: measured on the
  PR 6 preview, GPTBot and Twitterbot get the title and `<head>` in place and the h1 and
  section text only inside hidden blocks.
  **Keep the list current:** any SEO, AEO or crawler work checks it against the crawlers in the
  Vercel logs and the vendors' published user agents, and adds what is missing in the same change.
- **A missing entity**: `notFound()` from `generateMetadata` is a real 404 for HTML-limited
  bots and 200 + `noindex` for everyone else, which is not indexed: the App Shell has already
  streamed (Next's docs: a streamed response starts with 200), so a real 404 for everyone needs the
  proxy. Only the username catch-all ([profile](../routes/profile.md)) and `/d/<alias>`
  ([flow pages](../routes/flow-pages.md)) get one; the proxy's jobs and its matcher:
  [auth playbook](../features/auth/playbook.md#the-proxy). Watch Search Console for soft 404s.
- **A browser may log React error #419 on such a 404 (harmless).** Measured 2026-10-15 (demo
  `next start`): the `notFound()` from `generateMetadata` rejects Next's metadata outlet
  (`<Suspense name="Next.MetadataOutlet">`, after the page body) once the shell has streamed, so
  Fizz marks that one boundary for client rendering (`$RX(…, "NEXT_HTTP_ERROR_FALLBACK;404")`).
  The client renders it, the 404 throws into the route's `not-found` boundary, and React reports
  "the server could not finish this Suspense boundary" (#419; a navigation's payload can add #441,
  the same rejection decoded). The end state is right: the 404 view, the 404 title, `noindex`.
  Whether it is reported depends on hydration timing (signed in about 1 load in 3 on a hidden
  nomination, signed out not seen in 20). Avoiding it means not throwing for browsers, which
  needs a user-agent read in every detail page's metadata ([tech-debt](../tech-debt.md)).
- Verified 2026-10-09 on Next 16.3.6 with Cache Components (PR 6 preview): browsers and
  Googlebot are streamed; HTML-limited bots wait for the whole render; every section of over
  500 bytes is a hidden block for all of them.

## 11. Links, prefetch, navigation

- **Links prefetch only pages built at deploy.** Internal links go through `SiteLink`
  (`app/_shared/primitives/SiteLink.tsx`), which prefetches (`auto`: the route's App Shell) a page
  `PAGE_CLASSES` (`app/_shared/lib/routes.ts`) marks `static`, and nothing else; once per route,
  not per link (numbers: [caching.md](caching.md) §7). A tap to a prefetched page commits in about
  100–250 ms with no bar. A detail or viewer page is not prefetched: a
  link prefetch of an unsaved URL starts a background server render per link. An explicit
  `prefetch={false}` wins; `prefetch={true}` (and a bare `prefetch`) is banned; the ESLint guard
  flags it in `app/**`.
- **One exception: a flow step prefetches the page the fan goes to next** (the engineer's decision,
  2026-10-22). Without it a tap inside the flow asked the server for the step and waited under the
  bar. Two layers: the root layout prefetches the bare shells of the steps a fan enters by
  (`ROOT_SHELL_PREFETCH`: `/nominate`, `/comment`, `/pledge`, `/rally`; CDN hits, reused by every
  `?…` link), and a step, once it knows the exact URL its next control goes to (its data
  published; a vote's id, a confirmed payment's id), prefetches that page whole: `useNextStepPrefetch(href)`
  (`app/_shared/primitives/nextStepPrefetch.ts`, `router.prefetch(href, { kind: FULL })`, on
  idle, once per href), so the step's holes are rendered with their data and the tap commits from
  the router's cache. The target must be a route classified `prefetch: "next-step"` in
  `PAGE_CLASSES` (`nextStepPrefetchable`), so an exit out of the flow (`back=`) stays off; links to
  a step never prefetch. Only navigations: never a Server Action, never a money call. The cost is
  one server render of the next page per step visit, the one the tap would have made, wasted when
  the fan leaves instead ([nominate](../routes/nominate.md), pillar 8). `staticPageRegistry.test.ts`
  lists the steps allowed to call it (`NEXT_STEP_CONTROLS`) and the root's flow entries
  (`ROOT_FLOW_ENTRIES`), and fails on any other, and on any `router.prefetch` outside these two.
- **A link to the site's home (`/`) follows the signed-in hint.** `SiteLink` renders it as
  `HomeLink` (`app/_shared/primitives/HomeLink.tsx`): `/` without a prefetch in the static HTML,
  then, after hydration, `/` prefetched signed out and `/home` (not prefetched) signed in, flipped
  again on a sign-in, a sign-out or a corrected frame. A signed-in `/` goes to `/home` (then the
  proxy's 307, since 2026-10-21 the landing's head-of-page script), so a signed-in prefetch of `/`
  cost two redirects (the proxy's, which dropped `_rsc`, then Next's `_rsc` check), and right after a sign-in it asked `/home` for the landing's cached page segment
  (`/(app)/(home)/__PAGE__`): a 404 (found 2026-10-15). Never link the home with a raw `<Link>`.
- **A tap that waits shows the top progress bar.** Links to App Router pages go through
  `SiteLink`, which renders `LinkPendingReporter` (`useLinkStatus`, `app/_shared/primitives/linkPending.tsx`)
  inside its `<Link>`. `NavigationProgress` (mounted once in the root layout, so the standalone flows have it too) shows a thin bar when
  the tap is still pending after 400 ms (a cached shell's commit on a slow phone stays under it, so
  the bar never flashes) and completes it when the page commits. The current page
  stays visible and usable until then; nothing blanks it ([caching.md](caching.md) §7). The bar
  only moves forward (`NavigationProgressModel`). No inline per-link indicators. A raw `next/link` that must stay renders `<LinkPendingReporter />` as a child.
- **One saved page per detail route.** A detail page's `generateStaticParams` returns its
  `SAVED_PAGES` entry (`app/_shared/lib/savedPages.ts`); converting a detail page adds its entry
  in the same PR. The shell shows at once on a tap once the router has visited the route, or once
  it has prefetched the route's saved page: the root layout prefetches the routes listed in
  `ROOT_SHELL_PREFETCH` (`app/_shared/lib/rootShellPrefetch.ts`: four detail routes' saved pages
  and four nominate steps' bare shells; CDN hits, one at a time from hydration, once per visit; the
  only other hand-made prefetch besides a flow step's next page, above). The list holds at most 10 routes, each meeting the conditions in
  [caching.md](caching.md) §7 ("The root shell prefetch list"); past 10 an addition is measured and
  prioritized first, and nothing is added without the engineer's approval, so a new detail route
  is not added by default. Prefetching a left-out route's shell from its links is an idea, not
  adopted (same place). Otherwise the first tap to a route waits for the server under the progress
  bar ([caching.md](caching.md) §7).
- **A link to a person carries their slug** (`/profiles/<slug>`, `/podcasts/<show>/guests/<slug>`,
  `/c/<slug>`), never their X handle or `username`, and never `slug ?? handle`: every profile has a
  slug. React keys, map keys, storage keys and the arguments of a `"use cache"` function name a person
  by profile id (or slug), never by handle. The `[xHandle]` folder of the nomination route carries the
  slug (a legacy name). CLAUDE.md §3 rule 17, [people-identity](../features/people-identity/architecture.md).
- A plain `<a>` only for external, `target="_blank"`, download, `#hash` and `data-swap`
  links. An `<a>` between two App Router pages is a full reload.
- `returnTo` / `back=` carry the App Router path so flows return to the page.
- **A multi-step flow** gives each step its own route so each step has a static shell; the pair
  stays in the query string and streams in. What every step shares (the frame, the progress
  rail, close and reset) lives in the flow's `layout.tsx`, mounted once across steps and reading
  no request data on the server. The rail is a client component drawn from the URL
  (`usePathname` + `useSearchParams`) through the flow's pure state functions; what only the
  server knows (the nominate flow's resolved entry) the step publishes to the layout through one
  small context, and the rail waits for it inside `<Suspense>` with its skeleton, a boundary per
  key so a new pair shows the skeleton and a next step reuses the rail at once (`FlowRail`,
  [nominate](../routes/nominate.md)). Every step publishes, a redirecting one too: the rail
  waits on it on the server.

## 12. Errors and 404 UI

One presentational `StatusMessage` (title, body, action) in `app/_shared/primitives/`.
`RouteError` (client: logs, `retry` button) wraps it for `error.tsx`, mounted once per route
group. `PageNotFound` (server: link back) wraps it for `not-found.tsx`. A route adds its own
file only to override copy. `global-error.tsx` covers the root layout. The 404s:

- **An unmatched URL** renders `app/global-not-found.tsx` (`experimental.globalNotFound`): the
  document (`RootDocument`, shared with the root layout) and `ShellNotFound` (the shell around
  `PageNotFound`), a route of its own, so its shell is in no other page's payload. It is also the
  top-level 404 an HTML-limited bot gets from a gate's `notFound()` (§10).
- **`notFound()` in a page** renders the closest `not-found.tsx`: `app/(app)/not-found.tsx` (the
  body; the `(app)` shell is already around it) or a route's own. The root `not-found.tsx` is the
  body only. A standalone segment whose 404 must wear the shell mounts `ShellNotFound` in its own
  `not-found.tsx`, only where no page below carries it (`/d`, `/swipe`).
- **Every `not-found.tsx` exports `metadata = NOT_FOUND_METADATA`** (`app/_shared/lib/metadata.ts`:
  "Page not found | dLogos", `noindex`). Next takes a 404's head from the deepest `not-found`
  module, so one without it blanks the title and drops `noindex` (a browser's `notFound()` is a
  200: the tag is all that keeps it out of the index). `notFoundShell.test.ts` checks every file.
- None reads request data. Nothing reports errors yet (Sentry removed); keep
`console.error` in `RouteError` so a reporter wires into one place.

## 13. Measure, then merge

Instruments: a clean headless Lighthouse (median of 5, never a local Chrome profile, never
during a build); the document split (gzip of markup vs flight; count `className`); `ANALYZE=1`
build for chunks; `[<page>:q]` logs for server time and bytes; curl with bot UAs; a
`layout-shift` observer at 412 and 1280 px. Time **uncached first visits** (a cold and a warm
instance: a detail URL's first visit, a live or viewer hole), not only cached pages, and count
waves and statements per hole ([services.md](services.md) §4). The `page-audit.mjs` /
`lighthouse.mjs` scripts exist on the closed PR #2361 branch; porting them to `develop` and CI is open debt.

**Reveal order, per region.** On an uncached first visit (cold and warm), record when each
boundary completes next to the read it awaits: a timestamped read of the stream (when each
region's `$RC` / `S:` chunk arrives: `npm run check:reveal -- <url>`, regions named by
`data-skeleton` / `data-skeleton-target` and a hidden viewer slot by `data-viewer-hole`;
`--sitemap=<origin>/sitemap-guests.xml --pick=N` for fresh pairs; it flags bursts of regions from
different reads in one flush) or a `[<page>:region] {label, ms}` line at the region's return; the
page's render test with each tier's round trip set apart pins it (`nominationReveal.pglite.ts`). The hero completes when its own read lands, on wave 1 alone; every wave-2 read starts as wave 1
settles; regions with different reads complete at different times unless their reads land together;
viewer holes do not wait for the live counts. Two waves and a good total can still hide every region
revealing in one burst after the slowest read.

**First visits, against production.** A page is as fast as production on a first visit (a URL never
served on that deployment, on a cold and on a warm instance), not only on its cached pages. Measure with
`scripts/first-visit.mjs` (on the scoreboard branch, merging) against main's code on the same staging
infra (a probe deployment of `origin/main`) and against production: fresh URLs, cold and warm, repeats
with a gap. Whether a detail route keeps the saved-page path (fallback shell → resume → saved page,
[caching.md](caching.md) §4) or renders per request is decided from its first-visit vs repeat-visit
numbers: the shell → resume step costs about 0.2–0.66 s on Vercel before Next runs, and the saved page
wins every repeat visit. Today every such route keeps it (caching.md §4); moving one off needs those
numbers and the engineer's approval.

**Measure the cold module boot**, not only waves. On a fresh deployment, put a mark before each
top-level import of the page, its layouts and its loaders, and read the gaps (Vercel takes roughly 4×
local); an import costing more than 20 ms on Vercel is a finding (the fix: [services.md](services.md)
§0, "Heavy SDKs load on use"). The rest of the nomination page's cold first request is the render
itself (about 0.5–0.7 s), GC (0.2 s) and module instantiation (0.25 s).

**Trust a Preview run only after checking its server** for `EMAXCONN` and missing sections: every
Preview shares the staging pooler, and every probe deployment of keep-open code holds pooler slots
until Vercel discards its instances ([services.md](services.md) §3).

Before a page PR merges:

- [ ] Shell arrives before any read; `</head>` in the first flush; `next build` marks the route
      `◐` (or `○`), not `ƒ`. Only viewer holes read the session (`noServerSession.test.ts`); a
      signed-in visitor never sees a spot's signed-out version first (§6a), CLS 0 signed in.
- [ ] Every `<Suspense>` has its own skeleton (`suspenseFallbacks.test.ts`; no-space boundaries
      only in `noSpaceBoundaries.ts`); the list fallback covers every section a rich page
      renders; no skeleton has blank space; `npm run check:skeletons` passes at 390 and 1440 px
      on the route's rich reference page; CLS 0 signed out and signed in.
- [ ] The saved page's HTML contains every entity and content section's text.
- [ ] Every list limited from the limits registry; totals by `countOf`, never a window.
- [ ] Two waves per request (a third only as a recorded exception): wave 1 the top's statements,
      wave 2 the rest, no read waiting on another's answer for its keys; uncached first visits timed
      on a cold and a warm instance against production (above; waves: services.md §4); reveal order
      recorded per region (above).
- [ ] Zero raw external `<img>`; `sizes` matches the rendered box; LCP image preloaded.
- [ ] No new client dependency; lazy modules grepped for a static import.
- [ ] Googlebot and GPTBot curl: metadata at parity; hero and content sections in the HTML.
- [ ] Every user action returns a message and is captured (analytics playbook).
- [ ] `npx tsc --noEmit`, lint (no new warnings), `npm test` coverage gate, `npm run build`.
- [ ] Numbers before and after in the route doc; anything measurement overturned recorded.
- [ ] The viewer, streaming and layout-shift checklist (§18) is in the PR body, every item ticked.

## 14. Traps

- A `loading.tsx` in a parent folder is every child page's loading state and a soft 404.
- React outlines a completed boundary over 500 B once the HTML already sent passes 12.8 KB
  (`progressiveChunkSize`): it goes out as `<div hidden id="S:…">` + an inline `$RC`, even in a
  saved page and for HTML-limited bots. Next exposes no setting for it. With our ~75 KB shell
  every region is outlined, so JavaScript-off readers see skeletons; accepted (§5). A per-entity
  skeleton list inside a boundary is outlined too, so the reader sees the boundary's fallback, never
  the list: fit static skeletons with a sub-500 B `<style>` instead (`app/_shared/lib/skeletonFit.ts`, §5).
- `Date.now()` / `new Date()` in a cached region fails the prerender ("unstable value"):
  compute relative times inside the `"use cache"` read, or on the client. Shared server
  components do it too (`LiveBand` dates its chips): such a section is a hole (`connection()`).
- Measuring skeletons: block the app's `.js` (hydration reveals boundaries too) and force
  `content-visibility: visible` (sections below the fold report a placeholder size). Wait for
  `domcontentloaded` plus a settle period, not `load`: an image request that never settles (a
  slow artwork host) keeps `load` from firing.
- A boundary below an awaited bundle never shows its fallback: the body waits on the bundle
  and the sections resolve in the same flush. One Suspense around the whole body is the same
  mistake one level up, and a model awaited at the top of every region is the same mistake spread
  out. Render the frame without data; give each region its own read (§2).
- `next/dynamic` from a Server Component does not split code.
- A compiled `"use cache"` function is not hoisted: a module-level call that takes it as a value
  (`cachedRead(..., fooCached)`) gets `undefined`. Pass a lambda that calls it.
- A cached read cannot call our own API over HTTP (`callOwnApi` reads the request's headers):
  make the route's read inside the cache and call the route per request only for its side effects.
- `<style jsx>` with an interpolated value hangs `next build`.
- A Suspense fallback that is the whole component costs twice and re-creates the LCP image.
- `requestIdleCallback` fires inside the load on slow connections; wait for `load`.
- `sizes` on a fixed-width `next/image` multiplies the srcset.
- A region that a reveal animation translates measures off by the translation: put
  `data-skeleton-target` on an untransformed wrapper. A text line's skeleton is `TextBone` in
  the line's own element (a `div` bone inside a `<p>` is a hydration error).
- A CSS module rejects bare element selectors; hang them off a local class.
- Lone UTF-16 surrogates cause hydration mismatches (initials via a well-formed helper).
- `next-themes`' `resolvedTheme` is undefined on the server but read from `localStorage.theme` on
  the browser's first render, so markup that branches on it mismatches for every signed-in dark
  fan. Style with `dark:` when you can; when a value must branch (a label, an image URL), read it
  only after hydration: `useSyncExternalStore(noop, () => true, () => false)` gates it (see
  `useCardTheme`). The same goes for anything else read from storage during render.
- That `useSyncExternalStore` gate re-renders synchronously right after hydration. In a leaf it is
  harmless; in a provider above `<Suspense>` boundaries it client-renders each boundary still
  hydrating (a `next/dynamic` island not loaded yet suffices): the boundary's skeleton replaces its
  finished HTML for 100–340 ms (the landing's hero, every signed-out load until 2026-10-16, through
  the shell's signed-out theme). React's production build reports nothing. Update a provider in a
  transition (§5).
- A placeholder that is `position: absolute` paints over a later sibling `<img>` that is not
  positioned, whatever their order: give the image `position: relative` to keep it on top without
  script (the picker tiles' `Art`, fixed 2026-10-16: their photos waited under the sheen for
  hydration).
- A React #418 on a cached count right after a write was Next 16.3.6's resume bug, fixed in 16.4.0
  ([caching.md](caching.md) §1, the resume data cache). If it comes back after an upgrade, check that
  first, not our markup; don't patch it with `suppressHydrationWarning`.
- `overflow-x: hidden` on `<html>` + `<body>` kills `position: sticky`; use `clip` on body.
- A PostgREST embed breaks when a later migration adds a second FK path; name the FK.
- An incremental local build can serve a stale Tailwind sheet; `rm -rf .next` before measuring.
- If a new Tailwind class is missing after `next build`, Turbopack's cache served a stale stylesheet: delete `.next/cache/turbopack` and rebuild.
- A read that branches on `node_type` breaks a forced view; split the branches.
- A shared `lib/` module that imports a client-only module fails the RSC build; split the pure part.
- `.env.local` is per worktree; a fresh worktree fails at page-data collection without it.
- Lighthouse's LCP is a bytes-before-paint number: remove requests that start before the
  hero paints, even off the critical path.
- A view-swap hole renders a second copy of cached markup; its form controls need their own
  ids, or every `<label htmlFor>` toggles the hidden copy (the episode's signed-in thread).
- A `redirect()` thrown in a streamed hole during a soft navigation stays in the client router's
  cache for that route (16.3.6, measured on `/nominate`): the next soft visit bounces too. Send
  the browser on from a client leaf (`router.replace`, the flow's `GoToStep`).
- `searchParams` read in `generateMetadata` streams the `<head>` for every visitor, saved page
  included. State that changes only the head (an episode's `?t=` moment card) needs a path.

## 15. New page checklist

Every registry a new page joins, in the same PR, and what fails without it:

| Registry | When | Enforced by |
|---|---|---|
| `app/_shared/lib/routes.ts`: `MIGRATED` (soft links) and `PAGE_CLASSES` (static, viewer, flow, excluded) | every page; a class for every page without URL params | `staticPageRegistry.test.ts` (class, stale entry, a `static` page reading the request), `routes.test.ts` |
| `SAVED_PAGES` (`app/_shared/lib/savedPages.ts`) | a detail route (`generateStaticParams` returns its entry) | `staticPageRegistry.test.ts` |
| the page type's section registry (`lib/<page>/sections.ts`, `_lib/sectionRegistry.tsx`) | a page with sections | the `Record<SectionId, Entry>` type |
| `noSpaceBoundaries.ts` | only a boundary that holds no space (§5) | `suspenseFallbacks.test.ts` |
| a flow step: under the flow's `layout.tsx` (frame and rail there), classified `flow` with `prefetch: "next-step"`; the step before it prefetches it with `useNextStepPrefetch` and joins `NEXT_STEP_CONTROLS` (§11) | a new step of a flow | `staticPageRegistry.test.ts` |
| `_lib/viewerHoles.tsx`, `ViewerHoles` in `page.tsx` (and in section actions whose bodies hold slots) | a detail page that shows the viewer's own state, or a page that belongs to one visitor (§6a) | the `HoleRenderers` type; `noServerSession.test.ts` (slots only in `SAVED_PAGES` routes and the routes listed in `VIEWER_FIT_ROUTES`) |
| `serverSessionExceptions.ts` | only a `generateMetadata` that must read `searchParams` or a request header (never the session), with its reason | `noServerSession.test.ts` |
| each section's designed empty state and its light and dark variants, with screenshots of both themes ([design-system](../features/design-system/playbook.md#every-component-an-empty-state-and-both-themes)) | every section | review (the engineer approves a new variant) |
| `htmlLimitedBots` (`next.config.js`) | crawler work only | review |
| `docs/routes/<route>.md` and `docs/README.md` | every page | review (CLAUDE.md §4) |

A gap found in an existing page is fixed in that page's PR, or logged in its route doc's tech debt.

**Converting a page is a full refactor, never a port.** Its reads go through Drizzle services
([services.md](services.md)); its writes and swaps are Server Actions with server-side capture
(`withCapture`) and `useOptimistic` ([actions.md](actions.md)); no RPC and no call to our own
API; every image a `next/image`; every link a `SiteLink`; every primitive from shadcn. The pledge
engine's money internals stay as they are, wrapped by its services (CLAUDE.md §3 rule 4).

## 16. Recommendations measurement overturned

Keep adding to this list; each one cost time.

- "Defer below-fold sections to cut the document": costs crawlable content; cut bytes instead.
- "Googlebot gets buffered in-order HTML": true on Next 14, not 16.
- "`experimental.inlineCss` removes a round trip": document doubled, LCP worse.
- "The class-string sweep shrinks downloads": gzip already removes repetition; it helps parse.
- "`staleTimes.dynamic` would serve stale counts right after a vote": rejected at first for that;
  adopted at 30 s on 2026-10-16 once the write paths clear it ([caching.md](caching.md) §7, Revisits).
- "`priority` on `next/image` sets fetchpriority": deprecated; set `fetchPriority="high"`.
- "`loading=\"lazy\"` keeps off-screen carousel slides out of the load": not within Chrome's
  distance; render them after `load`.
- "`router.back()` gives a cached return": only Back/Forward does; a link back is cached for
  30 s (`staleTimes.dynamic`), later it fetches the page's holes ([caching.md](caching.md) §7).

## 17. The App Router is the only router; legacy/ holds what it does not build

Since 2026-10-13 (PR 19) every page is on the App Router (CLAUDE.md §3 rule 1). Next finds the
Pages Router only by a folder named `pages` (`node_modules/next/dist/lib/find-pages-dir.js`), and
`pageExtensions` applies to both routers, so there is no config switch: code that is kept but not
built lives in `legacy/`. Since 2026-10-20 `pages/` exists again for one thing only: `pages/api/**`,
one-line stubs serving the API routes the mounted `/admin` calls (below).

- **`legacy/to-port/`: still needed, waiting to be ported.** `/admin`, the Pages prototypes, the
  API routes they call (the admin's `/api/v2/admin/**`, `/api/v2/metrics/**`, the prototypes'
  routes and the `app/api` routes only they called), `_app`, `_document`, `_error` and their tests.
  `/prototypes` answers the App Router's 404 until ported; the README lists every page and route
  with what it does and what calls it. Port one the normal way (§1, the
  [API playbook](../features/api/playbook.md)), bring its tests back, delete its README row.
- **`/admin` is mounted, not ported** (the to-port README says how): `app/(app)/admin/page.tsx`
  renders `legacy/to-port/admin` as is, with TanStack and SWR in a provider of its own (no other
  route bundles them), and its API routes are `pages/api/**` stubs over `legacy/`. It is on the App
  Router, not Pages, because a Pages page bundles a `'use server'` module into the browser instead
  of calling it, and the admin's components call Server Actions. A `pages/` folder also switches
  `next/navigation` to its Pages-compat types (`usePathname`, `useSearchParams` and `useParams` may
  return `null`), so App Router code null-checks them while the stubs exist.
- **`legacy/pages-router/`: retired.** The old Pages pages and routes, kept so one can be brought
  back (as an App Router page or route; there is no Pages Router to `git mv` it into).

`legacy/` is out of `tsc` (`tsconfig.json` `exclude`), ESLint, jest and the Vercel upload
(`.vercelignore`). Nothing outside it may import from either folder
(`__tests__/legacyBoundary.test.ts`): tsc follows imports into excluded folders, so one import would
pull unbuilt code back into the build. A few live guards read files in `legacy/to-port/` by path
(the pledge money guards over the admin's pledge routes), which is allowed: reading is not importing.

**A route only `legacy/` calls** is listed `to-port` (its callers wait in `legacy/to-port/`) or
`legacy-only` by the ledger: check its outside callers, then move its `handler.ts` to
`legacy/to-port/api/<path>.ts` or `legacy/pages-router/api/<path>.ts` and drop its `route.ts`.

Enforced by:

- `app/_shared/__tests__/noPagesRouterDeps.test.ts`: walks the import graph from every `app/**`
  module. Nothing reachable imports `next/router`, `next/head`, `next/document` or `next/app` at
  runtime; App Router code reaches nothing in `components/**` (except `components/ui/**`) or
  `prototypes/**` outside the shared server modules it lists by reason. Two exempt zones: the Admin
  Hub (`ADMIN_HUB_HOSTS`) and the moved Pages API handlers (`app/api/**/handler.ts`).
- ESLint `pagesRouter` (`eslint.config.mjs`): the same imports are errors in `app/**`.
- `__tests__/legacyBoundary.test.ts`: no `pages/` folder, and nothing imports `legacy/pages-router/`
  or `legacy/to-port/`.
- Every route an App Router page or an outside caller (cron, webhook, partner, the blog agent)
  needs is an `app/api` route handler or a Server Action; the route ledger says which.

## 18. The viewer, streaming and layout-shift checklist

Mandatory (CLAUDE.md §3 rule 18) for every page or component you **create**, **promote from a
prototype**, **update** or **redesign**. Copy it into the PR body and tick each item; an item that
does not apply says why. It states no rule of its own: each item points to where the rule lives.

```
- [ ] No layout, shell, static page, generateMetadata or "use cache" body reads cookies, headers or the session (§6a).
- [ ] The viewer comes only from ViewerSlot (detail page, a page that belongs to one visitor) or useViewer / ViewerSwap (static page, shell); ViewerView only on a page §6a names with its reason (§6a table).
- [ ] Each viewer-dependent spot is split out as the smallest slot; the static part is the signed-out default; no viewer field in a page model or shared read (§6a).
- [ ] Walked signed out, signed in, and with a signed-in hint whose session is gone: a signed-in visitor never sees the signed-out version first; signed out, a browser-loaded spot shows the signed-out version at once (§6a).
- [ ] No sign-in branch in client render from useAuthState, localStorage or document.cookie; sign-in geometry is [html[data-auth=in]_&]: CSS (§5, §6a).
- [ ] No admin control, view or branch outside the Admin Hub; owner controls are viewer slots (rule 12, §6a).
- [ ] Every boundary, hole, island and swap reserves its final size; per-entity sizes via the skeleton fit; nothing appears after hydration outside a reserved box (§5).
- [ ] npm run check:skeletons (geometry and CLS) passes at 1440 and 390 px, signed out and signed in with --cookie (§5).
- [ ] Browser caching per page type: a reload shows the viewer chrome with no network wait; a revisit inside the stale window makes no request; a write shows at once; sign-out clears persisted data (caching.md §11).
- [ ] Each boundary awaits only what it renders: no page, live or viewer model awaited at the top of every region (§2).
- [ ] The page model is built synchronously from the entity read; a decision that needs another read is a helper awaited only where it shows (§2).
- [ ] The hero paints from its own read; a hero part that needs another read is a nested boundary (§2).
- [ ] A hole awaits only its own tier: viewer holes never await the live counts, live holes never the viewer (§2).
- [ ] The section list renders its boundaries without awaiting its sections' reads (§2).
- [ ] generateMetadata awaits only what its fields use; an optional read degrades to null (§10).
- [ ] Reveal order recorded per region on an uncached first visit: the hero on its own read, no burst after the slowest read (§13).
- [ ] Designed empty state; light and dark with screenshots, dark checked signed in (rule 10, design-system).
- [ ] Promoted from a prototype or legacy component: copied and rewritten, never imported; its useAuthState, isLoading and spinner branches, admin branches, <img> and client fetching replaced by the mechanisms above, not carried over (rule 16).
- [ ] Updated or redesigned: every item holds for what changed; a violation found in the touched component is fixed here or logged as tech debt (CLAUDE.md §1).
```

## 19. Apply the nomination page's pattern to another page

The procedure an engineer or agent follows to bring any page up to the nomination page's standard
([nomination](../routes/nomination.md): "The bundle map", "Reveal order"). It states no rule of its
own: each step names the rule's home and what proves it.

1. **Audit, read-only, before any code.** One table per page, a row per region, counted from the
   code's awaits: `| Region | Awaits | Reveals at (wave) |`. Look for: a section list that awaits its
   sections' reads (§2), a hero that awaits more than its own read (§2), `generateMetadata` awaiting
   more than its fields (§10), live and viewer holes awaiting each other's tier (§2, §6a), reads keyed
   by ids another read returns instead of the route's slugs ([services.md](services.md) §4, rule 1),
   and the root layout's reads on a cold instance ([services.md](services.md) §4). Close with a ranked
   fix list, `| # | Await that gates | Rule broken | Fix | Gain |`, in the route doc.
2. **Data** ([services.md](services.md) §4, "The data path"). Two waves by the route's slugs: every
   bundle resolves its ids inside its own statement (`IdRef`, `db/bundle.ts`), started once from
   `_lib/firstWave.ts`: the top's statement in wave 1 (`startWave1`), every other loader through
   `inWave2` (`app/_shared/lib/waves.ts`). Builders in the owning service, reused by the bundle and the
   Server Actions; one balanced bundle per region and tier; page first, count separately. Each wave fits
   the connections a warm server keeps open, and the root layout's reads stay in one or two statements
   ([services.md](services.md) §4). Proof: a wave test (`nominationWaves.pglite.ts`: ≤ 2 waves, wave 1
   only the top's statements), byte parity against frozen oracles (`nominationBundles.pglite.ts`,
   `_oracle/`), `EXPLAIN` at production volume.
3. **Streaming** (§2, §10). Each boundary awaits only what it renders; the hero on its own read, its
   other parts nested boundaries; the section list renders its boundaries without awaiting them; each
   hole awaits only its tier; `generateMetadata` only its fields. Proof: a reveal-order render test
   with each tier's round trip set apart (`nominationReveal.pglite.ts`: the hero on wave 1 alone, wave 2
   started as it settles) and `npm run check:reveal` (§13).
4. **Boot** ([services.md](services.md) §0, "Heavy SDKs load on use"; §3, "`register()` imports
   `@/db/pool` only"). Nothing at a module's top level that the page does not render. Proof: the cold
   module boot marks (§13).
5. **Caching** ([caching.md](caching.md) §1). Every cached body holds through `nullOnFailure`
   (`cachedReadsHold.test.ts`), so a failed read never saves a page. What the browser keeps, per page
   type, and the viewer's chrome follow [caching.md](caching.md) §11, "Browser caching" (its
   "Browser tier" for persisted viewer data). Proof: its rule 6 checks (a reload shows the chrome
   with no network wait, a revisit inside `stale` makes no request, a write shows at once, sign-out
   clears the persisted data).
6. **Proof** (§13). The wave and reveal-order tests above; `scripts/first-visit.mjs` against main's
   code and production (cold and warm, fresh URLs, repeats with a gap); `npm run check:skeletons` at
   1440 and 390 px, signed out and signed in; the Preview's server checked for `EMAXCONN`.
7. **Rollout.** One page per PR, measured before and after (numbers in the route doc), the §13
   merge checklist met and the §18 checklist in the PR body.
