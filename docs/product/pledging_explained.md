# How pledging works on dLogos

The team guide to pledging: what happens when a fan backs a conversation with
money, which parts are live, and which parts are deliberately switched off.

This is the plain-English explanation. The engineering record is the architecture
doc (`docs/features/pledging/architecture.md`); the original design and phase plan is the
spec (`docs/archive/superpowers/specs/2026-08-10-pledging-production-design.md`). Where
the three disagree, the spec wins and this file is wrong.

---

## The one-sentence version

A fan saves a card behind a specific guest on a specific podcast. Nothing is
charged. If that episode is confirmed, the card is charged once, and most of the
money is released to a nonprofit chosen for that nomination. If the episode is
never confirmed, the fan is never charged.

---

## The three switches, and what is on today

Everything below is built. What actually runs is governed by three independent
gates, each fail-closed (an unreadable switch means off, never on):

| Switch | Where | State today | What it governs |
|---|---|---|---|
| `pledge_saving_enabled` | `app_configs` | **off** on staging/prod; on for preview review | Whether a card can be saved at all. Off = no draft, no Stripe intent, no consent. |
| `pledge_charging_enabled` | `app_configs` | **off everywhere** | Whether any charge path may execute. Stays off until Stripe crowdfunding approval + counsel sign-off (P7). |
| `pledge_communications_enabled` | `app_configs` | **off everywhere** | Whether the email drainer runs. Receipts and reminders are **recorded** either way; off means they are not **sent**. |
| `page_config.pledge_enabled` | per podcast | off unless set | Whether that show's nomination pages offer pledging at all. |

So "pledging live on testnet" means: merge this branch to `develop` (migrations
auto-apply to staging), flip `pledge_saving_enabled` to `true` in the staging
`app_configs`, set `page_config.pledge_enabled` on the podcasts that should take
pledges, and assign each nomination (or the show) a beneficiary in the admin
Pledges section. Charging and email sending stay off; cards save for real, money
never moves, receipts accumulate unsent but readable on `/pledges`.

Revocation and webhook ingestion are **never** gated — a paused platform must
still let a fan revoke, and must still record what Stripe says happened.

---

## What a pledge is

Voting is free. A pledge is the paid signal: money that only moves if the
conversation actually happens.

Every pledge is conditional. Nothing is charged up front and there is nothing to
split. On confirm, Stripe saves the payment method (`SetupIntent`, no hold, no
authorization against the balance) and captures nothing. The saved card sits
idle until one of three things happens:

1. **The episode is confirmed.** The card is charged once, for the full pledge —
   when charging is switched on.
2. **The fan revokes.** From `/pledges`, any time before confirmation. The whole
   pledge is released; nothing is charged.
3. **The window closes.** The pledge lapses and nothing is charged.

**One active pledge per fan per nomination.** A fan who already holds a live
pledge on a nomination is refused a second one before any card is taken, with a
pointer to `/pledges` to change or revoke the one they have. Changing the amount
is revoke-plus-new after confirmation, a redraft before it. A fan can hold
pledges on any number of *different* nominations.

**The pledge casts its own vote.** Pledging no longer requires voting first: the
flow collects name and email when it holds no identity, verifies it with a
six-digit email code, and writes the nomination vote itself before payment — so
the server's has-voted gate is satisfied rather than worked around. Pledge
management always requires a verified account; the code step is skipped only for
fans already deeply signed in.

---

## Where the money goes

A pledge has two parts, both shown on screen before the fan confirms:

- The **earmark**: the amount released to the nonprofit chosen for this
  nomination — the total minus the fee. Stored as a constrained column
  (`earmark + fee = total` is a database CHECK, not arithmetic in a file).
- The **dLogos fee**: the greater of 50¢ and 5% of the total. Every surface
  shows the fee as an exact dollar figure, because below $10 a flat "5%" would
  understate it.

dLogos acts as **agent and payment processor** for the earmarked portion, not as
its recipient. The consent the fan affirms directs that portion to the named
charity — legal name, EIN and assignment id are inside the hashed consent text,
so an admin changing the assignment later cannot change what was agreed.

What is true today: **no money has ever moved.** Charging is off. The custody
model that follows a charge — a segregated FBO bank account funded by settlement
sweeps, per-charity sub-ledger, remittance batches, charity acknowledgment —
is designed (spec §7) and not built. That is P7, gated on Stripe's crowdfunding
approval and counsel's confirmation.

---

## Who the nonprofit is

The fan does not pick it. It is set per nomination — by a dLogos admin today
(the surface says **"Chosen by dLogos"**), by the show itself later ("Chosen by
the show") — and the flow shows the organization, with its legal name, before
the fan confirms.

- The registry is `verified_organizations`, populated from **every.org** (which
  supplies name, EIN, description and logo). Only active, 501(c)(3)-verified
  organizations can be assigned, enforced in the database.
- The assignment **freezes** once a pledge exists against that nomination whose
  status is neither pending nor failed — an abandoned draft or a failed attempt
  does not lock it. Frozen means it cannot be changed, re-keyed or deleted, so
  nobody can redirect money already pledged.
- A show-level default can exist; a nominee without its own assignment inherits
  it. Pledges made under the inheritance don't freeze the default — each pledge
  records its own recipient in its own consent, so it is unaffected either way.

A nomination with no organization assigned is not accepting pledges, and the
flow says so instead of asking for an amount.

---

## The window

90 days from the pledge, end date shown before confirming and written into the
hashed terms. One renewal maximum; nothing lives past 180 days from the first
affirmation.

**Renewal is built.** T-14 / T-7 / T-2 reminder emails and the lapse notice are
recorded at affirmation as future-dated outbox rows (they send themselves when
the drainer runs; nothing sends while communications are off). Renewal is an
authenticated in-app confirm on `/pledges` — the email only links, it never
acts — and archives the old consent by writing a new revision, never editing.
Post-lapse, a 30-day reactivation window exists; re-affirmation (after a card
change) is its own act that moves no dates.

---

## The fan's name

The public toggle governs public surfaces only. On: the name appears on the
nomination board, feeds and leaderboards. Off: the fan's money still counts in
every total, but no surface names them — the board says "N more backers are not
shown by choice," measured, never inferred.

Either way, the fan's identity is shared with the nonprofit that receives the
money, because the organization must be able to acknowledge who gave. The
consent text says this beside the toggle, so nobody agrees to anonymity we
cannot provide.

Two different database predicates enforce the split — `pledge_counts_publicly`
for totals (includes private money), `pledge_on_leaderboard` for anything that
names a person. Any new surface must call one of these, never inline its own
status filter.

---

## Taxes

Pledges are not tax-deductible. dLogos is not a charity, and it directs your
earmarked contribution as your agent.

The terms, the consent text and the receipts all state this in those words.
Deductibility turns on who the recipient of record is, and that is unresolved
until P8. dLogos issues no tax receipts.

---

## What the fan sees, end to end

1. **Entry.** The Pledges section or rail card on a nomination page, the gold
   Pledge button on the sign/voted cards, or `#pledge` in the URL. All gated on
   the show's `pledge_enabled` flag.
2. **The takeover** (full-screen, three steps: Pledge → Pay → Rally). Amount
   opens on $10 (or the show's own first preset), one-time vs monthly is shown
   with monthly disabled and marked "Coming soon" — nothing behind it exists
   yet. Identity fields + email code appear only when the flow holds no
   verified identity.
3. **Pay.** The beneficiary card (every.org logo), the consent text with exact
   fee and earmark figures and the charge-condition sentence, Stripe Elements.
   Card is saved; the pledge reconciles to `(confirmed, active)`.
4. **Rally.** The share step, with a "Pledged $X" share card variant that
   exists only when a confirmed pledge does.
5. **Afterward.** The pledge appears on the nomination board and activity feed
   (if public), on `/pledges` with receipts, timeline and revoke/renew, on fan
   home and the fan's own profile strip. OG share images for the nomination
   carry the settled total.

---

## What can go wrong

- **A second pledge on the same nomination** — refused before the card step,
  with a pointer to `/pledges`.
- **A declined charge** (when charging is on) — grace period, decline notice,
  and the update-card flow (`/pledges/[id]/update-card`): a fresh card save
  with no new consent. Built.
- **A card replaced by the issuer** — a brand change voids the mandate; the fan
  is asked to re-affirm, not silently charged. Built.
- **India-issued cards** — saved but never armed (no e-mandate exists for
  off-session charges), recorded against the pledge; no fan-facing screen for
  this state yet. A real limitation, not an error.
- **Pledging closed for a nomination** — an admin act that revokes every open
  pledge and records a mandatory communication to each pledger, with
  `team@dlogos.xyz` named. Built.
- **An organization losing its standing** — remittance pause; designed, P7.

---

## Where this stands, by system

**Built and in this branch (P0–P6a):**

- The hardened money model: kill switches at every chokepoint, the legal
  state-pair CHECK, the two counting predicates, the atomic charge claim,
  idempotent attempt reservations, per-refund ledger design, append-only
  consent chain with the expiry inside the hashed preimage.
- The full fan experience: takeover flow, nomination board and Supporters
  integration, `/pledges` dashboard on TanStack Query, decline recovery,
  renewal/reactivation/re-affirmation, outcome resolver, allowed-actions flags.
- Durable communications: every receipt, reminder and notice is rendered and
  frozen into `podcast_pledge_communications` at the triggering act, readable
  from `/pledges` regardless of delivery; the drainer Edge Function exists.
- Public visibility: batch totals RPC, activity feed rows, discovery chips,
  fan home and profile surfaces, OG share figures — all hidden at zero.
- Admin operability: episode confirmation, beneficiary assignment (frozen by
  the database, `PLD01`/`PLD02` refusals), ledger, closure, reconcile lists,
  platform metrics.

**Built but switched off:**

- Email sending (`pledge_communications_enabled=false` — rows accumulate,
  nothing sends). To send: flip the flag and set the Resend key in the Edge
  Function secrets.
- The Resend marketing event (`CAMPAIGN_PLEDGED`) fires from the consent route
  but is gated by `DEBUG_RESEND_SYNC` in the ops-runner droplet env.

**Not built (in order of likely arrival):**

- **U10** — the Slack notification to the team on each affirmation
  (authorized; a draft migration exists uncommitted; the Edge Function and
  tests do not).
- **Monthly pledges** — declared in the UI, disabled; needs schema, Stripe
  subscriptions, new consent language, cancellation surface.
- **P6b** — admin-configurable milestones, the public "episode confirmed"
  story and its notification, search-result chips, the pledge share-image
  template.
- **P7** — the charge itself in production: Stripe crowdfunding approval
  (conversation open, Ankit owns), FBO bank sweep, remittance + itemized
  statements, charity acknowledgment tracking, dispute reserve, charging flip.
- **P8** — deductibility (recipient-of-record work; likely every.org or
  Connect-shaped).
- **Legacy petition pledge retirement (D14)** — the old `petition_backers`
  system still exists beside the new one.

---

## Frequently asked questions

### Is anything charged when a fan pledges?

No. The card is saved and nothing is captured. No hold, no authorization.

### Can the fan choose the nonprofit?

No. It is assigned per nomination and shown before confirming.

### Can the fan cancel?

Yes — the whole pledge, any time before the episode is confirmed, from
`/pledges`. Revocation is never gated by any switch.

### What are the bounds?

$1 minimum, $250,000 self-serve maximum (O1, provisional pending Ankit's veto —
`lib/pledging/shared.ts` and a matching database CHECK). Below $10 the 50¢ fee
floor exceeds 5%, which is why the exact fee figure is always on screen.

### Can a fan pledge twice on one nomination?

Not while a pledge stands — one active pledge per fan per nomination, enforced
before the card step and by a database unique index behind it. After revoking
or lapsing, yes. On other nominations, always.

### Does the fan get a receipt?

Yes — recorded against the pledge at the moment of the act and readable on
`/pledges` whether or not the email is ever sent. The strongest status shown is
"accepted" (Resend accepted the send); we never claim "delivered" because no
bounce webhook exists to know it.

### Will the nonprofit know who gave?

Yes, whichever way the public toggle is set. The toggle controls public
surfaces, not what the recipient is told.

### Does pledging require an account?

Managing money does. The flow itself collects name + email and verifies with a
six-digit code inline, which creates the account as part of pledging — a fan
never hits a login wall before the flow.

---

*Reviewed 2026-08-13 against the P6a build on `feature/pledging-production`
(PR #2063). Anything here that a code path contradicts is a bug in this file.*
