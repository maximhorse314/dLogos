# /sponsors

_/sponsors — "For sponsors"_

## Architecture

**Status: Built** (2026-10-07, branch `feature/sponsors-page`). The page dLogos sends prospective
sponsors, from the Claude Design export "Logos Sponsors Node Pages" with TJ's review applied.
Sponsorship is the primary way dLogos earns, so the page sells one thing: a brand's name on a live
nomination, at one of three tiers. Same register as [/for-hosts](for-hosts.md) and
[/for-guests](for-guests.md): dark end to end, standalone, the site nav in its dark tone
(signed out), the shared site footer. **Internal since 2026-10-20:** live and on `/links`, but
listed in neither the footer's Company column nor the site nav's "Who it's for" menu.

### Design pillars

1. **Two ways in, one way out.** "Request a sponsor brief" (the form at the foot of the page) and
   "Find a conversation that fits" (the estimator). The estimator ends in the brief, filled in with
   what the buyer picked, so every path ends in one request the team can act on.
2. **One source for tiers and prices.** Slots and starting prices come from
   `lib/nomination/sponsorTiers.ts` (`SPONSOR_TIER_PROMO`, now with a numeric `fromUsd`), the same
   registry the nomination page's sponsor strip and section read. Changing a price is one edit.
3. **Real where it can be, labelled where it cannot.** The placement mockups wear one real
   nomination (its guest, show, live vote count, this week's votes and recent public voters). The
   estimator ranks real live nominations. Sponsors appear only as "Your brand" and "Open slot": no
   company is shown as a sponsor. Campaign figures name their campaigns; the host-read CPM comes
   from one sourced constant (`HOST_READ_CPM`, Libsyn AdvertiseCast, named in the estimator); the
   dLogos CPM is marked an estimate everywhere it appears.
4. **The brief is a Server Action.** No table of its own: `sendSponsorBrief` writes the comment on the
   server from the parsed answers, keeps a row in `feedbacks` (`services/feedback` `recordInquiry`,
   `kind: sponsor_brief` in its metadata), then, in `after()`, posts it to the feedback Slack channel
   under its own heading and captures it. It is the reference `guard` + `callService` action
   (docs/playbooks/actions.md §2). `briefComment` (`_lib/brief.ts`) writes a
   labelled line per answer and keeps the whole brief under the route's 1,000-character cap; the
   "Anything else" field's limit is the room the other answers leave (`messageRoom`).
5. **Server markup; islands only where something moves:** the hero canvas, the placement viewer,
   the estimator, the brief form and the page effects. The brief form loads with the page and the
   estimator on intent; the canvas (server-rendered empty) and the placement viewer (first placement
   as server markup, `PlacementView`) load as they near the viewport (`islands/lazy.tsx`, the shared
   `Deferred`).

### Key considerations

- **The estimate.** Reach = a nomination's votes × impressions per vote, low to high: 312 (the Lily
  Tang Williams campaign, 800 votes, 250K impressions) to 489 (both campaigns, 2,045 votes, 1M+).
  Effective CPM = price ÷ reach × 1,000, next to the same money as 60-second host-reads at the
  Libsyn AdvertiseCast average ($24 to $26). All of it is pure and tested (`_lib/estimate.ts`).
- **Ranking for a buyer.** Nominations covering any picked topic first, most votes first, then the
  closer fit (`rankByFit`). Strict fit-first put 12-vote pages above 1,000-vote ones and gave
  four-figure CPMs. The pool drops pages under 25 votes when at least six clear it
  (`estimatePool`); a page under 100 votes is called early in the result.
- **Topics are the category registry's domains**, business first (`_lib/brief.ts`):
  the same taxonomy /explore filters on, so a topic means the same thing on both pages. A
  nomination's topics are its categories (`resolveNominationCategories`) mapped to domains.
- **The placement frame never jumps.** All four mockups share one grid cell; shorter ones sit
  centred, and the long sponsors-section mockup fills the frame from the top and fades out instead
  of setting its height. It turns every 4.2 s while on screen; the turn is the active item's
  progress bar (a CSS animation), so hover, focus, a hidden tab and reduced motion all pause it,
  and the first click stops it for good.
- **The hero never overlaps its copy.** Below 960px the copy starts under a band the stylesheet
  reserves (`--hero-top`, `--hero-stage`); the canvas reads those variables and centres the field
  in the band. Wide screens put it right of the headline.
- **Images stay inside the firewall budget** (50 `/_next/image` requests per 10 s per visitor): the
  hero is drawn, not photographed; the estimator's photos are HEAD-checked in the cached read, so a
  dead X avatar is never requested. Measured: about 35 optimizer requests on a full desktop pass,
  the site footer's included.
- **Copy register (d7)** pinned by `_lib/__tests__/content.test.ts`: no dashes, no exclamation
  marks, no hype words, every FAQ a question, the host-read CPM read from its sourced constant.

### Components and files

| Piece | File | Notes |
|---|---|---|
| Route, metadata, JSON-LD (breadcrumbs, FAQPage) | `app/(standalone)/sponsors/page.tsx` | `PAGE_SEO.sponsors`; dark viewport; in `sitemap-static.xml` |
| Copy | `_lib/content.ts` | register pinned by `_lib/__tests__/content.test.ts` |
| The estimate | `_lib/estimate.ts` | reach, CPM, host-read comparison, tiers, ranking, pool; tested |
| Reads | `_lib/loaders.ts` | estimator pool (votes, 7-day votes, topics, checked photos), featured nomination + fans, platform totals; `use cache` + `cacheLife("deploy")` |
| Sections + marks | `_components/sections.tsx`, `marks.tsx`, `sponsors.module.css` | four placement mockups drawn on the server |
| Islands | `islands/HeroField.tsx` (+ `fieldKit.ts`), `PlacementViewer.tsx`, `Estimator.tsx`, `BriefForm.tsx`, `SponsorsPageEffects.tsx`, `briefBus.ts`; `islands/lazy.tsx` | `briefBus` hands a tier or an estimate to the form; the canvas and the viewer load late (the viewer's first state is `PlacementView.tsx`) |
| The brief | `_lib/brief.ts` | budgets, topics, contact email, and the comment the team reads (`briefComment`, `messageRoom`); tested |
| Delivery | `_lib/actions.ts` `sendSponsorBrief`: `guard` → `callService(recordInquiry)` (`services/feedback`) → effects: `services/feedback` `postInquiry` + capture in `after()` | the feedback route's 5/min per IP; captured as `sponsors.briefSubmitted` on the server |
| Links in | `app/(standalone)/links/page.tsx` ("For Sponsors") | internal since 2026-10-20: not in `SiteNav.tsx` or the footer (`footerLogic.ts`); the Pages twin's nav still lists it |
| Route exclusion | `next.config.js` (`sponsors$`), `__tests__/nextConfigUsernameRewrite.test.ts` | |

```mermaid
flowchart LR
    subgraph reads["_lib/loaders.ts (use cache, deploy)"]
      N[top nominations: votes, 7-day votes,<br/>show + guest categories, checked photos] --> POOL[estimator pool]
      F[featured: first with photo and art,<br/>public voters with photos]
      T[platform totals]
    end
    REG[sponsorTiers.ts<br/>slots + prices] --> P
    reads --> P[page.tsx]
    P --> HERO[HeroField] & PV[PlacementViewer: 4 mockups] & TI[Tiers] & EST[Estimator] & BF[BriefForm]
    EST -->|briefBus: tier, budget, topics, nomination| BF
    TI -->|briefBus: tier| BF
    BF -->|"Server Action sendSponsorBrief"| API["guard → callService(recordInquiry)"]
    API --> DB[(feedbacks)]
    API -->|"after()"| SL[Slack: feedback channel, "Sponsor brief"]
```

### Analytics

`sponsors.pageView`, `sponsors.briefLinkClicked` (`surface`, `tier`), `sponsors.estimatorOpened`
(`surface`), `sponsors.estimatorStep` (`step`: topics, budget, pick, result, brief), and
`sponsors.briefSubmitted` (captured on the server in `sendSponsorBrief`'s `effects`, in `after()`, only when the brief was stored).
See [analytics-events.md](../analytics-events.md).

### Trade-offs, strengths and weaknesses

- **The estimate is two campaigns deep.** It is labelled so, and the weekly report replaces it with
  measured numbers once a sponsor is live.
- **The prices read badly on small pages.** A flat price per nomination against a reach that scales
  with votes gives high CPMs below a few hundred votes. The page shows that honestly; the pricing
  call is open (docs/tech-debt.md, 2026-10-07).
- **The share-card plate is an offer the code can keep but does not yet**: the sponsored card is
  built and switched off (BLD-2353). Turn it on with the first presenting sponsor.
- **A brief arrives as feedback.** Slack heads it "New Feedback Received" with a 5/5 rating; its
  first line says it is a sponsor brief. There is no admin view of briefs (docs/tech-debt.md).
- **Copies the persona pages' system** (stylesheet base, canvas loop, helpers) until the three fold
  into one module (docs/tech-debt.md).
- **Strengths:** one price registry; every read degrades on its own; crawlers get the whole page,
  mockups included; no new table, route or migration; no third-party script.

### Feedback & improvements

- Ranking by strict topic fit surfaced pages with a dozen votes and four-figure CPMs on real data;
  ranking by matches-then-votes fixed it (test-pinned).
- The first mobile build drew the hero field under the copy; the field now reads its band from the
  stylesheet.
- Open items: [docs/tech-debt.md](../tech-debt.md) → "/sponsors: open items from the launch".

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
empty one). The estimator loads on the first click of a
`[data-estimate]` link (`EstimatorHost`, `next/dynamic`); it is a dialog over the page (no space).

| Region | Tier | Suspense fallback | In the built HTML |
|---|---|---|---|
| Frame | static | none needed | yes |
| Hero totals line (`sponsors-totals`) | deploy | the same line as a bone | yes |
| Placement mockups (`sponsors-placements`) | deploy | the same mockups around placeholder names of the reference's length | yes |
| Brief form suggestions | deploy | the same form without suggestions | yes |
| Estimator | deploy | none (a dialog, opened on intent) | no |

| | Before (PR 10 tip) | After |
|---|---|---|
| `next build` | `ƒ` | `◐`, 30d |
| First-load JS (raw / gzip) | 1,052 / 328 kB, 24 chunks | 1,007 / 315 kB, 23 chunks |
| Built HTML | none | 149 kB |
| First byte (browser / Googlebot / GPTBot) | — | 24 / 3 / 51 ms |
| `check:skeletons` 1440 / 390 | — | every region within 0 px; CLS 0 / 0 |


### Lazy islands (2026-10-14)

The canvas and the placement viewer load through the shared `Deferred`. Measured on local `next start` against the base (`arch/pr19-final` at d07945a8f), mobile
Lighthouse interleaved base/after, median of 3:

| | Before | After |
|---|---|---|
| First-load JS (raw / gzip) | 1,074 / 334 kB, 25 chunks | 1,067 / 330 kB, 24 chunks |
| Lighthouse (score, TBT) | 77, 48 ms | 78, 58 ms |
| `check:skeletons` 1440 / 390 | every region within 1 px; CLS 0 | every region within 1 px; CLS 0 / 0 |

## Tech debt

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

### [S3][gap] /sponsors: open items from the launch (2026-10-07)

See `docs/routes/sponsors.md`.

- **The share-card plate is offered but switched off.** The presenting tier lists "your plate on the
  share card fans post". `legacy/pages-router/share-images/lib/canvas-share/render-sponsored.ts` drew that card, but nothing makes
  it the default since BLD-2353 (`sponsoredDefault` is false at every call site, and the App Router
  nomination page's share section does not read it). Turn it on for a nomination when its first
  presenting sponsor signs, before the page promises it to a buyer who checks.
- **Pricing against reach.** At today's vote counts the estimator puts presenting above a
  host-read's CPM on all but the top few nominations (prod, 2026-10-07: 1,187, 892 and 334 votes,
  then 178 and below). The prices are the tier registry's (`SPONSOR_TIER_PROMO`); TJ's review asked
  for impressions-based pricing with a low entry point. A pricing decision, not a code change: the
  page reads whatever the registry says.
- **The reach model rests on two campaigns' reported figures** (Lily Tang Williams: 800 votes,
  250K impressions; both campaigns: 2,045 votes, 1M+), not an audit. The page labels it an estimate.
  Replace the rates with measured page and share-card impressions once the weekly report exists.
- **A brief is a feedback row** (PR 11: a Server Action, its own Slack heading, `kind:
  sponsor_brief` in the row's metadata, mrkdwn escaped). Since 2026-10-16 the row is the record: a
  failed insert is the brief's failure (reported once by `callService`), and Slack is a best-effort
  notice after the response. There is still no admin view of briefs; if briefs grow, give them a table or an Attio
  push. The `/api/v2/feedbacks` route keeps its own gaps for its other callers.
- The brief's only bot guards are a client-side honeypot and the route's 5 requests a minute per IP,
  per warm instance (g25).
- The shared site footer's face strip carries a dead X avatar on staging, so every page logs a 400
  from `/_next/image`. The persona loaders HEAD-check their faces; the footer's pool should too.
