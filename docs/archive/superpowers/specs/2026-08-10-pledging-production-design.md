# Pledging in production — design and phased build (v2)

Status: **Awaiting sign-off**
Owner: Ankit
Architecture doc: [`docs/features/pledging/architecture.md`](../../../features/pledging/architecture.md)
Prototype (UX reference): `/prototypes/pledge` round 8 (`prototypes/pledge/`) and its spec `2026-07-29-pledge-pot-prototype-design.md`
Prior work: PR #1682 (`feature/pledging-rollout`, ~1,600 commits behind develop, 85 of 115 files never merged — harvest per-epic, never rebase; close the PR when P0 lands)

v2 supersedes v1 after two adversarial review passes (45 findings raised, every
surviving finding verified line-by-line against `origin/develop`) plus three deep
investigations: Stripe custody topology, Kickstarter-grade UX gaps, and the
lifecycle/gating design. Everything in this document cites the code it describes.

---

## 1. What pledging is

A fan pledges money behind a guest-on-podcast nomination. **The card is saved, not
charged.** It is charged only if the episode is confirmed. Until then the pledger can
revoke the whole pledge. Most of the money is earmarked for a nonprofit chosen for
that nomination; dLogos retains a platform fee and acts as **agent / payment
processor, not recipient**.

### Counsel's binding conditions (Fred/Adam, 2026-08-05)

1. The charitable portion is **legally earmarked** as a contribution to the charity, stated in the Pledge documentation text.
2. The donor **affirmatively directs** the contribution, stated in that text.
3. Funds are **segregated from company revenue** — "a separate Stripe FBO account" receives the earmarked funds (§7 resolves what that means in practice).
4. The charity **acknowledges** the donation; dLogos assists by identifying donor + amount.
5. The platform acts as **agent / payment processor**, not recipient; dLogos remits from the FBO account to the charity.
6. dLogos **captures and reports every donation regardless of size**.

Counsel proposed two phases: stand the system up with these processes in mind, then
work with Stripe on what donor deductibility additionally requires. This spec follows
that split — but **"charging is disabled" is an enforced property from P0, not an
operational assumption** (§5.3), because two live routes can execute real charges
today with no environment gate at all (S22).

---

## 2. Decisions

### Ratified by Ankit 2026-08-10 (do not re-litigate; change here first)

| # | Decision | v2 refinement |
|---|---|---|
| **D1** | **Conditional-only.** Every pledge is 0:100 — a SetupIntent, nothing captured until the episode is confirmed. Send-now leg frozen. | Enforcement moves to **P0**: the route rejects any non-0:100 split server-side and never takes the `PaymentIntent` branch. Until then "no charge" is only a config setting away from false. |
| **D2** | **Pooled FBO + internal per-charity sub-ledger.** | Concretized by research (§7): the FBO account is a **bank** account, not a Stripe product. Stripe's Transfer API only pays connected accounts, so every Stripe-native segregation route requires per-charity Connect onboarding — the premise D2 rejected. Needs counsel's confirmation of the bank-layer reading. |
| **D3** | **Fee deducted from the pledge.** Earmark = `total − fee`, stored `NOT NULL`, `CHECK (earmark_cents + fee_cents = total_amount_cents)`. | Unchanged. |
| **D4** | **Beneficiary set by a dLogos admin today, podcaster later.** Keyed `(podcast_id, nominee_profile_id)`, `set_by` discriminator, server-side resolver overrides the client. | Plus: resolver must require `is_501c3_verified = true` (S21) and the pledge consent embeds the beneficiary **assignment id + legal name + EIN** so a race with an admin change is impossible (§5.5). |
| **D5** | **Public at save time; no per-surface "not charged" label; one DRY copy source** feeding tooltip + legal doc + emails. | Refinement: syndicated surfaces (share cards, feed rows, card badges) carry a ≤30-char qualifier from the same DRY source — "pledged · charged only if it airs" — because a tooltip does not travel to X. |
| **D6** | **Revoke the whole pledge until the episode is confirmed.** 90-day expiry stays as lapse; renewal path built (§6). | Revocation wins the revoke-vs-confirm race, enforced by row lock, not check-then-act (§5.2). |
| **D7** | **Public surfaces show the total; breakdown only on receipts/emails/own pledge page.** | Refinement: the **backer count travels with the total** everywhere ("$8.4K · 37 backers") — a count is not a breakdown, and an amount without its count reads as one whale. |
| **D8** | **The pledge experience is big, bold, staged steps in the delphi register, modeled on `/prototypes/nominate`.** | Precision: the round-8 prototype deliberately built this as a **full-screen takeover** (its docblock: "a full page, not a modal") — that takeover *is* the "big modal" D8 describes; it replaces the page for its duration and hands back. Also: there is **no pledge step in the engage modal** to replace — the live step is `StepPledge` inside `UniversalShare` (`components/podcast/v3/universal-share/UniversalShare.tsx:536`), whose mutual exclusion with topics/questions (`:528/:537`) is what retiring it fixes. |
| **D9** | **Beneficiary freezes at first pledge; admin may close pledging for a nomination, with a mandatory email** to every pledger (contact `team@dlogos.xyz`). | The mandatory email means admin-close ships **after** the durable outbox (phases reordered, §9). |
| **D10** | **Money receipts are durable** — immutable record at charge time, stored rendered content + template version, DB-backed outbox with retries/idempotency, readable from the dashboard even if email fails. Checkout succeeds when the financial transaction succeeds. | Plus a receipt at **save** time too: from the fan's perspective saving a card against a promise is the event, not just the charge. |
| **D11** | **Charity acknowledgment per remittance batch**, itemized, immutable statement; track requested/received/overdue; escalate; don't block the next batch absent a discrepancy. | Needs a **terminal state**: past an overdue threshold, no further remittance to that charity until acknowledged, plus a decision rule for already-remitted unacknowledged funds. Non-blocking forever = remitted funds with no evidence of receipt, permanently. |
| **D12** | **Report all three tiers with privacy separation**; snapshot minimum donor identity; retain completed pledges after account deletion. | Retention requires the FK work in S19 — today the compliance ledger is CASCADE-deletable via the podcast. |
| **D13** | **Cap $1 to Stripe's maximum, DB-enforced.** | Blocked as written: "Stripe's maximum" is not one number (12-digit ceiling most networks, 9 for Amex, and Stripe's API doc contradicts its own support page). **Ankit must pick a literal** (§11). Standing recommendation: self-serve cap + manual path above it. |
| **D14** | **Retire the legacy petition pledge system.** | Includes re-pointing or deleting `FanProfileView`'s four live `USER_ACTIVITY_TYPE_PLEDGE` branches (:127/:193/:219/:251) — they render *legacy* pledges, so retiring `petition_backers` without touching them silently empties the profile's pledge rows (§8.1). |
| **D15** | **Milestones admin-customizable per nomination, optional auto-email on hit.** | `RESEND_EVENTS.MILESTONE_REACHED` + its automation already exist in `constants/resend/` for votes — extend, don't mint. |

### Open decisions (block specific phases; owner: Ankit unless noted)

| # | Question | Blocks |
|---|---|---|
| **O1** | **The cap, as a literal integer.** Recommendation: $5,000 self-serve, manual path above. Also: raise the floor to $10 or display the exact `max(50¢, 5%)` fee — below $10 the flat "5%" framing understates the fee. | P2 |
| **O2** | **India-issued cards.** A bare SetupIntent registers no e-mandate, so **every** India-issued card pledge will be declined at charge time ("Without a mandate for an off-session payment, the payment is declined"). Options: (a) detect and refuse at save with an honest message; (b) register mandates via `payment_method_options.card.mandate_options` + AFA and accept the 24h pre-debit notification duty. Recommendation: (a) for v1. | P2 |
| **O3** | **Anonymity.** `is_public` is hardcoded `true` (`PhaseOnePledgeFlow.tsx:436`) while docs promise a toggle; condition 4 needs donor identity to reach the recipient-of-record regardless. Either build the toggle meaning "name withheld from public surfaces, disclosed to the charity" and say so in consent, or don't offer anonymity. | P2 |
| **O4** | **≥$250 donations vs deferred deductibility.** IRC §170(f)(8) acknowledgment must be *contemporaneous* — deferring substantiation to P8 makes every ≥$250 donation charged in P7 permanently unsubstantiable. Options: (a) pull donor substantiation into P7; (b) explicit tested "not tax-deductible" disclaimer in consent + receipts, and cap self-serve below $250 until P8. Recommendation: (b) — it matches counsel's own phase-1 posture. | P7 |
| **O5** | **Auth tier.** Boosting works signed-out (`boost-checkout.ts:54`, `requireAuth: false`); voting works at shallow auth; pledging requires deep auth today. "Just another action like voting" argues for shallow-auth pledging with `deferAuthUntilSubmit`; revocation/renewal need an account. Recommendation: keep deep auth for v1, defer auth to the payment step inside the flow so browsing the flow is free. | P5 |
| **O6** | **Editing a pledge.** Kickstarter allows in-place amount changes. Today "pledge more" after confirmation creates a **second row** with its own consent and expiry (`service.ts:214` reuses only pending drafts). Options: (a) amount-increase via consent-superseding update on the same row; (b) multiple rows, grouped everywhere they render, with summed leaderboard rank and single-set reminders. Recommendation: (b) is honest and cheaper; specify the grouping rules. | P5 |
| **O7** | **Does a curable failed charge keep counting in the public pot?** The transition table says yes (a transient decline shouldn't make the pot flicker); the opposite is defensible. | P4 |
| **O8** (counsel) | **Confirm the bank-layer FBO reading** of "a separate Stripe FBO account" (§7), and the agency framing in §11.1. | P7 |

---

## 3. What already exists and is correct

Verified on `origin/develop`. This is why the build is smaller than PR #1682 implies.

- **The card-save mechanic exists.** When a pledge has no send-now portion, the route creates `SetupIntent({usage: "off_session"})` (`pledge.ts` setup branch; the `PaymentIntent` branch two lines above it is the send-now leg D1 freezes). `chargeLaterPledge` confirms off-session (`service.ts:802-853`). `capture_method` has zero hits repo-wide — nothing relies on a card hold, so the 7-day authorization ceiling is irrelevant.
- **Tamper-evident consent capture.** `consent_text_version/_hash/_snapshot/_render_snapshot/_confirmed_at/_ip/_user_agent`, with server-side re-derive-and-throw on mismatch in the consent route. The client cannot dictate what was agreed to. (Its two defects — single-slot overwrite and never being read at charge time — are S10/S11/S20.)
- **Two-axis status model** (`status` × `conditional_status`) — right shape; needs one new value (`charging`, the claim mutex) and a pair CHECK (§5.1).
- **`podcast_pledge_transactions`** — typed money ledger with partial unique indexes on Stripe payment-intent and refund ids.
- **`podcast_pledge_events`** — audit log with actor attribution, JSONB payload, webhook-dedupe index. Append-only **by convention only** (S8-legal): `service_role` holds UPDATE/DELETE.
- **`verified_organizations`** — 501(c)(3) registry with `ein`, `is_501c3_verified`, every.org linkage; re-imports upsert cleanly.
- **`/pledges`** — dashboard, detail pane, receipt dialog, event timeline, per-user read via `backer_id`. Legacy SWR; no empty state; handle-keyed links.
- **`expire_overdue_podcast_pledges()` + pg_cron sweeper** — the house scheduling pattern. Becomes a display-reconciler, not the authority (§5.2).
- **Boost-side prior art to copy:** `lib/nomination/localBoost.ts` (optimistic local mirror), `NominationBoostCard`'s "You contributed $X" banner + `RecentBoostsRotator`, `boostedAmountCents` threaded into the rally share verb, `get_nomination_boost_summary`'s 3-arg profile-first shape, in-app `NOMINATION_MILESTONE` notifications.

---

## 4. Live defects (all verified; none user-facing today — pledging is dark)

P0–P4 fix these. Cross-filed in `docs/tech-debt.md` (2026-08-10 entry).

| | Defect | Evidence |
|---|---|---|
| **S1** | `pledge_causes` anon-writable: no RLS, explicit `GRANT SELECT` to anon, absent from the harden migration's REVOKE list, so the blanket default-privileges GRANT leaves writes open. **Not dead**: `GET /api/v2/pledge-causes` + `hooks/usePledgeCauses` + `podcast_pledges.causes` (written on every draft) + `get_recent_pledges` selecting `pp.causes` all consume it — the whole surface deletes together. | `20260407000003` REVOKE list; `pages/api/v2/pledge-causes.ts` |
| **S2** | `create_podcast_pledge`: `SECURITY DEFINER`, `GRANT EXECUTE` to `authenticated`, zero app callers, already broken (violates `total_amount_cents NOT NULL`) — any logged-in user can write the money table via PostgREST. | `20260407000001` |
| **S3** | Two stats RPCs read different columns (`amount_cents` vs `total_amount_cents`). Writers currently keep them equal (`service.ts:244-245`), so they **can drift**, they don't disagree today. Fix by retiring `amount_cents`. | `service.ts:244` |
| **S4** | `get_podcast_pledge_stats` / `get_recent_pledges`: granted to anon, `SECURITY INVOKER`, over REVOKEd tables — an anon call **errors loudly** (permission denied), it does not return zeros. Live callers use service role, so the exposure is an anon-reachable broken RPC surface, not wrong numbers. Revoke or drop. | `20260407000001:226`, `20260407000003:18` |
| **S5** | No unique constraint on `podcast_pledges` beyond its PK. The duplication vector is **concurrent double-submit** racing the SELECT-then-write draft dedupe — not webhook replay (no webhook handler inserts pledges). Stripe-ID unique indexes alone don't fix it; the attempt-reservation table does (§5.4). | `service.ts:214` |
| **S6** | Stripe intent created **before** the DB draft, with **no idempotency key**; a failed draft insert 500s before the client secret returns → an orphaned *unconfirmed* intent (not a charged fan — nothing confirms without the secret). Fix the ordering and key anyway: orphaned intents + the metadata-patch race are real. | `pledge.ts` |
| **S7** | Draft reuse overwrites intent ids while `handleInitialPaymentSucceeded` records the row's *current* amount, not `paymentIntent.amount` — an abandoned-then-succeeded intent books the wrong figure. | `service.ts:240`, webhook |
| **S8** | No reconciliation sweep for stuck `pending` (lost webhook → charged fan recorded pending forever; `reconcilePendingPledgeIfNeeded` runs only on a page visit). | `service.ts` |
| **S9** | Pledges are handle-keyed end to end (`buildNominationKey` = `${podcast_id}::${x_handle ?? 'general'}`); `nominee_profile_id` exists, trigger-populated, and is read/written by **nothing** in the app layer. X-less nominees can't be pledged for; two on one show collide. Boosts already completed this migration (`20260611120000`). | `lib/pledging/server.ts` |
| **S10** | `consent_confirmed_at` is **written but never read** — no charge path checks consent before taking money. The chain is decorative. | `service.ts:348`; zero readers |
| **S11** | `recordPledgeConsent` is a single-slot `.update()` — no archival; calling it twice destroys the prior consent artifact. | `service.ts:315` |
| **S12** | `verified_organizations` totals maintained only by an explicit app call (`refresh_verified_organization_totals`) — no trigger; any forgetting path leaves per-charity totals stale. | `20260407000003:86` |
| **S13** | `podcast_pledge_events.event_type` is bare TEXT, no CHECK (15 legal values live in a TS union only); `transaction_type` on the sibling table *has* one. | `interfaces/pledge.ts` |
| **S14** | `podcast_pledge_transactions` has no `organization_id` — beneficiary inferable only via the parent pledge; a beneficiary change would re-attribute historical money. | `20260407000002` |
| **S15** | Production gate is client-side only (`usePledgingEnabled` hostname allowlist; **7** consumers + a jest-mocking test, not 6). Server-side, only `page_config.pledge_enabled` gates *creation*; **no charge path is gated at all** (S22). | `hooks/usePledgingEnabled.ts` |
| **S16** | **Three** docs contradict the agent/earmark model: `docs/product/pledging_explained.md` ("pledges are dLogos revenue… not tax-deductible… we don't use Stripe Connect"), `docs/Pledging.md`, `docs/Pledging-post-test.md` (states a split default D1 reverses). All rewritten/retired in P2. **DONE (P2):** `pledging_explained.md` rewritten to the agent/earmark model; the other two deleted, with the README index row repointed at the architecture doc. | docs tree |
| **S17** | **Double-charge path**: `chargeLaterPledge`'s idempotency key is `conditional_charge_${id}_${attempt}` with the attempt incremented **before** the Stripe call — a timeout after remote success mints a fresh key on retry. | `service.ts:820-851` |
| **S18** | **Partial refunds invisible, then misattributed**: `charge.refunded` handler returns early unless the charge is *fully* refunded, then records cumulative `amount_refunded` as one row keyed to the **first** refund's id. Needs `refund.created/updated/failed`, one ledger row per refund id. | `webhook.ts:322-355` |
| **S19** | **Compliance records CASCADE-deletable**: `podcast_pledges.podcast_id ON DELETE CASCADE`; transactions + events CASCADE from the pledge; `nominee_profile_id ON DELETE SET NULL` erases the target of an active pledge. Contradicts D12 retention. | `20260407000001:8`, `20260407000002:132/:148` |
| **S20** | **Draft overwrite keeps stale consent**: the update branch rewrites consent text/hash/amounts and never clears `consent_confirmed_at` — an affirmed-then-redrafted pledge passes a non-null check against terms never agreed to. | `service.ts:240-290` |
| **S21** | `is_501c3_verified` never enforced on any pledge path — resolver filters `is_active` only; the flag is set by the every.org import and admin-editable. An earmark can point at an unverified org. | `service.ts:85/:100` |
| **S22** | **Two live charge routes with no environment gate**: the admin charge-later route and the retry route both reach Stripe; `page_config.pledge_enabled` gates only creation. | `charge-later.ts:69` |
| **S23** | **Expiry duplicated in TS**: `PLEDGE_EXPIRY_WINDOW_DAYS = 90` (`shared.ts:3`) + "within N months" derived copy — a renewed row would render the wrong promise. All expiry rendering must come from the **row**. | `PhaseOnePledgeFlow.tsx:334` |

Also: `pages/terms.tsx` and `pages/privacy.tsx` contain **zero** pledge/payment/charity
language, while Stripe requires the terms to state "the anticipated timing and
frequency of payments". The legally operative documents are P2 deliverables, not an
afterthought.

---

## 5. Lifecycle, gating, and money integrity (the P0/P4 design)

Root cause of S5/S10/S17/S20 and the counts-forever gap: **five independent writers
set the two status axes with no constraint relating them, and every reader invents its
own predicate.** The fix is structural.

### 5.1 The transition table

One pair-CHECK constraint enumerates the legal `(status, conditional_status)` pairs
(added `NOT VALID`, validated after a legacy-row count); two `IMMUTABLE` SQL
predicate functions replace every inlined predicate:

| # | Pair | Meaning | `pledge_counts_publicly` | `pledge_on_leaderboard`* |
|---|---|---|---|---|
| 1 | `pending / none` | draft; no card, no consent | no | no |
| 2 | `confirmed / active` | card saved + consent confirmed; window open | **yes** | **yes** |
| 3 | `confirmed / scheduled_for_charge` | episode confirmed; staged | **yes** | **yes** |
| 4 | `confirmed / charging` | claim held; charge in flight (**the mutex; new enum value**) | **yes** | **yes** |
| 5 | `confirmed / charged` | captured | **yes** | **yes** |
| 6 | `confirmed / failed` | attempt failed, curable in-window | **yes** (O7) | no |
| 7 | `failed / failed` | permanently failed (cap or window) | no | no |
| 8 | `expired / expired` | lapsed — **both axes** | no | no |
| 9 | `canceled / canceled` | revoked — **both axes** | no | no |
| 10 | `refunded / refunded` | refunded post-charge | no | no |

*plus `is_public = true`.

Answers to the transition questions: lapse sets **both** axes to `expired` (nothing
was ever captured — the *pledge* lapsed, and `'failed'` joins the sweep set so a
failed-then-lapsed pledge stops counting); whole revocation sets **both** to
`canceled`; pre-lapse renewal leaves `(confirmed, active)` (only consent + `expires_at`
change); post-lapse reactivation restores both; public totals count pairs 2–6;
the leaderboard is 2–5 ∩ `is_public`.

### 5.2 The atomic charge claim

Episode confirmation stops writing pledge rows entirely — it becomes a **fact table**
(`nomination_episode_confirmations`, keyed `(podcast_id, nominee_profile_id)`, with
`revoked_at` for un-confirming), which dissolves the revoke-vs-confirm race instead of
arbitrating it. A `SECURITY DEFINER` function `claim_pledge_for_charge(pledge_id,
attempt_key, consent_version, …)` takes `SELECT … FOR UPDATE` on the pledge row and
verifies, inside the one transaction that authorizes money:

1. current, unsuperseded consent (`current_consent_id` non-null, version match);
2. `expires_at > now()` — **the deadline is checked where money moves; the cron is cleanup**;
3. pair is `(confirmed, active|scheduled_for_charge)`;
4. a live row in the confirmations fact table for the same `(podcast_id, nominee_profile_id)`;
5. `pledge_charging_enabled` is true (fail-closed);
6. no prior successful or in-flight charge (pair 4/5 refusal + the attempts table);
7. no `revocation_requested_at` flag (revocation wins the race);
8. amount/beneficiary/nominee match the consent's snapshot;
9. attempt cap not exceeded.

Each guard has its own refusal code (the envelope needs an honest `message`; a bare
`0 rows` cannot produce one). The transition to `charging` re-asserts the guards in
its own `WHERE`. `READ COMMITTED` + `FOR UPDATE` + re-asserting WHERE is the whole
concurrency story — every other writer of the row already expresses its guard as a
conditional UPDATE, so the contenders serialize.

### 5.3 The two kill-switches (P0)

`pledge_saving_enabled` and `pledge_charging_enabled` in `app_configs` — **fail
closed**, deliberately inverting `getSeedingGuardrails`' fail-safe: an unreadable
config on a money path must mean "paused", never "run on defaults". Rows seeded in
the same migration (fail-closed + unseeded = feature off on deploy, which is the
correct P0–P6 state). Chokepoints, enumerated from `origin/develop`:

| Chokepoint | Switch |
|---|---|
| `pages/api/v2/podcasts/[id]/pledge.ts` (creation — refuse **before** the Stripe call) | saving |
| `pages/api/v2/pledges/[id]/consent.ts` | saving |
| renewal + reactivation endpoints (new, §6) | saving |
| `pages/api/v2/pledges/[id]/retry.ts` (**second unguarded charge path today**) | charging |
| admin `charge-later.ts` → and inside `chargeLaterPledge` itself, so no future caller can bypass it | charging |
| admin verify-release (staging a charge is a charge-side act) | charging |
| the P4 reconciler cron | charging |

Revocation and webhook ingestion are **never** gated — a paused platform must still
let a fan revoke and must still record what Stripe says happened.

### 5.4 Idempotency

`podcast_pledge_charge_attempts` (`pledge_id`, `purpose IN ('setup','conditional_charge')`,
`attempt_key` UNIQUE, `stripe_intent_id`, status): the client/operator supplies a
stable `attempt_key`; the DB **reserves it atomically** (unique-index insert); the
Stripe call carries that key as its idempotency key and `pledge_id` in metadata from
creation; the intent id is recorded on the reservation; a retry recovers the same
reservation and re-sends the **same** key, so Stripe returns the original response
instead of charging twice. Applies to both the initial SetupIntent (fixes S5/S6
ordering: reserve → create draft → create intent) and the conditional charge (fixes
S17).

### 5.5 Consent revisions

Append-only `podcast_pledge_consents` (revision rows: version, text, hash, render
snapshot, ip, user agent, confirmed_at, `superseded_by`) +
`podcast_pledges.current_consent_id`. The draft-update path **supersedes** the current
consent (fixes S20 — an amount change dirties consent by construction); renewal
archives by inserting, never updating (fixes S11); the charge claim matches the
**exact revision** (fixes S10). The consent preimage gains the **beneficiary legal
name + EIN + assignment id** and a renewal clause; `PLEDGE_CONSENT_VERSION` bumps.
`podcast_pledge_events` gets `REVOKE UPDATE, DELETE FROM service_role` + a
raise-on-write trigger **in P0** — the archive is only evidence if it's immutable.

### 5.6 Refunds

Replace the `charge.refunded` handler with `refund.created` / `refund.updated` /
`refund.failed`: one ledger row per refund id with its exact amount (fixes S18);
pledge-level state transitions only when cumulative refunds equal the charge.
`upsertPledgeTransaction`'s read-then-insert race is fixed by the existing partial
unique indexes + `ON CONFLICT`.

---

## 6. Renewal / reaffirmation (D6)

Unchanged from v1 in substance — Stripe imposes no expiry on SetupIntent, mandate, or
saved PaymentMethod; the 90 days is our rule; the consent hash (with `expires_at` in
the preimage) is what makes a silent bump impossible. Design: archive-then-write via
§5.5, reached only from an **authenticated in-app confirm** (the email links, never
acts), full terms inline (issuers may reject link-only checkboxes as dispute
evidence), T-14 / T-7 / T-2 cadence, post-lapse reactivation for 30 days, one renewal
max (180-day total life, stated in the original terms).

v2 additions:

- **Render expiry from the row, never the constant** — `PLEDGE_EXPIRY_WINDOW_DAYS` and its "within N months" copy (S23) otherwise lie about a renewed pledge.
- The renewal email must not claim the card still works (no pre-flight exists: $0.50 minimums bar a probe charge; SetupIntents expose no `off_session`); the screen offers "update card" as a normal action.
- `payment_method.automatically_updated` listener (card **brand change** voids the MIT agreement — needs "update your card", not "renew") and `setup_intent.setup_failed` listener ship with the renewal.
- Renewal-screen edge states specified in §8.3 (already renewed / confirmed while email in flight / pledging closed / card invalid).
- The renewal is dispute-**reducing**: a fresh IP-stamped affirmative act close to the charge is exactly the evidence Stripe lists for unrecognized-charge defense.

---

## 7. Custody: what "a separate Stripe FBO account" can actually be

Researched against Stripe's own documentation (2026-08-11). Three facts bound the
design:

1. **Stripe's Transfer API only pays connected accounts** (`destination` = "The ID of a connected Stripe account"; allocated funds "can only be transferred to a connected account"). Every Stripe-native segregation therefore requires onboarding each 501(c)(3) as a Connect account — the premise D2 rejected.
2. **Stripe's funds-segregation feature is private preview**: invitation-only, breaking changes expected, sandbox-only testing, card-only. Not a foundation to build on.
3. **Crowdfunding platforms are on Stripe's Restricted list** ("Limited availability: contact our sales team"), and Stripe's own definition of an approved crowdfunding platform is one enabling users "to raise money via final **pledges** from donors" — their word. Approval is a **pre-charging dependency with unbounded lead time**, and flipping charging on without it risks the live account (retroactive restriction is documented). **Open the Stripe conversation in P0, in parallel with everything.**

**Resolution: the FBO account is a bank account, not a Stripe product.** Stripe's own
glossary defines FBO as a fiduciary *bank* construct ("beneficiaries retain legal
ownership… each deposit is carefully recorded to attribute funds to the appropriate
beneficiary accounts" — which is D2's sub-ledger, described by Stripe as intrinsic to
FBO). Charge once on the existing account exactly as today; sweep the earmarked
portion at settlement (T+2) into a segregated bank account held FBO the charities;
keep the per-charity sub-ledger in our DB reconciled against Stripe balance
transactions. Zero re-architecture of the SetupIntent flow, one charge, one
descriptor, one consent artifact.

Ships alongside it in P7: **manual/scheduled payouts + a pre-funded refunds-and-disputes
reserve from dLogos's own money**, so a chargeback can never draw against earmarked
funds during the settlement window; the extended ledger (§5.6 + per-charge Stripe
account id, charge id, balance-transaction id, gross, **processor fee**, earmark
liability, platform fee, currency, beneficiary snapshot); and the remittance table
with batch identity.

Rejected with reasons recorded: a second dLogos Stripe account (Organizations
payment-method sharing is public preview, splits the pledge into two charges/two
descriptors, and Stripe puts cross-account consent duties on us — a consent-hash
change for a topology gain counsel didn't ask for); Connect-per-charity (onboarding
friction D2 rejected — though note Stripe's crowdfunding approval is Connect-shaped,
so this may return in P8); Treasury (holds *dLogos's own* money — not FBO titling —
though its Global Payouts rail, which remits to third parties without onboarding
them, is worth raising with counsel for the remittance leg).

**The agency lever is not a Stripe question**: a segregated balance under the same
legal entity solves *segregation*, not *agent-not-recipient*. Who is
recipient-of-record is the WilmerHale Structure 1 → 2 gap, and the repo already holds
the Structure 2 machinery (`lib/pledging/every.ts`, working per the every.org API).
Raise with counsel whether every.org as recipient-of-record for the charitable
portion is the P8 path (§11.1).

---

## 8. UX: integration grain, Kickstarter patterns, and every pledger state

The goal, verbatim: *"the best UX we can for pledging, similar to a kickstarter but
integrate it seamlessly with the existing app (as in, pledging is just another action
like voting or boosting)."* The data layer already integrates at the right grain;
what makes boosting *feel* native is four devices pledging must inherit, and the
pledger's life after the pledge needs states the plan didn't have.

### 8.1 Integration grain (ship with P5/P6)

- **The four boost devices, ported:** a `localPledge` mirror (à la `lib/nomination/localBoost.ts`) so the pledger's own state paints before the webhook; a "You pledged $X · #N on the board" banner on the rail card (à la `NominationBoostCard`'s contribution banner) with revoke/renew entry points; `pledgedAmountCents` threaded through the rally step so share copy says "voted and pledged" (à la `boostedAmountCents` in `shareMessageUtils.ts:241`); a recent-pledgers rotator (à la `RecentBoostsRotator`, with the viewer's "You" pill).
- **In-app notifications, not just email:** pledge saved (self-receipt, à la `NOMINATION_SIGNED`), charge outcome, expiry warnings, milestone hits (à la `NOMINATION_MILESTONE`) — the bell and `/notifications` already exist.
- **The Resend supporter registry** (CLAUDE.md-mandatory, missed in v1): `CAMPAIGN_PLEDGED` event + pledger segments in `constants/resend/`, fired fire-and-forget from the write chokepoint. This is the *marketing* tier and coexists with the durable receipt path — two tiers, two guarantees, per D10.
- **Profile pages:** `FanProfileView`'s four legacy pledge branches re-pointed at `podcast_pledges` (or deleted with D14 — decide, don't drift); the dead petition-typed `pledges` tab (`:512`, body commented out) replaced or removed; the live "View my pledges" link (`:1169`) kept working; `KOLProfileView` decision: does a speaker's profile show pledges *received*? (Recommendation: total only, no list, P6.)
- **Persistent "you pledged" state on cards** wherever `hasVoted` renders today (`NominationRowVoteButton`'s four-state pattern, `NominationGridCard`'s `useQuickVote` read).
- **The eighth union**: `pages/api/v2/activity.ts`'s `ActivityType` ("vote" | "topic" | "question") — the global feed carries no money events at all today; boosts only appear via client-side injection *as* `type: "pledge"` (the collision P6 retires).
- **Server-side vote gate is new behavior, not "the boost precedent"** — `boost-checkout.ts` has no signature check (the boost gate is client-side `hasSigned &&` at the rail mount). Right call, new code, test accordingly.

### 8.2 Kickstarter patterns — adopted, adapted, rejected

| Pattern | Verdict |
|---|---|
| Edit pledge amount | **O6** — adopt via grouped multiple rows or consent-superseding update |
| Pre-charge reminder (48h before charge) | **Adopt**: on episode confirmation, notify every pledger *before* the charge executes ("it's happening — your $X will be released to <charity>"). Universalizing this also satisfies India's 24h pre-debit duty if O2(b) is ever chosen, and it is the dispute-prevention email Stripe recommends. |
| Decline recovery | **Adopt** (§8.3 S2): explicit grace period (7 days), "update payment method" flow (new SetupIntent on the same pledge — *not* a renewal; terms unchanged), in-app notification + email, stated deadline. |
| Backer-only updates | **Adapt**: the `updates` section exists (`lib/nomination/sections.ts`, order 9); add an audience field (`public | pledgers`) rather than a new system. P6. |
| Count + total always together | **Adopt** — folded into D7. |
| Social proof of backers | **Adopt** — rotator + Supporters-table pledger rows (gold ring precedent exists for boosters). |
| Cancel-anytime clarity | Already stronger than Kickstarter (D5/D6); the sentence renders only where true (test-pinned). |
| Receipts | D10 exceeds Kickstarter; add the save-time receipt. |
| "You backed this" everywhere | **Adopt** (grain, above). |
| Funding bar with a goal | Milestone ladder (D15) is the honest non-time-boxed adaptation. |
| Reward tiers | **Rejected, on purpose**: consideration for a charitable earmark wrecks the tax analysis. The amount-gated share templates are the non-consideration analogue — status, not goods. State this in the spec so nobody adds rewards later. |
| All-or-nothing failure moment | **Adopt** (§8.3 S5/S6): the "didn't happen" and "it happened" states are designed moments, not just status flips. |

### 8.3 Pledger states (each ships with the phase that owns its surface)

1. **Returning pledger vs stranger** on the nomination page: banner with amount, rank, condition, expiry, revoke/renew/share — vs total + count + CTA. (P5)
2. **Charge declined at confirmation**: grace period, update-card flow, distinct card-brand-change path (legal re-consent, §6), in-app + email, named deadline. (P4/P5)
3. **Expired, wants back in**: reactivation entry points on `/pledges` and the rail card during the 30-day window; a terminal state after it. (P5/P6)
4. **Multiple pledges on one nomination** (O6): grouping on `/pledges`, summed leaderboard identity, one reminder set, "revoke" scope defined. (P5)
5. **Admin closed pledging** (D9): frozen-pot state on the page, pledger-specific explanation, `/pledges` state; the mandatory email. (P4+)
6. **Episode confirmed — the payoff**: "it happened" state on the nomination page, pledger-specific "your $X is being released to <charity>", outcome share card, link to the episode. This is the emotional climax of the product; it also supplies the data the fan-home "delivered" card was cut for lacking. (P6)
7. **Own activity rows**: which lifecycle events appear in the fan's own feed (saved/renewed/charged/released = yes; revoked/expired = private). (P6)
8. **Between submit and webhook**: "saved, confirming" state, optimistic mirror, retry suppression after SetupIntent success, honest timeout copy (today `PhaseOnePledgeFlow.tsx:171` reports failure on a poll timeout that isn't one). (P5)
9. **Signed-out / shallow** (O5): auth deferred to the payment step; vote gate behavior specified for each tier. (P5)
10. **Revocation**: confirm dialog stating what is lost (rank, founding status), post-revoke state, re-pledge rules. (P5)
11. **Renewal screen edge states**: card invalid → update-card; cap reached → honest terminal copy; confirmed-while-email-in-flight → pre-charge notice instead; closed → closed state. (P4/P5)
12. **Fan home cells in non-happy states**: failed/expired/revoked render as labeled states, never a silently shrinking number. Fan home is **the signed-in `/`** (PR #2056) — application-root blast radius, deployed-build verification mandatory. (P6)
13. **Accessibility**: the staged flow needs full keyboard coverage; if any overlay variant ships: `role="dialog"`, `aria-modal`, focus trap, Escape-with-guard mid-payment, focus restoration. (P5)
14. **The share moment**: post-pledge share row (round 8's) with the amount-gated templates; syndicated qualifier from the DRY copy source (D5). (P5/P6)

---

## 9. Phases

Each is independently shippable and states what it excludes. Every migration needs
@arnob's review before running anywhere (team gate n13: **no migrations on dev until
@arnob reviews**), and `npm run migrations:check-order` runs **after committing**
(the script reads committed trees — pre-commit runs check nothing). Any phase that
adds/removes a pledge RPC or table updates `mocks/demo/OUT_OF_DEMO_SCOPE.ts` in the
same commit (the demo-coverage test fails both on unledgered additions **and** stale
entries).

**P0 — Make "off" true, and make the record trustworthy.**
The two fail-closed kill-switches at every §5.3 chokepoint (rows seeded in the same
migration). Conditional-only enforced: the route rejects non-0:100 splits and never
takes the PaymentIntent branch. S1 (`pledge_causes` + its route + hook + column +
`get_recent_pledges` — deleted together), S2, S4 (revoke/drop), S13 (event CHECK),
S3 (retire `amount_cents`), the pair CHECK (`NOT VALID` + legacy count + validate),
the two predicate functions, `podcast_pledge_events` immutability (REVOKE + trigger),
S19 FK changes (`RESTRICT`/soft-delete for podcast→pledges; keep child CASCADEs out
of the compliance path per D12), the attempts table (§5.4) with the creation-route
reordering (S5/S6), `.eq("x_handle", null)` → `.is()`. **Open the Stripe
crowdfunding-approval conversation now** (unbounded lead time; blocks P7's flip,
nothing else). *Excludes: any fan-visible change.*

**P1 — Identity: profile-keyed pledges.**
S9: `nominee_profile_id` written by the write path, exposed on `PledgeContract`,
profile-first stats RPCs (copy `get_nomination_boost_summary`'s 3-arg shape),
`buildNominationKey` and the pending index re-keyed, `get_public_podcast_pledge_stats`
re-keyed with `p_x_handle` as a compat parameter. *Excludes: new surfaces.*

**P2 — Money model, beneficiary, consent v2, and the copy that carries the law.**
Earmark as stored column + CHECK (D3). Beneficiary table keyed
`(podcast_id, nominee_profile_id)` with `set_by`, freeze-at-first-pledge (D9),
`is_501c3_verified` enforced in the resolver + a DB guard (S21), legal name + EIN +
assignment id snapshotted into consent (§5.5), `recipient_organization_id` out of the
client schema, admin control. The consents table + `current_consent_id` +
supersede-on-draft-change (S11/S20). Consent v2 text: earmark, affirmative direction
to the **named charity**, agency, fee authorization as its own clause, renewal
clause, revocation right. Cap literal (O1), India decision (O2), anonymity decision
(O3). One DRY copy source. `pages/terms.tsx` + `pages/privacy.tsx` gain the pledge
terms. The three contradicting docs rewritten/retired (S16). *Excludes: charging,
email, surfaces.*

*Client, legal pages and docs landed:* the beneficiary step is a read-only card off
`GET /api/v2/podcasts/[id]/beneficiary` (the "chosen by the show" wording gated on
`set_by_role`), the `is_public` toggle is real and reaches the wire and the consent
snapshot (O3), every fee is the computed dollar figure with the flat-rate claim and
both deductibility claims removed, `HOW_PLEDGING_WORKS` renders from `lib/pledging/copy.ts`
in the flow and on `/terms`, and `/terms` §6 + `/privacy` §5 compose their operative
sentences from that same module. Still open in P2: nothing on this track.

**P3 — Durable communications** *(moved ahead of lifecycle — P4's mandatory emails
need it).* The immutable receipt record (at save **and** charge), stored rendered
content + template version, the DB-backed outbox with retries + per-event
idempotency, receipts readable from `/pledges` regardless of delivery. In-app
notification types. The `CAMPAIGN_PLEDGED` Resend supporter event + segments
(fire-and-forget tier). Copy in the d7 register, version-controlled; a check that
declared automations exist. *Excludes: the emails' triggers (P4 fires them).*

**P4 — Lifecycle as real invariants.**
The transition table live (§5.1), `claim_pledge_for_charge` (§5.2), the episode-
confirmations fact table, whole-pledge revocation RPC with `revocation_requested_at`,
the renewal + reactivation endpoints and T-14/T-7/T-2 reminders, the pre-charge
notification (§8.2), admin-close with the mandatory email (D9), the refund redesign
(§5.6), `payment_method.automatically_updated` + `setup_intent.setup_failed`
listeners, the stuck-`pending` reconciler (S8), S7's amount fix, `usePledgingEnabled`
deleted (7 consumers + its test + the stale Product-Sitemap reference). *Excludes:
charging stays off (the switch stays false); no new fan surfaces.*

**P5 — The experience.**
The staged full-screen flow (D8) on the real SetupIntent path (note: the prototype's
`mode:"payment"` checkout route exists only on the feature branch — nothing to delete
on develop). The `Pledges` section (manifest + zod enum in the shared contract file +
switch + ladders + `NAV_SECTION_MAP` + `LAZY_MOUNT_SECTIONS`), the rail card with
per-user states (§8.1/§8.3), `localPledge` mirror, rally verb hand-off, recent-pledgers
rotator, the server-side vote gate (new behavior), the ranked pledger RPC
(leaderboard/rank/founder), `StepPledge` retired from UniversalShare (freeing
topics/questions), O5/O6 implemented, a11y (§8.3-13), analytics at the write
chokepoint + `constants/analyticsEvents.ts` + `docs/analytics-events.md` +
`metricEvents.ts`. Prototype honesty invariants re-pinned as tests. *Excludes: totals
on discovery cards, feeds, fan home, `/pledges` rework.*

**P6 — Pledging as an activity, everywhere.**
The distinct activity type across **eight** sites (the seven unions + `activity.ts`'s
server union), the legacy petition retirement (D14) including `FanProfileView`'s four
branches + dead tab + `KOLProfileView` decision, the boost-as-"pledge" client
injection collision resolved, `get_user_activity_feed` rebuilt (also fixing its
deprecated `podcast_nomination_votes` read), Supporters pledger rows + tab, the gold
badge (total + count) at the RPC layer (`get_nomination_counts_v2`,
`get_podcast_nomination_votes`, featured-nominations batch; ES-backed surfaces
deliberately omitted), fan home (the signed-in `/`): real cell + labeled non-happy
states + pledged checklist step from `/api/v2/pledges`, `/pledges` to standard
(TanStack, empty state, slug-first links, grouping per O6), backer-only updates
audience, the "it happened" + "didn't happen" moments (§8.3), `draw-pledge.ts` share
template + syndicated qualifier, milestone registry + crossing log + admin
customization + auto-email (D15). *Excludes: charging.*

**P7 — Custody and the charging flip.**
Blocked on: written Stripe approval (opened in P0), counsel's confirmation of O8, O4
decided. The bank-layer FBO sweep + sub-ledger + manual payouts + pre-funded reserve
(§7), the extended ledger columns, the remittance table + itemized immutable
statements, acknowledgment tracking with the overdue terminal state (D11), the
three-tier reporting (D12), the `verified_organizations` totals trigger (S12),
`organization_id` on transactions (S14), `pledge_charging_enabled` → true. *Excludes:
deductibility.*

**P8 — Deductibility** (counsel's phase two). Likely every.org or Connect-shaped
recipient-of-record + donor substantiation. The earmark/direction/agency/reporting
records from P2–P7 are built to survive this unchanged.

---

## 10. Testing

- **Pure logic**: fee/earmark arithmetic + invariant, ladder, leaderboard ranking/ties, renewal eligibility, batching, acknowledgment transitions — unit-tested as `potLogic.ts` already is.
- **DB (pgTAP)**: the pair CHECK, both predicate functions, `claim_pledge_for_charge` under concurrent claims (advisory: two sessions racing revoke-vs-claim), events-table immutability (UPDATE/DELETE raise), the attempts unique reservation, RLS (anon/authenticated cannot touch pledge tables), FK behavior per S19.
- **Money paths (jest + node-mocks-http)**: same attempt key twice → one Stripe call; timeout-then-retry → same idempotency key; draft-insert failure → no orphaned unkeyed intent; partial refund sequence → N ledger rows summing exactly; webhook replay idempotent; every failure path returns the envelope with a user-facing `message`.
- **Consent chain (mutation-tested)**: renewal archives before writing; superseded consent refuses the claim; amount change dirties consent; `expires_at` change changes the hash.
- **Honesty invariants**: charity+fee never summed into a fabricated third number; "revoke any time" renders only where true; the qualifier travels to syndicated surfaces; counts match the predicate functions everywhere.
- **Kill-switches**: every §5.3 chokepoint refuses when its switch is off — enumerated, not sampled.
- **Demo mode**: `OUT_OF_DEMO_SCOPE.ts` in the same commit as any RPC/table change.
- **Browser**: against a production build or the deployed preview only — including **the signed-in `/`** (fan home), the nomination page, and the full flow. Dev-server passes are non-evidence for exactly this component tree (minifier scope crash and baked-clock hydration have both shipped green off dev servers here).

---

## 11. For Ankit (and counsel)

1. **Back to Fred:** (a) confirm the bank-layer FBO reading (§7) — "a separate Stripe FBO account" as a segregated *bank* account funded by settlement sweeps, with manual payouts and a pre-funded dispute reserve; (b) the affirmative-direction framing: v1 claimed admin selection "helps" — the truthful statement is that admin selection **removes the donor's designating act**, and the compensating control is that the donor affirmatively directs funds **to a named charity inside the hashed consent sentence**. The current shipped copy ("a corporate charitable contribution" that dLogos directs) says the opposite of the earmark model and is rewritten in P2 — that rewrite needs his eyes; (c) whether every.org as recipient-of-record is the intended P8 shape; (d) O4 (the ≥$250 contemporaneous-acknowledgment one-way door).
2. **Start the Stripe crowdfunding conversation now.** Restricted-list approval has no published timeline, dLogos matches Stripe's own definition ("raise money via final *pledges* from donors"), and flipping charging on unapproved risks the live account. Everything else proceeds in parallel.
3. **Decide O1–O7** (§2) — each blocks the phase named.
4. **Confirm deployed state** before P0 migrations: the 90-day function + sweeper actually live, legacy 180-day row count, any rows violating the pair CHECK (it ships `NOT VALID` for this reason). Prod has documented drift from manual SQL patches; pledging being dark makes now the cheapest moment to reshape the schema.
5. `podcast_pledge_events` immutability and the consents table change what counsel can rely on as evidence — both are in P0/P2 deliberately, before the first real consent is written.
