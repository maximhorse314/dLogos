# /for-guests

_/for-guests — "For guests"_

## Architecture

**Status: Built** (2026-10-06, branch `feature/podcasters-shows`). The guest-facing landing, from the
Claude Design export "Node Pages Guests", cut down to one job: get a guest to their own speaker
page. Same register as [/for-hosts](for-hosts.md): dark end to end, standalone, the
site nav in its dark tone (signed out), the shared site footer.

### Design pillars

1. **Search is the point.** The hero and the close (and, signed in, the page's own phone header)
   jump to "Find your page".
   A result opens the speaker page (`/profiles/<slug>`) or the nominate flow with the person
   already picked (`/nominate?guest=<slug>&back=/for-guests#find`); a search that finds nobody
   offers to start a nomination.
2. **Live where it can be, labelled where it cannot.** Real: the hero's shows (artwork, weighted by
   all-time votes), one speaker page read live (board, totals, questions, latest public voters),
   the "Try" names, the recent fans in the close, the directory size, every search result's
   votes. Two panels are illustrations and say so: the scattered asks ("Examples") and the pitch
   email ("An example pitch with example counts").
3. **No invented attribution.** A question shown under "What fans want asked" was filed by a fan or
   upvoted by one; a seeded question nobody voted for is counted, never shown as a fan's ask. A
   fan's face appears only as a public voter on that nomination; staff and the house account never
   stand in for fans. Photos and artwork are HEAD-checked inside the cached read (g209).
4. **Built at deploy** (`"use cache"` + `cacheLife("deploy")`, `◐`, 30 days); nothing reads the viewer or
   the request (the top bar picks its frame from `html[data-auth]`).
5. **Server markup; islands only where something moves:** the hero canvas, the scattered asks, the
   live page, the pitch toggle, the speaker search and the page effects. Only the search loads with
   the page; the others render their first state on the server (`GatherView`, `LiveView`,
   `PitchView`) and their code loads as they near the viewport (`islands/lazy.tsx`, the shared
   `Deferred`).

### Key considerations

- **Image budget.** The Vercel Firewall allows `/_next/image` **200 requests per 10 seconds per
  visitor** (see [for-hosts.md](for-hosts.md), "Image budget"); past that
  every image answers 429. The hero canvas asks for 22 at load (shows and fans, w=128) and retries
  a failed one once, 11 s later, when the window has reset (`fieldKit.loadSprites`, as on
  /for-hosts). The closing fan row shows the same 14 fans at the canvas's own URLs
  (`spriteUrl`), so the browser already holds them and the row costs no request. Measured on a
  local build: 32 optimizer requests at load, 56 over a full scroll (21 of them the shared site
  footer); only a skim to the bottom inside 10 seconds goes past 50.
- **The top bar is the site nav, dark** (`app/(standalone)/_components/PersonaNav.tsx`, shared
  with /for-hosts). Signed out, the page mounts `<SiteNav tone="dark" placement="overlay">`:
  the site's own nav (Who it's for, Resources, Podcasts, Speakers, Explore, search, Sign in) with
  the landing's dark token set (`.bridgeDark` in `siteNav.module.css`), fixed over the hero, which
  pads for it. Sections jump below it (`scroll-margin-top: var(--nav-h)`). Signed in, the page
  keeps its own header (the vision, For shows, Explore nominations, Book a call), because the site
  nav is signed-out chrome. A sign-in from the bar refreshes the route, which swaps the two.

- **The speaker search needs a relevance gate.** The speaker search service (`findSpeakers`) can rank unrelated
  high-follower people first for a query it cannot match (fix in review, PR #2190): "Ana Reyes"
  returns Elon Musk and Barack Obama. `_lib/search.ts::matchesQuery` keeps a result only when every
  word of the query starts a word of the name or appears in the handle; the action reads 12 and
  returns 5. The action calls the service, which never creates a profile (the route's auto-create
  is the route's own).
- **Which speaker the live card shows.** The people fans asked for on the most shows (votes break
  ties, a live photo first); the first three are read in full and the one with the most
  fan-backed questions wins, so the question panel has something to show. On a quiet database it
  degrades to "N questions on the page, none upvoted yet".
- **The hero is /for-hosts' scene with the roles turned round.** "You" (a gold glass disc) sits at
  the centre, the real shows ride the inner orbit with a thread to you weighted by their votes, and
  real fans ride the outer orbit. Teal votes fly from fans to shows; gold sparks fly from a show to
  you. The orbit is placed from the copy's text lines (not its box), a little left of the free
  band's centre, and re-measured twice a second.
- **Motion stays optional.** Every loop runs only on screen and stops in a hidden tab; under reduced
  motion the asks rest in their counted list, the live card holds still and the canvas draws one
  frame. The pitch turns to the nominated version once by itself, until the reader clicks a tab.
- **Facts are floored, not copied.** The two Change.org petitions show what each page said on
  2026-10-06 ("3,600+", "660+"); the design's SafeMoon CEO petition was dropped (he was later
  convicted of fraud).

### Components and files

All under `app/(standalone)/for-guests/`.

| Piece | File | Notes |
|---|---|---|
| Route, metadata, JSON-LD (breadcrumbs, FAQPage) | `page.tsx` | `PAGE_SEO.forGuests`; dark viewport; in `sitemap-static.xml` |
| Copy | `_lib/content.ts` | register pinned by `_lib/__tests__/content.test.ts` (d7) |
| Live reads | `_lib/loaders.ts` | hero shows, live speaker (board, stats, questions, voters), tries, fans, speaker total |
| Search | `_lib/actions.ts` | `findSpeakers` Server Action: the speaker search service, the relevance gate, each person's votes and shows over every signature, private ones included (`services/discovery` (showcase) `getSpeakerTotals`; the fallback on the service role); the route's 60/min limit |
| Search gate | `_lib/search.ts` | `matchesQuery`; tested |
| Sections | `_components/sections.tsx`, `guests.module.css` | server markup; site footer inside the `.dark` root |
| Islands | `islands/HeroField.tsx` (+ `fieldKit.ts`), `GatherPanel.tsx`, `LivePage.tsx`, `PitchToggle.tsx`, `SpeakerFinder.tsx`, `GuestsPageEffects.tsx`; `islands/lazy.tsx` | the first three load late; their first state is server markup: `GatherView.tsx`, `LiveView.tsx`, `PitchView.tsx` |
| Route exclusion | `next.config.js` (`for-guests$`), `__tests__/nextConfigUsernameRewrite.test.ts` | |

```mermaid
flowchart LR
    subgraph reads["_lib/loaders.ts (use cache, deploy)"]
      T[trending shows, HEAD-checked art] --> HS[hero shows + vote weight]
      N[top nominations] --> L[live speaker: board, stats,<br/>fan-backed questions, public voters]
      N --> TR[Try names]
      F[recent public voters, staff excluded]
      D[speaker total: services/discovery]
    end
    reads --> P[page.tsx, built at deploy]
    HS --> H
    F --> H
    P --> H[HeroField: you, shows, fans] & G[GatherPanel] & LP[LivePage] & PT[PitchToggle] & S[SpeakerFinder] & SF[site footer]
    S -->|Server Action| A[findSpeakers: search, matchesQuery, totals]
    S --> PR["/profiles/slug"] & NF["/nominate?guest=slug"]
```

### Analytics

`forGuests.pageView`, `forGuests.speakerSelected` (`action: "view_page" | "ask_show"`,
`surface: "find_your_page"`), `forGuests.bookCall` (`surface`: `header` (signed in), `hero`, `close`). The live
card's links and "Start a nomination" go out as `landing.ctaClicked`. See
[analytics-events.md](../analytics-events.md).

### Trade-offs, strengths and weaknesses

- **Copies /for-hosts' page system** (the base of the stylesheet, the canvas loop, the loader
  helpers) until both fold into one `app/(standalone)/_audience/` module after /for-hosts is
  reviewed (docs/tech-debt.md, 2026-10-06).
- **The live card is whoever ranks.** It is a real page, so its photo and numbers are whatever that
  person has; on staging that is a small board.
- **The search gate drops typos in a multi-word query** ("micheal saylor" finds nobody). Correct
  spelling is the common case for a person searching their own name.
- **Strengths:** no new table, RPC or route; every read degrades on its own; crawlers get the whole
  page as HTML; the canvas costs nothing off screen.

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
empty one). The page's own format helpers folded into
`_audience/format.ts`.

| Region | Tier | Suspense fallback | In the built HTML |
|---|---|---|---|
| Frame | static | none needed | yes |
| Hero canvas (shows, fans) | deploy | the same `<canvas>` | island props |
| "Your page" lede | deploy | the same paragraph, generic | yes |
| Live speaker page (`guests-live`) | deploy | the page frame (browser bar) over bones at the reference page's height | yes |
| Speaker search ("Try" names, directory count) | deploy | the same search, the "Try" row as bones | yes |
| Closing fan row (`guests-fans`) | deploy | fourteen hexagons over the caption | yes |

| | Before (PR 10 tip) | After |
|---|---|---|
| `next build` | `ƒ` | `◐`, 30d |
| First-load JS (raw / gzip) | 1,044 / 327 kB, 24 chunks | 1,006 / 316 kB, 23 chunks |
| Built HTML | none | 141 kB |
| First byte (browser / Googlebot / GPTBot) | — | 10 / 3 / 45 ms |
| `check:skeletons` 1440 / 390 | — | every region within 0 px; CLS 0 / 0 |


### Lazy islands (2026-10-14)

The canvas, the asks, the live page and the pitch load through the shared `Deferred`. Measured on local `next start` against the base (`arch/pr19-final` at d07945a8f), mobile
Lighthouse interleaved base/after, median of 3:

| | Before | After |
|---|---|---|
| First-load JS (raw / gzip) | 1,051 / 327 kB, 24 chunks | 1,026 / 318 kB, 23 chunks |
| Lighthouse (score, TBT) | 78, 65 ms | 77, 52 ms |
| `check:skeletons` 1440 / 390 | every region within 1 px; CLS 0 | every region within 1 px; CLS 0 / 0 |

HTML +4 kB gzip: the live page and the pitch now cross the RSC payload as server markup.

## Tech debt

_None recorded._
