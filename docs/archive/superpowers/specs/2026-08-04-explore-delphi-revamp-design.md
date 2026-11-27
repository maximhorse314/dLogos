# Explore page — delphi restyle (design)

Date: 2026-08-04 · Owner: Ankit · Status: built same day (round 1) — deviations logged at the end
Branch: `feature/pledge-flow-redesign` · Route: `/explore` (localhost + branch preview)

## What this is

`/explore` — the page logged-in users land on — rebuilt in the delphi-landing design
language (`prototypes/delphi-landing`): paper surfaces, Author display type, gold-ring
people / violet-plate shows, the landing's card grammar and motion system.

The information architecture and interaction logic come from BLD-2326's explore-v2
(`origin/feature/bld-2326:components/explore-v2/`, advit): intro → toolbar → nominations
grid → tag shelves → rails → closer. That build's pure logic (`exploreLogic.ts`:
filter/sort/format, mutation-tested) is reused; its visual system, custom auth modal,
and green momentum badges are replaced per Ankit's 2026-08-04 feedback (screenshots of
`/explore-v2` on that branch).

Prototype round: **real read APIs, no writes.** Real auth. Votes session-local.

## Decisions locked (Ankit, 2026-08-04)

| # | Decision |
|---|----------|
| D1 | Rails v1 = the core four: Up-and-Coming Podcasts, Emerging Voices, New Nominations, Top Questions. Episodes rail deferred (no global episodes list API exists — verified: `pages/api/v2/episodes/` has only `[id]`, `comments`, `my-watchlist`). Blog rail + live activity strip deferred. |
| D2 | Theme: light (delphi paper) is the design target and must look right; dark mode is secondary but must also look good — so the page ships theme-aware, not as a light-only island. |
| D3 | Vote flow: the app's real `components/auth/AuthenticationDialog.tsx` (real X / Google / email OTP), replacing explore-v2's custom `AuthPromptModal`. The vote itself stays session-local this round. |
| D4 | Brand arc patterns: recreated as inline SVG (thin concentric arcs, the brand PATTERN assets), used sparingly on dark surfaces only — closer band, footer region, at most a faint hero corner. No asset files needed. |
| D5 | Green "↑N today" pills removed everywhere. (They were also derived fake numbers — `badgeFor`'s `min(votes, votes*0.09+i%4)` formula, not real data — so this is an honesty fix too.) |
| D6 | Hero line 2 rotates: "Explore the conversations" static in ink, gold tail cycling through "fans are rallying behind" / "the world wants" / "that need to happen" / "people are excited about" via the landing's `CyclingWord`. |
| D7 | Footer = the delphi-landing `Footer` component, imported directly (one source, cannot drift). The global `AppFooter` is suppressed on `/explore` (g59: AppLayout mounts it on every route; without suppression the page gets two footers). |
| D8 | Glassmorphic search/toolbar treatment kept — Ankit likes it. |
| D9 | Voted state redesigned (current green-check-on-violet rejected). See "Vote flow" below. |

## Approach

**Chosen:** new component tree `components/explore-delphi/` with its own CSS module
seeded from the landing's token block, mounted by swapping `NewExploreLandingPage` out
of `pages/explore.tsx` on this branch. Reuses delphi components that are import-safe
(`CyclingWord`, `Footer`, `BlinkerArrow`, `GoldRingAvatar`/`PodcastGradientBorder`
recipes) and ports explore-v2's pure `exploreLogic.ts` + its tests.

Rejected: (a) restyling explore-v2 in place on advit's branch — wrong branch for this
prototype round and Ankit wants it live at `/explore` here; (b) sharing
`landing.module.css` directly — that file is concurrently edited by landing sessions,
and coupling two surfaces to one stylesheet is the collision class j423 documents. Own
module, tokens copied once.

## Page composition (top to bottom)

1. **Hero** — two-line lockup: "Explore the conversations" (ink, Author, the landing's
   display ramp) over the gold cycling tail (D6). Sub-line + real counters from
   `get_global_metrics` totals (already in `loadExploreData`). `aria-label` pinned to
   one stable sentence; reduced motion holds the first phrase.
2. **Toolbar** (sticky, glassmorphic) — search input, tag pills, sort, show-size
   filter. Behavior identical to explore-v2 (`filterNominations`/`sortNominations`);
   restyled to delphi. Sticky offset is `top-0` inside AppShell's scrollport (g58).
3. **Nominations grid** — the primary result set, in the landing's grid-card anatomy
   (j461): whole-card overlay link to the real nomination page, single Vote button,
   33px serif count numeral top-right, gold ring » violet plate marks, share icon on
   hover through `useShare` (chokepoint rule). No green pills (D5). No badge row.
4. **Tag shelves** — per-tag horizontal shelves ("Science · 4 nominations") kept from
   explore-v2, restyled: micro-labels in the secondary face, sentence case (the
   mono-allcaps treatment was already retired on the landing, j419); ‹ › controls kept.
5. **Object rails** (D1) — four horizontal scrollable rails, each with its own card
   anatomy (below): Up-and-Coming Podcasts · Emerging Voices · New Nominations · Top
   Questions.
6. **Closer band** — dark surface, arc-pattern SVG (D4), "Start a nomination" primary +
   secondary CTA, the landing's close-card grammar.
7. **Footer** — delphi `Footer`, global AppFooter suppressed (D7).

Dropped from explore-v2, deliberately: `ChampionsRow` (fabricated people — same reason
homepage v7 cut Champions), `NominationModal` (cards navigate to the real nomination
page instead, matching the landing's cards), `AuthPromptModal` (replaced by D3),
momentum badges (D5).

## Card anatomy per object type (the "slightly different" requirement)

All cards share the paper surface, hairline ring, hover lift, and the person/show
colour language. They differ in lead mark and fact line:

- **Nomination** (grid + New Nominations rail): pairing-led — gold ring person »
  violet plate show, name, "on <Show>", serif vote count, Vote button. Rail variant is
  the compact cut of the grid card.
- **Podcast** (Up-and-Coming): violet-plate-led — artwork dominant, show name,
  "N nominations · M votes" fact line, whole card links to `/podcasts/<slug>`.
- **Speaker** (Emerging Voices): gold-ring-led — face dominant, name, votes-this-week
  fact line, links to the profile page (slug-first, a14).
- **Question** (Top Questions): text-led — the question line-clamped at 3, upvote
  count, small pairing marks underneath for context, links to the nomination page's
  topics section.

## Vote flow (D3 + D9)

Vote click while signed out: optimistic local +1 and voted state → a ~550ms beat (the
explore-v2 timing, kept) → the real `AuthenticationDialog` opens (z-[110], j146).
Dismissing it reverts the held vote — explore-v2's `pendingVoteRef` semantics, kept.
Completing auth keeps the vote (still local-only this round; the real
`postNominationSignature` chokepoint is the wiring point for a later round).

**Voted state, V1 (recommended):** the violet button flips to a quiet confirmation —
transparent fill, hairline ink ring, "Voted" with a small gold check, full opacity (a
confirmation is not a disabled control). The serif count ticks up. "View nomination →"
takes the gold accent as the next action. No green anywhere.

V2 (alternative): the button is replaced by a one-line confirmation ("Your vote is
in.") and "View nomination" becomes the card's only button. V1 recommended: zero
layout shift, and the count remains the hero fact.

## Theming (D2)

Tokens as CSS custom properties on the page root: light values = the delphi paper set
(copied from the landing's token block); `.dark` overrides = deep ink/navy surfaces in
the brand-pattern family, `color-scheme` set per theme. The gold that reads as text
flips ink-gold → fill-gold in dark (g63); violet stays. Build order: light designed
first and verified hard; dark pass afterwards to "looks good", not just "not broken".
The arc patterns sit on surfaces that are dark in both themes (closer band), so they
need no theme fork.

## Data sources (all existing reads; no new backend)

| Surface | Source |
|---|---|
| Hero counters | `loadExploreData().totals` (`get_global_metrics`) |
| Nominations grid + tag shelves | `loadExploreData().hottestNominations` widened (`loadHottestNominationsForSpeakersPage`, larger limit) — real votes, artwork, slugs |
| Up-and-Coming Podcasts | `loadTrendingPodcasts(8, 7)` (already in `loadExploreData`) |
| Emerging Voices | `loadTrendingSpeakers` (`votes_count_period`, 7-day RPC window) |
| New Nominations | `loadExploreData().newestNominations` — **flag:** this field is actually hottest-over-30-days, not newest-created. If the rows carry a usable created date we sort by it and keep the "New nominations" label; otherwise the rail ships labeled "Rising this month" so the label matches the data. No fabricated recency. |
| Top Questions | server-side query in `getServerSideProps`: `topics` where `type='question'`, user-source only (AI-seeded filtered, the v7 precedent), vote counts via `topic_votes` aggregate, joined to podcast + speaker for the pairing marks. The public `/api/v2/topics` route requires `podcast_id`, so this must be a server-side read. |

All server-loaded in `getServerSideProps` (existing 300s CDN cache header kept). Tags
for the pill filter derive from the loaded set's categories. External images through
`getProxiedImageUrl` per the standing rule; speaker vs podcast image_url proxy
asymmetry per g66/g67.

## Files

- New: `components/explore-delphi/` (page component, section components, cards,
  `explore.module.css`, ported `exploreLogic` + tests).
- Changed: `pages/explore.tsx` (swap `NewExploreLandingPage` → new component; extend
  `getServerSideProps`; SEOHead + JSON-LD + sr-only SSR block kept), AppLayout (or the
  cleanest existing branch point) to suppress `AppFooter` on `/explore`.
- Untouched: advit's `feature/bld-2326` branch, `prototypes/delphi-landing/` (imported
  only), the live `/` homepage.

## Verification

tsc 0 / eslint 0 / ported logic tests green; Playwright at 1440 + 390 in both themes:
section order, rails scroll + snap, per-type card anatomy present, no green pills, no
horizontal scroll, exactly one footer, auth dialog opens above content on vote, voted
state matches V1, rotator cycles all four phrases (24s worst-frame probe, j458's
method). Reveal-gated checks run g81-aware.

## Built — round-1 deviations from this spec (2026-08-04)

- "New Nominations" shipped as **"Rising this month"** — the nomination rows
  carry no created date, so the flagged fallback applied.
- The **show-size filter is not carried over**: explore-v2's tiers were a
  hardcoded invented map and no real listener data exists. Toolbar = search +
  tag pills + a two-option sort segment.
- **Rail cards are link-only** (whole-card link); voting lives on the grid
  cards and the nomination page itself — one action per card.
- The prototype vote fires **no analytics deliberately**: it is not a real
  vote, and phantom vote events would poison metrics. Capture arrives with the
  real wiring at the signature chokepoint. Sharing IS captured (useShare), and
  Start-a-nomination goes through the engage modal, which has its own capture.
- Arc patterns landed on the closer band + a faint hero corner. The footer is
  paper-grounded, so no arcs there — they are a dark-ground asset.
- Verification: 36/36 Playwright checks across light, dark, and 390px mobile
  (hit-tested vote flow, real AuthenticationDialog open/dismiss-revert, sort
  order, rails, single footer, zero horizontal scroll); tsc 0; eslint 0;
  jest 17/17 on the ported logic.

## Out of scope this round

Real vote writes, episodes/blog/activity rails, the `/explore` change reaching
develop/prod (this lives on the prototype branch), dark-mode micro-polish beyond
"looks good", explore-v2 retirement on advit's branch (Ankit's call to make with
advit; this supersedes its visual direction but doesn't touch his code).
