# Pledging

**Status: P6a visibility and operability built on `feature/pledging-production`; dark in production.**
P0-P5 supply the hardened save, consent, lifecycle, receipt and fan-experience paths.
P6a supplies public visibility, owner visibility, share figures, operator access and admin
metrics. Its generic Slack affirmation signal (U10) remains uninstalled pending explicit
authorization to export even that minimal event to the configured webhook. The fail-closed
`pledge_saving_enabled` / `pledge_charging_enabled` switches in `app_configs` plus the
per-podcast `page_config.pledge_enabled` flag still keep the feature dark; no production
pledge has been recorded and nothing in P6a moves money. P6b's milestone and episode-story
work and P7's custody/remittance work remain. The client hostname allowlist this header
used to name is **deleted**; see
[The client production gate is gone](#the-client-production-gate-is-gone) for what its
removal exposes. Design + phased build:
[`docs/archive/superpowers/specs/2026-08-10-pledging-production-design.md`](../../archive/superpowers/specs/2026-08-10-pledging-production-design.md).
This doc describes both what is **built today** and the **target** — labeled, because
they differ in load-bearing ways.

A fan pledges money behind a guest-on-podcast nomination. The card is **saved, not
charged**; it is charged only if the episode is **published**, and the pledger can revoke
until then. Most of the amount is earmarked for a nonprofit chosen per nomination
(admin-set today, podcaster-set later); dLogos retains a platform fee and acts as
**agent, not recipient**.

## Design pillars (target)

1. **The card is saved, never held.** `SetupIntent(usage: "off_session")` + an off-session charge at episode confirmation. No `capture_method` anywhere, so no authorization window — which is what makes "no charge, no hold, revoke any time" literally true.
2. **Consent is an append-only chain of revisions, and the charge claim verifies it.** Text, hash, render snapshot, IP and user agent per revision; the expiry date is *inside* the hashed preimage, so an authorization cannot be silently stretched; a superseded or unconfirmed consent refuses the charge. Revisions live in `podcast_pledge_consents` (immutable twice over: UPDATE/DELETE revoked from `service_role` *and* trigger-blocked, so neither the API nor a definer function can rewrite one), and `podcast_pledges.current_consent_id` is the only pointer to the operative revision — supersession is that pointer moving, never an edit. The pointer is a **composite** FK, `(current_consent_id, id) → (id, pledge_id)`: a single-column FK would let pledge A point at pledge B's consent and still satisfy the charge claim's non-null check, authorizing a charge against someone else's amount and charity.
3. **The earmark is stored, not computed.** `CHECK (earmark_cents IS NULL OR (earmark_cents >= 0 AND earmark_cents + fee_cents = total_amount_cents))` — a residual in TypeScript can be changed by editing a file; a constrained column is what "legally earmarked" needs. NULL is tolerated because the column can carry no sensible default; every write sets it and the P2 migration backfilled every existing row.
4. **"Off" is enforced, not assumed.** Two fail-closed `app_configs` switches (`pledge_saving_enabled`, `pledge_charging_enabled`) at every chokepoint that can mint an intent or move money. Revocation and webhook ingestion are never gated.
5. **One predicate, many readers.** The legal `(status, conditional_status)` pairs are a CHECK constraint; `pledge_counts_publicly()` / `pledge_on_leaderboard()` are the only definitions of what counts — no RPC inlines its own.
6. **Money moves only through an atomic claim.** `claim_pledge_for_charge` verifies consent, expiry, confirmation, the kill-switch, and no-prior-charge under one row lock, and transitions to a `charging` state that is itself the mutex. The nightly cron is a display-reconciler, not the authority.
7. **Custody is segregated at the bank layer.** Stripe transfers can only pay connected accounts, so the "separate Stripe FBO account" counsel described is implemented as a segregated *bank* account funded by settlement sweeps, with the per-charity sub-ledger in our DB — plus manual payouts and a pre-funded dispute reserve so chargebacks never draw against earmarked funds.
8. **Money email is durable; marketing email is not.** Immutable receipt at save and at charge, stored rendered content, DB-backed outbox — readable from the dashboard even if delivery fails. The fire-and-forget Resend supporter event (`CAMPAIGN_PLEDGED`) coexists as the marketing tier.
9. **Public surfaces show the total with its backer count; receipts show the split.** The approved ≤30-char qualifier, "Charged only if published.", travels with a pledged amount on syndicated pledge share cards from one DRY copy source. It never appears on a boost card or a card without a money claim.
10. **The beneficiary belongs to the nomination, and freezes.** `nomination_beneficiaries` holds one assignment per `(podcast_id, nominee key)` — a NULL nominee being the show-level default the resolver falls back to — set by an admin today and by the podcaster later (`set_by_role`), with the server resolver overriding whatever a client sends. Once a pledge exists whose `status` is neither `pending` nor `failed` (a draft affirmed nothing; a failed pledge never saved a card), the assignment cannot be moved, re-keyed **or deleted**: refusing only the org change would leave delete-then-insert as a bypass, since the slot is keyed. The two refusals carry **distinct SQLSTATEs** so the admin route can tell an admin which one happened — `PLD01` the org is not active and 501(c)(3)-verified, `PLD02` frozen. Consumer: `legacy/to-port/api/v2/admin/pledges/beneficiaries`. `P0001` is deliberately not used for either: other triggers reachable from a pledge write raise it, so it cannot carry a specific meaning.

    **Up to three per nomination (20261008100000, 2026-10-07).** A nomination (or show default) now holds 1-3 rows, keyed by `position` (1 is the primary) with each organization at most once, and each row carries `chosen_by` (`dlogos` | `speaker` | `show` | `fans`, NULL derives from `set_by_role`) for the fan-facing "Chosen by" label. The fan picks ONE per pledge: `resolveBeneficiaries` returns the set, `pickBeneficiary` accepts `beneficiary_organization_id` only if it is in that set (`pledge_beneficiary_not_offered`, 409, otherwise; absent means the primary), so the pledge, its consent and its EIN still name exactly one organization. The freeze is now PER ROW: a live or charged pledge pins the row whose organization it names (a pledge with no recipient recorded pins every row), so an admin can still add beneficiaries and remove un-pledged ones. Inheriting a show default with several rows materializes the whole set onto the nomination, so pinning the fan's pick does not hide the others. `get_nomination_page_beneficiary` returns the primary at the top level plus `beneficiaries`; the admin route gained `position`, `chosen_by` and DELETE, and reads `nomination_beneficiary_freeze_counts_by_org`.

## Current implementation (what a reader finds on this branch)

- `podcast_pledges` carries the constrained two-axis state; `podcast_pledge_transactions`, `podcast_pledge_events`, `podcast_pledge_charge_attempts`, `podcast_pledge_consents` and `podcast_pledge_communications` carry the ledger, audit, claim, consent and durable-receipt records. Beneficiaries and episode confirmations are nomination-keyed facts.
- **On Drizzle, no RPC called (2026-10-16).** The engine's SQL functions the app called are Drizzle functions in `services/pledges` and `services/boosts`, each parity-tested against its SQL on PGlite (see "The engine on Drizzle" below and [drizzle-migration.md](drizzle-migration.md)); the functions stay in the database, undropped. The engine's business logic lives in `services/pledges` on Drizzle (supabase-js only for `auth.getUser`); `lib/pledging` keeps the pure rules (fee/earmark arithmetic, consent text and hash, renewal windows, the switch rule) and client helpers. Creation is `services/pledges/preparePledge.ts` (the nominate flow's Server Action); finalization is `services/pledges/webhook/*`, behind `app/api/v2/stripe/webhook/route.ts`, the one money route that stays HTTP. Services throw registry codes (`lib/errors/pledging.ts`), never user text. Owner reads are Server Actions over `services/pledges` (`/pledges`, the per-pledge screens); `hooks/usePledges.ts` (TanStack, deprecated) is left to the parked admin and the Pages components.
- Pledge ownership is profile-keyed. The owner boundary resolves a live Supabase user to `profiles.supabase_user_id`; the public custom email/dynamic-user JWT path is not accepted for pledge management. X-less nominees are represented by `nominee_profile_id`, with `x_handle` retained only as compatibility data.
- Consent is append-only and hash-covered, including the row's expiry. The charge claim checks the current consent, episode-confirmation fact, kill switch, revocation/expiry state and charge mutex under one row lock before any Stripe call.
- Public totals and public names have separate authoritative predicates. `pledge_counts_publicly` counts all countable money, including private pledges; `pledge_on_leaderboard` is required for any row that names a backer and excludes private and failed rows.
- P6a's public reads are Drizzle reads in `services/pledges/public.ts` behind loaders and Server Actions (`listNominationPledgeTotals` batches grids and leaderboards; `listPublicPledgeActivity` serves the global, landing and nomination-scoped feeds), the SQL functions' rules row for row. A zero total produces no public chip, stat, row or aggregate.
- The original S1-S23 defect inventory remains the historical reason for the phase order. Its shipped resolutions and any deliberate remainder are recorded in the P0-P6 ledgers and the 2026-08-10 entry in [`docs/tech-debt.md`](../../tech-debt.md).

## Core components

| Concern | Where |
|---|---|
| Pure rules: fee/earmark arithmetic, consent text + hash, renewal windows, switch rule | `lib/pledging/{server,shared,renewal,pledgeSwitch,communications}.ts`; Stripe client `lib/pledging/stripe.ts` |
| The engine (draft, consent, attempts, ledger, reconcile, recovery, revocation, outbox, notifications, totals) | `services/pledges/*.ts` on Drizzle; Stripe-calling steps as `xxxWith(db, stripe, input)` cores; PGlite suites `services/__tests__/pglite/pledge*.pglite.ts` |
| Refusal codes and default sentences | `lib/errors/pledging.ts` (`PLEDGE_ERRORS`, spread into `lib/errors/registry.ts`; `CLAIM_REFUSAL_SENTENCES`) |
| The SQL functions on Drizzle (2026-10-16) | `services/pledges/{charge,revocation,lifecycle,predicates,public,beneficiaryReads}.ts`, `services/boosts/reads.ts`; parity tests `services/__tests__/pglite/pledge*.pglite.ts` |
| Pledge write + consent + revoke + retry + card update | `services/pledges/{preparePledge,affirmPledgeConsent,revokePledge,recovery}.ts` (the prepare/consent/revoke routes wait in `legacy/to-port/api/`; retry and update-card went to `legacy/app-router/api/`, their screens on `retryPledgeChargeAction` / `prepareCardUpdateAction`) |
| Finalization + refunds | `app/api/v2/stripe/webhook/route.ts` (`guardRequest` raw body + signature → `callService(handleStripeEvent)`; a boost the delivery made paid comes back as `paidBoost`, whose in-app row and marketing sync run in the route's `after()`) → `services/pledges/webhook/*` (one handler per event type); suites `services/__tests__/pglite/stripeWebhook*.pglite.ts` |
| Tables (today) | `podcast_pledges`, `podcast_pledge_transactions`, `podcast_pledge_events`, `verified_organizations`, `organization_suggestions` |
| Tables (built on the P2 branch, not yet on `main`/`develop`) | `podcast_pledge_consents` (+ `podcast_pledges.current_consent_id`), `nomination_beneficiaries`, `podcast_pledge_charge_attempts` (P0) |
| Tables (built on the P4 branch, not yet on `main`/`develop`) | `nomination_episode_confirmations` (`20260812100401`), `nomination_pledge_closures` (`20260812100408`) |
| Tables (still target) | remittances (+ join), receipts + outbox |
| Refusal SQLSTATE contract | `supabase/migrations/20260812100202_nomination_beneficiaries.sql` §2 defines `PLD01` / `PLD02`; consumed by `legacy/to-port/api/v2/admin/pledges/beneficiaries` |
| Expiry | `default_podcast_pledge_expires_at()` + `expire_overdue_podcast_pledges()` + the `pledge_expiry_sweeper` pg_cron job |
| Fan surfaces | `legacy/pages-router/pages/pledges.tsx`, `legacy/pages-router/components/pledges/PledgesDashboard.tsx`, profile pages (`legacy/pages-router/components/profile/FanProfileView.tsx`), fan home (the signed-in `/`) |
| Decline recovery (P5) | `legacy/pages-router/pages/pledges/[id]/update-card.tsx` + `components/pledges/PledgeCardUpdateForm.tsx` (SetupIntent, no new consent), `legacy/pages-router/pages/pledges/[id]/complete.tsx` (PaymentIntent, in-session) |
| Pledge state, read by a client (P5) | `components/pledges/pledgeActions.ts` (the server's eight flags, fail-closed), `pledgeOutcome.ts` (what happened, one resolver for two surfaces), `pledgeWindow.ts` (the row's expiry, or none), `renewalPanelState.ts` (what a fan can do about the window) |
| Pledge data layer (P5) | Server Actions over `services/pledges` on App Router pages; `hooks/usePledges.ts` on TanStack Query (deprecated: admin and Pages callers only), keys in `lib/queryKeys.ts` (`pledgeKeys` / `adminPledgeKeys`) |
| Public pledge visibility (P6a) | `services/pledges/totals.ts` (reads) + `lib/pledging/{nominationTotals,discoveryCopy}.ts` (lookup builders, copy), `legacy/to-port/api/v2/activity.ts` (the per-nomination `pledge-activity` route was retired to `legacy/` on 2026-10-13: no live caller), discovery/podcast/speaker loaders and cards |
| Owner visibility (P6a) | signed-in fan home in `prototypes/fan-home/**`, owner-only `components/profile/FanPledgesStrip.tsx`, `/pledges` |
| Share visibility (P6a) | retired with the browser draw (`legacy/pages-router/share-images/`); the server-drawn default card draws no pledge line by decision |
| Pledge operations (P6a) | `legacy/to-port/admin/index.tsx` → `legacy/to-port/components/admin/PledgesAdminSection.tsx` for episode confirmation, beneficiary assignment/freeze, ledger, closure and reconcile |
| Communications, P3 (built on the branch) | `services/pledges/communications.ts` (enqueue, schedule, cancel) + `lib/pledging/{communications,emails/**}` (keys, hashes, renderers), `supabase/functions/pledge-communications-drainer` (sender), `services/pledges/listPledgeCommunications.ts` + the `/pledges` receipt dialog (the fan's read, a Server Action; its route went to `legacy/` on 2026-10-13), `services/pledges/notifications.ts` + `components/notifications/notificationCopy.ts` (in-app), `legacy/to-port/api/v2/admin/pledges/observability.ts` + `legacy/to-port/components/pledges/PledgeObservabilityPanel.tsx` (reconcile) |
| Where causes are set (2026-10-08) | Two admin surfaces over the ONE service `services/pledges/beneficiaryAdmin.ts` (the `/admin` route `legacy/to-port/api/v2/admin/pledges/beneficiaries` and the hub's Server Actions in `app/_shared/admin/pledgeHubActions.ts` both call it): the Admin Hub's **Causes** section on a nomination (`components/admin/hub/sections/CausesSection.tsx`, nomination entities and dLogos admins only, never a podcast manager) and `/admin` → Pledges → Beneficiaries (offline until /admin is ported; `components/admin/pledges/PledgeBeneficiariesPane.tsx`, which also sets the show-level default and the global default). The pane's target is PICKED through the hub's entity search (`components/admin/pledges/CauseTargetPicker.tsx` over `HubEntitySearch` + `data/liveSearch.ts`, the cmd+k endpoints): a nomination posts its podcast id and nominee PROFILE id, a show posts nominee null. Both render one slot list, `components/admin/hub/CauseSlotList.tsx`, over `causeSlotsFor` in `components/admin/pledges/adminPledgeModel.ts`. A podcast-scoped read also answers `pledge_enabled` (`page_config.pledge_enabled`, null when unread) so the hub can say a show takes no pledges yet |
| Where pledging is on (2026-10-08) | Two switches, ONE rule: a nomination's own `podcast_nomination_metadata.pledge_enabled` (NULL = use the show) wins over the show's `podcasts.page_config.pledge_enabled`. SQL `public.nomination_pledge_enabled` (migration `20261014130000`) gates the frozen RPCs `get_nomination_page_pledging`, `_beneficiary` and `get_nomination_pledged_profile_ids` (and the retired `get_nomination_page_core`); the nomination page's Drizzle reads apply the same rule (`services/nominations/core.ts` and `sections.ts`, `nominationPledgeEnabled`); TypeScript `lib/pledging/pledgeSwitch.ts` (`effectivePledgeEnabled`) gates the pledge write (`fetchPodcastPledgeContext`, which refuses rather than falls back when the override read fails) and the nominate journey offer. Off stops new pledges only. Writers: the show's switch stays the page_layout Manage save; a nomination's override is `services/pledges/pledgeSwitches.ts` (admins only), set from the Admin Hub nomination Overview (Use show / On / Off, `saveNominationPledgeOverrideAction`) and `/admin` → Pledges → Switches (offline until ported; `PATCH /api/v2/admin/pledges/switches`), whose list shows shows with the switch on (partial index `idx_podcasts_pledge_enabled_on`) and every nomination with an override |
| Pledging on by default (2026-10-12) | A third tier under the two switches: a show whose `page_config.pledge_enabled` is not a JSON boolean (almost every show) follows `app_configs.pledge_enabled_by_default`, on only for the exact text `'true'` and fail-closed, set from `/admin` → Pledges → Settings ("Pledging on for every show by default", `PUT /api/v2/admin/pledges/settings {enabled_by_default}`; offline until /admin is ported, so today the row is set by SQL on a preview branch or after the port). Ships with no row, so off until an admin turns it on. A show switched off explicitly stays off; a nomination override still wins. SQL `nomination_pledge_enabled` redefined in `20261015100000` (also: a stored non-boolean no longer casts, matching TypeScript); TypeScript `showPledgeSetting(pageConfig, enabledByDefault)` / `readNominationPledging` read it through `getPledgeGating`. The cause side needs nothing new: a nomination with no cause of its own already falls back to `pledge_default_organization_id`. The Manage page's Page Layout save no longer writes an untouched unset switch (it would have written `false` and switched a default-on show off), and the Admin Hub podcast Overview says "On by default" for an inherited switch |
| Pledge UI (P5) | live full-screen takeover in `prototypes/nominate/components/{NominateFlow,PledgeSteps}.tsx`; nomination board and entry point in `components/nomination/**` |
| Design reference | `prototypes/pledge/` + `/prototypes/pledge` |

## The engine on Drizzle (2026-10-16)

The engineer unfroze the engine: no pledge RPC is called; each was rewritten in Drizzle step for
step and proven equal on PGlite (the RPC's latest definition loaded beside it, both run on the same
rows). The money rule of the claim did not move: ONE transaction, the pledge row `FOR UPDATE`, the
fifteen refusals in the SQL's order as values, the attempt key reserved before Stripe, the guarded
transition, and a zero-row transition either refusing `episode_not_confirmed` (deleting its own
reservation) or throwing (rolling it back). What PGlite cannot run is a second concurrent session;
that property rests on the same lock and guarded `WHERE` the SQL used.

```mermaid
flowchart LR
  screen["/pledges/[id]/complete<br/>CompletePledge"] --> action["retryPledgeChargeAction<br/>guard fanToken + callService"]
  action --> recovery["services/pledges/recovery.ts<br/>prepareChargeRetry"]
  recovery --> restore["restoreDeclinedPledgeForRetry<br/>cure deadline + episode fact"]
  recovery --> claim["claimPledgeForCharge (charge.ts)<br/>FOR UPDATE · 15 refusals · reserve key · charging"]
  claim --> stripe["stripe.paymentIntents.create<br/>idempotencyKey = attempt key"]
  stripe --> webhook["Stripe webhook route<br/>services/pledges/webhook<br/>charged / failed"]
  sql[("claim_pledge_for_charge<br/>(SQL, no longer called)")] -. parity test on PGlite .- claim
```

The rest of the engine followed (drizzle-migration.md §6): the draft, consent, attempt bookkeeping,
ledger, reconcile, recovery, revocation, outbox, notifications and the webhook's handlers are Drizzle
in `services/pledges`, and their characterization runs on PGlite rows (faults and races provoked
for real). The vote gate reads `services/votes`; supabase-js is left only for `auth.getUser`.

## Flow (target)

```mermaid
flowchart TB
  subgraph commit["Commit — no money moves (P0–P6 ship in this state)"]
    A["Fan pledges<br/>(staged full-screen flow)"] --> B["Consent revision: earmark, named charity,<br/>fee clause, renewal clause — hashed, IP-stamped"]
    B --> C["Attempt reserved (unique key)<br/>→ SetupIntent, card saved"]
    C --> D[("podcast_pledges<br/>(confirmed, active)")]
    D --> E["Public at save: total + backer count,<br/>feed, Supporters, leaderboard"]
  end

  subgraph window["Open window — fan stays in control"]
    D --> F{"Before confirmation"}
    F -->|"fan revokes (wins any race)"| G["(canceled, canceled)"]
    F -->|"T-14 / T-7 / T-2"| H["Renewal: authenticated in-app confirm,<br/>archive old consent, write new revision"]
    H --> F
    F -->|"lapses"| J["(expired, expired)<br/>reactivable 30 days"]
  end

  subgraph charge["Charge — first money movement (P7 flips the switch)"]
    F -->|"episode-confirmation fact recorded"| K["Pre-charge notice to every pledger"]
    K --> L["claim_pledge_for_charge:<br/>consent current · unexpired · confirmed ·<br/>switch on · no prior charge — one row lock"]
    L --> M["Off-session PaymentIntent<br/>(reserved idempotency key)"]
    M --> N[("ledger row + organization_id<br/>+ balance-transaction id + processor fee")]
    N --> O["Immutable receipt + outbox delivery"]
    M -->|"decline"| P["(confirmed, failed):<br/>grace period + update-card flow"]
  end

  subgraph remit["Remit and account (bank-layer FBO)"]
    N --> Q["Settlement sweep → segregated FBO bank account<br/>(manual payouts, pre-funded dispute reserve)"]
    Q --> R["Per-charity sub-ledger"]
    R --> S["Remittance batch: itemized immutable statement"]
    S --> T["Charity acknowledges batch<br/>requested / received / overdue → terminal hold"]
    S --> U["Compliance ledger + donor annual summary"]
  end
```

## Communications (P3): one durable outbox, and a marketing tier beside it

**The INSERT is both the receipt and the delivery intent.** That is the whole
design: one table, `podcast_pledge_communications`, whose content columns freeze
at insert (a column-scoped trigger raising `PLD03`) while its delivery columns
mutate. There is no second table to fall out of sync with the first, and DELETE is
impossible, so a communication cannot be erased.

**Rendering happens in the Next app at enqueue time**, not in the drainer: D10
requires the *stored* rendered content, and `lib/pledging/copy.ts` — the one place
pledging's mechanism is written down — is a Next module Deno cannot import. The
drainer renders nothing and imports no copy; it sends what the row already holds.
The two anti-patterns this replaces are both live in the repo and both named so
nobody reinvents them: `supabase/functions/email-sender/index.ts:174-181` DELETES a
row when a send fails (a durability guarantee cannot rest on a drainer whose
failure path is data loss), and PR #1682 re-typed the same sentences in PL/pgSQL
and in Deno, each with its own escaper, which is how both of its TypeScript
renderers became dead code.

**ops-runner is not involved at all.** The old `CLAUDE.md` delegated email to Resend and
said ops-runner does not own an email system (now the [ops-runner playbook](../ops-runner/playbook.md)); this satisfies that rule directly
rather than needing an exception, because Resend is still the only sender. The
scheduler is the house pattern already used by `generate_polls_batch`: pg_cron →
a `SECURITY DEFINER` dispatch function reading a fail-closed settings row →
`net.http_post` to an Edge Function.

### Two tiers, and money never rides the marketing one

| | Money mail | Marketing mail |
|---|---|---|
| Trigger | `enqueuePledgeCommunication` at the affirmation / revocation route | the consent action's effect, `after(() => callService(sendPledgedSupporterEvent, …))` → `submitSupporterEvent` → ops-runner → Resend event `CAMPAIGN_PLEDGED` (a paid boost's `campaign.boosted` likewise from the Stripe webhook route's effects, `sendBoostedSupporterEvent`) |
| Durability | Row written before any send; retried with backoff; terminal states stay readable | Fire-and-forget, `DEBUG_RESEND_SYNC`-gated, no record of what was sent |
| Content | Rendered and stored at enqueue, hash-covered, frozen | Composed by marketing in the Resend dashboard |
| Readable by the fan | `listPledgeCommunications` (Server Action) → the receipt dialog | Not readable |

`CAMPAIGN_PLEDGED` exists so a pledger lands in the right segments
(`constants/resend/`, registry-only, never an inline literal). Its
`BASE_AUTOMATIONS` entry says in its own `purpose` string that it must not restate
the amount, the beneficiary or the charge terms — those belong to the durable tier.
Note the limit of what "declared" buys: `automations.ts` only declares, since the
system does not create automations or templates and the marketing team owns them.

### `accepted` is the strongest true claim

The terminal success status is **`accepted`**, meaning Resend accepted the API
call. No bounce or complaint webhook exists in this repo, so delivery is not
knowable and **the word "delivered" is not used** on any surface. The dashboard
renders `accepted` as "Sent to your email" and says outright that arrival is not
confirmed. `provider_message_id` is stored against the day a webhook sink makes
delivery confirmation real; until then a stronger word would be a small lie on the
one artifact a dispute reads. Tracked as future work in
[`docs/tech-debt.md`](../../tech-debt.md).

### The mutex family, named once

Three tables, one idea: a non-terminal status that **is** the lock, claimed under
`FOR UPDATE SKIP LOCKED`, with a time-cutoff reaper for rows that die holding it.
`reserved` in `podcast_pledge_charge_attempts`, `charging` in P4's charge claim,
`sending` in the outbox. Naming it here is meant to stop it being re-derived a
fourth time — and to make the asymmetry visible: a stuck `sending` row is safely
requeued, a stuck `conditional_charge` reservation is **never** auto-resolved,
because Stripe idempotency keys expire in about 24 hours so a replay is a second
charge.

```mermaid
flowchart LR
  subgraph app["Next app — renders and enqueues"]
    A["Affirmation / revocation route"] --> B["enqueuePledgeCommunication:<br/>render · hash · idempotency key"]
    A --> C["notifyPledgeAffirmed / Revoked<br/>(in-app row)"]
    B --> D[("podcast_pledge_communications<br/>status=pending · content frozen")]
    C --> E[("notifications")]
  end

  subgraph drain["Drain — pg_cron, fail-closed"]
    F["drain_pledge_communications()<br/>absent ⇒ 'no settings row' · bad JSON ⇒<br/>'unreadable settings' · off ⇒ 'disabled'"] --> G["requeue stuck 'sending';<br/>retire due 'pending' past maxAttempts"]
    G --> H["Edge Function: pledge-communications-drainer<br/>woken with requestedBy only, no tunables"]
    H --> I["claim_pledge_communications<br/>FOR UPDATE SKIP LOCKED, attempts &lt; maxAttempts<br/>→ status='sending', attempts+1"]
    I --> J["Resend send"]
    J -->|ok| K["status='accepted' + accepted_at + provider_message_id"]
    J -->|error| L["backoff 2^n capped 6h;<br/>at maxAttempts → 'failed', never deleted"]
  end

  D --> I
  D --> M["listPledgeCommunications (Server Action)<br/>subject + status only, self-scoped"]
  M --> N["Receipt dialog: accepted · queued ·<br/>not sent (failed / suppressed)"]
  D -.->|"no row for an affirmed consent"| O["pledge_missing_receipts<br/>→ admin Reconcile tab"]

  classDef dark fill:#1f1b2e,stroke:#7c3aed,color:#fff
  class D,E dark
```

**A backer with no usable address still gets a receipt.** The deliverability CHECK
(`status = 'suppressed' OR recipient_email IS NOT NULL`) means the row is written,
recorded and readable with a `suppression_reason` rather than skipped, which is
D10's "readable from the dashboard even if email fails" in its strongest form.

### Reconcile: three predicates, no actioned flag

`podcast_pledge_events` is append-only, so there is nothing to mark. An anomaly is
therefore defined as *an event carrying flag X whose pledge is still in the state
that made it anomalous* — fix the pledge and the row leaves the list by
construction. `pledge_stale_charge_reservations` (split by `purpose`),
`pledge_unactioned_anomalies` and `pledge_missing_receipts` are read by
`GET /api/v2/admin/pledges/observability` and rendered in the admin **Reconcile**
tab. That route names any predicate it could not read, because an empty list on
that page means "nothing needs a human" and a broken query produces the same empty
list.

## Lifecycle (P4): the window, its emails, and the three acts that extend it

P4 makes the lifecycle a set of invariants rather than a set of intentions. Its
charge-side half (the claim, the episode-confirmation fact table, the per-refund ledger)
belongs to the sections around this one; this section is the **window** and everything
that speaks about it.

### Time-triggered email needs no scheduler

`podcast_pledge_communications.next_attempt_at` is `NOT NULL DEFAULT NOW()` and the
drainer's due predicate is `status = 'pending' AND next_attempt_at <= NOW()`. So a
**future-dated pending row sits dormant and then sends itself.** The three renewal
reminders (T-14 / T-7 / T-2) and the lapse notice are enqueued at affirmation with their
moments as `next_attempt_at`. No cron, no Edge Function, no new secret, no internal
route, and — the property that matters most — no second place a rendered email could come
from, which is the D5 failure PR #1682 shipped twice.

Two constraints fall out of freezing content up to 90 days early, and both are enforced
rather than described:

- **A dormant row may carry only pledge-intrinsic facts.** Amount, earmark, beneficiary
  and deadline are fixed for the life of a consent; the pot total and the backer count move
  every time anyone else acts. `assertReminderContextIsPledgeIntrinsic` refuses a foreign
  key at enqueue, because the type system cannot hold this line: every context in the family
  is a bag of pre-formatted strings, so an extra `potTotalLabel` is structurally assignable.
- **A dormant row states no relative time.** Its send moment can slip (retry backoff, a
  paused queue), and "closes in 2 days" arriving late is false in the direction that costs a
  backer their window. The reminders state an absolute date only, which is also why **one
  template serves all three offsets**: the offset decides when a row sends, not what it says.

`status = 'canceled'` has been admitted since P3 with nothing producing it. It is the
retirement slot: `cancel_pending_pledge_reminders` is its single producer, called from SQL
by the expiry sweeper and from TypeScript on renewal, reactivation, revocation and episode
confirmation. One implementation, four callers, because the failure it prevents is a lapse
notice arriving for a pledge that was charged.

### Idempotency keys name their own source

Before P4 every kind but `pledge_affirmed` returned `` `${kind}:${pledgeId}` ``, which was
right for the two kinds P3 shipped and wrong for four of the six declared after them —
invisibly. One pledge's three reminders resolved to **one** key, so the first inserted and
the other two collided, were read back, and were reported `deduped`, which the enqueue's
contract treats as success. A fan would get the T-14 notice and nothing else, the dashboard
would show one row where three were promised, and no failure would surface anywhere.

| Kind | Keyed on | Why |
|---|---|---|
| `pledge_affirmed` | consent id | A renewal mints a new consent, so it earns a receipt; a replayed confirm cannot. |
| `pledge_renewal_reminder` | consent id + offset | Same property, plus the three rows one affirmation schedules. |
| `pledge_charge_failed` | attempt key | A pledge may legitimately be attempted twice, and the second decline is the one saying a cure failed. |
| the other five | pledge id | Each happens at most once per pledge. |

A missing discriminator **throws**, and the switch's `never` default makes a kind added
without a rule a compile error, which is exactly what the old shape could not do.

### Renewal, reactivation, re-affirmation

Three acts, one shape: affirm consent again on a pledge that is not a draft.
`lib/pledging/renewal.ts` owns the part that must not drift (`affirmPledgeConsentAgain`:
consent row → pointer → lifecycle columns → event, in the order that leaves a survivable
half-state at each step). None may go through `consent.ts`, whose `status = 'pending'` gate
is what freezes the consent columns the charge claim trusts (R9).

**Where R4's 180-day ceiling actually binds, measured rather than assumed.** The spec and
the plan both expected it to bite on renewal. It cannot: renewal requires
`now < expires_at = draft + 90` with `draft <= affirmed`, so `now + 90 < affirmed + 180` at
every legal instant — all ~4,095 are walked by a test and the ceiling binds at none. Its
real case is **reactivation**, which resumes from a date already past `affirmed + 90` and
hits the ceiling at 30 of the 31 instants inside the reactivation window, which is why
reactivation can *refuse* on it while renewal only caps. So open question 4 describes a
state the renewal path cannot reach, and a late-affirmed backer is never shortchanged by a
renewal. The `LEAST` ships regardless: it is the affirmed sentence, and it is the only thing
between an admin-edited `expires_at` and an unbounded window.

Re-affirmation (R3) does three nothings, each deliberate: it does not touch `expires_at`
(nothing about a card changes the agreed window), does not consume the renewal (spending it
would take away something the fan agreed to for a reason that was not theirs), and does not
cancel the dormant reminders — they name a deadline that has not moved, so every sentence in
them is still true. Renewal cancels them precisely because it *does* move the date, and it
cancels **before** enqueueing the fresh set.

```mermaid
flowchart TD
  A["Affirmation<br/>(consent route)"] --> B["schedulePledgeWindowCommunications"]
  B --> C[("T-14 · T-7 · T-2 reminders<br/>+ lapse notice<br/>pending, next_attempt_at in the future")]
  B -.->|"moment already passed"| P["skipped_past_due<br/>reported, not silent"]
  C -->|"its moment arrives"| D["drain_pledge_communications<br/>due predicate claims it"]

  E["Renewal<br/>renewPledge (Server Action)"] --> F["cancel_pending_pledge_reminders<br/>old rows name the old date"]
  F --> G["new consent row + pointer<br/>expires_at = LEAST(now+90d, first affirmation+180d)"]
  G --> B

  H["Re-affirmation R3<br/>reaffirmPledge (Server Action)"] --> I["new consent row + pointer<br/>expires_at UNCHANGED<br/>renewal_count UNCHANGED<br/>reminders LEFT ALONE"]

  J["Reactivation<br/>reactivatePledge (Server Action)"] --> K["expired,expired → confirmed,active<br/>its own writer, its own guard"]
  K --> F

  L["Revocation · episode confirmed · lapse"] --> F

  classDef dark fill:#1f1b2e,stroke:#7c3aed,color:#fff
  class C dark
```

### The six documents, and the one line each must not cross

All six kinds P3 declared now have renderers. Each carries one honesty rule, and every one
is a sentence the document could plausibly have said:

- **Renewal reminder** — never suggests the card stopped working. No pre-flight check on a
  saved card exists (the 50c minimum bars a probe charge and a SetupIntent exposes no
  off-session signal), so implying a failure would be a claim nobody has checked.
- **Pre-charge notice** — names no date and no schedule, because charging is off (R7) and a
  scheduled-sounding promise would be false for as long as that holds. It promises a
  *receipt* instead. It also does not restate the revocation right, which closes at the
  confirmation it announces.
- **Charge receipt** — the one document where money has moved, so the cross-document money
  guard excludes it, and a test proves it *would* fail that guard rather than leaving the
  exclusion as an assertion. It still never claims the earmarked portion reached the charity:
  remittance is P7.
- **Decline notice** — names no cause (an issuer's code is not ours to interpret) and states
  the cure deadline it was handed: the earlier of grace-end and `expires_at`, because a grace
  period cannot outlive the authorization it is trying to use.
- **Closure notice** (D9, R1) — says the closure *and* the revocation in one document, names
  `team@dlogos.xyz`, and renders no reason sentence at all when an admin gave none.
- **Lapse notice** — states that nothing was charged, which is its whole job.

The confirm surface the reminder links to lives on `/pledges` (P5 owns the designed one).
It renders the operative clauses **inline** rather than behind a link, because an issuer
weighing a dispute is looking for evidence the cardholder saw what they authorized, and a
checkbox beside a link is weaker than one beside the text. It answers all seven states a fan
can arrive in, including the five with no action: a reminder sent up to 90 days earlier
cannot know which is true by the time it is read.

### The client production gate is gone

`usePledgingEnabled` was a three-hostname allowlist claiming to be a production gate. It is
deleted with all seven consumers: the real gates are the fail-closed
`pledge_saving_enabled` / `pledge_charging_enabled` switches plus per-podcast
`page_config.pledge_enabled`, and a second gate can only ever agree or disagree with the real
one.

**What a production visitor actually sees now, stated precisely.** What the deletion exposes is
**reads and marketing copy**, not a live pledge flow:

- the explore hero's sentence gains its "pledge capital to strengthen the signal" clause;
- "Pledge" rejoins the four-step how-it-works row;
- the `$0 Pledged` platform counter renders (a public read through `withPublicReadApi`, and it
  is genuinely `$0` — zero pledges have ever been recorded);
- a "My pledges" link appears in the navbar and engage menus, and the fan profile offers one;
- `/pledges` renders instead of redirecting, showing a signed-in backer their own (empty) list.

**Nothing 503s, because nothing can be attempted — and here is how far that is established.**
`page_config.pledge_enabled` gates the nomination page's pledge control, and it was verified
`false` on **every podcast checked** (JRE, Theo Von, Tucker, 2026-07-28), with zero pledges ever
recorded platform-wide as corroboration. It has NOT been established as false on all ~2.8M rows,
and the flag is per-podcast: **a single `true` flag reintroduces the pledge control on that
nomination page**, at which point the kill-switches underneath become the thing a visitor meets
rather than a backstop nobody reaches. **Re-verify at merge**, and treat a query over the whole
table as the cheap way to turn "every podcast checked" into "every podcast".

So the accurate summary is that pledging is **not startable and not visible as a flow on any
podcast checked**, while its marketing copy and a zero counter are now on the page.

Reading one's own receipts is gated by neither switch, deliberately — a pause exists to stop
money moving, not to hide what someone committed to.

### Production joins the always-on hosts (2026-10-08)

`lib/pledging/hostname.ts` `isPledgingUiHost` now answers yes for `dlogos.xyz` and
`www.dlogos.xyz`. The server surfaces (the nomination page's Pledges section and Pledge
button, the journey's pledge step, the browse, podcast and speaker money lines, the fan
dashboard) read only this list and can never read the client-only `pledging-v1` flag, so
production stayed dark there whatever the flag said. What decides a pledge in production
is now what decided it everywhere else:

- `page_config.pledge_enabled` per show (hub Overview, or Manage page -> Page Layout);
- a cause for the nomination (a beneficiary assignment, or the global default in
  /admin -> Pledges -> Beneficiaries);
- `pledge_saving_enabled`, which /admin -> Pledges -> Settings can now turn on and off
  ("Taking pledges"). Before this, production could only change it with SQL.
  `pledge_charging_enabled` is shown there and never written by any admin control.

With saving off, a show whose switch is on shows the Pledges section and the press
answers "Pledging is paused right now. Nothing was saved and nothing was charged."; the
journey does not offer the pledge step at all (it checks saving).

## The experience (P5): the pledger's life after the pledge

P5 mints its own ruling numbers, `P5-R1`…`P5-R10`. They are a **different set** from P4's `R1`…`R10`,
which are also cited in shipped code, so a bare `R3` in a file both phases touched is ambiguous.
Always write the prefix.

### The takeover is a fourth `FlowEntry`, not a new shell

`NominateFlow` (`prototypes/nominate/components/`) is production code — imported by
`legacy/pages-router/components/nominate/NominateModal.tsx` and `legacy/pages-router/pages/nominate.tsx`, mounted from `EngageProvider`,
`KOLProfileView` and the guest page. It already carried every piece D8 describes, so the pledge flow is
`{ kind: "pledge" }` beside `nominate` / `voice` / `rally` (`logic.ts`), with the rail
`["pledge", "pay", "rally"]` as a **subsequence** of `STEPS` — the property `railIndex` depends on and
the rail's own comment asserts.

A parallel `PledgeModal` would have duplicated the dialog, the intent seam, the remount keying and the
a11y posture for no gain, and would have re-opened a question `NominateModal`'s docblock already closed:
`V3ResponsiveModal` and `UniversalShare` both render their children **twice** (desktop and mobile
branches, CSS-gated), which is why `PhaseOnePledgeFlow` mounted twice on every open of the live pledge
step. The cost is duplicated mount effects and queries, not double charges — the hidden copy never
advances past its first sub-step.

`ENGAGE_INTENTS.PLEDGE` routes through `canHandleEngageConfig` requiring the pair, like
`SHARE_NOMINATION` and `ADD_VOICE`. It **inverts the seam's fail-safe**, and that is the interesting
part: every other unsupported intent falls through to the old modal, because a caller that keeps working
beats one that silently loses behaviour. `EngageModal` has no pledge step at all, so falling through
would walk a fan who pressed a pledge control into a voting journey that never mentions money. PLEDGE is
therefore **refused** with a stated toast, and every entry point is gated on the same cutover flag so the
refusal is belt-and-braces rather than the primary guard.

### Boost is the pledge takeover's blue twin, one flow, no OTP (t123)

Boost used to be its own mechanism on the guest page: a slider card that mounted only after a vote,
a Stripe-**hosted** redirect, and a `?boost=success` return handler that fired confetti and
auto-opened the old share modal. It never created a vote. All of that is gone. Boost is now
`{ kind: "boost" }` beside `pledge` in `logic.ts`, rail `["boost", "rally"]` with `boostPay`
folded onto Boost by `railStepFor` exactly as `pay` folds onto Pledge, and `ENGAGE_INTENTS.BOOST`
routes through `canHandleEngageConfig` with pledge's rules verbatim. Every boost control on the
page (the backing row on both cards, the section nav's Zap, the rail card's one button) calls
`handleOpenBoost` → the engage seam, and none gates on `hasSigned`.

**The vote is written at "Continue to payment", pre-checkout, on SHALLOW identity — no OTP.** That
is the one deliberate difference from pledge, and the reason is what happens *after* paying: a
pledge saves a card that dLogos charges months later off-session, so its owner needs a verified
account to revoke, renew and be notified; a boost is guest checkout — money moves now inside
Stripe's own form, Stripe issues the receipt, nothing is revocable. So a boost needs exactly what a
plain vote needs, and a plain vote has always accepted the shallow tier. `useBoostVoteFirst` mints
the shallow session (`shallowLoginEmail`, the sign form's own path) and then writes through the one
vote chokepoint; the same email goes to Stripe as `customer_email`, so the boost row's email →
profile lookup and the vote land on one profile.

**The money path is Stripe's embedded Checkout**, which `boost-checkout.ts` already supported
(`embedded: true`, `redirect_on_completion: 'never'`). `useBoostCommit` owns the session: one
ref-stable `{ fetchClientSecret, onComplete }` per armed session (the provider re-inits on identity
change and every re-init mints another pending row — `ChipInEmbeddedCheckout`'s own warning), and
`onComplete` **polls `GET /boost-status`** until the webhook has written `paid`. The webhook remains
the sole writer of `paid`; the celebration (`BoostCelebration`, the sky clone of the gold one) fires
on the server's row, never on the client callback. The rally step's `boost` prop — wired and tested
since P5 with a docblock saying "nothing supplies this today" — is now supplied from that row, which
turns the already-shipped sky `draw-backer` card and the "voted and boosted" verb live. `rallyCopyFor`
is the single decision for both families (`claimsPledge` / `claimsBoost`).

**Straight to production, no cutover flag.** Flow-only intents (PLEDGE, BOOST) route to the nominate
flow regardless of `nominate-flow-v2`, because the flag chooses between the new flow and a legacy
modal that cannot serve either; availability stays each intent's own gate (pledge keeps the
pledging-UI block, boost has none). Refusals are per intent (`unavailableCopyFor`), so a boost door
opening onto nothing never reads a pledge sentence.

**Boost is on by default, and the admin toggle finally agrees.** `boostEnabledFor` (absent = on) is
now read by the Manage modal's page-layout section too, which had defaulted the other way and showed
"off" over pages taking boosts. `NominationBoostCard` is social proof plus one door: total, count,
recent boosters in sky (not gold), "you contributed" from the local mirror. `writeLocalBoostCents`
is the mirror's one writer, on both key shapes, so the reader drift the section below describes is
closed on the write side.

### The consent artifact reads as a list, and stopped printing a UUID (2026-08-19)

`buildPledgeConsentText` composes a one-line lead plus **three** headed bullet groups (was
five; two of them headed a group of one bullet). The merges are **adjacent only**, so the
clause order the hash is taken over is unchanged, and the bullet count is still nine —
`consentV2.test.ts` pins both, which is what distinguishes a layout change from a lost
obligation. Every counsel obligation still has its own sentence: earmark with the fan
directing it, the fee in dollars, the charge condition with its date, revocation, agency,
not-deductible, disclosure to the organization, and the public-listing branch.

The beneficiary clause dropped the **assignment UUID** and now names the organization and its
EIN. The recipient is a legal entity, identified by its EIN, not by which
`nomination_beneficiaries` row carried it; `buildConsentRenderSnapshot` still stores
`beneficiary_assignment_id` beside the hash, so a later admin reassignment stays provable per
pledge. **What is given up, stated:** the hash no longer moves when the assignment id changes
*alone* — a repoint to a different row naming the same org and EIN. A change to the
organization or the EIN still moves it.

Changing the composed text changes the hashed bytes for NEW pledges only. Existing pledges
keep their stored snapshots; a pending draft consented under the old form fails
`consentStillDescribesDraft` and prompts a redraft, which is the designed behaviour.

### Where a pledge came from rides the consent event, not the pledge row (2026-10-07)

A pledge records its attribution (`ref`, `utm_source` / `utm_medium` / `utm_campaign`, an
outside `referrer_host`, the `landing_path`) in the payload of the `consent_affirmed` row it
already writes to `podcast_pledge_events`. **No new column, no migration**: it is reporting
data, so it stays off the money row and out of the hashed consent artifact. Query it as
`payload->'attribution'`.

The record is captured once per tab by `lib/attribution.ts` (mounted by
`app/_shared/analytics/AttributionCapture.tsx` in the root layout), because the pledge is
affirmed on `/nominate`, whose URL never carries the landing's tags. `usePodcastPledge`'s
`recordConsent` (the one call both pledge UIs make) sends it; the consent route re-checks it
with `schemas/attribution.ts` and **drops** a malformed record instead of refusing the
affirmation. Same record feeds the vote's `referrer_code` (see `lib/nomination/postNominationSignature.ts`).

**Given up, stated:** the event insert is best-effort (logged, never fatal), so a failed
insert loses that pledge's attribution. Acceptable for reporting; a referral payout would
need its own column. See `docs/tech-debt.md` (2026-10-07, attribution).

### Organization enrichment fills the backdrop too (2026-08-19)

`lib/pledging/enrichOrganization.ts` fills an organization's empty `image_url`,
`display_description`, `website_url` **and `backdrop_image_url`** from every.org's details
endpoint, fill-empty and best-effort. The backdrop was curated-only on the argument that a
cover is often a wordmark on flat colour; the founder overruled it — a photograph the
organization chose beats an identical gradient on every beneficiary card, and the admin editor
is the cure for the minority that look wrong. `coverImageUrl` is stored **verbatim** (it is a
banner, not a logo, so it never goes through the logo sizer), and a null cover writes nothing:
the never-empty guarantee is a **render-side default**, so the column stays a faithful record
of what every.org actually has.

Two properties worth knowing. The short-circuit that skips the network call must name **every**
fillable column, or a new field is unreachable on rows that are otherwise complete and
"already-complete" reports success. And any caller's `select` must list every column
`EnrichableOrganization` reads — a column left out arrives `undefined`, reads as blank, and is
**overwritten**, which is the fill-empty rule inverted and silent.

### The charge trigger is "published" in copy, and a confirmation record in the system (2026-08-19)

The founder's ruling: every fan-facing pledging sentence names the charge condition as the
episode being **published**. The word it replaced, "confirmed", was this feature's own
prescribed term and the argument for it was about internal precision — episode confirmation
is the event that triggers the charge, so one term per concept reserved the word for it.
That argument was right about the record and wrong about the reader: **a fan cannot observe
an episode being confirmed**, so the one condition their money turns on was stated in a word
only dLogos could evaluate.

`lib/pledging/__tests__/copyRegister.test.ts` enforces it across every surface the net
reaches, scoped to the TRIGGER rather than the word: a fan confirming their own terms
("Confirm these terms", "Pledge confirmation", "before you confirm") is a different act by a
different party and stays legal copy. Both retired families are banned together, since
"happens" was never a synonym either.

**The operational consequence, which no code enforces.** The trigger in the system is still
the admin **episode-confirmation record** (`claim_pledge_for_charge` and the pre-charge notice
both read it). The copy is therefore now a promise that confirmation *tracks publication* —
an operator marking an episode confirmed before it is published makes every one of these
sentences false, and nothing in the schema will stop them. Closing that gap means either
confirming from a publication signal or renaming the record; both are open.

Internal vocabulary is deliberately untouched: the `(confirmed, active)` status pair, the
`episode_confirmed` outcome kind, the `episode_not_confirmed` refusal code and the admin
panes all still say confirmed, because they name the record rather than describing it to a
fan.

### The register split: delphi for the takeover, the page's own language for the embedded surfaces (P5-R1a)

The takeover replaces the page for its duration and hands back, so it owns its register and imports
`nominate.module.css` — which means the two staged flows cannot drift. The **Pledges section** and the
**rail card** sit among Tailwind/`dld-*` siblings on a page that is not in the delphi register (its only
delphi contact is typographic and hand-copied), so a delphi island between them would read as a
rendering fault. The section heading goes through `EditableSectionHeading` / `V3SectionHeader` like every
sibling, which also earns the admin title/subtitle editing for free; the card anatomy follows
`NominationBoostCard`.

### The leaderboard predicate finally has a consumer, and the index has a coupling

`pledge_on_leaderboard(status, conditional_status, is_public)` shipped in P0/P1 `IMMUTABLE`,
service-role-only and pgTAP-tested, with **zero callers** and a comment forbidding re-implementation as
an inline status filter. `get_nomination_pledge_leaderboard` (`20260812100502`) is the consumer it was
written for: it **calls** the predicate rather than restating it, which is the only definition that
excludes `(confirmed, failed)` — a total is a statement about money, a leaderboard names a person, and
naming someone under a charge that did not go through is a claim we cannot stand behind. Ranking is
amount descending with ties to the **earlier** pledge; `display_name` falls back through `profiles` →
`customer_name` → a generic label, because `backer_id` is nullable and `ON DELETE SET NULL`.

**The slot index carries a coupling Postgres will not warn about.** `podcast_pledges_active_nomination_slot`
(`20260812100501`) has a partial predicate that CALLS `pledge_counts_publicly`, which pins it to that
function's *current* body: a later `CREATE OR REPLACE` that changes the membership leaves the index
silently stale. **Changing `pledge_counts_publicly` now requires
`REINDEX INDEX public.podcast_pledges_active_nomination_slot`**, and the migration says so in its own
comment. Reusing the predicate is the point rather than a shortcut — the slot and the public pot then
agree by construction.

### The vote gate is new behaviour, and the "boost precedent" does not exist

Pledging now requires a vote on that nomination (P5-R2), enforced **server-side** in
`services/pledges/preparePledge.ts` (`voteGate.ts`) after the context resolver and before the first Stripe call, where
the canonical `podcastId` + `nomineeProfileId` already exist. It refuses with the registry code
`pledge_vote_required` (its sentence in `lib/errors/pledging.ts`).

There was no precedent to copy: `boost-checkout.ts` is `requireAuth: false` and its only two mentions of
`nomination_signatures` are comments, so boost's gate is a client-side `hasSigned &&` at the rail mount.
There was also no reusable has-signed helper — four inlined variants existed and **every one keyed on
`email`**, which is not sufficient for a gate holding an authenticated `profileId`. One helper
handles both identity axes: today `services/votes` `getViewerSignature` (the first one,
`lib/nomination/hasSignedNomination.ts`, was deleted 2026-10-16).

The client gate **states why** rather than hiding the control: a fan who has not voted is offered the
vote, because a control that vanishes teaches nothing.

### Pledge ownership requires a verified Supabase account

Money-management routes do not accept the platform's public custom email/dynamic JWT bridge as proof
of pledge ownership. `services/pledges/backer.ts::resolvePledgeBacker` (`guard`'s `fanToken` step) resolves the live
Supabase user from the bearer token, then finds the profile by `supabase_user_id`; a missing session or link refuses
before a draft, Stripe intent, or management write (Auth itself down, a 5xx or no answer, is `internal`, "try again"). This boundary is intentionally narrower than the
legacy general-auth helpers, whose email and dynamic-id claims are suitable for low-risk continuity but
can be minted through the public JWT endpoint.

In the takeover, a signed-out or shallow-profile fan keeps the chosen amount and visibility while they
complete the six-digit Supabase email OTP. `DEEP_LOGIN_EMAIL` verifies that the live Supabase user's
email and id match before linking the profile. Only then does the flow create or reuse the nomination
vote and advance to payment. The pledge-only signature request may synchronize an existing vote's
public-name choice, but only after the same verified user/profile check; ordinary vote idempotence stays
read-only.

### The identity gate does not depend on whether a vote is owed

The takeover verifies identity whenever it holds no Supabase-linked profile, and writes a signature
only when the nomination is actually missing one. These were one condition until an existing voter on
a legacy shallow session — who owes no vote — skipped the OTP entirely, reached the pay step, and met
the server's own `401 verified account required` (then `getAuthenticatedProfileId`, now `resolvePledgeBacker`) with an amount already chosen. The
server boundary above was right; the step was asking the wrong question.
`NominateFlow::pledgeNeedsVerifiedIdentity` is now the identity gate and `pledgeOwesVote` the vote one.
Because `verifyOtp` performs the `DEEP_LOGIN_EMAIL` link itself, an existing voter needs nothing after
the code — a signature write there would be a second mutation against a row the endpoint answers `409`
for without updating its listing.

The step opens on a preset rather than on nothing (`openingPledgeAmountCents`): `$10` when the show's
ladder carries it, the ladder's own first rung otherwise, so a show that configured its presets never
opens on a tile it does not have.

### Monthly pledges are declared, not built (WIP — NOT READY)

**Nothing behind the monthly option exists.** `PledgeCadence` in `prototypes/nominate/components/pledgeLogic.ts`
declares `"once" | "monthly"`, and the pledge step renders both — but the monthly control is `disabled`,
carries a "Coming soon" badge, and states in words that every pledge today is one-time. There is no
schema column, no Stripe subscription, no renewal job, and no commit path that can produce a recurring
charge.

It is rendered rather than hidden because the shape of the choice is settled and a fan should be able
to see where this is going. It is unselectable because a selectable option would let someone ask for a
recurring charge and receive a single one — the one class of wrong this feature cannot absorb. The step
holds no cadence state at all: a selection that cannot change is not a selection, and faked wiring
would leave a live-looking control for the next reader to unpick.

**Before this ships**, at minimum: a cadence column on `podcast_pledges` with its `CHECK`, a Stripe
subscription (not a `SetupIntent` reconciled once), consent text that states recurrence and its
cancellation terms, a cancellation surface on `/pledges`, and the renewal/lifecycle rules in the P4
section above re-derived for a charge that repeats. Until then the option stays disabled.

### Boosting is on unless a show turns it off

`boost_enabled` shipped opt-in (BLD-2138), which left every page config written before the flag — and
every nomination seeded since without it — reading as a deliberate "no boosts" nobody had chosen.
`lib/nomination/boostEnabled.ts::boostEnabledFor` is the single reader for every surface: an absent flag
means no preference was expressed and the answer is yes, while an explicit `false` is still honoured.
Argument order is precedence, so the guest page's unsaved local edit answers before the stored config.
`AdminEditButton`'s toggle reads the same helper; the Manage modal's page-layout section did NOT until
t123 (it defaulted `=== true`), so that switch could read "off" above a page that was taking boosts.
Both read `boostEnabledFor` now.

### `localPledge` corrects the boost original rather than copying it

`lib/pledging/localPledge.ts` is **profile-id-keyed from the outset** and **expires**, and both are
corrections. `readLocalBoostCents` builds two **handle**-form keys, while `ChangeOrgChipInStep` now
writes an **id**-keyed entry that reader cannot construct — so `StepRally` and the guest page are blind
to a boost made through the engage chip-in, which is the exact "$0 and the boosted card never appears"
failure the boost docblock claims to have fixed. And the boost mirror has no TTL: one writer stamps
`t: Date.now()` that nothing reads. One reader here knows every key form and the expiry rule. The
boost-side WRITER drift is closed by t123's `writeLocalBoostCents` (one writer, both key shapes); the
missing TTL on the boost mirror stays logged in `docs/tech-debt.md`.

### Three fabrications that did not port (P5-R5, P5-R6), and residue that went (P5-R9)

The section renders **real aggregates only**: total, backer count, and the ranked leaderboard. Round 8's
**founding-spots counter** advertised "25 founding spots left" against a badge set only for the very
first pledge — 25 promised, one minted, no column, no enforcement. Its **milestone ladder**'s four rungs
are not data either: they are commitments about dLogos conduct ("a written offer goes to the show's
booking team within 7 days") that nobody agreed to make, and D15 puts admin-configurable milestones in
P6. The **share-template unlock ladder** ships **ungated** (P5-R6): §8.2 rejects reward tiers because
consideration wrecks the tax analysis and then names amount-gated templates as the "status, not goods"
analogue, and engineering can say the gate is cosmetic but not whether that framing survives copy reading
like a purchase. That is the open counsel question; `TONE_UNLOCKS`, which forked the production
`SHARE_TONES` registry, is not ported in any form.

P5-R9 deleted the dead pre-D1 Checkout plumbing sitting in the two pages this phase edits:
`?pledge=success|cancelled` handlers nothing produces, a write-only `sessionStorage` key with two writes
and zero reads, an em-dash success toast, and the unreferenced `/pledge-complete` page. The SetupIntent
flow does not redirect, so none of it could ever fire.

---

The rest of this section covers Track C, the pledger's own surfaces.

### Every date a surface renders comes from the row, or it says there is none (P5-R7)

`mapPledgeRowToContract` filled a missing `expires_at` with `now + PLEDGE_EXPIRY_WINDOW_DAYS`. That was
the one live S23 leak: a null column became a 90-day guess measured from whenever the request happened
and recomputed on every reload, and nothing downstream could tell it apart from a date the fan had
affirmed — including `PledgeRenewalPanel`, whose whole docblock is about never deriving it.

`PledgeContract.expires_at` is `string | null` now, and `components/pledges/pledgeWindow.ts` is the one
place a pledge's expiry becomes a string. `daysFromNowIso` is deleted rather than left exported: a "give
me now plus N days" helper in the pledging server module is an invitation to reintroduce exactly this.
`formatConsentDate` still refuses null at the type level, deliberately — it composes the hashed consent
preimage, and "Invalid Date" inside a legal artifact is worse than a compile error.

The same module replaced the dashboard's two age banners, which computed `showDay60` / `showDay170` from
`daysSince(created_at)`. The defect is the **anchor**: those are 180-day landmarks on a 90-day window,
measured from the one column a renewal does not move, so age and deadline come apart exactly when the
deadline changes. That is wrong in **both** directions. Unrenewed, day 170 is not reached before the
window closes, so the red warning never fired for anyone; **renewed**, it *is* reached at
`(confirmed, active)` — a renewal can carry a pledge to roughly day 179 of the 180-day ceiling — so the
warning fired for a pledge whose window had just been extended. Both notices anchor on `expires_at` now
and threshold on `PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS[0]`, the day the first reminder is sent, so the
page and the email cannot claim different things about one window.

A passed deadline reports **`closed`**, past tense, not `closing`. It used to say "this pledge closes on"
a date already gone, while `resolveRenewalPanelState` called the same row `window_closed` on the same
screen. The panel's semantics win, and its reasoning is what makes the case real rather than
theoretical: the expiry sweeper is a display reconciler on a schedule, so a row genuinely sits at
`(confirmed, active)` past its own date until the sweep runs.

Two consequences the honest null exposed: a live pledge with no window fell through to `can_renew` and
rendered a button `checkRenewable` refuses, and `/pledges/[id]/complete` rendered this deadline with
`formatDate` (the reader's timezone) while every other surface used the UTC-pinned formatter.

### The client reads the server's flags, and they disagreed (P5-R8)

`PledgeAllowedActions` ships eight booleans on every contract and **no client read them** — the only
reader was the server checking itself in `update-card.ts`. Every affordance was decided twice, and on
`(confirmed, failed)` the two answers differed: the renewal panel offered "Extend this pledge" while
`checkRenewable` refuses any conditional status that is not `active`. The server is right on the merits,
because that pair is reached by a charge *attempt*, which only happens after the episode is confirmed —
so the window has stopped mattering and the cure is a working card, not an extension.

`components/pledges/pledgeActions.ts` is the one client-side reader, and it **fails closed**: a contract
with no flags offers nothing, because the tempting fallback (recompute them on the client) is the
duplication the collapse exists to end.

**The collapse is careful, not naive**, and two checks deliberately stay outside the flags:

| Check | Where it lives | Why it cannot live in the flags |
|---|---|---|
| Reactivation window (30 days) | `isWithinReactivationWindow`, evaluated at render | A pure mapper has no clock; a flag computed at fetch time and read at render time would offer a reopen button after the window shut |
| 180-day ceiling | The route alone | Its anchor is the FIRST affirmation's `confirmed_at`, which no contract carries — only the route can read `podcast_pledge_consents` |

So any surface offering renewal or reactivation promises the **attempt** is available, never that it will
succeed. What also stays local is everything a false boolean cannot express: *which* unofferable
situation a fan is in, and the resolution order between them.

### One outcome resolver, two surfaces

`PledgeConfirmedSummary` rendered one emerald "Pledge confirmed" panel from a `PledgeResult` carrying no
status at all, so it said "confirmed" over a pledge that was failed, revoked, expired, refunded, charging
or awaiting a re-affirmation. `/pledges/[id]/complete` handled `(confirmed, failed)` well and collapsed
**every other state** into "This pledge no longer needs attention."

`components/pledges/pledgeOutcome.ts` answers every admitted state pair with its own sentence and a tone
that cannot contradict it. Green is reachable from three states only, test-enforced against
`ADMITTED_PLEDGE_STATE_PAIRS`. Every sentence states the money position, and there are exactly three
honest ones: nothing charged, money moved, or a charge is being prepared.

The seam that makes this possible is `commitPledge`'s return (S6): its `confirmed` outcome carries
`status` and `conditionalStatus`, so a surface rendered straight after a commit knows what a surface
rendered from a fetched contract knows.

```mermaid
flowchart TD
  Pair["status + conditional_status<br/>from a contract, or commitPledge's return"]
  Pair --> Outcome["resolvePledgeOutcome"]

  Outcome -->|"active / charged / episode_confirmed"| Green["positive tone"]
  Outcome -->|"awaiting_confirmation / draft"| Pend["pending tone"]
  Outcome -->|"charge_failed / needs_reaffirmation"| Att["attention tone"]
  Outcome -->|"revoked / expired / refunded"| Settled["settled tone"]

  Att --> Cure["update-card: fresh SetupIntent, no new consent"]
  Att --> Retry["complete: PaymentIntent, in-session"]
  Cure --> Reaffirm["a card replacement does NOT clear reaffirmation_required_at"]
  Reaffirm --> Panel["PledgeRenewalPanel on /pledges"]

  Green --> Panel
  Pend --> Panel
  Settled --> Panel
```

### `update-card` gets its caller (P5-R10)

The route shipped in P4 with zero client call sites while `copy.ts`, the decline email and an in-app
notification all promised it. P4 downgraded all three rather than let a button point at nothing, and
wrote the debt into `copy.ts`: *"WHEN P5 SHIPS THE SURFACE, this sentence goes back to naming the page."*
`legacy/pages-router/pages/pledges/[id]/update-card.tsx` is that surface, and the revert follows in the four places the
ruling names.

Two rules govern its copy. It **never says the card failed**, because two situations reach it and only
one is a failure (the other is a card-brand change, where nothing went wrong). And its success state is
**not "all done"**: a card replacement deliberately does not clear `reaffirmation_required_at`, so it
names what is still outstanding.

It deliberately does not copy two defects of its sibling `/complete`: `loadStripe` is lazily memoized
rather than run at module scope, and the Elements appearance follows the app's theme instead of pinning
`theme: "night"` on an app whose signed-out default is light.

### The data layer is TanStack Query (P5-R1b)

Twelve SWR call sites converted, including the two P4 declared as deviations pending this phase. The four
anti-stale options are **deleted rather than ported**: the old CLAUDE.md required them because SWR's defaults are
wrong for this app, and TanStack's defaults already are those four. Keys live in `lib/queryKeys.ts` as
`pledgeKeys` / `adminPledgeKeys` — two roots, so the dashboard invalidating its list cannot evict the
admin release queue. Every authed key carries the access token, because it is the identity the response
is scoped to.

**Mutations are deliberately not optimistic**, departing from CLAUDE.md §7's optimistic-first default:
`revoke_pledge` can refuse (with a charge in flight it records the request and declines the terminal
transition), so an optimistic "Revoked" badge would tell a fan their card is safe before the server
agreed. Each write installs the server's canonical returned row instead.

### "Pledge more" pointed at a flow that cannot pledge (P5-R4, P5-R3)

The dashboard's button opened `ENGAGE_INTENTS.START_CAMPAIGN`, and **neither** of that intent's
destinations has a pledge step: under the cutover flag it routes to the vote/comment/rally journey,
without it to `DEFAULT_ENGAGE_STEPS`. It is a link to the nomination's own pledge surface now, and
P5-R3's rule is stated rather than implied: while a pledge is a pending draft, pledging again is a
**redraft**; after confirmation, changing the amount is **revoke-plus-new**.

### Pledge flow improvements (2026-10-07)

**Status: built (A in #2443, B and C in #2444).** Design: [`docs/archive/superpowers/specs/2026-10-07-pledge-flow-improvements-design.md`](../../archive/superpowers/specs/2026-10-07-pledge-flow-improvements-design.md).

- **Nomination page:** dollars lead when pledging is live. A "Championed by" catalyst row sits under the hero.
- **Pledge step:** one screen. Stripe's deferred-intent Payment Element sits beside the amount, and the review screen is removed.
- **Journey:** reads Vote · Pledge · Shape · Rally.

A landed as #2443 (with the Pledges ledger below); B and C landed together as #2444 (`feature/pledge-flow-b`), so they could be tested as one.

**PR A, the nomination page (2026-10-07):**
- **Sign card:** when `pledgeReady` and the stats row are both present, the card leads with pledged dollars. The goal comes from `_lib/railHeadline.ts` over `pledgeMilestoneCents`; since the Pledges section became the ledger, this card is the one place on the page that shows a goal. Unknown totals keep the vote-led card, and the OR divider is gone.
- **Supporters list:** opens on Pledgers once there are public backers (`hasPublicPledges` in `_lib/railSupporters.ts`).
- **Hero:** the carousel is one image card with its dots and arrows inside.
- **"Championed by":** `ChampionedByRow` shows up to five catalyst faces with photos, each with a hover card, and links to Key Catalysts. It renders only when that section is visible.

**PR B, the pledge step (2026-10-07):**
- **One screen.** `PledgeStepIsland` mounts `<Elements>` in Stripe's deferred-intent mode (`mode: "setup"`, `currency: "usd"`, `paymentMethodTypes: ["card"]` to match the card-only SetupIntent the route creates) with no client secret, so the card form is on the step before any pledge exists. The pay step, `PledgePayStep` and the `"pay"` phase are gone.
- **The press** ("Pledge $25") runs `elements.submit()`, then the vote this pledge is keyed to, then `usePledgeCommit.commit`, which calls `prepareAndCommitPledge` in `lib/pledging/commitPledge.ts`: prepare (draft + SetupIntent + the server's consent text), consent, `confirmSetup` against the new intent's secret, then the verdict. A refusal at any step stops the rest. A declined card or a refused prepare leaves the fan on the step, and pressing again reuses the attempt key when the terms are unchanged (the route hands back the same SetupIntent).
- **Terms before the press.** `pledgeTermsPreview` (`lib/nominate/pledgeLogic.ts`) renders the same `PLEDGE_CONSENT_CLAUSES` strings the server hashes, in the same order and with the same fee math, but states the charge window ("within 90 days of your pledge") instead of the row's date, which the client never guesses (S23). The server's own sentence, date included, is what `recordConsent` affirms. A test compares the preview to `buildPledgeConsentText` line for line. Counsel should confirm that the window shown before the click is enough for the absolute date that gets recorded.
- **Layout.** Two columns from 960px: amount, beneficiary and identity on the left; the card, the charge line, the press and the Stripe line on the right, sticky. One column below that.
- **Verification comes first.** A fan with no session sees "Who is pledging" in the pay column: name, email, "Send code", then the six boxes inline. The card form and the press are not on screen until the code is checked; they then replace the block. Nothing takes the step over, and the card form mounts once and stays mounted through `confirmSetup`. A code error is stated once, in the code box.
- **One pledge per press.** The press is inert while a pledge is in flight or a late verdict is pending (`usePledgeCommit.canSubmit`), because the card may already be saved; a second press would prepare a second pledge over it.
- **Copy.** The headline rotates `pledgeTitlePairs` every 5s under a fixed "Make a pledge" heading. Presets plus a Suggested $25 and an always-visible custom amount; recent public pledges rotate under the amounts; the beneficiary card is blue and collapsed; one charge line; "Don't show my name" with a tooltip; no One-time / Monthly row.
- **The legacy flow.** `prototypes/nominate` (the Pages-era `NominateModal`) still renders the two-screen pledge, so it reads a frozen `legacyPledgeCopy.ts` rather than the live register.
- **Founder review round (2026-10-07).** The pay column ends in one fine-print line (the charge condition and Stripe) and Back, and when it is taller than the window its sticky top moves up so the press stays reachable (`usePublishedHeight` publishes `--pay-h`). The sign card's pledge headline reads "$445 pledged of $500" with backers and verified votes under it (`rail/PledgeHeadline.tsx`), and a rail taller than the window scrolls until its end shows (`islands/RailSticky.tsx`; replaced 2026-10-08 by `rail/RailScroller.tsx`, the rail as its own scroller, see [nomination-app-router.md](../../routes/nomination.md)).

**PR C, the journey (2026-10-07):** Vote · Pledge · Shape · Rally on the nominate, quick and voted entries when the server offers a pledge (`lib/nominate/journeyPledge.ts`); see [nominate-app-router.md](../../routes/nominate.md). The three pledge share cards (Task 16) replace the rally deck's single "Pledged" slide.

### Pledges section: the ledger (2026-10-07)

**Status: Built on PR #2443.** Design: [`docs/archive/superpowers/specs/2026-10-07-pledges-section-ledger-design.md`](../../archive/superpowers/specs/2026-10-07-pledges-section-ledger-design.md); plan: [`docs/archive/superpowers/plans/2026-10-07-pledges-section-ledger.md`](../../archive/superpowers/plans/2026-10-07-pledges-section-ledger.md).

- **Pillars.** Money on the left (the total, the backers, the 3 latest pledges, the gold button); the causes on the right as a ledger, each row with its own pledged total; one row open at a time with a gold line filling beside it. The line is the one thing in the section that moves. The goal rail and "Next milestone" are gone: the sign card carries the goal.
- **Per-cause totals.** `get_public_nomination_pledge_totals_by_cause(podcast, nominee)` (20261012120000, service role) sums by `recipient_organization_id` through `pledge_counts_publicly`, the headline's predicate, and leaves out pledges that name no cause. `loadNominationPledgeTotalsByCause` (`_lib/gapLoaders.ts`) returns `null` on a failed read. `buildCauseRows` (`_lib/pledgeCauses.ts`) turns causes and totals into rows with an amount of `total`, `first` ("Be the first", only when the read succeeded and found nothing), `unknown` (a failed read, or a failed pledge read) or `hidden` (one cause).
- **The ledger island.** `CauseLedger` (client) gets each row's head and detail as server markup. The line's CSS animation is the timer: `animationend` opens the next row, and holds pause it through `animation-play-state`, so line and timer cannot disagree. Holds: a mouse over the causes, focus inside them, a press, the list out of view, Pause. A pick stops on that row until Play. Reduced motion never rotates. Every open detail renders the same lines (media at 2:1, mission reserved at 2 lines, meta, two trust lines), so the rotation never moves the page.
- **The gold.** `.pledge-gold` (plain CSS in `styles/global.css`) is the one material every Pledge button wears, named once as `BACKING_FILL_PLEDGE`. `BACKING_FILL_PLEDGE_HERO` adds `.pledge-gold-glow` (glow and a slow pass of light) for this section's button only.
- **Key Catalysts on phones.** Below 768px the cards sit in one snap rail, a phone UA reads up to 12, and a position bar runs on a CSS scroll timeline where supported.
- **The cause sheet (2026-10-13).** A row's cover and clamped mission are one button (`CauseSheetTrigger`, `pledges/CauseSheet.tsx`) that opens the whole cause: the cover, Chosen by, the fuller of the two stored descriptions in its paragraphs (`causeDescriptionParagraphs`), the backer line, EIN and website. Same shell as the app's share sheet (centred card on desktop, bottom drawer with a handle on phones, `shareSheet.module.css` + `useSheetDismiss`). It portals to `<body>`, so `.causeSheet` carries the section's `--p-*` tokens. The detail keeps its fixed height; the sheet is where the rest is read.
- **Cause backdrops.** Most organizations have no cover photo, so `/admin` → Pledges → Organizations → Set image → Backdrop offers 15 ready-made backdrops (`constants/causeBackdrops.ts`, drawn by `scripts/cause-backdrops/generate.py`, our own artwork). Picking one stages the file like an upload, so the saved backdrop is a copy in our storage. The Admin Hub's Causes section links there (`/admin?tab=pledges&pledges=organizations`, `lib/admin/adminLinks.ts`) for an organization not yet imported from every.org.

```mermaid
flowchart LR
  core["getNominationPageCore<br/>pledge_stats (getPublicPledgeStats)"] --> total["Headline total"]
  ben["findBeneficiariesBySlug<br/>up to 3 causes"] --> rows["buildCauseRows"]
  byCause["getPledgeTotalsByCause<br/>per recipient_organization_id"] --> rows
  board["getNominationPagePledging<br/>board"] --> latest["Latest pledges"]
  board -. read failed .-> rows
  rows -->|total / first / unknown / hidden| ledger["CauseLedger island<br/>open row + filling line"]
```

**Trade-offs.** The cause figures can sum below the headline, because a pledge with no cause counts only in the headline; nothing on the page adds them up, so the gap is never stated. The legacy Pages `NominationPledgesSection` keeps the milestone design (`docs/tech-debt.md`). A cause cannot be pre-picked from its row yet: the pledge step has no cause pre-select (owed after PR B).

## Public visibility and operability (P6a)

P6a makes an affirmed pledge visible without introducing empty pledge chrome while saving is off. Two
laws bind every surface:

1. **Public display is hidden at zero.** The nomination page's own Pledges section remains the invitation,
   but discovery chips, hero stats, leaderboard figures, feed rows and share-image lines mount only when
   countable money exists. They never render `$0`, `0 backers`, `Soon` or an empty labelled slot.
2. **Names and totals use different predicates.** Anything naming a backer calls
   `pledge_on_leaderboard(status, conditional_status, is_public)`. Totals call
   `pledge_counts_publicly(status, conditional_status)` and include private money. A private pledge has no
   activity row at all; replacing the name with "Someone" would still disclose the time and nomination.

### One batch read feeds the card and aggregate surfaces

`get_nomination_pledge_totals(UUID[], UUID[])` groups countable money by podcast and nominee, returning no
row for zero. It accepts a podcast set, a nominee-profile set or their intersection, and refuses an
unbounded call by returning no rows when both filters are absent. `lib/pledging/nominationTotals.ts` indexes
the result and drops the anomalous half-claim where money exists but no backer can be counted. The same
batch powers:

- the gold `Pledged $X` chip on Explore, landing and browse nomination cards;
- per-nomination figures plus the show-level total on podcast pages;
- per-nomination figures plus the person-level total on speaker pages.

The show and speaker summaries state a nomination count, not a summed backer count. One fan may back
several nominations, so adding per-nomination distinct counts would falsely describe pledges as people.

### One named-row read feeds every activity surface

`get_public_pledge_activity(limit, podcast_id, nominee_profile_id, x_handle)` is global when no podcast is
supplied and nomination-scoped otherwise. It delegates membership to `pledge_on_leaderboard`, returns only
the total amount, and deliberately has no fee, earmark or beneficiary columns. The global activity route,
the signed-out landing band and the guest page all consume that same definition. Real pledge rows use
`type: "pledge"` with `boosted` false; boost rows retain their legacy `type: "pledge", boosted: true`
shape until that unrelated discriminator debt is retired.

### The fan's surfaces describe standing pledges, not public counts

`lib/pledging/pledgeStands.ts` is the owner-facing definition used by fan home and the profile strip. A
pending draft and a slot-occupying pledge stand; revoked, expired and refunded rows do not. This is
intentionally not the public-counting predicate: the owner can truthfully see a just-submitted pending
pledge before strangers can. Fan home adds the `pledged` checklist step, a Pledges stat cell only when the
count is positive, and a pledge next action. `FanPledgesStrip` mounts only for the profile owner and keeps
terminal rows labelled so the fan can reconcile their own history.

### Operators can act without direct route or database access

The admin Pledges section is the operational surface for the episode-confirmation fact, beneficiary
assignment (also settable per nomination from the Admin Hub's Causes section) and database-enforced freeze, the all-pledge ledger, closing a nomination's pledging window and
the durable-communications reconcile lists. Closure still uses the D9 route, which revokes every open row
and inserts the mandatory fan communication. UI state does not predict whether a beneficiary is frozen:
the `PLD02` database refusal remains authoritative.

P6a also exposes platform pledge amount and pledge-row count in admin metrics. These are database facts,
not a new analytics series. The planned production-only Slack notification is deliberately not installed:
even the proposed data-minimized payload discloses that an affirmation occurred to an external webhook,
so U10 waits for explicit authorization. The proposed message carries no pledge id, money, nominee, backer,
timestamp or aggregate; the database transition remains the durable fact either way.

### Deliberate remainder

P6a does not build search-result chips, milestones, the public episode-confirmed story or its in-app
notification. Those are P6b. It does not flip saving or charging, sweep settled funds, remit to charities
or claim tax deductibility. Those remain production preparation, P7 and P8 respectively.

## Trade-offs

- **Bank-layer FBO over every Stripe-native option.** Stripe's Transfer API only pays connected accounts, its funds-segregation feature is invitation-only private preview, and per-charity Connect onboarding is the premise the pooled decision rejected. The cost: earmarked funds are commingled for the ~T+2 settlement window, mitigated by the reserve and manual payouts — and segregation evidence is our bookkeeping, which is why the ledger carries per-charge balance-transaction ids and per-transaction beneficiaries.
- **Fee deducted rather than added on top.** No UX change, matches today's arithmetic — but the consent text must authorize the fee as its own clause, because a fee carved from a directed contribution is legally distinct from one separately authorized.
- **Conditional-only.** Loses "support the show now" (boost already serves it); makes the trust copy unconditionally true; means nothing needs segregating until the charging flip.
- **90-day window + one renewal (180 max) over an unlimited window.** An unlimited window converts a one-time conditional authorization into something the terms don't describe, and unrecognized-dispute exposure scales with elapsed time. The renewal itself is dispute-*reducing*: a fresh attributable act near the charge.
- **Visible at save.** Live social proof at the cost of publicly asserting money that can be withdrawn — feeds re-derive per request, so removal is free.
- **Crowdfunding approval before charging.** Stripe's Restricted list covers platforms raising money "via final pledges from donors"; approval has no published timeline, so it opens at P0 and gates only the P7 flip.

## Strengths and weaknesses

**Strengths.** The hardest primitives exist and are sound: save-not-hold, the two-axis
model, a typed ledger with Stripe-id idempotency, hash-verified consent capture, a
real 501(c)(3) registry, a working per-user dashboard — plus boost-side prior art
(optimistic local mirror, contribution banner, rally verb hand-off, profile-first
RPC shape) that the pledge UX ports rather than invents.

**Weaknesses (today).** Nothing reads consent before money moves; charge paths are
ungated; the idempotency key double-charges on a post-success timeout; lapse and
public counting disagree (a lapsed pledge counts forever); partial refunds are
invisible; the compliance trail is CASCADE-deletable via the podcast; pledges are
handle-keyed. Every one is a named phase deliverable.

## Feedback and improvements

Cross-referenced in [`docs/tech-debt.md`](../../tech-debt.md) (2026-08-10 pledging
entry). Highlights that shaped the design:

- **Two adversarial review passes changed the plan materially**: kill-switches and conditional-only moved from mid-plan to P0; the outbox moved ahead of any phase promising a mandatory email; "no new enum values needed" was wrong (`charging` is new); the "boost precedent" for a server-side vote gate does not exist (boost's gate is client-side); D8's "modal" is the round-8 full-screen takeover, and the step it replaces lives in UniversalShare, not the engage modal.
- **"Pledge" currently means three things** — a `podcast_pledges` row, a legacy `petition_backers` row (what the profile feed actually renders), and the type boosts are injected as client-side. Retiring the legacy system and minting a distinct activity type resolves all three at once.
- **India-issued cards** would be declined outright at charge time under a bare SetupIntent (no e-mandate) — an explicit product decision, not an edge case.
- Team process notes: pledge migrations wait for @arnob's review before running anywhere (standing team gate), and the migration-order check only validates **committed** trees.
