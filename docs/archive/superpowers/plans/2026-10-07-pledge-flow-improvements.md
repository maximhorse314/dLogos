# Pledge Flow Improvements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make pledged dollars the headline signal on the nomination page, turn the pledge step into one screen with the card form beside the amount, and put Pledge into every journey.

**Architecture:** Three PRs into `develop`, built in order on one branch family:
- **PR A** (nomination page) changes server components only.
- **PR B** (pledge step) reworks `PledgeStepIsland` around a Stripe Elements instance created in deferred-intent `setup` mode. The existing prepare, consent and confirm chokepoints run on the button press.
- **PR C** (journey) reorders the step machine so rails read Vote · Pledge · Shape · Rally, and opens Shape on video.

**Tech Stack:** Next 16 App Router, React 19, TypeScript, Tailwind + CSS modules (`nominate.module.css`), `@stripe/react-stripe-js`, Jest + Testing Library, Playwright for browser checks.

**Spec:** `docs/superpowers/specs/2026-10-07-pledge-flow-improvements-design.md`

## Global Constraints

- **Copy register** (`docs/german-copy.md`): no exclamation marks, no em dashes, no hype adjectives, one term per concept (pledged, never raised).
- **Gating:**
  - Every pledge-led surface renders only when the page's `pledgeReady` is true (server: `isPledgingUiHost(hostname) && core.pledgeEnabled && podcast.id && nomineeProfileId`), or, in the flow, when the island's existing pledging-UI gate passes.
  - dlogos.xyz must render exactly as today while pledging is off there.
- **Consent invariants:**
  - The server owns the consent text.
  - Consent is recorded before `confirmSetup`.
  - Only SetupIntents are used; nothing is charged.
  - The kill-switch refusals are unchanged.
- **Images:** every external image goes through `getProxiedImageUrl`.
- **Money:** use `formatCents` / `formatPledgeMoney`. A fee is a computed figure, never a rate.
- **Server-rendered values:** no `Date.now()` or `Math.random()` (g116); rotations start on the server's first item.
- **Dark rules:** in `nominate.module.css` they sit after the `DARK OVERRIDES` marker (g194).

## Review Focus

1. **A nomination with pledging live but zero pledges:** the sign card reads "$0 pledged", the bar is empty, the goal is "of $10", and nothing is undefined or NaN.
2. **Catalysts present but none with a photo:** the "Championed by" row does not render, and there are no empty circles.
3. **A signed-out fan presses "Pledge $X" before verifying email:** nothing is prepared, and the button states why.
4. **The fan changes the amount after a failed confirm:** the next attempt prepares a fresh draft at the new amount, and the old one stays unconfirmed.
5. **On dlogos.xyz (pledging off):** the rail stays Vote · Shape · Rally, and the sign card stays vote-led with no "OR".

---

## PR A — nomination page (`feature/pledge-flow-a-page`)

### Task 1 (A1): Sign card leads with dollars; the "OR" goes

**Files:**
- Modify: `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/rail/SignFormCard.tsx` (`CountHeader`, `ProgressBar`, `UnvotedCard`, `VotedCard`)
- Modify: `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/rail/BackingRow.tsx` (drop `withDivider`)
- Create: `app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/railHeadline.ts` (pure)
- Test: `app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/__tests__/railHeadline.test.ts`
- Test: `components/nomination/__tests__/nominationBackingRow.test.tsx` (update)

**Interfaces:**
- Produces:
  - `railHeadline({ pledgeReady, pledgeStats, signatureCount })`, returning:
    - `{ kind: "votes", count, goal }`, or
    - `{ kind: "pledges", totalCents, goalCents, backers, votes }`.
  - `pledgeStats` is the raw `core.pledgeStats` row; bigints may arrive as strings.
- Consumes: `pledgeMilestoneCents` from `lib/canvas-share/candidates/pledgeCopy.ts`, and `getFOMOMilestone`.

**Steps:**
- [ ] Write tests in `railHeadline.test.ts`:
  - `pledgeReady: false` gives `kind: "votes"`, with goal `getFOMOMilestone(count)`.
  - `pledgeReady: true` with stats `{ total_amount_cents: "142500", unique_backers: "7" }` gives `kind: "pledges"`, `totalCents: 142500`, `goalCents: 150000`, `backers: 7`, `votes: signatureCount`.
  - `pledgeReady: true` with `pledgeStats: null` gives `kind: "votes"` (unknown totals never print a zero).
  - `pledgeReady: true` with `total_amount_cents: 0` gives `kind: "pledges"`, `totalCents: 0`, `goalCents: 1000`.
- [ ] Run `./node_modules/.bin/jest --runTestsByPath <test>` and expect FAIL (module missing).
- [ ] Implement `railHeadline.ts`.
- [ ] Run the tests and expect PASS.
- [ ] Update `nominationBackingRow.test.tsx`: assert the row never renders the text "OR" (it previously did with `withDivider`). Run it and expect FAIL.
- [ ] Remove `withDivider` from `BackingRow` (prop and markup) and from the call site in `UnvotedCard`. Keep `mt-3` spacing on the row so the buttons don't touch the form.
- [ ] Render the headline in `SignFormCard`:
  - For `kind: "pledges"`, render a `PledgeHeader`: `formatCents(totalCents)` in the existing 5xl numeral style, plus the label "pledged".
  - The bar is a `ProgressBar` variant with `fill="gold"` (`BACKING_FILL_PLEDGE` colours) and percentage `totalCents / goalCents`.
  - The right label is "of {formatCents(goalCents)}".
  - The sub-line is small grey text: `"{backers} backer(s) · {votes} verified votes"`, keeping the votes info `HoverTip` on "verified votes".
  - `VotedCard` keeps its ordinal line on the left and swaps "Next goal" for "of $X" in the pledge case.
- [ ] Run the rail tests plus `voteCardSupporters.test.tsx`; expect PASS.
- [ ] Commit `feat(nomination): sign card leads with pledged dollars when pledging is live; drop the OR`.

### Task 2 (A2): Supporters list opens on Pledgers when there are pledges

**Files:**
- Modify: `app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/railSupporters.ts` (`parseRailSort` default)
- Test: `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/rail/__tests__/voteCardSupporters.test.tsx`

**Interfaces:**
- Produces: `parseRailSort(raw, pledgeReady, hasPledges = false)`. When `raw` is not a valid sort, it returns `"pledgers"` if `pledgeReady && hasPledges`, else `"recent"`.

**Steps:**
- [ ] Write tests:
  - `parseRailSort(undefined, true, true) === "pledgers"`.
  - `parseRailSort(undefined, true, false) === "recent"`.
  - `parseRailSort(undefined, false, true) === "recent"`.
  - `parseRailSort("boosters", true, true) === "boosters"`.
- [ ] Run them and expect FAIL.
- [ ] Implement it, and pass `hasPledges` from the caller in `VoteCardSupporters.tsx` (the board has an entry, or a public signature is `pledged`).
- [ ] Run them and expect PASS. Commit.

### Task 3 (A3): Hero image card (GoFundMe style)

**Files:**
- Modify: `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/sections/HeroSection.tsx` (`HeroShareCarousel` markup and classes only)

**Steps:**
- [ ] Container: drop `max-w-2xl mx-auto` and use `w-full`. The slide button becomes `rounded-2xl` with a hairline ring.
- [ ] Move the dots row inside the card: `absolute left-4 bottom-4 z-10`.
  - The dot labels keep their `htmlFor` radios.
  - Inactive dots are `w-1.5 h-1.5 bg-white/55`; the active dot is `w-4 h-1.5 bg-white`.
  - Rewrite the `DOT0_INACTIVE` / `DOT_ACTIVE` class tables in the same spelled-out pattern (Tailwind needs literals).
- [ ] Move the arrows inside the card: `absolute right-4 bottom-3 z-10 flex gap-2`.
  - `ARROW` becomes `w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 text-white backdrop-blur opacity-70 group-hover/hc:opacity-100 focus-visible:opacity-100`.
  - Arrows stay `hidden md:flex` (phones swipe).
- [ ] Spacing: replace `pt-8 pb-0 -mb-6` with `pt-6 pb-0`. The Championed-by row (A4) carries its own top margin.
- [ ] Verify in the browser (Task A5). There is no unit test; this is markup only, and the existing radio logic is untouched.
- [ ] Commit `feat(nomination): hero share cards in one image card with inside dots and arrows`.

### Task 4 (A4): "Championed by" row

**Files:**
- Create: `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/sections/ChampionedByRow.tsx` (server)
- Create: `app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/championedBy.ts` (pure selection)
- Test: `app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/__tests__/championedBy.test.ts`
- Modify: `HeroSection.tsx` (render the row under the carousel inside `Suspense` with a 28px-tall skeleton)

**Interfaces:**
- Produces: `championFaces(catalysts: NominationCatalyst[], total: number, max = 5)`, returning `{ faces: { id, name, imageUrl, descriptor, why }[], more: number }`.
  - Only catalysts with a non-empty `name` and `image_url` are included.
  - `imageUrl` is proxied via `getProxiedImageUrl(url, { fallback: "" })`.
  - `why` is the first sentence of `comment`, at most 140 characters.
  - `more = max(0, total - faces.length)`.
- Consumes: `loadCatalysts(podcastId, nomineeProfileId, podcastSlug, nomineeSlug, limit)` from `_lib/loaders/catalysts.ts`.

**Steps:**
- [ ] Write tests:
  - Photo-less catalysts are excluded.
  - At most 5 faces are returned.
  - `more` counts the rest of `total`, including the photo-less ones.
  - `why` stops at the first sentence.
  - An empty input gives `{ faces: [], more: 0 }`.
- [ ] Run them and expect FAIL. Implement. Run them and expect PASS.
- [ ] Implement `ChampionedByRow`:
  - Load 12 catalysts and call `championFaces`.
  - Render `null` when `faces` is empty or `!model.visible("catalysts")`.
  - Markup: `<a href="#catalysts" aria-label="Championed by {names}, see the catalysts">` wrapping the label "Championed by", then the overlapping 28px faces (`-ml-2`, `ring-2 ring-[#fbf6f0] dark:ring-[#0e0b16]`, `AvatarPhoto` with an initials span underneath), then "+{more}" when `more > 0`.
  - Each face is wrapped in `HoverTip` with a label of name (semibold), descriptor, and why.
- [ ] Mount it in `HeroSection` directly after the carousel, inside `<Suspense fallback={<div className="mt-4 h-7" />}>`.
- [ ] Commit `feat(nomination): Championed by row under the hero`.

### Task 5 (A5): PR A gates and PR

- [ ] Run `tsc --noEmit`, eslint on changed files, the full `jest`, and `next build` with a custom dist dir. Restore `tsconfig.json` / `next-env.d.ts` afterwards and delete the dist dir before jest.
- [ ] Playwright against `next start`, for Saylor × JRE (pledges) and a nomination without pledges, at 1440 and 390, light and dark (signed-in fixture, g170):
  - The headline text matches `/\$[\d,]+\s*pledged/` when pledging is live.
  - No "OR" text inside the sign card.
  - Dots and arrows are inside the hero card's rect.
  - The Championed-by row is directly under the hero (gap ≤ 24px), and clicking a face lands `#catalysts` in view.
  - Zero page errors, no horizontal overflow.
- [ ] Update `docs/features/pledging/architecture.md`'s planned section (A shipped).
- [ ] Open the PR to develop.

## PR B — pledge step (`feature/pledge-flow-b-step`)

### Task 6 (B1): Copy and pure logic

**Files:**
- Modify: `lib/nominate/pledgeLogic.ts` (`PLEDGE_TAKEOVER_COPY`, `openingPledgeAmountCents`)
- Create: `lib/nominate/pledgeTitles.ts`
- Test: `lib/nominate/__tests__/pledgeTitles.test.ts`, plus the existing `pledgeLogic` tests

**Interfaces:**
- Produces: `pledgeTitlePairs({ totalCents, backers, guest, show, beneficiaryName, earmarkCents, amountCents })`, returning `{ title: string; subtext: string }[]`, as in spec B5. A pair whose data is missing is omitted, and the first pair is always present.
- Produces: `PLEDGE_SUGGESTED_CENTS = 2500`. `openingPledgeAmountCents` returns it when it is on the preset ladder.
- Copy changes:
  - `publicToggleLabel` becomes "Don't show my name"; add `publicToggleTooltip`.
  - Delete the `cadence*` keys.
  - Add `whyVideoSummary` / `whyVideoBody` (used in PR C, kept here so the copy stays in one table).
  - Add `paySubmitAmount(amount)` → `Pledge ${amount}`.
  - Add `verifyToPledge` → "Verify your email to pledge".

**Steps:**
- [ ] Write the pair tests:
  - Totals known: 5 pairs, the first subtext names the total and backers.
  - Totals unknown: pairs 1 and 5 degrade or are dropped.
  - No beneficiary: pair 3 is dropped.
  - Every string passes the register test: no `!`, no `—`, no `%`.
- [ ] Run them and expect FAIL. Implement. Run them and expect PASS.
- [ ] Update the existing copy tests that reference the deleted keys, restated rather than bent.
- [ ] Commit.

### Task 7 (B2): Amount block (presets, Suggested, big custom field, social proof)

**Files:**
- Modify: `app/(standalone)/nominate/_components/islands/PledgeSteps.tsx` (`PledgeAmountStep`)
- Modify: `app/(standalone)/nominate/_components/nominate.module.css`
- Modify: `app/(standalone)/nominate/_lib/data.ts` (add `loadRecentPledges`)
- Test: `app/(standalone)/nominate/_components/__tests__/PledgeSteps.test.tsx` (extend)

**Steps:**
- [ ] Tests:
  - Six preset radios render in a grid.
  - The $25 preset carries "Suggested" and is checked initially.
  - Typing into the custom field selects it.
  - The cadence row is gone (no "Monthly pledge" text).
  - The social-proof line renders the first entry, e.g. "Emma S. pledged $250".
  - It renders nothing with no entries.
- [ ] Run them and expect FAIL. Implement:
  - The cadence block is removed.
  - The grid is 3 columns.
  - The custom field is large ("$" left, value right in display type, "USD" caption).
  - `RecentPledgeLine` is a client component that rotates every 4000ms via a timer, holds on reduced motion, and has a dismiss button.
- [ ] `loadRecentPledges(speaker, show)` reads `get_nomination_page_pledging` (slugs, `p_limit: 8`) and maps to `{ name, amountCents }`. The name is the first word of `display_name` plus the last word's initial and ".". Private rows are already excluded.
- [ ] Run the tests and expect PASS. Commit.

### Task 8 (B3): Beneficiary card collapsed + blue, summary darker, public toggle inverted

**Files:**
- Modify: `PledgeSteps.tsx` (`PledgeBeneficiaryCard`, receipt rows, `PledgeIdentityBlock` public toggle, `HowPledgingWorks`)
- Modify: `nominate.module.css` (blue beneficiary tokens, light and dark after the marker)
- Test: `PledgeSteps.test.tsx`

**Steps:**
- [ ] Tests:
  - The beneficiary renders name and "receives $X if the episode is published", and the EIN/website are hidden until the caret button (`aria-expanded`) is pressed.
  - The "Don't show my name" checkbox is unchecked by default, and checking it calls `onPublicChange(false)`.
  - The tooltip trigger has an accessible name.
  - The summary box no longer contains the charge sentence.
- [ ] Run them and expect FAIL. Implement. Run them and expect PASS.
- [ ] Run `darkTheme.test.ts` and expect PASS. Commit.

### Task 9 (B4): One screen with deferred-intent Stripe

**Files:**
- Modify: `app/(standalone)/nominate/_components/islands/PledgeStepIsland.tsx`:
  - Remove the `"pay"` phase.
  - Mount `<Elements stripe={getStripe()} options={{ mode: "setup", currency: "usd", appearance }}>` around the whole step.
- Modify: `PledgeSteps.tsx`:
  - `PledgePaymentForm` takes `onSubmit: (elements, stripe) => Promise<void>` and renders `PaymentElement` plus the "Pledge $X" button.
  - Delete `PledgePayStep`.
- Modify: `app/(standalone)/nominate/_components/hooks/usePledgeCommit.ts`: add `commitInOne({ elements, stripe, payload })`. It runs `elements.submit()`, then `preparePledgeIntent(payload)`, then `recordConsent(intent)`, then `stripe.confirmSetup({ elements, clientSecret: intent.client_secret, redirect: "if_required" })`, then `awaitPledgeOutcome`.
- Test: `app/(standalone)/nominate/_components/__tests__/usePledgeCommit.oneScreen.test.tsx`

**Steps:**
- [ ] Tests (Stripe mocked):
  - The call order is submit → prepare → consent → confirmSetup.
  - A submit error stops before prepare.
  - A prepare failure never calls consent or confirmSetup.
  - A consent failure never calls confirmSetup.
  - A confirm failure leaves the fan on the step with Stripe's message.
  - A second press after a failure prepares again with the current amount.
- [ ] Run them and expect FAIL. Implement. Run them and expect PASS.
- [ ] Verify `POST /api/v2/podcasts/[id]/pledge` accepts a fresh `attempt_key` per press (read the route). The client mints a new `attempt_key` per press with `crypto.randomUUID()`.
- [ ] Commit.

### Task 10 (B5): Layout, inline verification, rotating title

**Files:**
- Modify: `PledgeStepIsland.tsx`, `PledgeSteps.tsx`, `nominate.module.css`
- Create: `app/(standalone)/nominate/_components/islands/PledgeTitle.tsx` (client; rotates `pledgeTitlePairs`)
- Test: `PledgeSteps.test.tsx` (button label states), `PledgeTitle.test.tsx`

**Steps:**
- [ ] Tests:
  - The button reads "Verify your email to pledge" for a signed-out fan with an unverified email, and "Pledge $25" once verified or signed in.
  - Pressing it unverified does not call `commitInOne`.
  - `PledgeTitle` renders pair 0 first, advances after 5000ms with fake timers, holds on reduced motion, and keeps `aria-label="Make a pledge"` on the `h1`.
- [ ] Run them and expect FAIL. Implement:
  - The two-column grid is at `min-width: 960px`, with a sticky right column.
  - OTP renders inline under the email via `useOtpVerification`.
- [ ] Run them and expect PASS. Commit.

### Task 11 (B6): PR B gates, Stripe test-mode end-to-end, PR

- [ ] Run tsc, eslint, the full jest, and next build.
- [ ] Playwright at 1440 and 390, light and dark:
  - There are two columns at 1440 and one at 390.
  - No "Review your pledge" text.
  - No "Monthly" text.
  - The Stripe iframe is mounted on first paint of the step.
- [ ] Stripe test mode on the PR preview: card 4242 gives a confirmed pledge, a consent row with a `consent_affirmed` event, and 0 charges. Verify through the Stripe API.
- [ ] Update `docs/features/pledging/architecture.md`. Open the PR.

## PR C — journey + Shape (`feature/pledge-flow-c-journey`)

### Task 12 (C1): Step machine and rails

**Files:**
- Modify: `lib/nominate/logic.ts` (`STEPS` order, `baseRailFor`, `railStepFor`)
- Test: `lib/nominate/__tests__/logic.test.ts`

**Steps:**
- [ ] Tests:
  - `railFor({kind:"nominate", pledge:true})` gives `["vote","pledge","comment","rally"]`.
  - `railFor({kind:"nominate"})` gives `["vote","comment","rally"]`.
  - The same two cases hold for `quick` and `voted`.
  - Every rail passes `isStepSubsequence`.
  - `railStepFor("backingComment", rail)` gives `"comment"` when the rail charts comment.
- [ ] Run them and expect FAIL. Implement. Run them and expect PASS. Commit.

### Task 13 (C2): Pledge offered in the journey

**Files:**
- Modify: `app/(standalone)/nominate/_lib/state.ts` / `data.ts` (server decides `pledge` for the nominate/quick/voted entries from `pledgeEnabled`, beneficiary, saving switch and host)
- Modify: `app/(standalone)/nominate/_components/Steps.tsx` (render `PledgeStepIsland` with `entryKind="voted"`-style vote-first and `afterStep="backingComment"`; "Skip for now" goes to `comment`)
- Modify: `app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/flowHrefs.ts` and the home hero hand-off, if they pass entry flags
- Test: `lib/nominate/__tests__/journeyPledge.test.ts` (the server decision as a pure function `journeyOffersPledge({ hostname, pledgeEnabled, hasBeneficiary, savingEnabled })`)

**Steps:**
- [ ] Tests for `journeyOffersPledge`:
  - True only when all four hold.
  - False for hostname `dlogos.xyz`.
- [ ] Run them and expect FAIL. Implement. Run them and expect PASS.
- [ ] Wire it in and verify by Playwright (Task C4). Commit.

### Task 14 (C3): Shape opens on video, "Why video?"

**Files:**
- Modify: `app/(standalone)/nominate/_components/Steps.tsx` (`initialMode` default `"record"`), `CommentStepIsland.tsx` (the `<details>`)
- Test: `app/(standalone)/nominate/_components/__tests__/CommentStepIsland.voteRecording.test.tsx` (extend)

**Steps:**
- [ ] Tests:
  - With no `initialMode` override, the Record tab is selected and the recorder panel renders.
  - "Why video?" is a `<summary>` whose body has the exact copy.
- [ ] Run them and expect FAIL. Implement. Run them and expect PASS. Commit.

### Task 15 (C4): PR C gates and PR

- [ ] Run tsc, eslint, the full jest, and next build.
- [ ] Playwright:
  - The rail shows 4 steps on testnet-style hosts for a pledge-enabled nomination, and 3 when pledging is off.
  - Skip from Pledge lands on Shape.
  - Shape opens on video.
  - Zero page errors.
- [ ] Update `docs/features/pledging/architecture.md` and `docs/routes/nominate.md`. Open the PR.

### Task 16 (added 2026-10-07 by the founder): three pledge share cards

The rally deck's single "Pledged" backer slide becomes three pledge templates, built in the existing canvas share-card system (`lib/canvas-share`, `lib/nominate/shareCard.ts`), minted only when a confirmed pledge exists:
1. **Backer + beneficiary:** the fan's photo or initials and public name, the amount, and the beneficiary organization in a clean blue-bordered treatment (the #4a8dff family). A private backer is never named.
2. **The big number:** "I pledged" over the dollar value as large as the canvas allows (fits $5 through $999,999 without clipping), then "to <Organization>".
3. **Subtle and elegant:** the amount with the speaker >> podcast pair.

Copy follows `docs/german-copy.md` ("pledged", never "raised"). Built by a Fable 5.1 subagent on `feature/pledge-cards` (worktree `.claude/worktrees/pledge-cards`), reviewed from rendered PNGs, then merged into this branch.
