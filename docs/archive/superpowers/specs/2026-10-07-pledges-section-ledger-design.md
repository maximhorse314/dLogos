# Pledges section: the ledger (2026-10-07)

**Status:** Built on PR #2443 (2026-10-07). Direction B "ledger" with the filling line, picked 2026-10-07.
**Owner:** @ankit. **Ships on PR #2443** (`feature/pledge-flow-improvements`), at the user's request.
**claudestate:** task t229, decision d22. Architecture record: [`docs/features/pledging/architecture.md`](../../../features/pledging/architecture.md) ("Pledges section: the ledger"). Plan: [`docs/superpowers/plans/2026-10-07-pledges-section-ledger.md`](../plans/2026-10-07-pledges-section-ledger.md).

## Why

The Pledges section on the nomination page is the money moment, and it read as a form:

- A "Next milestone at $X" line and loose "$375 / $750" tick labels floated under a goal rail.
- A nomination can now have up to 3 causes (PR #2437), but the section stacked compact cause cards with no money on them, so a fan could not see where pledges were going.
- On a phone, Key Catalysts stack about 1,230px tall for 3 cards before "Show more".
- The Pledge button is a flat yellow fill.

The goal: a minimal, calm section where the total, the causes and the button carry the page, each cause shows its own pledged total, and the gold reads as gold. Light and dark.

## Decisions

| # | Decision |
|---|---|
| L1 | **The ledger.** Money on the left, causes on the right as rows. Each row: logo, name, "Chosen by", and its own pledged total (or **Be the first**). One row is open at a time, showing photo, mission, backer count, EIN and website. |
| L2 | **The filling line.** Each row has a thin vertical line on its left. Beside the open row it fills with gold over 6.5s; when full, that row folds, the next opens, and its line starts. Hover, focus, touch and a pause button hold it; picking a row stops it on that row. |
| L3 | **One cause:** no line, no pause, no motion, and no amount in the row (the headline total already says it). |
| L4 | **Cut:** the goal rail, "Next milestone at", the tick labels, "$X to go" and the "for <cause>" line under the total. The sign card (PR A) carries the goal bar beside this section, so the section does not repeat it. |
| L5 | **Per-cause totals are real.** A new SQL function sums public-counting pledges per `recipient_organization_id`, through the same `pledge_counts_publicly` predicate as the headline total. If that read fails, the amounts are hidden; a cause never says "Be the first" because of an error. |
| L6 | **Latest pledges** replaces the scrolling "Recent activity" crawl: a still list of the 3 latest pledges with relative times. The ledger is the one thing in the section that moves. |
| L7 | **The gold.** The one shared pledge colour (`BACKING_FILL_PLEDGE`) becomes a metallic gold: gradient fill, lit top edge, gold rim. Every Pledge button gets it. This section's button adds a soft glow and a slow pass of light; both are off under reduced motion. |
| L8 | **Key Catalysts on phones:** a swipe rail (one card and the edge of the next), up to 12 cards, a thin position bar. Desktop keeps its grid. |
| L9 | **Copy register** (`docs/german-copy.md`): "Be the first" without "!", numerals ("one of 3 causes"), no em dashes. |

## Layout

The card keeps its shell (28px radius, hairline, soft shadow). It is a container (`container-type: inline-size`) so its layout follows its own width, not the viewport.

**Two columns (card ≥ 760px wide):** grid areas `"top ledger" "latest ledger" "cta ledger"`, columns `1fr 1fr`.

- **top:** the total, `Author` 700, `clamp(72px, 11cqi, 104px)`, tracking -0.04em, tabular. The `$` is 0.5em, weight 600, muted ink, raised 0.62em. Under it, the backer stack (`FanStack`, 38px hexagons, max 7, private backers as lock hexagons) and "from **7 backers**, 2 private".
- **latest:** "Latest pledges" (13px semibold ink) with "See all backers" (violet, to `?supporters_tab=pledging#supporters`) on the same line; then up to 3 rows: the 24px (`xs`) teal hexagon, **name** pledged **$250**, relative time right-aligned (`TimeAgoDisplay`).
- **cta:** the gold button (58px, full width, `HandHeart` + "Pledge"), then a lock icon and `PLEDGE_CHARGE_CONDITION_SHORT`, then the "How pledging works" disclosure (unchanged content).
- **ledger:** the tray, inset 10px from the card edges (radius 18px, concentric with the card's 28px), warm tray colour, inner hairline.

**One column (card < 760px):** areas `"top" "ledger" "cta" "latest"`; total `clamp(56px, 19cqi, 80px)`; tray inset 8px.

**The tray:** a header row ("Where your pledge goes", 13px semibold muted, plus a 28px pause button with a 40px hit area, both only with 2+ causes), the rows, and with 2+ causes a footer "Your pledge goes to the cause you pick." (existing `beneficiaryPickLead`).

**A row (closed):** grid `42px 1fr auto`, padding 13px 16px 13px 34px (the line sits in the left 34px). Logo: 42px circle on a white plate with a hairline. Name: 15px semibold, up to 2 lines. "Chosen by …" 12.5px muted, 1 line. Amount: `Author` 700 22px tabular, or "Be the first" (14px semibold, gold ink), or nothing (single cause, or totals unknown).

**A row (open):** a raised surface (white in light, `#2a2140` in dark) with a hairline and soft shadow. The detail slides open (`grid-template-rows: 0fr → 1fr`, 550ms, `cubic-bezier(.2,0,0,1)`), content fades in 120ms later. Detail, indented to the name column: a 2:1 media window (the cause's backdrop, or a logo plate when it has none: tinted gradient with the logo centred), the mission (14.5px, 2 lines reserved), a meta line ("Pledged by **4** backers" or "No pledges to this cause yet."), and a trust block of two fixed lines (seal icon with "Registered 501(c)(3) · EIN …", then "Website ↗"). Every line is always rendered, empty when there is nothing to say, so every open row has the same height and the rotation never moves the page.

**The line:** 3px wide, `top/bottom: 14px`, `left: 15px`; track `rgba(ink, .15)`; fill gold (`#e2a634` light, `#ffcc5f` dark), `transform: scaleY(0 → 1)` from the top, linear, 6.5s.

**Tokens:** light tray `#f6efe5`, dark tray `#1f1830`; gold ink `#7a5c22` light (6:1 on the surface), `#ecc777` dark. All colours come from the existing delphi set.

## Components and files

| File | Change |
|---|---|
| `supabase/migrations/20261012120000_nomination_pledge_totals_by_cause.sql` | New `get_public_nomination_pledge_totals_by_cause(p_podcast_id, p_nominee_profile_id)` → `(organization_id, total_amount_cents, unique_backers)`, grouped on `recipient_organization_id`, `pledge_counts_publicly`, null recipients excluded. `STABLE SECURITY DEFINER`, service role only. |
| `supabase/tests/database/pledging/nomination_pledge_totals_by_cause.test.sql` | pgTAP: grants, per-cause sums, uncounted statuses excluded, null recipient excluded, other nominees excluded. |
| `_lib/gapLoaders.ts` | `loadNominationPledgeTotalsByCause(podcastId, nomineeProfileId)` (`cache()`, service role, `timedQuery`), returns `Record<orgId, {cents, backers}>` or `null` when the read fails. |
| `_lib/pageData.ts` | `pledgeTotalsByCause` in the wave-2 reads (needs ids), started in `preloadCoreWave` when the show takes pledges. |
| `_lib/pledgeCauses.ts` | Pure `buildCauseRows(causes, totals)` → rows with `amount: total \| first \| unknown \| hidden`. |
| `_components/sections/pledges/CauseLedger.tsx` | New `"use client"` island: list structure, open row, the line, pause, holds, stop on pick. Row heads and details are server-rendered nodes passed in. |
| `_components/sections/pledges/causeParts.tsx` | Server: a row's head and its detail. Replaces `BeneficiaryCard.tsx` on this page. |
| `_components/sections/pledges/LatestPledges.tsx` | Server: the still list. Replaces the crawl in `RecentActivity.tsx`; the empty-board variant (votes and comments) keeps its data rules. |
| `_components/sections/pledges/pledges.module.css` | Every class string the section repeats (the RSC-payload rule). Dark rules as `:global(.dark)` ancestors (g202). |
| `_components/sections/PledgesSection.tsx` | Recomposed per the layout above. |
| `styles/global.css` | `.pledge-gold` (fill, edge, rim, hover) and `.pledge-gold-glow` (glow, sheen) as plain CSS, so neither tree's Tailwind content set can purge them. |
| `lib/nomination/backingButtonFill.ts` | `BACKING_FILL_PLEDGE = "border border-transparent pledge-gold"`; new `BACKING_FILL_PLEDGE_HERO` adds `pledge-gold-glow`. |
| `lib/nomination/nominationPledgeCopy.ts` | New section strings (below), each enumerated for the register net. |
| `_components/sections/CatalystsSection.tsx`, `catalysts/catalysts.module.css` | Phone rail: up to 12 cards on a phone UA, scroll-snap rail below 768px, card surface, Rally pinned to the card bottom, a position bar on a CSS scroll timeline (hidden where unsupported). Desktop grid unchanged. |
| `mocks/demo/…` | Handler for the new RPC; one demo nomination seeded with 3 causes and pledges so the section can be reviewed with zero backend. |
| `docs/features/pledging/architecture.md` | New section, status planned until it lands. |

**New copy** (`NOMINATION_PLEDGE_SECTION_COPY`): `subtitleManyCauses(n)` "Backers can pledge money to one of {n} causes to show their support for this dialogue."; `ledgerLabel` "Where your pledge goes"; `causeFirst` "Be the first"; `causeBackers(n)` "Pledged by {n} backer(s)"; `causeNoPledges` "No pledges to this cause yet."; `latestPledgesLabel` "Latest pledges"; `ledgerPause` / `ledgerPlay` "Pause the list" / "Play the list". The single-cause subtitle stays as it is.

## States

| State | Left | Ledger |
|---|---|---|
| Pledges, 2-3 causes | total, backers, latest pledges, button | rows with totals or "Be the first", rotating |
| Pledges, 1 cause | same | one open row, no amount, no line |
| No pledges yet | "Be the founding pledge." + lead, recent votes and comments, button | every cause "Be the first" (2-3 causes) |
| Pledge read failed | the existing read-failed sentence, button | rows without amounts |
| Per-cause read failed | unchanged | rows without amounts ("unknown"), meta line empty but reserved |
| No cause resolved | full-width money column | absent |

## Motion and accessibility

- The line's CSS animation is the timer: `animationend` advances to the next row. Holding sets `animation-play-state: paused`, so the line and the timer can never disagree. In a hidden tab the animation waits, which is the right behaviour (g50 is about deadlocking state, not about pausing).
- The rotation starts after mount and only once the ledger is 40% in view (`IntersectionObserver`; treated as in view when unavailable, g258), so the first cause is the one a fan sees first.
- Holds: a mouse over the causes, focus inside them, a press on them; a finger passing over is not a hold. The pause control sits in the tray's header, outside the held list, so Play always plays. Picking a row stops the rotation on it until Play. The pause control's name switches between "Pause the list" and "Play the list" (the WAI-ARIA carousel pattern, no `aria-pressed`); it shows only when something rotates (WCAG 2.2.2).
- `prefers-reduced-motion`: no rotation, no line animation (the open row's line is drawn full), no sheen, no lift, the first row open.
- Each row head is a `button` with `aria-expanded` and `aria-controls`; closed details are `inert`. Nothing is announced live; the rotation never moves focus.
- Server render: the first row open, no animation running. The island changes nothing on hydration (g116).

## Seeding

- **Local, now:** demo mode (`DEMO_MODE=1`) seeds one nomination, Sam Altman on the Lex Fridman Podcast (the only pledge-enabled demo show, so the pages the demo full-flow walks are unchanged), with 3 causes (2 with pledges, 1 at "Be the first"), 7 backers (2 private), latest pledges and 5 Key Catalysts, so the section and the phone rail can be reviewed with zero backend, signed in for dark.
- **Testnet, after merge:** Admin → Pledges → Beneficiaries on Saylor × JRE sets causes 2 and 3; one test-card pledge (4242) to cause 2 gives two causes real totals. Done through the app, never SQL against staging.

## Testing

- pgTAP for the new function on the PR's Supabase preview branch.
- Jest: `buildCauseRows` (every amount kind, ordering), the loader's failure path, `CauseLedger` (opens the first row, `animationend` advances, a pick stops, the pause toggle, hover holds, one row has no line or pause, reduced motion never advances), the copy register, the demo coverage ledger.
- `tsc`, eslint on changed files, full `npm test`, `next build`.
- Playwright against the demo build at 1440 and 390, light and dark: no page errors, no horizontal overflow, the open row's height constant across a full rotation (no layout shift), the line fills and hands over, the floating milestone is gone, the gold button's computed background is the gradient. Plus a read-only pass on a local build against staging, which has no per-cause function until merge: L5's failure path, live.

## Out of scope

- A per-cause "Pledge to this cause" link: the pledge step has no cause pre-select, and PR B is rewriting that step. Follow-up once PR B lands.
- The legacy Pages-router `NominationPledgesSection` (unchanged; its copy members stay).
- New analytics: the button already opens the pledge flow, which records its own events; opening a row is reading, not an action.
