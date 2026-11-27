# The Pot — pledge UX prototype (dialogue-activist framing)

**Date:** 2026-07-29 · **Status:** Built — integrated into the real nomination page, universal roles, boost coexists (84-check Playwright pass) · **Route:** `/prototypes/pledge`
**Owner:** Ankit · **Inputs:** Andrej feedback call (2026-07-29), Hotez/RFK charity-debate pot ($2.62M leaderboard), WilmerHale tax memo, existing `feature/pledge-flow-redesign` modal.

## Why

Pledging is built and deployed but dark in prod. The current flow leads with "Choose a
beneficiary" — a donation frame. Andrej's critique: the fan's goal is **the conversation
happening**, and every pixel between their money and that outcome widens the gap. The
Hotez/RFK pot is the counter-model: the pot is the hero, the leaderboard is the story, the
charity is where the pot goes — nobody is donating, they're bidding a conversation into
existence.

**Persona:** the dialogue activist — eager to vote, comment, pledge, and share. The pot
section is their campaign HQ, presented as cleanly as Kickstarter. Not an audit artifact
for skeptics; campaign momentum for believers.

## Product decisions (interview, 2026-07-29)

| Decision | Call |
|---|---|
| Core frame | **Pot-first.** The pot is the hero object; beneficiary is "where the pot goes." |
| Beneficiary | **One per nomination, chosen by the podcaster** (prototype premise; admin sets it until podcaster tooling exists). Pledger makes zero beneficiary decisions. |
| Boost vs pledge | **Pledge-only flow.** "Charged only if it happens — nothing otherwise" in giant type. Boost stays its own separate product/button. One quiet "fund promotion instead →" link so the two money CTAs never compete. |
| Champions | **Full ranked leaderboard** — name + amount, anonymity opt-out, founding pledge gets a permanent badge. |
| Cold start | **Milestone ladder.** No hard goal, no failure state. Empty state = "Open the pot — be the founding pledge." Ladder shows grayed as the roadmap. |
| Mechanism claim | **We deliver the pot** — lead with collectibility: real pledges from real cards, a named beneficiary who confirms receipt. Delivery promises are **dated and receipted**: at threshold X an offer goes to the show's booking contact within N days; the outcome — including "no response" — is posted publicly. |
| Share cards | **All three**: personal ("I'm in for $100"), pot ("THE POT: $12,550"), combined. Minted at the Champion screen; pot card mintable from the page; milestone crossings auto-mint. |
| Vehicle | **Prototype page first** (`/prototypes/pledge`), mock data, port to the real modal after review. |
| Universal pledging | **One flow, three personas** (added 2026-07-29): a fan backs the conversation, the HOST backs a guest onto their own show, the GUEST backs their own appearance. Same modal — role adapts the Join headline + share-card voice; host/guest rows carry a principal chip on the board. Demo via `?as=fan\|host\|guest`. |
| Enhancement, not replacement | **No invented sections** (Ankit, after review): the page is exactly the live guest page (Case → Voices → Updates → Topics → Supporters) + ONE added section (The Pot). Pot events join Updates as tagged entries; Supporters stays voter-led with champions as a block inside; the rail keeps the real sign-form and RECENT SUPPORTERS. |
| Boost coexists | Boost keeps its own rail card + nav bolt, recolored **sky** (gold now = the pot): pledge = if it happens, boost = promotion now. |

## Copy rules (the honesty system)

Non-negotiable vocabulary, enforced everywhere:

- **"pledged"** never "raised" (Kickstarter's own distinction — raised implies collected).
- **"committed"** never "escrowed / held / waiting." Stripe design is saved mandates, not
  holds. The money is not sitting anywhere.
- **"released to [beneficiary]"** never "we donate." Per WilmerHale: the donation is the
  *donor's* contribution, directed by them, to the charity, with dLogos as agent. Fee shown
  as a separate line. **No deductibility claims in the UI** — one "receipts & taxes" link.
- Delivery promises always dated; outcomes always posted, including no-response.
- Mechanism one-liner (used in the section and in the modal): *"The pot is a funded
  offer — real pledges from real cards, released to the cause the moment the episode airs.
  At milestones we take it to the show, and publish what happened."*

## The design

### Activist arc

vote (I'm in) → voice (my take) → **pledge (my stake)** → **share (my reach)**. The pot is
the campaign's scoreboard; pledging is the natural escalation of the vote, and the Champion
screen hands the pledger straight into sharing.

### Page anatomy — inside the real nomination page (revised 2026-07-29 after review)

The pot is ADDED to the live guest page's experience, not built beside it. The prototype
mirrors the real page (verified against the live Richard Heart × JRE page): sticky
section nav (Context · **The Pot** · Topics & Questions · Supporters · Updates, solid
violet active pill, progress bar, boost/star/share cluster), the "Get {guest} on {show}"
hero with the large glowing pair, the activity chiron (now pot-aware — pledges ride the
same feed as votes and boosts), and the 356px sticky rail: the real sign-form (count,
next-goal bar, name/email, ✨ Vote, sign-with-X/Google) with **the pot rail card directly
beneath it** — the escalation slot — then recent backers. "The Case for This
Conversation" keeps the live page's guest/podcast card pair + prose.

1. **The Pot band** (the star, placed directly after The Case):
   - Hero number `$12,450` in display type; one-line definition: *"pledged to make this
     conversation happen. Released to St. Jude — the show's chosen cause — only when the
     episode airs. Otherwise, nothing."*
   - **Milestone bar** — progress within the current rung; next rung named as a real action
     we take (`Next: $25,000 → we redeliver the offer to the show with a campaign report`).
   - Stats row — backers · biggest pledge · your rank (if pledged).
   - CTA `Add your pledge` + quiet `How the pot works` expander (3 bullets max).
   - **Empty state** flips to "Open the pot" — founding-pledge invitation + grayed ladder.
2. **Pot champions** — ranked leaderboard, top 10 + see-all, founder badge, "you" highlight,
   "Anonymous activist" rows.
3. **Updates** — the delivery log in Kickstarter Updates clothing: dated entries
   ("Pot opened by @riva — $100", "Crossed $1,000 — broadcast on X", "Delivered to the
   show's booking team — awaiting response").

### Milestone ladder (prototype rungs — every unlock is an action we control)

| Rung | Name | Unlock |
|---|---|---|
| first pledge | Pot opened | Founding pledge badge; ledger starts |
| $1,000 | Broadcast | Pot posted from dLogos channels; milestone card minted |
| $10,000 | Delivered | Written offer to the show's booking contact within 7 days; outcome posted |
| $50,000 | Redelivered | Second delivery + public campaign report |
| $100,000 | Undeniable | Press push; the pot is the story |

### Modal — three screens (Join → Confirm → Champion)

- **Join** — live pot-context strip (`$12,450 · 23 backers · next rung $25K`); money-flow
  row (guest → show → green-ring beneficiary); amount tiles anchored high (`$25 / $100 /
  $500 / $2,500` + custom — whale anchors, not a tip jar); trust line in the biggest type in
  the modal: ***"Charged only if the episode happens by Oct 27. Otherwise: nothing.
  Ever."*** Micro-line: *"Your card saves a commitment today — no charge, no hold."*
- **Confirm** — one receipt card: `You pledge $100 → charged when Saylor appears on JRE by
  Oct 27 → $95 released to St. Jude · $5 platform fee`; agent line ("You're directing this
  contribution to St. Jude; dLogos collects as agent"); cancel-anytime; mock card element.
- **Champion** — pot ticks up live to the new total; rank reveal ("You're #7 on the pot");
  milestone-crossing takeover when applicable; three share cards in a row; Rally handoff.

### Share cards (DOM-rendered in the prototype, canvas pipeline is real-build work)

Personal / Pot / Combined, visually faithful to the `draw-boosted` card language the team
already likes.

## Prototype build

- Pattern: `prototypes/pledge/components/` + `pages/prototypes/pledge.preview.tsx`
  (mirrors match/conversation/gathering). `getStaticProps` returns `notFound` unless
  `NEXT_PUBLIC_PREVIEW_ROUTES === "true"` (the g53 production-leak guard).
- Pure logic isolated in `potLogic.ts` (milestone resolution, rank insertion, formatting)
  with unit tests; state machine in a hook.
- Demo data: Saylor × JRE (real artwork, proxied); fictional activist backers; St. Jude as
  demo beneficiary ("the show's chosen cause" is a prototype premise — podcaster-chosen
  beneficiary does not exist in schema).
- **States:** `?state=empty|early|surging|hundredk` ($0 / $1.2K / $27K / $104K). The
  $104K state's updates feed shows the full drama: delivered, redelivered, response pending.
- House primitives only: GoldRingAvatar / PodcastGradientBorder / GreenRingAvatar /
  HexagonVoterAvatar / BlinkerArrow / Button / V3ResponsiveModal / getProxiedImageUrl;
  framer-motion springs on count-ups; prefers-reduced-motion respected.
  (GreenRingAvatar + BlinkerArrow `tone`/`delay` exist only on `feature/pledge-flow-redesign`
  — the branch this is built on.)

## Flagged for real build (not in prototype)

- Pledge-expiry decay vs. pot total (90-day windows mean the pot is a rolling sum).
- Podcaster-chosen beneficiary — schema + tooling.
- **Tax-structure reconciliation (WilmerHale memo vs. shipped code).** The current
  implementation is the memo's **Structure 1** (single payment to company): one
  Stripe charge to dLogos's account, funds commingled with revenue, admin later
  ACHs the beneficiary from the business bank (every.org is used only as the org
  directory). Under Structure 1 the pledger gets **no charitable deduction** and
  "released to [beneficiary]" is legally "dLogos donates." The prototype's copy
  ("you're directing this contribution; dLogos collects as agent") describes
  **Structure 2 / platform-as-agent** — the copy is ahead of the plumbing and must
  be made true before real launch:
  - Route the conditional (donation) portion through a charitable
    recipient-of-record at charge time — every.org's donation rails are the
    natural fit (their 501(c)(3) receives, issues the contemporaneous written
    acknowledgment the memo requires at $250+, and regrants to the beneficiary);
    dLogos never takes unrestricted ownership. Alternative: Stripe Connect
    destination charges per charity — heavier, avoid.
  - The platform fee stays a separate service payment to dLogos (the receipt
    already splits it; the split must become real at the rails level).
  - Boost-now money is a payment to dLogos for promotion services — correctly
    non-deductible, never framed otherwise.
  - Any interim custody requires a segregated account, not the operating account.
  - **Quid pro quo guardrail:** pledger perks must stay incidental (badge, rank,
    share cards — fine; no merch/tickets/ad value). A HOST pledging behind a
    guest on their own show, or a GUEST backing their own appearance, plausibly
    receives a business benefit — keep all tax-adjacent framing fan-only and
    show hosts/guests no tax language at all.
  - Keep the standing copy rule: **no deductibility claims in the UI, ever**
    (the memo's highest-risk formulation); "receipts come from the charity" is
    the only substantiation promise.
- Leaderboard API + anonymity settings; founding-pledge flag.
- Canvas share-card variants; milestone auto-mint + broadcast automation.
- Delivery-log admin tooling (the "we asked, here's what happened" ledger).
- Speaker × speaker / IRL: the pot model is pairing-agnostic — the "show" slot swaps for a
  second speaker or a venue.
