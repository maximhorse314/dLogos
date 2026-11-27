# Pledge flow improvements (2026-10-07)

**Status:** Approved design, not built. Architecture record: [`docs/features/pledging/architecture.md`](../../../features/pledging/architecture.md) ("Pledge flow improvements, planned").
**Owner:** @ankit. **Ships as three PRs into `develop`:** A (nomination page), B (pledge step), C (journey + Shape step).

## Why

Pledging is the launch's central action, and the surfaces around it still read vote-first:

- The nomination page leads with the vote count.
- The pledge step spreads one decision across two screens: amount, then a separate review page.
- The journey (Vote, Shape, Rally) never offers a pledge unless the fan arrives on a pledge link.

The goal is to make the dollar figure the headline signal, make pledging a single screen, put Pledge into every journey, and back all of it with real social proof.

Everything pledge-related stays behind the existing switches (the `pledging-v1` UI flag, `page_config.pledge_enabled`, `app_configs.pledge_saving_enabled`), so dlogos.xyz does not change until pledging is turned on there.

## Decisions (approved 2026-10-07)

| # | Decision |
|---|---|
| D1 | The hero share-card carousel becomes one rounded image card, GoFundMe style: dots inside at the bottom left, subtle arrows inside at the bottom right. |
| D2 | A "Championed by" row of catalyst faces sits directly under the hero image. Hovering a face shows its details; clicking scrolls to Key Catalysts. |
| D3 | When pledging is live, the sign card headlines **pledged dollars** with a goal bar. Backers and verified votes sit underneath in small grey. |
| D4 | The "OR" divider between Vote and Pledge goes. |
| D5 | The step rail is **Vote · Pledge · Shape · Rally**. Pledge is optional and appears only when pledging is live and the nomination has a beneficiary. Otherwise the rail stays Vote · Shape · Rally. |
| D6 | The pledge step becomes one screen. The Stripe card form sits in a right column using Stripe's **deferred intent** mode (option 1). The separate "Review your pledge" screen is removed. |
| D7 | Shape opens on video by default. A "Why video?" disclosure sits under the recorder. |

## PR A: nomination page

Route: `app/(app)/podcasts/[slug]/guests/[xHandle]`.

### A1. Hero image card (D1)

`_components/sections/HeroSection.tsx` → `HeroShareCarousel`.

- The carousel spans the full main column (drop `max-w-2xl mx-auto`), in one rounded card (`rounded-2xl`, hairline border, 1200:630 ratio as today).
- Dots move inside the image, bottom left: small white pills on a translucent scrim. The active dot is wider.
- Prev and next arrows move inside the image, bottom right: two 32px round buttons, `bg-black/45` with white icons, shown at reduced opacity at rest and full opacity on card hover or focus.
- The existing CSS-radio mechanism is kept (`hero-slide-r-N` radios, `:has()` classes, phones swipe with arrows hidden). Only placement and styling change.
- The share button at the top right and the slide's copy-link click are unchanged.
- The `pt-8 -mb-6` spacing is rebalanced so the "Championed by" row sits tight under the image.

### A2. "Championed by" row (D2)

A new server component, `_components/sections/ChampionedByRow.tsx`, rendered by `HeroSection` directly under the image card.

- **Data:** the same catalysts read the Key Catalysts section uses (`_lib/loaders/catalysts.ts`), first page only. The row renders only when the Key Catalysts section is visible (`model.visible("catalysts")`), so a click never jumps to nothing. It shows only catalysts that have a name AND a photo, up to **5 faces**, then "+N" for the rest of the total. No catalysts with photos means the row does not render. No placeholder.
- **Look:** a "Championed by" label in muted ink, then an overlapping stack of 28px circular faces with a 2px paper ring, then "+N". It uses `AvatarPhoto` (initials fallback, image proxied).
- **Hover or focus on a face:** the existing `HoverTip` primitive shows name, role or descriptor (the card's one-line subtitle), and the first sentence of "Why their voice would be valuable", truncated.
- **Click:** an anchor to `#catalysts` (the section's existing id). Smooth scroll is inherited from the page; with no JavaScript it is a plain jump.
- **Streaming:** the row is in its own `Suspense` with a skeleton the same height, so the hero never waits on the catalysts read.

### A3. Sign card leads with dollars (D3, D4)

`_components/rail/SignFormCard.tsx`.

**When `model.pledgeReady` is true and `pledgeStats` is known:**
- **Headline:** `formatCents(total)` plus "pledged", using the same type ramp as today's vote numeral.
- **Bar:** goal from `pledgeMilestoneCents(total)` (`lib/canvas-share/candidates/pledgeCopy.ts`), the ladder the Pledges section and pledge share cards already use. The bar fill uses the pledge gold; the right label reads "of $1,500".
- **Under the bar, small grey:** "7 backers · 1,052 verified votes", with the votes info tooltip kept on "verified votes".
- With a total of zero, the headline reads "$0 pledged" and the bar is empty with "of $10" (the ladder's first rung). The sub-line keeps backers and votes.

**Otherwise:** exactly today's vote-first card.

**Both branches:** the "OR" divider between the Vote form and the Pledge button is removed. Spacing between them is kept so the two buttons do not touch.

### A4. Pledges in the sign card's supporters list (item 21)

The sign card's supporters list (`VoteCardSupporters`) already merges pledges in when pledging is live:
- Recent / Boosters / Pledgers sorts.
- A gold "$X pledged" detail on pledgers.

The change: when pledging is live and the nomination has at least one public pledge, the list **opens on Pledgers** (`parseRailSort`'s default). There is no second list. Private backers never appear; the board already withholds them.

## PR B: the pledge step

Files: `app/(standalone)/nominate/_components/islands/PledgeStepIsland.tsx`, `PledgeSteps.tsx`, `nominate.module.css`, copy in `lib/nominate/pledgeLogic.ts` (`PLEDGE_TAKEOVER_COPY`).

### B1. Layout

- **Desktop (≥ 960px):** two columns inside the existing card. Left column about 58%, right column about 42%, and the right column is sticky.
- **Phones:** one column, with the right column's content rendered after the left's.

**Left column, top to bottom:**
1. Rotating title and subtext (B5).
2. **Amounts (item 7):** six presets in a 2×3 grid. The preset equal to `openingPledgeAmountCents` carries a **Suggested** chip, and that opening amount moves to **$25**. Below the grid, a large custom field: "$" left, the amount right-aligned in display type, "USD" under the "$".
3. **Social proof line (items 7, 21):** a single line under the amounts that rotates through real recent public pledges, e.g. "Emma S. pledged $250", with a small hands icon and a dismiss ×. It rotates every 4s and holds on reduced motion.
   - Data: a new `loadRecentPledges(speaker, show)` in `_lib/data.ts` over the same `get_nomination_page_pledging` read. Names come from the board's `display_name` (never an email; private backers are already excluded), shortened to first name and last initial for this line. No entries means no line.
4. **Beneficiary card, collapsed (items 6, 14):** logo, name, and "receives $23.75 if the episode is published", with a caret.
   - Expanding shows the description, "Chosen by …", EIN and website.
   - The border and accent use the /vision beneficiary blue (one token in `nominate.module.css`, light and dark).
5. **Summary rows (items 8/9, 11):** You pledge / Earmarked for / dLogos platform fee, with labels at body ink rather than muted. The charge sentence inside this box is removed.
6. **Who is pledging** (signed out only): name, email, and inline email verification (B3).
7. **Public name (items 10, 12/13):** a single checkbox, **"Don't show my name"**, unchecked by default, at body size (15px). An info tooltip carries today's explanation: the public list, sharing with the beneficiary, and the shared vote listing.
8. **"How pledging works" (item 12/13):** a disclosure at 15px with a 16px chevron.

**Right column:**
- The Stripe Payment Element.
- The "View pledge terms" link.
- One charge line: "Charged only if the episode is published within 90 days of your pledge."
- The gold button: **"Pledge $25"**, which tracks the chosen amount.
- "Back".
- "Payments are processed by Stripe."

**Removed:**
- The One-time / Monthly row and its note (item 5).
- `PledgePayStep` and the `"pay"` phase (B2).

### B2. One screen with Stripe's deferred intent (D6)

`<Elements>` mounts with `{ mode: "setup", currency: "usd", appearance }` and **no** `clientSecret`, as soon as the step renders. Stripe.js is still loaded lazily, but now at step mount.

On "Pledge $X":
1. `elements.submit()` validates the card fields. Errors render under the form; nothing is created.
2. The identity gate: the vote is written first if this entry needs one (`usePledgeVoteFirst`, unchanged), and the email is verified (B3).
3. `preparePledgeIntent` creates the draft, the SetupIntent and the server-owned consent text. This is the same route, `POST /api/v2/podcasts/[id]/pledge`, unchanged.
4. `recordConsent` affirms the server's consent text. This is the same route, and it now also carries attribution (#2440).
5. `stripe.confirmSetup({ elements, clientSecret, redirect: "if_required" })`.
6. `awaitPledgeOutcome`, then the celebration, unchanged.

**Invariants kept:**
- The server owns the consent text, and the client echoes it.
- The consent is recorded before the card is confirmed.
- Nothing is charged; it is a SetupIntent.
- The kill-switches refuse at every route.

**What the fan sees before the affirming click:** the amount, the earmark and fee rows, the beneficiary, the charge line, and the terms link. That is the same information the review screen showed, now beside the button.

**If the amount changes after a failed attempt:** the next attempt prepares a new draft. The route already replaces an unconfirmed draft for the same attempt key, and a new attempt key is minted per submit. Implementation verifies this against `pages/api/v2/podcasts/[id]/pledge.ts`.

**Stripe compatibility:** the route creates the SetupIntent with `payment_method_types: ["card"]` (corrected during implementation; an earlier draft said it set none). In deferred-intent mode the Elements options must match the intent, so `<Elements>` passes `paymentMethodTypes: ["card"]` and the server is unchanged. Verified on test mode before merge.

### B3. Email verification inline

> **Superseded in the founder review round (2026-10-07).** The press is not shown at all until the email is verified: the pay column holds "Who is pledging" (name, email, Send code, the code inline) and the card form and the press replace it once the code is checked. The "Verify your email to pledge" press below was built and then removed. Current behavior: `docs/features/pledging/architecture.md`, section B.

A signed-out fan types a name and email. When the email is valid and blurred, a "Send code" control appears beside it. The 6-digit `OtpInput` then renders inline under the email, with "Change email" beside it.

The pledge button reads **"Verify your email to pledge"** and is inert until verification succeeds, with the reason stated as a sentence (no disabled-without-reason).

This uses the same `useOtpVerification` hook, with no new auth path. A signed-in fan never sees any of this.

### B4. Copy (`PLEDGE_TAKEOVER_COPY`)

Register: `docs/german-copy.md`, so no exclamation marks, no em dashes, no hype adjectives.

- `publicToggleLabel` → "Don't show my name". The toggle's stored meaning is inverted at the component boundary; the API field `is_public` is unchanged.
- `cadence*` keys are deleted.
- `payTitle` / `payProcessor` / `paySubmit` are deleted or moved: the button label becomes "Pledge {amount}", and the processor line moves to the right column.

### B5. Rotating title and subtext (item 19)

The pairs rotate as a pair every 5s, crossfading. The first pair is rendered on the server and hydration does not change it (g116). On reduced motion, the rotation holds the first pair. Each pair is shown only if its data exists, so a pair needing totals is skipped when totals are unknown or zero.

| Title | Subtext |
|---|---|
| Pledge now. Pay only if the episode is published. | {total} from {n} backers so far. Your card is saved, not charged. *(needs totals; otherwise: "Your card is saved, not charged.")* |
| Put real money behind this conversation. | Nothing is charged until {guest}'s episode on {show} is published. |
| Your pledge is released when the episode goes live. | {earmark} of your {amount} pledge goes to {beneficiary}. If the episode doesn't happen, you pay nothing. *(needs a beneficiary)* |
| Skin in the game, without the risk. | Backers are charged once, only if the episode is published within 90 days. |
| Votes ask. Pledges commit. | {total} is waiting on this episode. Add yours. *(needs a total above zero)* |

The title is an `h1` with a stable `aria-label` naming the act ("Make a pledge"), so a screen reader does not hear the rotation.

## PR C: journey and Shape step

### C1. Pledge in the rail (D5)

`lib/nominate/logic.ts`:
- `STEPS` reorders to `vote, pledge, pay, comment, boost, boostPay, backingComment, rally, done`, so `isStepSubsequence` holds for every rail.
- `baseRailFor` for `nominate`, `quick` and `voted` returns `["vote", "pledge", "comment", "rally"]` when the entry carries `pledge: true`, and `["vote", "comment", "rally"]` otherwise.
- `railStepFor("backingComment")` maps to `"comment"` on rails that chart `comment`, so Shape lights up either way.

**When `pledge: true` is set:** `app/(standalone)/nominate/_lib/state.ts` / `data.ts` decide it on the server. All of these must hold:
- The podcast's `page_config.pledge_enabled`.
- A resolvable beneficiary.
- `pledge_saving_enabled`.
- The pledging-UI host check. Non-production hosts are on. dlogos.xyz stays off until the `pledging-v1` flag is retired, because that flag is client-only.

The entries that use this rail:
- The nomination page's Vote (`flowHrefs`).
- The home-page hero hand-off.
- The `/nominate` pair stage.

**Flow:**
- **Vote:** picks the pair, as today.
- **Pledge:** the B step, with `afterStep = "backingComment"`. Its "Back" goes to Vote. Its new **"Skip for now"** goes to `comment`.
- **After a pledge:** Shape uses the `pledge` variant. The vote already exists, created by the pledge's vote-first write, and Shape attaches words to it.
- **After a skip:** Shape uses the `vote` variant, which writes the vote with the comment, as today.
- **Rally:** unchanged.

### C2. Video first (D7, items 17, 18)

- **`Steps.tsx` and `CommentStepIsland`:** `initialMode` defaults to `"record"` for every variant. `VoiceRecordPanel` shows its idle controls ("Record video message", "Audio only"); the camera starts only when the fan presses record.
- **"Why video?":** a `<details>` under the recorder. Summary "Why video?"; body: "Video notes land harder than text. They're more likely to be featured to the host and other shapers."

## Error handling

| Case | What the fan sees |
|---|---|
| Card fields invalid | Stripe's inline error; nothing created. |
| Saving switch off | Today's 503 sentence ("Pledging is paused right now. Nothing was saved and nothing was charged."). |
| Prepare or consent fails | Today's notices, rendered in the right column above the button. |
| `confirmSetup` fails | Stripe's message. A retry re-prepares, and the abandoned draft stays unconfirmed (today's behaviour). |
| Email code wrong or expired | The OTP field's own error, stated once; the card form and the press stay off screen until a code checks out (B3, superseded). |
| Catalysts or pledge board read fails | The row or list does not render. The page never errors for them. |

## Testing

- **TDD per unit:**
  - Rail and step logic (`logic.test.ts`: rails per entry with and without pledge, subsequence property).
  - Sign card branch selection (pledge-led vs vote-led, the "of $X" goal, no "OR").
  - The "Championed by" selection (photo-only, max 5, +N).
  - Title-pair selection (skips pairs whose data is missing).
  - The inverted public-name toggle (unchecked ⇒ `is_public: true`).
  - Social-proof rotation data (public only).
  - The one-screen commit order (submit → identity → prepare → consent → confirmSetup), with Stripe mocked.
- **Existing suites that must stay green:** the pledge commit and consent suites, `darkTheme.test.ts` for any new `nominate.module.css` rules, and the demo-mode coverage ledger.
- **Per PR:**
  - `tsc --noEmit`.
  - eslint on changed files.
  - Full `npm test`.
  - `next build`.
  - A Playwright pass against the build at 1440 and 390, light and dark (dark needs the signed-in fixture, g170): no page errors, no horizontal overflow, the new elements present and measured.
- **PR B only:** a Stripe **test-mode** end-to-end on a preview: card 4242, then a confirmed pledge, then the consent row and event present, with 0 charges.

## Out of scope

- Server-side PostHog flag evaluation (C1 keeps prod off).
- A real per-nomination pledge goal set by admins (A3 uses the existing ladder).
- Monthly pledges.
- UTM on votes and boost attribution (tech-debt 2026-10-07).
- Persisting a recorded clip across an OAuth sign-in.

## Open questions

None blocking. The exact /vision beneficiary blue is pinned during PR B (`/for-beneficiaries` uses `#4a8dff` deep, `#7db8ff` light).
