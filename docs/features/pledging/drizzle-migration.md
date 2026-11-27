# Pledging on Drizzle: the RPC retirement plan

Status: built on `arch/revision-pledging` (Architecture revision series); results in §7. The engineer's
signed-in Stripe test-mode walk (§8) runs on the PR preview before it merges. Scaffolding: delete
when the series merges into `arch/v2`, after its content is folded into
[architecture.md](architecture.md) and [services.md §7](../../playbooks/services.md).

The engineer unfroze the pledge engine (2026-10-16): `services/pledges` (and `services/boosts`)
hold the pledging logic on Drizzle; every pledge RPC the app calls is replaced by Drizzle code and
**stops being called**. No RPC is dropped or modified and there is no migration: the SQL functions
stay in the database for the callers listed under "Stays in SQL". Stripe stays in test mode.

## 1. Every pledge RPC the app calls, and what replaces it

"App" means served code (`app/`, `services/`, `lib/`). Each replacement takes `(db, input)`, runs on
Drizzle, returns plain data, and treats a refusal as data (as the RPC did). Unexpected database
errors propagate raw. The services above them (`prepareChargeRetry`, `revokePledge`, ...) turn a
refusal into an `AppError` whose code is the refusal's own registry code (`pledgeRefusal(code)`,
`services/pledges/refusal.ts`; codes and default sentences in `lib/errors/pledging.ts`), never user
text; an action words a code its own way in `effects` where its surface needs to.

### Money writes

| RPC | App callers today | Replacement | Transaction, locks, keys |
|---|---|---|---|
| `claim_pledge_for_charge` | `lib/pledging/service.ts` `claimPledgeForCharge` ← retry route, `chargeLaterPledge` (to-port admin batch) | `services/pledges/charge.ts` `claimPledgeForCharge(db, { pledgeId, attemptKey, consentId, consentTextVersion })` → `{ claimed: true, attemptNumber, … } \| { claimed: false, refusalCode }` | One `db.transaction`: `select … for update` on the pledge (no `skip locked`), the 15-step refusal ladder in the RPC's order, `insert … on conflict (attempt_key) do nothing` into `podcast_pledge_charge_attempts`, then the guarded `update` (pair, window, revocation, reaffirmation, consent pointer, budget, episode fact in its `where`). Zero rows updated: re-read the episode fact; if it is gone, delete this call's own reservation and refuse `episode_not_confirmed`; otherwise throw (rolls the reservation back). Relies on `podcast_pledge_charge_attempts_attempt_key_key` (unique). |
| `revoke_pledge` | `revokePledge` ← `cancelLaterChargeForUser` (`/pledges` revoke action), Stripe webhook (dispute/refund paths) | `services/pledges/revocation.ts` `revokePledgeRow(db, { pledgeId, actorType, reason })` | One transaction, `for update` on the pledge. Argument checks throw first (actor type, admin reason). Already canceled: idempotent success. `charging`: set `revocation_requested_at` (coalesce), refuse `charge_in_flight`, `revocation_requested: true`. Otherwise the guarded both-axes update; zero rows → refuse `pledge_not_revocable`. Never gated on a switch. |
| `stage_pledges_for_confirmed_episode` | `confirmEpisodeForNomination` (to-port admin) | `services/pledges/lifecycle.ts` `stagePledgesForConfirmedEpisode(db, { podcastId, nomineeProfileId })` → count | Episode fact first (0 when absent), then one guarded `update … where status='confirmed' and conditional_status='active'` (null nominee matches null). Idempotent. |
| `cancel_pending_pledge_reminders` | `lib/pledging/communications.ts` ← revoke, renew, reactivate, episode confirmation | `lifecycle.ts` `cancelPendingReminderRows(db, { pledgeId, reason })` → count (`lib/pledging/communications.ts` `cancelPendingPledgeReminders` keeps its never-throws wrapper) | One `update … from podcast_pledges` with the RPC's predicate (renewal reminders always; the lapse notice only when the pledge has not expired and went terminal or its date moved). Never touches `sending` or terminal rows. |
| `refresh_verified_organization_totals` | `refreshOrganizationTotals` ← Stripe webhook (3 paths), `reconcilePendingPledge` | `lifecycle.ts` `refreshOrganizationTotals(db, organizationIds?)` | One transaction: the ledger aggregate (succeeded charges minus refunds, distinct charged backers) per organization, written per organization; organizations with no pledge set to 0. |
| `default_podcast_pledge_expires_at` | `createOrUpdatePendingPledgeDraft` | `lifecycle.ts` `defaultPledgeExpiresAt(now)` = now + `PLEDGE_EXPIRY_WINDOW_DAYS` (90, `lib/pledging/copy.ts`) | Pure. The column default keeps the SQL function. |
| `nomination_pledging_closed` | `isNominationPledgingClosed` ← draft creation | `services/pledges/predicates.ts` `isNominationPledgingClosed(db, { podcastId, nomineeProfileId })` | One read: an unreopened closure for the show (null nominee) or this nominee. Fail closed (errors propagate). |
| `nomination_episode_confirmed` | `isNominationEpisodeConfirmed` ← retry recovery, episode confirmation | `predicates.ts` `isNominationEpisodeConfirmed(db, …)` + the SQL fragment `episodeConfirmedSql` used inside the claim's `where` | One read: an unrevoked confirmation for exactly this nominee (null matches null). |

### Public reads (no money moves)

| RPC | App callers today | Replacement |
|---|---|---|
| `get_nomination_pledge_leaderboard` | `pledge-leaderboard` route (ContributorsHover), via `get_nomination_page_pledging` | `services/pledges/public.ts` `getPledgeLeaderboard(db, { podcastId, nomineeProfileId, limit })` (rank, named total, founder flag computed in SQL window functions like the RPC) |
| `get_nomination_page_pledging` | nomination page loaders, nominate pledge step, Admin Hub (`getNominationPledgeBoard`) | `public.ts` `getNominationPagePledging(db, { podcastSlug, nomineeSlug, limit })` (slugs → ids, `nomination_pledge_enabled` rule via `nominationPledgeEnabled`, then the leaderboard) |
| `get_public_podcast_pledge_stats` | `getPublicPledgeStats` (nomination page core, nominate flow, hub) | `public.ts` `getPublicPledgeStats(db, …)` (same refusals: no nominee → `nominee_required`; unknown identifier → zeroes) |
| `get_podcast_pledge_stats` | product API snapshot (`app/api/v2/product/nominations/[slug]/[handle]`) | `public.ts` `getConfirmedPledgeTotal(db, { podcastId, xHandle })` (status `confirmed`, the handle filter, as the RPC) |
| `get_nomination_pledge_totals` | `fetchNominationPledgeTotals` (discovery, podcast, speaker grids) | `public.ts` `listNominationPledgeTotals(db, { podcastIds, nomineeProfileIds })` feeding the unchanged `buildNominationPledgeTotals` |
| `get_public_nomination_pledge_totals_by_cause` | nomination page `gapLoaders` | `public.ts` `getPledgeTotalsByCause(db, …)` |
| `get_public_pledge_activity` | landing, global activity, nomination page activity, `lib/load-delphi-landing` | `public.ts` `listPublicPledgeActivity(db, { limit, podcastId?, nomineeProfileId?, xHandle? })` |
| `get_nomination_pledged_profile_ids` | `getSignerMoneyFlags` (supporters, signature list) | `public.ts` `getPledgedProfileIds(db, …)` |
| `get_nomination_page_beneficiary` | the nomination page, nominate flow, hub | `services/pledges/beneficiaryReads.ts` `findBeneficiariesBySlug(db, …)` = slugs → ids → the pledge-enabled rule → `resolveBeneficiaries(db, …)` on Drizzle. One implementation of the tier rules instead of a TypeScript and a plpgsql copy (resolves the S2 "beneficiary resolution exists twice" debt). |
| `nomination_beneficiary_freeze_counts_by_org` | `services/pledges/beneficiaryAdmin.ts` (hub Causes) | `beneficiaryAdmin.ts` reads the counts on Drizzle with the `pledge_freezes_beneficiary` predicate as an SQL fragment |
| `get_nomination_boost_summary` | `services/boostSummary` (boost-summary route, nominate boost step) | `services/boosts/reads.ts` `getBoostSummary(db, …)` |
| `get_nomination_page_boosting` | nomination page loaders (the viewer's cents now come from `services/nominations` `getNominationViewer` over `viewerBoostTotalQuery`) | `services/boosts/reads.ts` `getNominationPageBoosting(db, { podcastSlug, nomineeSlug, limit, viewerProfileId? })` |
| `get_nomination_boosted_profile_ids` | `getSignerMoneyFlags` | `services/boosts/reads.ts` `getBoostedProfileIds(db, …)` |

The predicates every read shares are SQL fragments in `services/pledges/predicates.ts`, one each,
mirroring the SQL functions verbatim: `countsPublicly` (`pledge_counts_publicly`), `onLeaderboard`
(`pledge_on_leaderboard`), `freezesBeneficiary` (`pledge_freezes_beneficiary`). No read inlines its
own (pillar 5).

### Stays in SQL (not called by the app after this change; untouched)

| Function | Called by |
|---|---|
| `claim_pledge_communications`, `drain_pledge_communications` | the `pledge-communications-drainer` edge function and its pg_cron job |
| `expire_overdue_podcast_pledges` (calls `cancel_pending_pledge_reminders`) | the `pledge_expiry_sweeper` pg_cron job |
| `default_podcast_pledge_expires_at` | the `podcast_pledges.expires_at` column default |
| `pledge_counts_publicly` | the `podcast_pledges_active_nomination_slot` unique index, the admin metrics RPCs |
| `nomination_episode_confirmed`, `nomination_pledge_enabled`, `pledge_on_leaderboard`, `pledge_freezes_beneficiary` | the retired RPCs themselves, beneficiary-freeze triggers, admin metrics |
| every RPC in §1 | nothing in the app; kept by the engineer's rule (no drops, no migrations). Dropping them is a later migration once the series is live. |

Triggers on `podcast_pledges`, `podcast_pledge_consents`, `podcast_pledge_communications` and
`nomination_beneficiaries` fire on Drizzle writes exactly as on RPC writes (they are table
triggers), so consent immutability, the beneficiary freeze (`PLD01`/`PLD02`) and the content freeze
(`PLD03`) still hold.

## 2. Money invariants that must hold (each has a test)

1. **One authorization path.** Money moves only after `claimPledgeForCharge` returns `claimed`;
   the claim's ladder order is the RPC's (pinned by test), and refusals are values.
2. **The claim is the mutex.** The pledge row is locked `for update` for the whole claim; the
   reservation and the `charging` transition commit together or not at all.
3. **No poisoned reservation.** A refusal after the reservation insert deletes this call's own
   reservation (only the episode race reaches it); any other zero-row transition throws and rolls
   back.
4. **Idempotency keys** are minted per request (`randomUUID`), reserved before Stripe is called,
   and passed to Stripe as `idempotencyKey`; a dangling `conditional_charge` reservation
   (`reserved`, no intent id) refuses `charge_outcome_unknown` forever until a human resolves it.
5. **Fail closed on the switch:** `pledge_charging_enabled` must be exactly `'true'` (trimmed,
   lowercased) and `pledge_charge_settings.maxAttempts` readable and `>= 1`.
6. **Consent terms match** the frozen snapshot, compared as text (amount, earmark, fee, later
   amount, assignment id, recipient name, EIN).
7. **Revocation wins any race except an in-flight charge,** which records the request instead.
8. **Revocation is never gated** on either switch.
9. **Money is never optimistic** in the UI; the screens show the server's row.
10. **Identity for money is the fan's Supabase access token** (`resolvePledgeBacker`), never the
    identity cookie.

## 3. Stripe call order (unchanged)

- **Retry** (`/pledges/[id]/complete`, now `retryPledgeChargeAction`): charging switch → ownership
  read (`backer_id`) → decline recovery (`restoreDeclinedPledgeForRetry`, gated on the cure
  deadline and the episode fact) → `claimPledgeForCharge` → `stripe.paymentIntents.create(…,
  { idempotencyKey: attemptKey })` → definitive decline: `markChargeAttemptFailed`, rethrow;
  transport/5xx: `ChargeOutcomeUnknownError` (reservation left `reserved`, pledge left
  `charging`) → `recordChargeAttemptIntent` → pledge's `conditional_payment_intent_id` → client
  secret. The webhook writes the outcome.
- **Update card** (`/pledges/[id]/update-card`, now `prepareCardUpdateAction`): saving switch →
  ownership read → `allowed_actions.can_update_card` → customer present → `reserveChargeAttempt`
  (`setup`) → `stripe.setupIntents.create(…, { idempotencyKey })` with
  `flow_phase: card_replacement` → client secret. No consent row.
- **Prepare / consent / webhook:** on Drizzle in `services/pledges` (§6).

## 4. Parity tests (PGlite, `npm run test:pglite`)

The demo PGlite has the tables, keys and checks but no functions. Each parity test loads the
**latest** `CREATE FUNCTION` of the RPC and its helper functions from `supabase/migrations`
(`services/__tests__/pglite/_pledgeDb.ts`), seeds rows, then runs the RPC and the Drizzle
replacement on the same rows and compares results and the rows written:

- claim: every refusal code in ladder order (one row failing several guards reports the first),
  success (row → `charging`, count + 1, reservation inserted), replayed key
  (`attempt_key_conflict`), dangling reservation (`charge_outcome_unknown`), switch off / settings
  unreadable, expired window, missing card, consent superseded / terms drift / version drift,
  budget spent.
- revoke: not found, idempotent canceled, `charge_in_flight` (flag set, no transition),
  not revocable (draft, expired), success from active / scheduled / failed; admin without reason
  throws.
- stage, cancel reminders, refresh totals, closed, confirmed: the rows each writes.
- every read: same rows in the same order for a fixture covering public, private, failed, charged,
  refunded, canceled pledges, two backers tying, a deleted backer (null `backer_id`), the
  X-handle legacy path and the pledge-enabled tiers.

What PGlite cannot prove: true concurrency (it is one connection), so lock contention is argued
from `for update` + the guarded `where`, not run. Recorded in the report.

## 5. Routes retired (Server Actions instead)

| Route | Caller | Replacement |
|---|---|---|
| `POST /api/v2/pledges/[id]/retry` | `CompletePledge` | `retryPledgeChargeAction` (`app/(app)/pledges/_lib/actions.ts`) over `services/pledges` `prepareChargeRetry` |
| `POST /api/v2/pledges/[id]/update-card` | `UpdateCard` | `prepareCardUpdateAction` over `prepareCardUpdate` |
| `GET /api/v2/podcasts/[id]/pledge-leaderboard`, `boost-history` | `ContributorsHover` | `loadTopContributors` (first open of the hover) over `getPledgeLeaderboard` / `listBoostHistory` |
| `GET /api/v2/podcasts/[id]/boost-summary` | `RallyStep` | `loadMyBoostCents` over `getViewerBoostTotal` (viewer from the identity cookie: a boost's attribution, never proof of money) |

Handlers and their HTTP-only tests move to `legacy/app-router/api/<same path>/` (unserved); the
Stripe webhook stays HTTP, native: `guardRequest` (raw body, Stripe signature) → `callService(handleStripeEvent)`
→ `toResponse`, same URL and the same replies to Stripe (200 `{received: true}`, 400 `Invalid signature`,
500 `Webhook processing failed` so Stripe redelivers).

## 6. The engine itself on Drizzle (coordinator review, 2026-10-16)

- **Business logic in `services/pledges`, supabase-js only for Auth.** The draft (`draft.ts`), consent
  (`consent.ts`), attempt bookkeeping (`attempts.ts`), the ledger (`transactions.ts`), the status
  writes (`pledgeState.ts`), reconcile (`reconcile.ts`), recovery (`recovery.ts`), revocation
  (`revokePledge.ts`), the communications outbox (`communications.ts`), in-app notifications
  (`notifications.ts`), the grid totals (`totals.ts`), the switch reads (`switchReads.ts`), the
  share-card facts (`backingFacts.ts`), organizations, disbursement and episode confirmation, plus
  `services/boosts/checkout.ts`. `lib/pledging` keeps only pure rules and client helpers. The one
  supabase-js call left is `auth.getUser` (`backer.ts`). The pledge's vote gate (`voteGate.ts`) reads
  `services/votes` `getViewerSignature`, and the nominate flow's backing vote is `castBackerVote`.
- **Core + wrapper.** A function that calls Stripe is `xxxWith(db, stripe, input)` (what the
  PGlite suites drive with a recording fake) and `xxx(db, input)`, which takes `getStripe()`.
- **The webhook** (`services/pledges/webhook/`): one handler per event type (`paymentIntentSucceeded`,
  `paymentIntentFailed`, `setupIntent`, `refund`, `paymentMethodUpdated`, `boostCheckout`), shared
  rules in `shared.ts`, `handleStripeEvent` dispatches. Idempotency is unchanged (the event-id dedupe
  index, first-transition guards, the ledger keyed by refund and intent id); an anomaly is recorded
  rather than thrown once the operative write is done.
- **Refusal codes.** `lib/errors/pledging.ts` (`PLEDGE_ERRORS`, spread into the registry): every
  engine refusal as its own code with status and default sentence (`pledging_closed`,
  `active_pledge_exists`, `consent_already_confirmed`, `revocation_not_available` with
  `details.state`, the claim ladder's codes, ...). The envelope's `error` is that code; analytics
  `error_code` is the same code. `CLAIM_REFUSAL_SENTENCES` holds the retry screen's claim wording.
- **Tests.** The engine's supabase-mock jest suites are re-expressed on PGlite rows
  (`services/__tests__/pglite/`: `pledgeDraft`, `preparePledge`, `pledgeConsent`, `pledgeLedger`,
  `pledgeCharging`, `pledgeReconcile`, `pledgeRevoke`, `pledgeLifecycle`, `pledgeCommunications`,
  `pledgeConfig`, `pledgeNotifications`, `pledgeUngated`, `nominatePledgeReads`,
  `stripeWebhookPayments`, `stripeWebhookListeners`, `stripeWebhookBoost`); faults and races are
  real (triggers, renamed tables, concurrent inserts), not mocked call chains.
- **People by profile id.** The draft resolves the nominee by profile slug only (wire field
  `nominee_slug`), boost checkout takes `nominee_profile_id`, the backer contract joins the nominee
  by profile id, and the public pledge and boost reads no longer take a handle scope.

## 7. Results (2026-10-16)

**Parity (PGlite, `npm run test:pglite`).** `pledgeMoneyParity` (claim ladder in order, success,
replayed key, dangling reservation, switch and settings, windows, consent drift, budget; revoke;
stage; cancel reminders; refresh totals; closed; confirmed), `pledgeReadsParity` (every public read
on one fixture, plus the backer reads that replaced supabase-js filter chains:
`hasConfirmedBackerPledge`, `hasPaidBackerBoost`, `getBackerPaidBoost`, `getBoostStatus`,
`listPaidBoosts`, `listPledgeCommunications`), `pledgeBeneficiary` (the tiers) and
`pledgeShowcase` (the demo fixture through the Drizzle reads). Counts are in the PR report.

**Callers on the foundation.** Every money Server Action is `guard` + `callService` with its
analytics in `effects`: `app/(app)/pledges/_lib/actions.ts` (dashboard, detail, confirmation,
receipts, revoke, renew/reaffirm/reactivate, retry, card update; `auth: "fanToken"`),
`app/_shared/pledges/actions.ts` (`loadMyPledges` fanToken; `loadTopContributors` public;
`loadMyBoostCents` cookie viewer), `app/(standalone)/nominate/_lib/moneyActions.ts` (prepare and
consent ask for the fan through `requireFan` only once the service's saving gate is open, the
engine's order; outcome; boost checkout and status). Each keeps its old route's rate-limit key; the
nominate ones limit on the per-show key after the pair resolves (`limit()`), as the routes did.
`notePledgeOutcomeAction` (analytics only: the pair through `services/nominations` `resolvePair`,
the capture in `effects`) and `loadPledgeBeneficiaryAction` (its per-show limit, then
`getNominationBeneficiaries`, projected by `beneficiaryReadOf`) joined them in the revision's close
(2026-10-16), same behaviour. A refusal's envelope `error` is its own registry code (`pledging_closed`, `pledge_not_yours`,
`sign_in`, ...), and analytics `error_code` carries the same code. Success sentences moved from the
services into the actions.

**Fixed on the way.** The nominate share deck's "you boosted" card (`loadPaidBoost`) selected a
`display_name` column `nomination_boosts` does not have, so the read always failed and the card
never showed; it is `getBackerPaidBoost` now (the name from `metadata.booster_name`).

**Fixed by the PGlite port** (the mocks had hidden it, in the old handler too): a revocation
requested while a charge was in flight was never applied after a decline, because the revocation
refuses a pledge still `charging`. The decline now moves the row to `(confirmed, failed)` first,
then applies the revocation (`(canceled, canceled)`, the revocation receipt).

**Behaviour notes.** `getFirstConsentConfirmedAt` throws on a read error (it answered null, which
refused a renewal as `first_affirmation_missing`): a failed read is now a server error the fan can
retry. `activeNominationClosure` reads every open closure (it read one, which could miss the one
for this nominee).

## 8. The signed-in Stripe walk (engineer, PR preview, test mode)

Preconditions: the preview uses the dev DB with the pooler; the Stripe keys are `sk_test_` /
`pk_test_`; the preview's webhook endpoint is registered in Stripe test mode (or
`stripe listen --forward-to <preview>/api/v2/stripe/webhook`); `app_configs`
`pledge_saving_enabled = true`; a nomination with `pledge_enabled` and a beneficiary. Card
`4242 4242 4242 4242` succeeds; `4000 0000 0000 0341` attaches, then declines when charged.

1. **Pledge (nominate flow).** Signed in (deep login), open the nominate flow for the pair, pick an
   amount and cause, press pledge. Expect: one `podcast_pledges` draft, then `confirmed` /
   `active`; one `podcast_pledge_charge_attempts` row (`setup`); a `podcast_pledge_consents` row
   with `current_consent_id` set; a `pledge_affirmed` communication row; PostHog
   `pledges_v1:prepared` and `pledges_v1:committed` (server). Press twice quickly: the same
   SetupIntent (attempt key), never two drafts.
2. **Cookie only.** Email-only login (identity cookie, no Supabase session): pledging answers
   "Please sign in to pledge." and writes nothing.
3. **Dashboard `/pledges`.** The pledge shows; open its detail and receipts. Revoke: the row turns
   canceled with "Your pledge is revoked. Nothing was charged."; `pledges_v1:revoked`; a
   `pledge_revoked` communication; pending reminders canceled. On other pledges: renew (window
   extended), reaffirm (only when flagged), reactivate (a lapsed one).
4. **Card update.** `/pledges/<id>/update-card`: a SetupIntent (`flow_phase: card_replacement`);
   add `4242...`; the pledge's payment method changes; nothing is charged;
   `pledges_v1:card_update_prepared`.
5. **Retry a declined charge.** The admin charge batch and episode confirmation are parked in
   `legacy/to-port` (no served UI), so stage the decline on the preview's dev database: pledge
   with `...0341`, then
   `insert into nomination_episode_confirmations (podcast_id, nominee_profile_id, episode_url) values ('<podcast>', '<nominee>', 'https://example.org/ep');`
   and `update podcast_pledges set conditional_status = 'failed', updated_at = now() where id = '<pledge>';`
   with `pledge_charging_enabled = true`. Then `/pledges/<id>/complete`: a PaymentIntent under a fresh attempt key; pay with
   `4242...`; the webhook marks it `charged`; the screen polls to confirmed. One new
   `podcast_pledge_charge_attempts` row per press, `charge_attempt_count` + 1,
   `pledges_v1:retry_prepared`. With charging off, the retry answers "Pledge charging is paused
   right now. Nothing was charged."
6. **Boost.** On the boost step pay $5 with `4242...` in the embedded Checkout: a
   `nomination_boosts` row `pending`, then `paid` (webhook); `boosts_v1:checkout_started` and
   `boosts_v1:paid`; the Rally deck shows the boost card with the name given.
7. **Webhook.** Resend `setup_intent.succeeded`, `payment_intent.succeeded` and
   `payment_intent.payment_failed` for the pledges above from the Stripe test dashboard: each is
   idempotent (no duplicate transactions or events). Refund the retried charge from the dashboard
   (`refund.created` / `refund.updated`; `charge.refunded` is not handled on purpose): one
   `refund` ledger row, the pledge `refunded`, the organization's totals lowered. A bad signature
   (`stripe trigger` against a wrong secret) answers 400.
