# /for-hosts

_/for-hosts — "For Shows & Hosts"_

## Architecture

**Status: Built** (2026-10-06, branch `feature/podcasters-shows`). The host-facing landing, rebuilt
from the Claude Design export "Node Pages dLogos Shows": dark end to end, the site nav in its dark
tone (signed out), the site footer, two canvases, and live data wherever the design showed a sample. Replaces the delphi
`/podcasters` copy described in [content-pages-app-router.md](content-pages.md); the
Pages twin (`legacy/pages-router/pages/podcasters.tsx`, `components/podcasters-delphi/`) is untouched.

**Renamed 2026-10-20.** The page was `/podcasters` ("For podcasters" in the footer); it is now
`/for-hosts` ("For hosts" in the footer, "Hosts" in the site nav's "Who it's for"), and
`next.config.js` sends `/podcasters` here with a permanent redirect. Internal names keep the old
word: the analytics events (`podcasters_v1:*`, `podcasters:*`), `PAGE_SEO.podcasters`,
`lib/podcasters/`, the claim dialog's `podcasters` mount and the wall's `public/podcasters/wall/`.

### Design pillars

1. **Standalone, with the site nav and footer.** The page lives in `app/(standalone)/for-hosts/`.
   Its top bar (`app/(standalone)/_components/PersonaNav.tsx`, shared with /for-guests) is the
   site nav in its dark tone for signed-out visitors (`<SiteNav tone="dark" placement="overlay">`,
   fixed over the hero) and the design's own header for signed-in ones (the site nav is
   signed-out chrome). It mounts the shared site footer (`app/_shared/sections/siteFooter`)
   inside its `.dark` root, so the footer takes its dark palette for every visitor. Under the
   `(app)` shell the signed-out nav is light paper and the footer is light too (dark mode is
   signed-in only); production's Pages route also rendered `/podcasters` without the app shell.
2. **Live where the design showed a sample, labelled where it cannot be.** The "Top requests"
   board (each row led by the latest public voter on that nomination), the faces on both canvases,
   the closing canvas's questions, the directory size and the search are live. The wall of shows
   and the "Try" chips are real shows from a committed snapshot (see Image budget). Two panels
   stay illustrations and carry an "Example" chip: the guest card's "her followers vs your
   listeners" split (nothing records which audience a vote came from) and the sponsor card
   (sponsorships are not live).
3. **No invented attribution.** A real fan's photo appears only where it is true: on a nomination
   that fan voted for in public, named by first name and last initial (`shortName`). Real fan
   questions appear unattributed. Staff accounts and the house account never stand in for fans.
4. **Built at deploy.** No read depends on the viewer or the request: every read is `"use cache"` +
   `cacheLife("deploy")`, so `next build` renders the whole page (`◐`, 30 days) and the CDN serves
   it until the next deploy. Signed-in state for the page view is read in the browser.
5. **Server markup, three islands.** Everything is server HTML except the two canvases, the show
   search and the page effects. Only the search loads with the page; each canvas is server-rendered
   empty and its code loads as it nears the viewport (`islands/lazy.tsx`, the shared `Deferred`).
6. **The show search is the hero's call to action.** A wide search bar sits centred under the hero
   copy, above the fold at every width (2026-10-07; it replaced the hero's two buttons and the
   paper "Your show already has a page." section further down). `#find` now lives on the hero, so
   every "Find your show" link scrolls back to the bar and focuses it. Results open as a panel over
   the page below the bar (absolute, so the hero never reflows): once per opening the bar scrolls
   to just under the nav if the panel would run off the screen, the panel is capped at the screen
   height and scrolls inside itself on phones, and it closes on Escape (keeping the query) or an
   outside click and reopens on a click, focus or ArrowDown. Booking a call moved to the note under
   the bar (surface `hero`).

### Key considerations

- **Photos rot** (g209), so every face is HEAD-checked inside the cached read before the page uses
  it. A ring whose photo still fails keeps its initials. A finder result's plate is the shared
  `ShowArtwork` on its dark palette (`SHOW_TILE_ON_DARK`). The wall keeps plain `<img>` covers: they
  are committed files, and 119 tiles through the optimizer would break the image budget below.
- **Image budget.** The project's Vercel Firewall rate-limits `/_next/image` to **200 requests per
  10 seconds per visitor** (50 until 2026-11-05) (IP + JA4; rule "Rate limit image optimizer requests"). Past that every
  image answers 429 and stays broken. The first build asked for ~155 at load (119 wall covers + the
  canvases' faces). Now:
  - The wall's 119 covers are a committed snapshot, `_lib/wallShows.ts` + `public/podcasters/wall/`
    (192px and 96px WebP, ~880 KB), served as static files with no optimizer and no request-time
    checks. Refresh: `node scripts/podcasters/snapshot-wall.mjs` (reads production's public API:
    most-nominated shows, then most popular).
  - The closing canvas fetches its faces when it nears the screen (`fieldKit.whenNear`), and both
    canvases retry a failed face once, 11 s later, when the window has reset.
  - The site footer's orbiting faces never re-request a picture that failed (it used to cycle the
    queue: ~2,500 requests in 8 s under a 429, locking the visitor out of every image), and a
    failed slot is refilled by the swap timer, one per 3.2 s tick, not at once.
  - Result: 26 optimizer requests at load, about 70 more spread over a full scroll.
- **Errors are never cached:** each cached body holds a failure or an empty answer for seconds
  (`usable` over `nullOnFailure`, caching playbook §1); the degrade-to-empty fallback sits outside
  the cache.
- **The search bar is outside `[data-hero-copy]`** on purpose: the hero canvas fits the orbit beside
  the copy's text lines only, so the bar spanning the width below never pushes the orbit off.
  `.hero` no longer clips its overflow and `.heroInner` sits above the wall (z-index 3), or the
  results panel would be cut at the hero's bottom edge or painted under the next section.
- **The orbit must never sit on the headline.** The hero canvas measures the copy's text lines
  (their `Range` rects, not the 720px copy box) every half second and fits the orbit into the free
  region beside the copy, or above it below 880px; it eases toward a new fit and snaps on resize.
- **Charts grow when they come into view.** `ShowsPageEffects` arms the `[data-grow]` blocks that
  start below the fold and an IntersectionObserver releases each one. Nothing is armed without JS,
  under reduced motion or in a hidden tab, so the default is the full chart.
- **The claim dialog portals to `<body>`**, outside the page's `.dark` root, so `<html>` carries
  `dark` while the page is mounted (the dialog's tokens are `explore.module.css`'s dark set, the
  same palette as this page).

### Components and files

| Piece | File | Notes |
|---|---|---|
| Route, metadata, JSON-LD (breadcrumbs, FAQPage) | `page.tsx` | built at deploy, frame first; dark viewport |
| Copy | `_lib/content.ts` | the design's copy; register pinned by `_lib/__tests__/content.test.ts` (d7) |
| Reads | `_lib/loaders.ts` | top nominations → guests + requests, fans, asks, directory total; deploy tier |
| Wall snapshot | `_lib/wallShows.ts`, `public/podcasters/wall/`, `scripts/podcasters/snapshot-wall.mjs` | 119 committed covers at two sizes; `_lib/__tests__/wallShows.test.ts` pins that every file exists |
| Show search | `_lib/actions.ts` | `findShows` Server Action: the podcast search service + each hit's votes and guests over every signature, private ones included (`services/discovery` (showcase) `countPodcastActivity`; the fallback on the service role), one round trip, the route's 60/min limit |
| Figures as data | `_lib/visuals.ts` | wall schedule, attention bars, `letterInitials`; tested |
| Sections | `_components/sections.tsx`, `shows.module.css` | server markup; mobile layout at 640/720px |
| Canvases | `islands/HeroField.tsx`, `islands/CloseField.tsx`, `islands/fieldKit.ts`, `islands/lazy.tsx` | load late (`Deferred`); loop pauses off screen / hidden tab; one still frame under reduced motion; photos through `/_next/image` |
| Search | `islands/ShowFinder.tsx` | `findShows`; the shared `ClaimDialog` loads on "Claim it" (its counts and the email inquiry are Server Actions, `app/_shared/islands/dialogs/claimActions.ts`) |
| Effects | `islands/ShowsPageEffects.tsx` | PostHog init, page view, `<html>.dark`, Cal tracking, `#find` focus, chart grow-on-view |
| Site footer | `app/_shared/sections/siteFooter/SiteFooter.tsx` (shared) | dark through the page's `.dark` root; its own deploy-tier reads and `FooterEffects` tracking |

```mermaid
flowchart LR
    subgraph reads["_lib/loaders.ts (use cache, deploy)"]
      N[top nominations] --> G[guests: faces, HEAD-checked]
      N --> R[requests: + latest public voter with a live photo]
      F[fans: recent public voters, staff excluded]
      Q[asks: short user-filed questions]
      D[directory total: services/discovery]
    end
    reads --> P[page.tsx, built at deploy]
    W[wall: committed snapshot<br/>public/podcasters/wall] --> P
    P --> H[HeroField canvas] & C[CloseField canvas] & S[ShowFinder] & SF[site footer, dark]
    S -->|Server Action| A[findShows]
    S -. next/dynamic .-> CD[app/_shared ClaimDialog]
```

### Analytics

`podcasters.pageView` (props `source`, `user_signed_in`, `user_id`); `podcasters.podcastSelected`
with `action: "view_page" | "claim"` and `surface: "find_your_show"`; `podcasters.bookDemo` with
the link's surface (`header` and `header_mobile` for signed-in visitors, `hero`, `sponsors`, `get_started`, `close`,
`no_match`, `search_error`) or the dialog's (`claim_modal`). See
[analytics-events.md](../analytics-events.md).

### Trade-offs, strengths and weaknesses

- **Real numbers are small in places.** "Top requests" ranks real nominations by fan votes, so
  its bars are honest even when the gap between first and fourth is large. The design's question
  board was swapped for nominations because question upvotes on the platform are still in single
  digits.
- **Two figures in the problem section have no source** in the design (`~18K` new podcasts in
  July 2026, `<1%` reaching an audience). Kept verbatim; they need a source or a cut before the
  page is promoted.
- **The sponsor example shows real brands' logos** (Strike, River, from `public/logos/sponsors/`)
  and, beside them, an open "Your brand" slot drawn as the nomination page's dashed plate
  (`SPONSOR_EXAMPLE.openSlot`). Labelled "Example"; confirm the brands are comfortable with it
  before production.
- **Search fuzzy-matches everything** (Elasticsearch), so the "nothing matches" notice appears
  only when search falls back to the database. Pre-existing search behaviour.
- **Strengths:** no client data library, no new table or RPC, every read degrades on its own,
  server-rendered HTML for crawlers, canvases that cost nothing off screen.
- **Weaknesses / next:** the Server Action has no rate limit (it reads five indexed counts per
  call); a cache refresh sends up to 120 HEAD requests for faces every 30 minutes; the wall is only
  as fresh as its last snapshot. Both are in
  docs/tech-debt.md (2026-10-06).

## Working notes

### Architecture v2 (PR 11, 2026-10-10)

Tier: **deploy** (`◐`, 30 days). Shared by the five persona pages: the reads go through `services/discovery` (rankings,
totals, exact counts) and `services/discovery` (showcase) (recent public voters, a nomination's voters, fan
questions and topics, vote comments, speaker totals and categories, a show's activity), reached
through `app/_shared/lib/{discovery,showcase}.ts` (Drizzle). Photos and artwork are HEAD-checked once per
build (`_audience/media.ts`) and render from their source URL (no image proxy). `PersonaNav` reads
no request data: both bars are static and `html[data-auth]` picks one; `AuthHintCheck` (one boolean Server Action, `loadSignedInAction`, after hydration, only when the hint says signed in) corrects
the hint (no space). Every read is `"use cache"` + `cacheLife("deploy")` inside `createDeployRead`
(a read that fails during the build turns its region into a per-request hole instead of baking an
empty one).

| Region | Tier | Suspense fallback | In the built HTML |
|---|---|---|---|
| Frame (hero copy, wall, problem, gains, guests, sponsors, stages, FAQ, close copy) | static | none needed | yes |
| Hero canvas (guests, fans) | deploy | the same `<canvas>` before its first frame (absolute) | canvas data in the island props |
| Show search (directory count) | deploy | the same search with the count-free note | yes |
| "Top requests" (`podcasters-requests`) | deploy | the panel with four rows of bones, ask lines at the reference rows' length | yes |
| "Get started" live link | deploy | the same link to `/explore` | yes |
| Closing canvas (fans, guests, asks) | deploy | the same `<canvas>` | island props |

| | Before (PR 10 tip) | After |
|---|---|---|
| `next build` | `ƒ` | `◐`, 30d |
| First-load JS (raw / gzip) | 1,028 / 322 kB, 24 chunks | 998 / 314 kB, 23 chunks |
| Built HTML | none | 175 kB |
| First byte (browser / Googlebot / GPTBot) | — | 9 / 25 / 61 ms |
| `check:skeletons` 1440 / 390 | — | every region within 0 px; CLS 0 / 0 |


### Lazy islands (2026-10-14)

Both canvases load through the shared `Deferred` (the hero as soon as it is on screen: waiting for `load` measured worse). Measured on local `next start` against the base (`arch/pr19-final` at d07945a8f), mobile
Lighthouse interleaved base/after, median of 3:

| | Before | After |
|---|---|---|
| First-load JS (raw / gzip) | 1,070 / 334 kB, 25 chunks | 1,056 / 328 kB, 24 chunks |
| Lighthouse (score, TBT) | 47, 3,410 ms (runs 2.2 to 10.7 s) | 43, 1,764 ms (runs 1.7 to 5.8 s) |
| `check:skeletons` 1440 / 390 | every region within 1 px; CLS 0 | every region within 1 px; CLS 0 / 0 |

The hero canvas dominates TBT and is noisy on both sides; no regression beyond the noise.

## Tech debt

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

### [S2][bug] `/_next/image` is rate-limited per visitor (2026-10-07; 50 → 200 per 10 s on 2026-11-05)

The project's Vercel Firewall has an active rule, "Rate limit image optimizer requests": path
prefix `/_next/image`, 50 requests per 10 s (200 since 2026-11-05), keyed on IP + JA4, fixed window. It counts cache hits
too, and past the limit every image answers 429 and stays broken (nothing retries). Any page that
asks the optimizer for more than the limit's worth of images in its first seconds breaks for real visitors while
looking fine on localhost and in the dev server, where no firewall runs. Found when the first
`/podcasters` build asked for ~155 at load: on testnet most of its wall came back 429.

- Fixed: the site footer's constellation (`app/_shared/sections/siteFooter/islands/Riders.tsx` and
  the Pages copy `components/footer/Constellation.tsx`) used to swap a failed picture for the next
  one in its queue and wrap round to the failed ones, firing ~2,500 requests in 8 s and keeping the
  visitor rate-limited on every page. A failed picture is now never asked for again, and its
  slot is refilled by the swap timer one tick at a time.
- Fixed: `/for-hosts` serves its 119-cover wall as committed static files and defers its closing
  canvas's photos (26 optimizer requests at load).
- Owed: audit the other image-heavy pages (`/explore`, `/podcasts`, `/speakers`, nomination pages
  with long supporter lists) for their optimizer count in the first 10 s (count with Playwright by
  routing `/_next/image` and aborting). Large grids want pre-sized static files, a sprite, or
  deferred loading; and whoever owns the rule should decide whether 50 is the right number.

### [S2][bug] `/podcasters` renders outside AppLayout, so it inherits no app chrome (2026-08-10)

`legacy/to-port/_app.tsx`'s `isLandingPageNoAuth` list (`/for-fans`, `/podcasters`, `/about-us`,
`/podcasts/nominate` when logged out, plus the podcastshaper brand) returns
`<>{children}</>` — **no `AppLayout`**. Consequences worth knowing before editing any of
those pages:

- Anything gated in `AppLayout` is simply absent: the `<Toaster />`, the global
  `<AppFooter />`, `DelphiNavChrome`, the `#app-scroll-container`, `OnboardingFlow`.
  A route-list entry added to `AppLayout` for one of these paths is **dead code**.
- This was a live silent failure until now: the previous `PodcastersPage` called
  `toast()` from `@/components/ui/use-toast` on its claim-flow validation and error
  paths, and with no `<Toaster />` mounted **nothing ever rendered** — the user got no
  feedback on a failed claim submit. Fixed by mounting `<Toaster />` inside the page.
  `/for-fans` and `/podcasts/nominate` should be checked for the same pattern.

Suggested fix: either fold these routes into `AppLayout` behind a `chromeless` prop, or
give them one shared `LandingChrome` wrapper, so "which chrome does this page get" has a
single answer instead of each page re-mounting pieces by hand.

### [S3][cleanup] /for-guests copies /for-hosts' page system (2026-10-06)

- `app/(standalone)/for-guests/` copies from `/for-hosts`: the base of the stylesheet (tokens,
  buttons, header, hero, marks, the paper search section, FAQ), the canvas loop (`fieldKit.ts`),
  the loader helpers (HEAD checks, face URLs, the fan filter) and `letterInitials`/`formatWhole`.
  Fold both pages into one `app/(standalone)/_audience/` module (one shared CSS module, the chrome,
  the kit, the server helpers) once `/for-hosts` is reviewed; each page keeps only its sections.
- `app/(standalone)/_audience/` now exists (2026-10-06, with `/for-beneficiaries`): the canvas kit
  (`fieldKit.ts`), the server helpers (`media.ts`) and `format.ts`. `/for-beneficiaries` imports
  them; `/for-hosts` and `/for-guests` still carry their own copies, so switch them over. The base
  stylesheet is now copied three times (`beneficiaries.module.css` too); fold it into one shared
  CSS module at the same time.
- `/for-beneficiaries` has no lead form: the design's "Tell us about your cause" form had nowhere
  to post. When the sponsors page's inquiry table lands, give causes the same capture.
- The speaker search gate (`for-guests/_lib/search.ts`) works around Elasticsearch ranking unrelated
  high-follower speakers first (fix in review, PR #2190). Keep the gate after that merges; drop the
  over-read (12 fetched, 5 shown).
- `loadSpeakerFacts` (`for-guests/_lib/actions.ts`) has no rate limit. It reads at most five cached
  speaker counts per call; add a limit if it gets abused.
- `/sponsors` (2026-10-07) copies the same base again (tokens, buttons, header, hero, marks, FAQ),
  a trimmed `fieldKit.ts` and `letterInitials`/`formatWhole`/`shortName`. Fold it into the same
  module.

### [S3][gap] /for-hosts: open items from the launch (2026-10-06)

- Two problem-section figures have no source in the design: `~18K` new podcasts in July 2026 and
  `<1%` reaching an audience (`app/(standalone)/for-hosts/_lib/content.ts`, `FACTS`). Source them
  or cut them.
- The sponsor example shows the Strike and River logos (`public/logos/sponsors/`), labelled
  "Example". Confirm the brands are fine with it.
- `loadShowActivity` (`_lib/actions.ts`), the Server Action behind each search hit's fan line, has
  no rate limit. It reads at most five indexed counts per call; add a limit if it gets abused.
- Faces are HEAD-checked when a cached read refreshes: up to 120 requests every 30 minutes. Fine at
  this cadence; worth a shared "image still loads" cache if more pages adopt the pattern.
- The wall of shows is a committed snapshot (2026-10-07, `_lib/wallShows.ts` +
  `public/podcasters/wall/`), not live, because of the image rate limit below. It drifts from the
  real rankings until someone re-runs `node scripts/podcasters/snapshot-wall.mjs` and commits.

### [S3][cleanup] App Router site chrome (F5) leftovers (2026-09-29)

- ~~**Signed-in `/podcasters` and `/about-us` wear the app shell**~~ Resolved 2026-10-06 by making
  both standalone (`about-app-router.md`, `podcasters-app-router.md`). The original note: (sidebar + top bar). Production
  bypasses `AppLayout` there: `/podcasters` keeps the delphi nav (Sign in hidden), `/about-us`
  the legacy `Navbar` + `LandingLayout`. Fix: a per-path rule in `AppShell` (like
  `NavPlacement`) that mounts `SiteNav` for everyone on `/podcasters` (needs a `signedIn` prop to
  drop Sign in) — not a separate route group, which would remount the shell on every visit; leave
  `/about-us` unless the legacy bar is wanted back.

### [S3][gap] `/for-hosts` analytics wire names predate the naming convention (2026-08-10)

Three of the four events registered under `ANALYTICS_EVENTS.podcasters` keep
non-conforming wire names — `podcasters:podcast_selected`, `podcast:claim_cal_opened`,
`podcast:claim_submitted` — instead of `podcasters_v1:*`. They are now in the registry
(so no call site inlines a literal) but were **not** renamed, because renaming splits the
existing PostHog series. Same situation as `speakers_v2:page_view`. Fix when someone is
willing to migrate the historical insights; until then, do not "tidy" them in passing.
