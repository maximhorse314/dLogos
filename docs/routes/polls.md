# /polls, /polls/[slug]

_Polls (/polls, /polls/[slug]) — App Router_

## Architecture

**Status: Built, in QA** (2026-09-29, branch `perf/app-router-cutover`). App Router rebuilds of
the polls index and the poll permalink, beside their untouched Pages routes. Feature doc:
[polls.md](../features/polls/architecture.md).

| App Router path | Pages route it mirrors | Files |
|---|---|---|
| `/polls` | `legacy/pages-router/pages/polls/index.tsx` → `legacy/pages-router/components/polls/PollsIndex.tsx` | `app/(app)/polls/` |
| `/polls/[slug]` | `legacy/pages-router/pages/polls/[slug].tsx` → `legacy/pages-router/components/polls/PollDetail.tsx` | `app/(app)/polls/[slug]/` |
| shared by both | `components/polls/{PollCard,PollShareCard}.tsx`, `hooks/usePollVote.ts`, `V3ShareModal` (poll context) | `app/_shared/sections/polls/` |

**In use (§2a):** linked from the signed-in sidebar and the mobile menu; every share of a poll
points at its permalink. PostHog `$pageview` numbers not pulled (connector not authorized in
the migrating session). Staging holds 8 public polls, all open, none sharing a subject.

### Design pillars

1. **The card is the island.** A vote is an optimistic reveal whose fills animate to the
   server-settled counts, so `PollCard` is a client component (one per poll) over a copy of
   the vote hook. Everything around it (hero, back link, subject line, related heading,
   footer) is server markup.
2. **The index's controls stay client-owned.** The board is one page of at most 48 polls
   already in hand; search, category pills, the Shows/Speakers menu and the sort are instant
   re-filters of it, and "Answered" depends on what this browser remembers (localStorage),
   which the server cannot know. `PollsBoard` is one island, as `PollsIndex` was. URL state
   would turn instant taps into round trips; the first paint already holds every card.
3. **The permalink's gate is the poll.** One statement by unique slug (with its options and voter
   faces), awaited inside each region that shows it: an unknown slug is a 404 (`notFound()` from
   `generateMetadata`), a failed read never is (the minimal head, and each region that shows the
   poll renders its own failure). Every other read is keyed by the slug too, so none waits for it
   ("The data path: one wave by the slug", below).
4. **One write path.** The card votes through the `votePoll` Server Action (PR 11): the route's
   validation, anon/profile identity rule and per-IP limit (30/min, the same key), then
   `services/polls` `castVote` in one transaction. The route stays for the Pages card.
5. **One storage contract.** The two localStorage keys (`dlogos_poll_anon_id`,
   `dlogos_poll_votes`) moved to `lib/polls/voteStorage.ts`; both routers' hooks import them, so
   a vote cast on either tree is remembered by both.

### Section registry

No `page_config`, no seeding, no nav pills, no deep links: the registry is the table below.

| id | Page | Params | Component | Island? |
|---|---|---|---|---|
| hero | index | – | `page.tsx` (`ArcPattern`, h1) | no |
| board | index | – (client state) | `PollsBoard` → `PollCard` × n | yes |
| hero | permalink | – | `page.tsx` (back link, subject line, categories) | no |
| poll | permalink | – | `PollCard` (`linkToPermalink={false}`, `questionAs="h1"`: the question is the page's one `<h1>`, same look) | yes |
| related | permalink | – | `RelatedPolls` → `PollCard` × ≤3 | cards only |
| footer | both | – | `SiteFooter` (inside the page's `.root`) | 3 leaves |

### Reads

| Read (loader) | Page | Source today | Critical? | Invalidation domain |
|---|---|---|---|---|
| `loadBoard` | index | `loadPollsIndex()` (`legacy/pages-router/lib/load-polls.ts`) → `listPolls(limit 48, sort most, withVoters)` + `getPollVoters` | deferred (streams behind the toolbar skeleton) | votes, content |
| `loadPollGate` (gate) | permalink | `getPublicPoll(slug)`: one statement | critical (404, head, card) | votes, content |
| `loadViewerVotes` | permalink | `getPollPageViewerVotes(slug, profileId)`: one statement (signed-in only) | viewer-scoped | the viewer's vote |
| `loadRelated` | permalink | `listRelatedPolls(slug)`: one statement, the subject resolved by the slug | deferred | votes, content |
| `loadPollLive` | permalink | `countPollPageVotes(slug)`: one statement | live | votes |

All reads are the polls service (`services/polls`), service-role, `open`/`decided` only
(`PUBLIC_STATUSES`). No new `.from()`/`.rpc()`. Every read logs `[polls:q]` / `[poll:q]` with
ms and bytes.

**Demo:** `mocks/demo/fixtures/polls.ts` seeds the board: four public polls on The Joe Rogan
Experience (the top one open, `who-should-joe-rogan-book-next-d3p001`, with three related
decided ones; the DB allows one open poll per subject), one on John Carmack, one on the JRE ×
John Carmack nomination, one hidden and one draft. Counts are derived from the vote rows (no
triggers); Maya, the signed-in demo fan, has voted on the top poll. `polls.pglite.ts` checks them.

### Caching strategy (documented, not built)

The Pages routes set `public, s-maxage=60, stale-while-revalidate=300` (permalink: `private,
no-store` when signed in). Mirror rows for [app-router-caching.md](../archive/2026-10-app-router-docs/app-router-caching.md):

| Read | Treatment | `cacheLife` | Tags | Invalidated by |
|---|---|---|---|---|
| board | cached data, site-wide | revalidate 60 s (the Pages `s-maxage`) | `polls` | a vote does not need to (60 s is the contract); admin hide/edit → `polls` |
| poll by slug | cached data, per slug | 60 s | `poll:<slug>`, `polls` | admin edit/hide → both tags; votes ride the 60 s |
| viewer vote | never cached (viewer-scoped) | – | – | – |
| related | cached data, per poll slug (daily, as built) | 60 s | `polls` | as board |

### v2 caller spec + implied indexes

| Read | Today | Subject params | Fields rendered | Filter / sort / size | Includes | Critical | v2 family | Reused by |
|---|---|---|---|---|---|---|---|---|
| Poll board | `listPolls` | site | id, slug, question, status, outcome, categories, votes_count, opened_at, created_at, kind, archetype, subject{type,id,name,image,href,podcastName}, options{id,label,votes_count,is_winner} | `status in (open,decided)`, `votes_count desc, created_at desc`, 48 | 4 voter faces per poll (name only) | deferred | `get_polls_page` (2c list contract) | podcast page inline polls (`/api/v2/polls?podcast_id=`) |
| Poll by slug | `getPollBySlug` | `(slug)` | as above + stake | public statuses | voter faces | critical | `get_poll` | vote route's re-read |
| Viewer vote | `getViewerVote` | `(poll_id, profile_id)` | option_id | 1 | – | critical, viewer | viewer overlay (2e) | index (a signed-in viewer's votes, not read today) |
| Related polls | `listPolls` | `(subject FK)` | as board | same subject, not this poll, 3 | voter faces | deferred | `get_polls_page` with a subject filter | – |

Implied indexes (**not built; verify with `EXPLAIN (ANALYZE, BUFFERS)` first**):
`polls (status, votes_count DESC, created_at DESC)`; `polls (slug)` unique (exists by
design); `poll_votes (poll_id, profile_id)` (the unique vote key). Built (2026-10-22,
`20261022120000_detail_page_read_indexes.sql`): `poll_votes (poll_id, created_at DESC, id) WHERE
profile_id IS NOT NULL` for the voter faces (`idx_poll_votes_poll_recent`; an index scan with no sort
on PGlite; not yet measured at volume). The subject is keyed by FK
(profile/podcast/nomination id) and the href by slug, already v2-shaped.

### Writes

| Action | Chokepoint on the App Router | Event |
|---|---|---|
| vote | `PollCard` → `usePollVote` (`useOptimistic`) → `votePoll` Server Action → `castVote` | `polls.voted`, captured on the server (only when `recorded`; `surface` = `polls_index` / `polls_permalink` / `polls_permalink_related`) |
| share | `PollShareDialog` → `useShare` (target `content/poll`, surface `v3_share_modal`) | `share_v1:*` |
| index view | `BrowsePageEffects` | `polls.pageView` (`source`, `user_signed_in`, `user_id` from the cookie identity) |
| permalink view | `BrowsePageEffects` | `polls.pollView` (`poll_id`, `poll_slug`, `subject_type`, `kind`, `archetype`) |
| footer links | `BrowsePageEffects` delegated listener | `landing.ctaClicked` |

Signed-out voting matches production: anonymous, keyed by the browser's anon id, no sign-in
prompt.

### Copied components (§2c)

| Pages source | App Router copy | Converted |
|---|---|---|
| `legacy/pages-router/components/polls/PollCard.tsx` | `app/_shared/sections/polls/islands/PollCard.tsx` | `Link` → `SiteLink`; Share lazily mounts `PollShareDialog`; `card` variant only (`strip`/`inline` have no App Router caller) |
| `hooks/usePollVote.ts` | `app/_shared/sections/polls/islands/usePollVote.ts` | the session's vote is state, the passed-in one a prop (no adopt-a-late-prop effect); failure toasts; voter faces kept |
| `legacy/pages-router/components/podcast/v3/V3ShareModal.tsx` (poll context) | `.../islands/PollShareDialog.tsx` | poll branch only; CSS enter motion instead of framer-motion; code-split |
| `components/polls/PollShareCard.tsx` | `app/_shared/sections/polls/PollShareCard.tsx` | unchanged |
| `legacy/pages-router/components/polls/PollsIndex.tsx` | `(app)/polls/page.tsx` (hero) + `_components/islands/PollsBoard.tsx` | localStorage votes via `useSyncExternalStore` (server snapshot empty) instead of a mount effect |
| `legacy/pages-router/components/polls/PollDetail.tsx` | `(app)/polls/[slug]/page.tsx` + `_components/RelatedPolls.tsx` | server markup; related streams |
| `prototypes/delphi-landing/components/Footer.tsx` | `SiteFooter` (shared) | – |

Imported unchanged: `polls.module.css`, `explore.module.css`, `components/polls/pollsLogic.ts`
(pure filter/sort rules). Shared module changed, behaviour-neutral for Pages: the localStorage
helpers moved from `hooks/usePollVote.ts` to `lib/polls/voteStorage.ts` (re-exported;
`rememberMyVote` now also dispatches a window event nobody on Pages listens to).

### Admin tools removed

None: neither Pages route carries admin UI (polls are administered in the Polls admin tab).

### Deviations from the Pages routes

- **One footer on the permalink.** Production stacks its in-page footer and `AppFooter`
  (`/polls/[slug]` is not in `AppLayout`'s footer exclusion list); the App renders the site
  footer once, from the shell.
- **A failed vote toasts** the route's `message` (Pages rolled back silently).
- **Voter faces survive a vote** (the route's re-read has none; the Pages card emptied the stack).
- **"Answered" follows a vote cast on the page** (Pages only read localStorage on mount).
- **Metadata:** og:image is the poll's own card (`poll.default`, drawn on the server; the subject image,
  made absolute, until it exists); twitter tags carry
  the poll (Pages fell back to the site defaults); `robots` noindex under the App Router.
- **A failed poll read is a 500, not a 404** (`loadPollDetail` returned null on any error).
- `PollDetail` names six classes `polls.module.css` never defined (`detailHead`, `backLink`,
  `detailSubject`, `detailCats`, `detailCat`, `detailCard`): the copy omits them; the render is
  identical (unstyled on both).

### Measurements (2026-09-29, shared `next dev` on :3100, staging data, signed out, curl)

| | Pages | App Router |
|---|---|---|
| TTFB index / permalink | 0.64 s / 1.21 s | 0.23–0.26 s / 0.79–0.86 s |
| Document gzip index / permalink (dev) | 10.7 / 7.6 kB | 22.8 / 17.4 kB (RSC payload + the site footer's featured list) |
| Structural diff 390/768/1440 (h1/h2/article/input/sort positions vs root) | – | **0 differences** above the footer; card HTML byte-identical |
| Footer top on the permalink | = card bottom | = card bottom |

Not measured: production build, first-load JS (`ANALYZE=1`), Lighthouse. No decided poll and no
related polls exist on staging, so those states were checked by code review, not on a record.

### Strengths & weaknesses, for the next refactor

**Strengths:** the head and hero arrive before the read; the permalink's head waits one indexed
read; card markup is identical to Pages; votes and the share event keep one chokepoint each;
both trees share the storage contract.

**Weaknesses / next:**
- **The board ships every poll twice** (HTML + island props). Options' linked entities are
  stripped (`slimPoll`); a leaner client shape (no `stake`, voters as initials) is the next cut.
- **Every card is its own island.** A delegated vote host over server cards would need the
  locked/voted state driven by `data-state` in CSS rather than module classes; do it with the
  class-string sweep (finalization F10).
- **Anonymous votes are not reflected server-side on the permalink** (parity: an anon refresh
  shows the poll locked until the next vote attempt settles it). The index reads localStorage;
  the permalink could too.
- **`polls.pageView` fires twice under `next dev`** (StrictMode double effect in the shared
  `BrowsePageEffects`); once in production.

```mermaid
sequenceDiagram
    participant P as page.tsx
    participant G as loadPoll (gate)
    participant W as viewer vote / related
    participant B as Browser
    Note over P: /polls — no gate
    P-->>B: head + hero + toolbar skeleton
    P->>W: loadBoard (48 polls)
    W-->>B: PollsBoard streams (toolbar + cards)
    Note over P: /polls/[slug]: one wave, every read by the slug
    P-->>B: frame (back link, skeletons)
    par each region awaits only its own read
        P->>G: gate (head, subject line, card)
        P->>W: related, live counts, viewer votes (signed in)
    end
    alt missing
        G-->>B: 404 (generateMetadata)
    else ok
        G-->>B: head + subject + poll card
        W-->>B: related cards, counts, the viewer's vote
    end
    B->>B: vote → votePoll (Server Action) → polls.voted
```

## Working notes

### The waves (two waves per request, 2026-10-22)

The top of the page first (services playbook §4, "Two waves"): the poll statement alone in wave 1 (the gate: the head, the subject
line, the card with its saved counts; with the viewer's own votes, signed in: their marks paint the
card), every other read once it has settled (`inWave2` in `_lib/loaders.ts` and `firstWave.ts`). Measured on the podcast page (warm visits, n = 48 each): the gate alone answered in 94 ms instead of 184 ms beside its five siblings, the hero painted 128 ms sooner (1657 → 1529 ms, p = 0.013), the last region unchanged.

| Uncached first visit (`pollWaves.pglite.ts`) | before (one wave) | after (two waves) |
|---|---|---|
| waves, signed out / in | 1 / 1 | 2 / 2 |
| the page's own statements per wave, signed out / in | [4] / [5] | [1, 3] / [2, 3] |

- **Wave 1:** the poll; signed in, the viewer's votes.
- **Wave 2:** the related polls, the og chain's page facts (the head's image), the live counts (request
  render only; the card keeps its saved counts until they land).
- **The card completes on wave 1 alone** (`pollReveal.pglite.ts`, both round-trip orders).

### The data path: one wave by the slug (2026-10-21, `perf/poll-data-path`)

The nomination page's method ([page.md](../playbooks/page.md) §19) applied to `/polls/[slug]`.

**Audit (develop a5b249f7f), counted from the code's awaits and measured by `pollWaves.pglite.ts`
on it: 7 waves signed out, 8 signed in, 13 / 14 statements.**

| Region | Awaits (in order) | Reveals at (wave) |
|---|---|---|
| Head (JSON-LD, page view), subject line, card | `params` → gate: `getPublicPoll` = poll row, then options, then voter faces | W3 |
| Related polls | gate (for the subject's id) → `listPublicPolls` (3 statements in a row) | W6 |
| Live numbers (hole) | gate + related → counts (2 statements) | W7 |
| Viewer votes (hole) | rendered inside the live hole, its ids from it → the viewer's votes | W8 |
| `generateMetadata` | gate → og chain: its page (`resolvePage`: the poll's 3 statements again, then the CTA config) → storage checks | W7 |

| # | Await that gates | Rule broken | Fix | Gain |
|---|---|---|---|---|
| 1 | `readPolls`: row → options → faces | services.md §4 rule 4 (one statement per read) | one statement (`pollsBundle`: the page of polls as a CTE, options and faces over it; the faces' shared limit computed in the statement) | gate W3 → W1, for every caller (board, share cards) |
| 2 | Related waits for the gate's subject id | §4 rule 1 (keyed by the slug, `IdRef`) | the subject resolved by the slug inside the statement (`relatedToSlug`) | related W6 → W1 |
| 3 | Live hole awaits gate + related | page.md §2 (a hole awaits only its tier) | counts by the slug (`countPollPageVotes`), started in the first wave on a request render | live W7 → W1 |
| 4 | Viewer hole inside the live hole | page.md §2, §6a | its own `ViewerSlot`, votes by the slug (`getPollPageViewerVotes`) | viewer W8 → W1 |
| 5 | Head's og page read after the gate, in 2 waves | page.md §10, §4 rule 2 | started in the first wave (`startOgPage`); the CTA config a column of its poll statement (`getPublicPollWith`, 2026-10-22; side by side before) | head W7 → W1; 2 statements → 1 |
| 6 | A failed gate throws in every region (page error) | page.md §2 ("a failed read is never a 404"; degrade) | `SectionErrorBoundary` per region; minimal head without `noindex` | a blip costs the card, not the page |
| 7 | A miss held `seconds` | caching.md §1 (`MISS_LIFE`) | `cacheLife(MISS_LIFE)` | a missing poll's 404 survives a prerender |

**The bundle map.** Every read is one statement keyed by the slug, started once per request by
`startPageReads` (`_lib/firstWave.ts`, called by `generateMetadata` and every region):

| Read (tier) | Service | Regions | Statement |
|---|---|---|---|
| gate (daily) | `getPublicPoll` (`pollBySlugCached`) | head, subject line, card, the 404 | `pollsBundle(where slug)`: the poll with its subject joins, its options, its newest real votes (faces) |
| related (daily) | `listRelatedPolls` (`relatedPollsCached`) | related polls | `pollsBundle(where same subject as the slug's poll, not it)`, top 3 |
| og page (entity) | `resolvePage` poll (`startOgPage`) | `og:image` | `pollsBundle(where slug)` with the CTA config as one more column (`getPublicPollWith`): 1 statement (2 side by side before 2026-10-22) |
| live (per request) | `countPollPageVotes` (`loadPollLive`) | live hole | counts of the slug's poll and its top 3 related (`pollPageIds`), options aggregated |
| viewer (per request) | `getPollPageViewerVotes` (`loadViewerVotes`) | viewer hole | the viewer's votes on the same ids |

`pollsBundle` is the one builder of every public poll read (the board, a subject's polls, a poll by
slug, the related polls), so the board and the share cards also read in one statement.
`pollWaves.pglite.ts`: **1 wave signed out and signed in; the page's own first wave 4 statements
signed out, 5 signed in** (5 and 6 before the og page's CTA config joined its poll statement,
2026-10-22; plus 1 layout statement, cached instance-wide). Parity: `pollBundles.pglite.ts` against
the frozen `_oracle/polls.ts`, both drivers; the og page against `_oracle/shareOgPages.ts`
(`shareCards.pglite.ts`, both drivers).

**Reveal order** (`pollReveal.pglite.ts`, signed in, round trips set apart in two opposite orders):

| Region | Awaits | Completes (gate 500 / related 1100 / live 1700 / viewer 2300 ms) | (reversed) |
|---|---|---|---|
| Head, subject line, card, the card's fit | gate | 515 | 2301 |
| Related polls, their fit | related | 1116 | 1717 |
| Live numbers | live counts | 1730 | 1117 |
| Viewer votes | viewer's votes | 2324 | 524 |

**Behaviour differences.**
- The live counts and the viewer's votes cover the slug's poll and its top 3 related polls as ranked
  now, not the related polls of the cached page (a poll that entered or left the top 3 within the
  day: its card keeps the cached count).
- A poll whose subject does not resolve to a name (a nominee with none) shows no related polls, as
  before, but its live and viewer reads still carry those polls' numbers (nothing reads them; the
  statement does not repeat `resolvePoll`'s display-name rule).
- A live count's options are listed by position (the old read had no order); the cards look them up by id.
- A failed gate: the card shows "This poll couldn't load", the subject line and JSON-LD render nothing,
  the related polls and counts render; the head is "Poll | dLogos" with the real canonical, indexable.

**Skeleton fit** (`_lib/pollFit.ts`, page playbook §5). Before, the card's bone was a fixed 336 / 362 px
and the related polls' a fixed row of 300 px cards. On the demo's top poll (4 options), the card landed
52 px taller and the footer 151 px (1440) / 206 px (390) lower. Now both use the board's card shape
(`../_lib/boardFit.ts`: the fixed part from the options, the subject row and a decided poll's outcome;
the question's lines in CSS from the card's width). The question's width is measured with `textFit`
(Author 500, 20 px) instead of the board's 8.25 px a character. Two no-space fits, each on its own read:
`CardFitRegion` (the gate: `--sk-pw`, `--sk-pa`) and `RelatedFitRegion` (the related read: the count,
each card's shape, `--sk-d-related: none` for none). Both are under 500 B, so they sit inline on the
saved page. `pollFit.test.ts` pins the busiest fit under the limit.

`check:skeletons`, demo `next build` + `next start` (DEMO_STRICT), the top poll (4 options, 3 related), the
speaker poll and the nomination poll (none related), signed out and signed in as Maya (who voted):

| Top poll | 1440 out | 390 out | 1440 in | 390 in |
|---|---|---|---|---|
| Before: card (skeleton → final) | 336 → 388 | 362 → 388 | 336 → 388 | 362 → 388 |
| Before: footer moved | 151 px | 206 px | 151 px | 206 px |
| After: every region (card, related, subject, footer) | 0 px | 0 px | 0 px | 0 px |

The other two polls fit at 0 px too (the related section hidden). CLS is 0 signed out. Signed in it is 0.0003 to 0.0016 at 1440:
the shell's top-bar viewer chrome (`div.ml-auto.flex`), the same 0.0003 the nomination page's runs show;
none of this page's regions move.

**Numbers:** measured at the end, across all pages, by the coordinator.

### Footer payload (2026-10-14)

Local `next build` + `next start`, signed out; flight = the inline RSC text; footer copies = `data-site-footer` in the flight; brotli of the HTML at quality 11. Cause and fix: `docs/features/site-footer/architecture.md`. `/polls` is resumed, so its document holds two payloads (`cachedNavigations`, accepted): the second carried 3 of the 6 copies before, 1 of the 2 after.

| `/polls` | Before | After |
|---|---|---|
| HTML raw / brotli | 1,123 / 34.5 kB | 523 / 32.0 kB |
| Flight (both payloads) | 895 kB | 358 kB |
| Footer copies in the flight (in the HTML) | 6 (1) | 2 (1) |
| Lighthouse mobile, median of 3 (score, LCP, TBT, CLS) | 72, 5.56 s, 285 ms, 0 | 76, 5.17 s, 291 ms, 0 |

### The viewer's own state: server viewer holes (PR 12)

- The live hole reads only the current counts (`profileId: null`). "Your vote": on a poll's page,
  its viewer hole (`ViewerSlot id="votes"`, `page.tsx`) reads the viewer's votes for the poll and
  its related polls on the server and publishes them (`PublishViewerVotes`); on `/polls` (built at
  deploy) `PollViewerVotes` calls `loadPollViewerVotes` once the shell's viewer is signed in (asked
  only when the hint says so). Until the votes are known a card hides its vote state from a
  hinted signed-in visitor (`viewerPending`, `islands/liveNumbers.ts`), never the signed-out one
  first.

### Architecture v2 (PR 11, 2026-10-10)

Tier: **daily** for the board, a poll and its related polls (`app/_shared/sections/polls/reads.ts`:
`services/polls` `db.ts` on Drizzle, its Supabase functions as the fallback); **live** for the
counts and **viewer** for the signed-in fan's own votes, read per request in one no-space hole per
page that hands its numbers to the cards (`PublishPollNumbers`, `liveNumbers.ts`). The vote is the
`votePoll` Server Action (the route's identity rule and 30/min limit, `polls.voted` captured on the
server when recorded, the settled counts returned); the card shows it at once with
`useOptimistic`. The permalink stays at `/polls/[slug]` (polls are addressed by slug);
`generateMetadata` 404s a missing poll, `generateStaticParams` is `SAVED_PAGES.poll`, picked at
build: the most-voted open poll, else the most-voted decided one (`readPublicPolls`, the board's
order), else the not-found sample (caching playbook §4).

| Region | Tier | Fallback | In the saved HTML |
|---|---|---|---|
| `/polls` board (`polls-board`) | daily | the toolbar in the board's own markup (label bones), a card bone per poll in the board's grid, fitted to the build's polls ("Board skeleton fit") | yes |
| `/polls` board skeleton fit | daily | none (a `<style>`, no output) | yes, inline |
| `/polls` live numbers | live + viewer | none (no output) | no |
| Permalink JSON-LD + page view | daily | none (no output) | yes |
| Permalink subject line (`poll-subject`) | daily | a text bone per line | yes |
| Permalink card (`poll-card`) | daily | a card-sized bone | yes |
| Related polls | daily | heading and three cards | yes |
| Permalink live numbers | live | none (no output) | no |
| Permalink viewer votes (`ViewerSlot id="votes"`) | viewer | none (no output) | no |

| | Before (PR 10 tip) | After |
|---|---|---|
| `next build` | `/polls` `ƒ`; permalink per request | `/polls` `◐` (1d); permalink `◐`, one poll saved at build (1d) |
| First-load JS (raw / gzip) | index 1,017 / 319 kB; permalink 996 / 313 kB | index 981 / 307 kB; permalink 959 / 301 kB |
| Built HTML (`/polls`) | none | 127 kB |
| First byte (browser / Googlebot / GPTBot / Twitterbot) | — | index 8 / 5 / 43 / 39 ms; permalink 8 / 4 / 31 / 26 ms (whole document 0.3 s for the bots: the live hole) |
| Missing poll | 404 | 404 for GPTBot and Twitterbot; 200 + `noindex` for a browser and Googlebot |
| Signed-out vote (`next start`, staging) | browser POST to the route | the card turns `voted` and the count goes 1 → 2 in 73 ms (optimistic), settles at 2 from the action; a reload shows 2 from the live hole |
| `check:skeletons` 1440 / 390 | — | every region within 4 px (board, subject, card); CLS 0 / 0 |

One anonymous vote was recorded on staging's poll `what-should-adam-marblestone-bring-to-the-table-d99d9e`
by this check.


### The filter row wraps (2026-10-15)

At 768 px signed in (the sidebar takes 64 px) the category pills, Filters and the sort shared one
line: the pill row, a scroller with no visible bar, shrank to two pills and the third was cut off
at the Filters menu. Filters, the sort and Clear are now one group (`.filterEnd`) and the row wraps
at every width (it did on phones only): when the pills do not fit beside the group, the group
moves under them, right-aligned, and the pills get the full width. One line at 1440 as before;
phones unchanged (pills, then Filters, then the sort). The board's skeleton draws the toolbar in
the same markup with bones for the labels, so it wraps where the board does (its card area is
7.25 px shorter: the old fixed-height toolbar bone was that much short and the card area made up
for it).

### Board skeleton fit (2026-10-15)

The board's skeleton used to be a card area of fixed height per side of `md` (the reference board
at three columns and at one), so between 768 and about 1,100 px (one or two columns) the board
landed 376 px (768 and 1024) to 1,696 px (768 signed in, one column beside the sidebar)
taller than it. Now `BoardSkeleton` draws a bone per poll the board can hold (`POLLS_BOARD_LIMIT`,
48) in the board's own `.grid`, so the columns and rows are the board's at every width, and each
bone is as tall as its card (`_lib/boardFit.ts`, `.skGrid` / `.skSlot` / `.skSlotBone` in
`polls.module.css`):

- **A card's height** is a fixed part (`--a`: the head row, n options, the rule and foot, a decided
  poll's outcome) plus its question in 26 px lines. The question's lines come from the column's
  width in CSS: each slot is a size container, and the bone adds a line when the card (`100cqi`) is
  narrower than `--w`, another when twice its width is under `--w + 40 px` (clamp steps, no
  division). `--w` is guessed from the question's length (8.25 px a character), the way the podcast
  fit guesses its lines; on the reference board it gives every card's line count right at every
  width measured (360 to 1,920, signed out and in). Rows take their tallest bone, as the cards do.
- **The fit** (`BoardFit`, a no-space boundary before the page root, from the same daily read as
  the board) writes the poll count (`--sk-n`; slots past it take no space), the empty state, and
  each card's `--w` / `--a` where they differ from the reference board, in board order while the
  rule stays under React's 500 B inline limit (cards past that, on a board of about 30 polls or
  more, keep the typical shape). Built at deploy, so the rule is inline in the saved HTML.

Why this over CSS alone or bones with text: the column count is CSS (the same grid), but a card's
height depends on its question's wrap, which only the data knows; a skeleton with the questions'
text would be a list rendered from the data (page playbook §5), and per-width heights cannot fit in
500 B, so the fit carries one width per card and the CSS does the wrap at any column width.

`check:skeletons`, `next start`, staging (eight polls), signed in = the identity cookie of a real
profile + the hint:

| Board height (skeleton → final) | 390 | 768 | 1024 | 1440 |
|---|---|---|---|---|
| Before, signed out | 3,384 → 3,384 | 1,434 → 1,810 | 1,388 → 1,765 | 1,388 → 1,388 |
| Before, signed in | 3,384 → 3,384 | 1,434 → 3,130 | 1,388 → 1,765 | 1,388 → 1,388 |
| After, signed out | 3,384 → 3,384 | 1,810 → 1,810 | 1,765 → 1,765 | 1,388 → 1,388 |
| After, signed in | 3,384 → 3,384 | 3,130 → 3,130 | 1,765 → 1,765 | 1,388 → 1,388 |

Every region within 0 px after (board and footer strip), CLS ≤ 0.0003. Staging's board is the
reference, so the build's fit is empty; the variables were checked by injecting fits for other
boards into the held skeleton (three polls, ten polls, none: the expected rows and the empty line).

### Signed-in vote walked (2026-10-14)

Local `next start`, clean build, staging data, the identity cookie of the seeded `test@dlogos.xyz`
profile + the hint, poll `which-cause-should-elon-musk-fans-back-d8175a` (open, no votes before):

- **Vote:** a tap on "Open-source infrastructure" showed the voted card 51 ms later (option
  checked, 100 %, 0 → 1 vote, "Your vote is in", options disabled); the action answered
  `recorded: true` with the settled counts, and the card stayed. No toast on success: the reveal
  and "Your vote is in" are the feedback.
- **Readback:** a reload shows the vote from the viewer hole; `/polls` shows it after
  `loadPollViewerVotes`.
- **A second vote:** the voted card is disabled (a tap sends nothing). A card that could not know
  (a tab opened before the vote, simulated by answering the viewer-votes read with `{}`) sends it;
  the server keeps the first (`recorded: false`) and the card swaps to it. It did so silently;
  fixed: it now toasts the action's "You had already voted in this poll." (`usePollVote`, tested).
- **Un-vote:** the UI has none, and nothing was deleted. The walk left one vote on staging: profile
  `4cd44f80-…` (test@dlogos.xyz) → option "Open-source infrastructure"
  (`509464df-0c42-42cb-8ea4-1a030903fc8e`) on the poll above.
- **React #418 on both poll pages, fixed:** `PollCard`'s opened date was formatted in the
  runtime's zone; the server (UTC on Vercel) printed "Aug 11, 2026" for a poll opened at 18:55 UTC,
  a browser in UTC+6 "Aug 12". The date is pinned to UTC. Before (local, browser zone ≠ server's):
  `/polls` 4–5/5 loads, a poll page 4/5; after: 0/5 on each, desktop and phone, signed out and in,
  UTC, Dhaka and Los Angeles. What the console still shows is environment only: the Vercel
  Analytics script 404 under `next start`, and the footer strip's dead upstream avatars through
  the image optimizer (404/504).
- Screenshots 1440 and 390, light and dark, of the voted poll and `/polls`: checked.

### Data path check: `/polls` (2026-10-21, page.md §19)

Re-verified on develop c5fd003dc; complies, no code changed. The board (`pollsBoardCached`, daily tier, built
at deploy) is the page's one region; the live hole (`loadBoardNumbers`: the board's current counts) awaits
the board's ids from that cached read, which a request answers from the saved page, so per request it is one
read; the viewer's own votes load in the browser (`PollViewerVotes`, hint-gated). `/polls/[slug]` is its own
page job (perf/poll-data-path).

**2026-10-22: the live hole by the board's rule.** `loadBoardNumbers` no longer awaits the board: it reads
`countPollBoardVotes(db, 48)` (`services/polls`), the board's top 48 public polls by votes then newest selected
inside the counts statement (`boardIds`, the same `publicStatus` and `pollOrder` as `pollsBundle`). One wave even
when the board's deploy read failed and is read again per request (before: the board's statement, then the counts).
Within the day the live top can differ from the built board: a card it no longer holds keeps its built counts, and a
poll that entered it has counts nothing renders. The viewer's own votes (`PollViewerVotes`) moved into the board's
region and ask for the board's polls (they used to take the counts' keys), so a card that left the live top keeps its
vote state; they also start at hydration instead of after the hole. Parity: `countPollBoardVotes` equals the old
counts over the old board's ids, top 48, 7 and 1 (`pollBundles.pglite.ts`, both drivers); the hole answers with the
board's read never answering (`app/(app)/polls/_lib/__tests__/loaders.test.ts`).

## Tech debt

### [S4][gap] Live and viewer reads carry an unnamed subject's related polls (2026-10-21, accepted)

A poll whose subject does not resolve to a name (a nominee with no first, last or user name) shows no
related polls, but `pollPageIds` (by the slug, in SQL) still selects them, so the live and viewer holes
read a few numbers nothing renders. Repeating `entityDisplayName` in SQL would be a second copy of the
rule; the cost is a few rows on a data state that should not exist. `pollBundles.pglite.ts` pins it.

### [S4][ux] The /polls board's skeleton fit guesses question widths by length (2026-10-21)

`boardFit.ts` sizes a board card's question at 8.25 px a character; the poll page's fit (`pollFit.ts`)
measures it with `textFit`. Moving the board to `measuredShape` makes one rule for both; it needs the
reference board's real questions for its defaults (`BOARD_REFERENCE` holds only their lengths), so it
waits for a board change that re-measures them.
