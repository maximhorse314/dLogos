# /podcasts/[slug]/live, /podcasts/[slug]/events/[eventKey] (and each one's /responses)

_Podcast event pages: an event's question form and the host's live view of its responses (App Router)_

## Architecture

**Status: Built** (PR 18, frame first since PR 19; data path and streaming 2026-10-21; the form pages read no row
2026-10-22). The history, the saved pages and
the retired Host Dashboard: [podcast.md](podcast.md), "Event pages and the retired Host Dashboard".

| Route | Renders | Files |
|---|---|---|
| `/podcasts/[slug]/live` | the live panel's form (the event whose `path` is `live`) | `app/(app)/podcasts/[slug]/live/page.tsx` |
| `/podcasts/[slug]/events/[eventKey]` | a named event's form | `app/(app)/podcasts/[slug]/events/[eventKey]/page.tsx` |
| `…/live/responses`, `…/events/[eventKey]/responses` | the host's responses (admins and the show's managers) | `…/responses/page.tsx` |
| shared by all four | gate, regions, holes, skeletons | `app/(app)/podcasts/[slug]/_components/panel/` (`eventRoutes.tsx`, `EventFormPage.tsx`, `EventResponsesPage.tsx`, `responsesHoles.tsx` (the responses' viewer hole), `responsesFit.ts`, `responsesActions.tsx` (the CSV)) |

### Design pillars

1. **The event is a constant.** `constants/podcastEvents.ts` holds every event (title, art, people on stage, questions'
   targets, the show's slugs). A form page reads no row: the address's event is the 404 check, its art is the event's,
   and the submit (`submitPanelForm(podcastSlug, …)` → `savePanelResponse`) finds the show by its slug. A responses page
   reads the show's row (`loadPodcast`, the podcast page's cached entity-tier gate, one statement by the slug) for its 404.
2. **Nothing on a form page waits for request data.** The form reads `?preview=` (an internal look at the screens after
   Submit) in the browser after hydration (`PanelFormOnPage`), so the saved page holds the whole page, form included.
   The responses' heading is its own boundary on the gate, so the saved page holds it (page.md §2).
3. **The responses are a server viewer hole** (since 2026-10-22, page.md §6a: a page that belongs to one visitor). The
   frame is static, the heading its own boundary on the gate, and the list one `ViewerSlot` (`responses`,
   `responsesHoles.tsx`) that reads the session and `?view=` on the server, in the page's own response. The list
   (`services/podcasts` `listPanelResponses`) finds the show by its slug and checks access in one statement, started
   beside the gate: one wave. Signed out, the slot keeps its default, the sign-in box. The 10-second refresh and a
   sign-in re-render the page (`router.refresh()`), so the hole reads again.

### Data path and streaming (2026-10-21, page.md §19)

**Audit before** (`origin/develop` c8695cf4c, counted from the code's awaits and measured by `eventWaves.pglite.ts` and
`eventReveal.pglite.ts` on the event show seeded into the demo database):

| Page | Region | Awaits | Reveals at (wave) |
|---|---|---|---|
| form (`/live`, `/events/[eventKey]`) | the whole page (header, stage, form) | `params` + `searchParams` → gate | W1, and never in a prerender: `searchParams` saved only the skeleton |
| form | `generateMetadata` | gate (title, art) | W1 |
| responses | heading + `ViewerView` | `params` + `searchParams` → gate | W1, never in a prerender (as above) |
| responses | `generateMetadata` | gate (the 404 only) | W1 |
| responses | viewer hole (`loadEventResponses`, after hydration) | guard → gate → manager check (by the gate's id) → list (by the gate's id) | 3 waves for a manager, 2 for an admin, 1 signed out |

Already compliant, unchanged: one wave by the slug (the gate is the only page read; the event is a constant); the page's
own first wave is 1 statement (of `KEEP_OPEN` 10); no live holes; `generateMetadata` awaits only the gate; browser caching
(caching.md §11): the form pages are saved detail pages (entity tier, 5 min `stale`), the responses page a per-user view
(its rows over a Server Action, POST, never HTTP-cached; `AutoRefresh` keeps the page back/forward-cache eligible).

Ranked fixes, all done here:

| # | Await that gates | Rule broken | Fix | Gain |
|---|---|---|---|---|
| 1 | the form region awaits `searchParams` (`?preview=`) | page.md §2 (the hero reads only params and its cached read; the query string from the hole that reads it) | header and stage on params + gate; the form in a nested hole that awaits `searchParams` | the saved page holds the header and stage instead of the page skeleton |
| 2 | the responses region awaits `searchParams` (`?view=`) | as #1 | heading on params + gate; `ViewerView` in a nested hole | the saved page holds the heading |
| 3 | the responses hole: gate → manager check → list, each by the gate's id | services.md §4 rules 1–2 (one wave by slugs; every action) | the list by the slug (`IdRef` subquery), the access check a CTE of the same statement, started beside the gate | 3 waves → 1 for a manager (2 → 1 for an admin), on every 10 s refresh too |
| 4 | skeletons carried no `data-skeleton` ids and were sized for the live panel only | page.md §5 | ids on every skeleton and region; a per-event fit from the event constant ("Skeleton fit" below) | `check:skeletons` measures the pages; the debate's page stops moving by up to 160 px |

**After.**

| Read (one statement each) | Builder / runner | Tier | Awaited by |
|---|---|---|---|
| Gate: the show's row | `services/podcasts` `getPodcastGate` via `loadPodcast` (the podcast page's) | entity | `generateMetadata`, each region, the responses' Server Actions |
| Responses, with access | `listPanelResponses({ podcastSlug \| podcastId, formKey, actor })` (CTE `access`, left join, `limit 1000`) | viewer (uncached) | the responses page's viewer hole (`eventResponsesViewerHoles`), the CSV action |

| | Before | After |
|---|---|---|
| Waves, uncached first visit, each of the four pages, signed out and in (`eventWaves.pglite.ts`) | 1 | 1 |
| The page's own first-wave statements | 1 | 1 |
| The responses hole (`loadEventResponses`): manager / admin / stranger / signed out | 3 / 2 / 2 / 1 waves | 1 / 1 / 1 / 1 wave |
| Statements in that hole, uncached gate | 3 / 2 / 2 / 1 | 2 / 2 / 2 / 1 |

Parity: `eventBundles.pglite.ts`, every actor shape (an admin, a manager in another letter case, a stranger, no address,
a malformed one) × both events and an unknown form, by id and by slug, byte-identical to the frozen read
(`_oracle/panelResponses.ts`) through both drivers; one statement each, none for an actor who cannot be a manager.

**Reveal order** (`eventReveal.pglite.ts`, the routes' real render, the gate at 500 ms per round trip and the query string
resolving later):

| Page | Region completes (before → after) | Query-string hole completes |
|---|---|---|
| `/live`, `/events/[eventKey]` | with the query string (≈1970 ms) → with the gate (≈505 ms) | with the query string (≈1970 ms) |
| `…/responses` (both) | with the query string (≈1975 ms) → with the gate (≈510 ms) | with the query string |

Numbers on a deployment: measured at the end, across all pages, by the coordinator.

```mermaid
sequenceDiagram
    participant P as page.tsx (frame, sync)
    participant F as EventFormRegion (form pages)
    participant R as EventResponsesHead
    participant G as loadPodcast (entity tier, by slug)
    participant V as responses viewer hole (ViewerSlot)
    participant B as Browser
    P->>F: params
    F-->>B: header + stage + form, from the event constant (in the saved page)
    B->>B: hydrate; PanelFormOnPage reads ?preview=
    B->>F: Submit: submitPanelForm(slug) finds the show by its slug
    P->>R: params
    R->>G: gate (also generateMetadata, deduped)
    P->>V: session + params (request time)
    V->>V: listPanelResponses(by slug, access inside), started beside the gate
    G-->>R: the show (404 when missing)
    R-->>B: heading (in the saved page)
    V-->>B: the list (?view) and its fit, or the sign-in box signed out (same response)
    Note over B: one wave: gate ‖ list; refresh = router.refresh()
```

### The form pages read no row, the form in the saved page (2026-10-22)

| | Before | After |
|---|---|---|
| Form page's reads (`/live`, `/events/[eventKey]`) | the show's gate (`loadPodcast`, for the 404, the form's `podcastId`, the fallback art) | none: the event constant is the 404 check, `event.art` the art (both events have one) |
| `?preview=` | read on the server in a nested hole (`EventFormHole`), so the saved page held the form's skeleton | read in the browser after hydration (`PanelFormOnPage`, `useSyncExternalStore` on `location.search`): the saved page holds the form; with the switch set, the form shows for a frame, then the preview screen (accepted: an internal tool) |
| `submitPanelForm` | `(podcastId, form)` | `(podcastSlug, form)`: `savePanelResponse` checks the event against the slug, then reads the show's id by the slug (one statement, as before by id); the capture's `podcast_id` is that id. The podcast page's panel modal passes the slug it already had |
| A failed gate | the form page 404'd (`loadPodcast` returns null for a failed read) | nothing to fail: the page renders; only the submit reads the show |
| Waves, uncached first visit (`eventWaves.pglite.ts`) | 1 (the gate) | 0 on a form page; 1 on a responses page |

Reveal (`eventReveal.pglite.ts`): a form page's region completes with no gate statement and before the query string;
no query-string hole renders on the server. Saved HTML (demo build, `curl` of the saved page): the form's markup
(`data-testid="panel-form"`) is in it, where before it held `data-skeleton="event-form"`.

### Skeleton fit

The skeletons are static and read CSS variables with the live panel's heights as defaults
(`var(--ev-…, <live>)`). `EventFitHole` (`eventRoutes.tsx`, a no-fallback `<Suspense>` listed in
`noSpaceBoundaries.ts`) awaits only `params`, finds the address's event and writes its heights as one
`<style>` on `[data-event-page]` (the page's root and its skeleton's). It reads no row, so the saved page
carries it and on any other address it lands before the gate. Heights: `_components/panel/eventFit.ts`,
pinned to both events' measured heights in `__tests__/eventFit.test.ts` (≈230 B, under
`SKELETON_FIT_INLINE_LIMIT`).

| Variables | Part | Estimate |
|---|---|---|
| `--ev-hd-m/d` | header | the art (80 / 112 px) or the text column, the taller: kicker (21) + title lines (`textFit`, Author 500, 26 / 34 px, at 262 / 492 px) × 32.5 / 42.5 + the when-line's lines (date and time, then the place) × 22.5 + 10 |
| `--ev-st-m/d` | on-stage card | one column at 390, two from `sm`; a row is its tallest person: max(48, name lines × 20.6 + role lines × 17.9) at the cell's text width; rows + 16 px gaps + 34 |
| `--ev-fm-m/d` | the form (its hole's fallback and the page skeleton's) | the question (heading lines × 28.5 + 141 + the targets' chips, wrapped by `textWidth`: 35 px a row, 8 between) + about you (271 / 187.5) + work with the show (the heading, 143, the involvement chips) + submit (79.5) + 3 × 24 |
| `--ev-rh-m/d` | the responses' heading | the event's title lines (14 px medium, at 358 / 720 px) × 21 + 64 |
| `--ev-rb-m/d` | the responses' body (streamed by each answer of the viewer hole beside its body, `responsesFit.ts`, not by `EventFit`) | the sign-in box (border, padding, the title's lines × 30, the line × 22.5, the button's 64), the no-access box (its copy's lines with the viewer's address and the show's name), the failed line, or the list: the count line, the tabs row (with the CSV button in "all", wrapped by `textWidth`), each card (question lines × 24.75 / 27.5, "For" line, the meta row's wrapping items, the chips, the context lines), 12 px between, or the empty line |

| `check:skeletons` (demo build with a local-only fixture of the event show, 2026-10-21; signed in as an admin and as a stranger) | Before | After |
|---|---|---|
| `/live`, 1440 and 390, signed out and in | every part within 0 px; CLS 0, signed in at 1440 0.0003 | every part within 0 px; CLS 0 signed out, signed in at 1440 0.0003 to 0.0011, all of it the shell's top bar (`div.ml-auto.flex`, more with an admin's chrome) |
| `/events/yampolskiy-israetel-debate`, 1440 and 390, signed out and in | header −22 / +10, stage −55 / −128, form −43 (the parts below moved up to 160 px); CLS 0 signed out, 0.0036 signed in at 1440 | every part within 0 px; CLS as on `/live` |
| both `/responses`, heading | +5 px (+26 at 390 for the debate's two-line title) | within 0 px, both titles, both widths |
| both `/responses`, body | the list skeleton (572 px) against the viewer's view: 133 to 227 px (denied, or no responses yet) | unchanged (below) |

The responses body is the viewer's own data (a sign-in box, a no-access box, or the host's list of up to
1,000 responses). Since 2026-10-22 it is the viewer hole's answer, and every answer streams its own fit
(`--ev-rb-*`) in the same chunk, so the list's skeleton has the answer's size wherever it is measured (the
check holds the reveal; a `<style>` in the held block still applies). Measured: "Server holes" below.

### Strengths & weaknesses

- Strength: a form page reads nothing, so it is whole in the saved page and has no read to fail; a responses page reads
  one row, the podcast page's cached gate.
- Weakness: a responses page 404s when its gate fails or its bundle fallback does (`loadPodcast` returns null for both),
  the podcast page's posture (owned there).
- Weakness: a form page renders for every slug its event names, so the other environment's slug (staging's on
  production) shows a form whose submit answers "This form isn't available." (noindex, linked from nowhere).
- The demo fixtures hold the event show (`mocks/demo/fixtures/events.ts`, one manager: `marcus.webb@example.com`), so
  the four routes render in demo mode, `check:skeletons` and the strict walk included.

### Server holes (2026-10-22)

Until 2026-10-22 the responses were a `ViewerView`: the static shell, then after hydration one Server Action
(`loadEventResponses`) read the session and the list. Now the list is the page's viewer hole, in the page's own
response (page.md §6a, "Where the viewer is read"); `loadEventResponses` is gone, the CSV action stays.

| | Before | After |
|---|---|---|
| Where the list is read | a Server Action after hydration (a browser → server round trip) | the page's viewer hole, same response |
| Waves, uncached first visit, signed in (`eventWaves.pglite.ts`) | page 1 + the action's 1 | 1: gate ‖ list (3 statements with the layout's, every viewer); signed out 1 |
| Reveal (`eventReveal.pglite.ts`, gate 500 ms, list 1100 ms, query string ≈1970 ms) | heading with the gate; list after hydration + the action | heading ≈505 ms (the gate); list sent at ≈6 ms, beside the gate; the hole with the list and the query string |
| Saved page | heading + the list skeleton | the same (the frame is now static, the heading its own boundary) |
| Refresh every 10 s | the action again | `router.refresh()` (the page's holes render again) |
| `check:skeletons`, body (skeleton vs final, 1440 / 390) | the list skeleton (572 px) against 133 to 227 px (denied) or the list: off by 345 to 439 px | equal at both widths: signed out (the sign-in box, 175 / 227), a stranger (133 / 208), the manager (the list, 1704 / 1673; "Everyone", 2115 / 2419); CLS 0 (0.0003 signed in at 1440: the shell's top bar) |
| Stale hint (the hint without a session) | n/a | every height equal; every region 20 / 7 px lower once the shell's provider corrects the frame, as on `/explore` (its baseline: 20 / 7 px and CLS 0.093 / 0.018); CLS 0.084 / 0.008, all of it the shell's content column (`div.flex.flex-grow`) |

Measured on the demo build (`CIRCLE_NODE_TOTAL=5`, `DEMO_STRICT=1`, 2026-10-22) with a local, uncommitted fixture: the event show with Maya as its manager and 14 responses, and a 24-row inbox for Maya; `check:skeletons` at 1440 and 390. The document is `private, no-cache, no-store` (Next's, a response that ran a viewer hole); `next build` keeps both routes `◐`.

## Tech debt

None open: the demo fixture is committed (`mocks/demo/fixtures/events.ts`, 2026-10-22) and the responses body has its fit (`responsesFit.ts`, "Server holes" above).
