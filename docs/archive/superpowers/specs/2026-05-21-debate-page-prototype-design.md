# Debate Page Prototype — Design

**Date:** 2026-05-21
**Status:** Draft, awaiting review
**Scope:** Static prototype under `pages/prototypes/debate.tsx`. No backend wiring. Mock data only.

## Summary

A prototype of the **official debate page** — two speakers, one motion, one beneficiary, one growing pot. Mirrors the nomination page's rhythm but at ~1.5× the visual weight, with a boxing-fight-card grammar (red corner vs blue corner) replacing the gold-ring → arrow → purple-ring grammar of the nominate page. The novel mechanic is **putting money on a side**: the existing Boost UX from `NominationBoostCard.tsx`, adapted so a backer locks in to one side and sees a live payout preview. After a confirmed stake, a **share modal triggers automatically** with a side-tagged share card.

Language constraint throughout: **never "bet"**. Use **back**, **put money on**, **stake**, **champion**, **side with**. "Pot", not "pool". "Backers", not "bettors".

## Lifecycle scope

The prototype depicts the **pre-debate, open-for-backing** state only. Live, locked, and resolved states are out of scope (gestured at via status pills and copy, but not rendered).

## Goals

1. Make the **motion** the most prominent element on the page — bigger than the speaker names. The question is the protagonist; the speakers are the cast.
2. Convey **competition** between two named figures using a red-corner / blue-corner visual grammar.
3. Let users **put money on a side** with the same Radix-slider UX as the existing boost card.
4. Make the **payout split** unambiguous and on-page — not buried in tooltips.
5. Trigger a **share modal immediately after a stake confirms**, with a pre-filled, side-tagged share card.
6. Surface a **podcasts-in-consideration** rail that's punchy enough to read as a call-to-action ("Call on Lex"), not just a list.

## Non-goals

- Live state, locked state, resolved/winner state. Out of scope for this prototype.
- Real Stripe wiring. Stake confirmation is faked via a query param (`?staked=A` / `?staked=B`) or a debug button.
- Multi-debate listing or browsing. Only one debate exists in the prototype.
- More than two speakers per debate.
- Backend RPC / database changes.
- Mobile-first redesign. Mobile is supported (sticky two-button bottom bar), but desktop is the canvas.

## Page structure

Sections, top to bottom:

1. **Top bar** — reuse nomination top bar pattern (`prototypes/nom-6/components/TopBar.tsx`). Eyebrow text: `OFFICIAL DEBATE · OPEN FOR BACKING`. Countdown chip placeholder ("Locks at debate start").
2. **Sticky motion bar** — pinned under the top bar on scroll, one line, the motion in compact serif. Keeps the question visible while scrolling.
3. **Hero — Tale of the Tape**
   - **The motion** in massive serif (largest type on the page) — 2 lines max.
   - `[Speaker A] vs [Speaker B]` as a secondary headline below.
   - Two corner portraits, sized 160px+ on desktop. The gold-ring pattern from `HeroSection.tsx` is reused with two new gradients:
     - **Red corner ring**: `linear-gradient(135deg, #fb7185, #e11d48, #9f1239)` for Speaker A.
     - **Blue corner ring**: `linear-gradient(135deg, #60a5fa, #2563eb, #1e3a8a)` for Speaker B.
   - Each portrait has a stance line beneath ("Says yes — argues that..."), an X handle, and a follower count.
   - Center: a glowing `VS` wordmark replaces `BlinkerArrow`. Below VS, a small "Playing for [Beneficiary]" chip with the beneficiary logo.
4. **Live pot** — the money split, oversized
   - Two giant counters: `$24,310 backing [A]` / `$18,940 backing [B]`.
   - A single horizontal split bar (red / blue) showing the percentage of the pot per side.
   - Backer count and hex avatar stack under each, tinted to side color (red-tinted and blue-tinted variants of `HexagonVoterAvatar`).
   - Status pill: `🟢 Open for backing · locks at debate start`.
5. **Back a side** — the boost mechanic adapted
   - Two giant CTAs: `Back [Speaker A]` (red) and `Back [Speaker B]` (blue), side by side.
   - Clicking either opens the boost panel inline on desktop, as a sheet on mobile. Slider + preset USD steps copied from `NominationBoostCard.tsx`.
   - Below the slider: a **live payout preview** — *"If [A] wins, your $25 stake returns roughly **$42**"* — computed from current pot ratio and the published split.
   - Confirm CTA links to a fake-success URL that sets `?staked=A` and triggers the post-stake share modal.
   - Once committed: the chosen CTA transforms into `Locked in for [A] · +Add more`. The opposing CTA dims with `Locked in for B can't switch sides`.
6. **Post-stake share modal** — triggered automatically when `?staked=A|B` is present in the URL
   - Full-screen sheet on mobile, dialog on desktop. Subtle confetti.
   - Confirmation headline: *"You're backing [Speaker A]"*. Red corner badge on the speaker's portrait.
   - The motion repeated in serif.
   - **Share-card preview** — a 1200×630 image styled like `public/endorsement-card.html`: user's avatar tagged onto Speaker A's corner, motion as the headline, pot snapshot baked in. For the prototype, a styled HTML card is acceptable (no real image generation).
   - Three share rails: `Post on X` (pre-filled copy, side-tagged), `Copy link` (with `?side=A` referral param), `Download image` (mock — disabled or screenshot-only for v1).
   - Soft secondary: *"Rally your side — refer 3 friends and we'll match $5 to your stake"* (knob, placeholder).
   - Dismiss returns the page to a `You're backing A` state (committed-side styling everywhere).
7. **How the money moves** — explicit, illustrated
   - A static 3-step diagram (no animation required for v1).
   - Step 1: Total pot · Step 2: Host judges the winner · Step 3: Winners get stake back + share of losing pot. Beneficiary takes a fixed slice. The podcaster (the host who judged) takes a small slice. Platform takes a small slice.
   - Four percentage chips: `Winning backers 70% · Beneficiary 20% · Podcaster 5% · Platform 5%`. Flagged as a knob. The podcaster slice is what gives a host a real reason to accept the debate.
8. **The motion in depth**
   - Big serif question card, 2–3 sentences of framing context.
   - Two collapsed cards: *"Read [A]'s opening statement"* / *"Read [B]'s opening statement"*. Reuses the `NominationContextSection` collapse pattern.
9. **Podcasts in consideration — aspirational targets**
   - Horizontal carousel of podcast cards, reusing the purple gradient border (`PodcastGradientBorder`).
   - Each card: podcast art, host avatars, listener stat, a primary `Call on [host]` CTA, and a counter ("1,284 calling on Lex").
   - Card energy comes from oversized art, a slight tilt-on-hover, and side-by-side podcast logos visually colliding with the two speaker portraits.
   - Final tile: `Suggest a podcast`.
   - Section caption: *"The first host to accept becomes the judge."* — ties the section back to resolution.
10. **Backers wall + share**
    - Recent backers as `HexagonVoterAvatar` instances, tinted to the side they're on. Rotating ticker.
    - Share CTAs auto-fill side (`I'm backing [A] in [motion]`).
11. **Updates feed** — optional, may be empty in v1. Reuses `NominationUpdatesSection` if included.
12. **Mobile sticky bottom bar** — two-up `Back A` / `Back B`. Post-stake state: `Locked in for [A] · +Add more` + a small `Share` icon.

## Tech notes

- **File layout** mirrors the existing `prototypes/nom-6/` shape:
  ```
  pages/prototypes/debate.tsx              # the page
  prototypes/debate/
    components/
      HeroSection.tsx
      LivePotSection.tsx
      BackASideSection.tsx
      PostStakeShareModal.tsx
      HowMoneyMovesSection.tsx
      MotionInDepthSection.tsx
      PodcastsInConsiderationSection.tsx
      BackersWallSection.tsx
      MobileBottomBar.tsx
      TopBar.tsx
      data.ts
      types.ts
      index.ts
  ```
- **Reused primitives:** `Text`, `Button`, `HexagonVoterAvatar`, `PodcastGradientBorder`, `Dialog`, `RadixSlider`, the slider step constants from `lib/boost/constants.ts`. Pull the ring pattern from `components/nomination/HeroSection.tsx` and parameterize the gradient.
- **New shared bits**: a `<SideRingAvatar>` that takes `side: "red" | "blue"` and mirrors the gold-ring construction. Lives in `prototypes/debate/components/` for now; can be promoted to `components/v3` later if the pattern survives review.
- **Mock data** lives in `prototypes/debate/data.ts`. One debate, two speakers (placeholder public figures with Unsplash portraits), one beneficiary (placeholder e.g. GiveDirectly), 5–8 podcasts in consideration with realistic counts.
- **Stake flow simulation** — the `Back [A]` CTA links to `/prototypes/debate?staked=A`. The page reads the query param, sets internal state, and opens the share modal. No Stripe roundtrip.
- **Routing** — single page; no dynamic segments. The whole prototype is one page at `/prototypes/debate`.

## Visual system

- **Speaker rings reuse the gold-ring construction pattern, recoloured.** Exact same DOM shape as the existing gold ring (`bg-gradient-to-r ... p-[3px]` → inner `bg-white dark:bg-[#090909] p-[4px]` spacer → `<Image rounded-full>`). Only the gradient changes. This keeps the depth, glow, and "premium" feel of the gold ring while marking each speaker by side.
- **Red corner** (Speaker A): `linear-gradient(135deg, #fb7185, #e11d48, #9f1239)`. Used for the ring, ticker tints, CTA fill, hex avatar borders.
- **Blue corner** (Speaker B): `linear-gradient(135deg, #60a5fa, #2563eb, #1e3a8a)`. Same treatment.
- **Gold** remains reserved for the beneficiary thread (the "Playing for X" pill and beneficiary chips), so red and blue read as competitors and gold reads as the cause they're both fighting for.
- **Beneficiary**: neutral teal/gold accent — TBD per the beneficiary's brand if a real one is chosen.
- **Typography**: motion uses the existing `font-author` serif at ~1.5× the nominate hero scale.
- **Spacing**: every section is taller than the equivalent nominate-page section by ~25–40%. The page should feel oversized.

## Open knobs

1. **Payout split**. Default 70/20/5/5 (winners / beneficiary / podcaster / platform). Adjustable in `data.ts`.
2. **Motion**. Default to something punchy and recognisable (placeholder candidates: AI safety stance, crypto regulation, free speech online). Mockable in `data.ts`.
3. **Speakers**. Pick two well-known figures with public images, or specify in `data.ts`.
4. **Beneficiary**. Default placeholder (e.g., GiveDirectly or EFF). Replaceable in `data.ts`.
5. **Share image**. Prototype uses a styled HTML card. Real image generation (à la `public/endorsement-card.html`) is out of scope.

## Validation plan

- Visual review via Playwright against `localhost:3100/prototypes/debate` in the four states:
  1. Untouched (no `?staked` param).
  2. Backing A (`?staked=A`) — share modal open, then dismissed.
  3. Backing B (`?staked=B`) — same.
  4. Mobile (resized viewport) — sticky bar visible, hero stacks vertically, share modal becomes a sheet.
- No backend, no migrations, no API to validate.

## Out of scope (deferred)

- Live state, locked state, resolved/winner state UI.
- Real Stripe wiring and post-stake redirect handling.
- A real share-image generator.
- A debates-listing page or browse experience.
- Multi-side debates (>2 speakers).
- Admin tools, seeding tracker integration.
- Auth gating. Anonymous staking is fine for the prototype.
