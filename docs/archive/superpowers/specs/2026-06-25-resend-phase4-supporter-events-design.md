# Resend Phase 4 — All Supporter Events + Universal Contact Enrichment

Status: Approved (design) — implementation pending
Date: 2026-06-25
Feature set: `resend-contact-sync` (see `docs/archive/resend/architecture.md`)
Supersedes the per-phase plan of "one event per phase" with a single Phase 4 that wires **all
remaining user-action events** at once, plus the cross-cutting enrichment layer.

## Goal

Wire every **user-action** Resend event the product plan calls for, and make **every contact we
create or touch carry all 14 contact properties** — fully derived from our DB, not from whatever the
triggering request happened to carry. Voting is already live (Phase 1/2); this phase adds
`comment.added`, `campaign.boosted`, `campaign.shared`, `question.asked`, `topic.suggested`, and
`newsletter.subscribed`, and retrofits `campaign.voted` onto the shared enricher.

`milestone.reached` is **out of scope** — it is a system event (a campaign crossing a threshold),
not a user action.

### Why now

The Phase 1.5 vote E2E surfaced the core gap: a voter's contact had most property fields empty.
Root cause — the registry's per-event `properties(payload)` function only writes whatever the vote
request carried (7 of 14 properties), `supporter_type` and the six `total_*` counters are declared
but never written, and even `first_name`/`last_name` depend on a sometimes-sparse request body.

## Design pillars (additions to the feature's existing pillars)

1. **Contact properties are a pure function of DB state, not of the triggering event.** A contact's
   identity, counts, `supporter_type`, and first/last-campaign fields are the same regardless of
   which action fired. Enrichment is therefore **universal** — computed once per contact write — and
   the event only decides **which segments to join** and **which Resend event to emit**.
2. **One enricher, one round-trip.** A single Supabase RPC returns the entire contact snapshot; one
   ops-runner helper maps it to the Resend property map and is called by `recordSupporterEvent` for
   every event.
3. **Join only the segments whose context exists.** Segment membership is conditional on the
   action's available scope (guest and/or podcast), keyed to the most specific scope present.
4. **Monotonic for free.** Because counts are re-derived from the DB (which only grows) and
   `supporter_type` is the highest-ranked action performed, a later low-tier action can never
   downgrade a richer supporter — no stored-value comparison needed.

## Architectural decision: where enrichment is computed

Chosen: **enrich in ops-runner via one Supabase RPC** (rejected alternatives: compute at each Next
call site — puts 6+ count queries on the user's request path and scatters the logic; hybrid — splits
one concept across two layers). The RPC runs in the serial, best-effort worker queue, off the
request path, exactly matching the feature's "fire-and-forget → serial worker → derive from DB"
architecture.

## §1 — Universal contact enrichment

### RPC: `build_supporter_resend_contact_properties(p_email text, p_profile_id uuid)`

One migration adds this `service_role`-only Postgres function. It returns one row containing:

- **Identity** (from `profiles`, matched by `p_profile_id` OR `lower(email) = lower(p_email)`):
  `first_name`, `last_name`, `display_name`, `user_id`. Resolving from `profiles` is what fills the
  identity gap even when the action payload was sparse.
- **Six counts** (by `profile_id`, unioned with email-matched rows so anonymous actions still count):
  - `total_votes` — rows in `nomination_signatures`.
  - `total_comments` — rows in `nomination_signatures` with a non-empty `comment`.
  - `total_boosts` — rows in `nomination_boosts` with `status = 'paid'`.
  - `total_shares` — rows in `nomination_shares`.
  - `total_questions` — rows in `topics` where `type = 'question'` (by `creator_id`).
  - `total_topics_suggested` — rows in `topics` where `type = 'statement'` (by `creator_id`).
- **Campaign context**, from a **union of campaign-scoped actions** (signatures, paid boosts, shares,
  and nomination-scoped topics) ordered by timestamp:
  - `first_campaign_supported` — earliest action's `{Guest} on {Podcast}` label.
  - `last_campaign_supported` / `last_guest_supported` / `last_podcast_supported` /
    `last_activity_at` — the latest action's labels + time. A pure newsletter subscriber (no campaign
    actions) correctly gets empty campaign fields.

> Deriving `last_*` from the union — rather than from the current event — is deliberate: a user who
> voted (campaign A) and later subscribed to the newsletter must keep `last_campaign_supported = A`,
> because subscribing is not a campaign action.

### Helper: `buildSupporterResendContactProperties(email, profileId, deps)`

Lives in `ops-runner/src/services/resend/`. Calls the RPC, maps the row to the Resend property map
(all 14 properties), and derives `supporter_type` in TypeScript (unit-testable; precedence below).
Its output also feeds the **top-level** `first_name` / `last_name` on the contact write, so the
resolved identity overrides a sparse payload. `recordSupporterEvent` calls it for **every** event,
including newsletter (which comes back with zero counts and `supporter_type = newsletter_subscriber`).

### `supporter_type` precedence (highest wins)

1. `high_intent_supporter` — 2+ distinct action types (e.g. voted **and** commented).
2. `booster` — any paid boost.
3. `question_asker` / `topic_suggester` / `commenter` / `sharer` — a single non-vote action
   (fixed tie-break order as listed).
4. `voter` — only votes.
5. `newsletter_subscriber` — subscribed, no actions.

(The **High Intent Supporters segment** is separate from this single-label property — per the
product plan it is fed by the boost/share/comment/question/topic events regardless of `supporter_type`.)

## §2 — Conditional, scope-aware segment membership

The registry's `EventEffect` loses its `properties` function entirely — it becomes
`{ resendEvent, globalSegments, dynamicSegments }`. Properties come from the enricher; the event only
declares segments.

### The rule, for every event

- **Always:** the global action segment (e.g. All Question Askers) + High Intent (for all non-vote actions).
- **`{Guest} Supporters`** (e.g. "Michael Saylor Supporters"): only if a guest/speaker is in context.
- **`{Podcast} Supporters`** (e.g. "JRE Supporters"): only if a podcast is in context.
- **Per-action "campaign" segment**, keyed to the most specific scope present:
  - guest **and** podcast → `{Guest} × {Podcast} — Question Askers`
  - podcast only → `{Podcast} — Question Askers`
  - guest/speaker only → `{Guest} — Question Askers`
  - neither → skipped.
- If **no** guest and **no** podcast → only the globals.

All segment names interpolate the real entity name (no generic "Podcast Supporters" string is ever
created). The per-action segments use a distinct key namespace (e.g. `…:question_askers`) so they
never collide with the `Supporters` segments.

### New dynamic segment factories

Mirror the existing `campaignVoters`/`guest`/`podcast` factories, scope-flexible:
`campaignBoosters`, `campaignSharers`, `campaignCommenters`, `campaignQuestionAskers`,
`campaignTopicSuggesters`.

### Per-event segment sets

Dynamic segment names below are shown as the **produced** names (the factory key is in parentheses).
`{Guest}` / `{Podcast}` interpolate the real entity (e.g. "Michael Saylor Supporters", "JRE Supporters").

| Event | Global segments | Dynamic segments (when context present) |
|---|---|---|
| `campaign.voted` *(exists)* | All Voters | `{Guest} × {Podcast} — Voters` (campaignVoters), `{Guest} Supporters` (guest), `{Podcast} Supporters` (podcast) |
| `comment.added` | All Commenters, High Intent | `{Guest} × {Podcast} — Commenters` (campaignCommenters), `{Guest} Supporters` (guest), `{Podcast} Supporters` (podcast) — always full, see below |
| `campaign.boosted` | All Boosters, High Intent | `{Guest} × {Podcast} — Boosters` (campaignBoosters), `{Guest} Supporters` (guest), `{Podcast} Supporters` (podcast) |
| `campaign.shared` | All Sharers, High Intent | `{Guest} × {Podcast} — Sharers` (campaignSharers), `{Guest} Supporters` (guest), `{Podcast} Supporters` (podcast) |
| `question.asked` | All Question Askers, High Intent | `{Guest} × {Podcast} — Question Askers` (campaignQuestionAskers), `{Guest} Supporters` (guest), `{Podcast} Supporters` (podcast) — conditional, see §2 rule |
| `topic.suggested` | All Topic Suggesters, High Intent | `{Guest} × {Podcast} — Topic Suggesters` (campaignTopicSuggesters), `{Guest} Supporters` (guest), `{Podcast} Supporters` (podcast) — conditional, see §2 rule |
| `newsletter.subscribed` | Newsletter Subscribers | none |

**Consistency enhancement over the literal product plan:** the plan lists Guest/Podcast Supporters
only under voting; we add them to **all** campaign-scoped actions so "email all JRE supporters" stays
complete. Votes/boosts/shares/comments always have full nomination context; only questions/topics can
be podcast-only or speaker-only (hence "conditional").

### Payload change

`SupporterPayload.guest` and `.podcast` become **optional** (today required). The segment-derivation
helper reads whichever are present.

## §3 — Per-event API wiring

All events fire server-side, fire-and-forget (`runInBackground` → `submitSupporterEvent`).
`sourceId` is **namespaced per event** (`<eventKey>:<rowId>`) because vote and comment originate from
the same `nomination_signatures` row — a bare row id would collide in the dedupe queue and drop the
second event. (The live vote `sourceId` changes from `<id>` to `voted:<id>`; cosmetic — only the
dedupe key.)

| Event | Fires from | When | `sourceId` |
|---|---|---|---|
| `campaign.voted` *(exists)* | `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts` POST | signature `is_new` | `voted:<sigId>` |
| `comment.added` | same signatures POST route (create-with-comment) **+** `…/signatures/[signatureId]/comment.ts` PUT (edit) | a non-empty `comment` is written | `comment:<sigId>` |
| `campaign.boosted` | `pages/api/v2/stripe/webhook.ts` → `handleNominationBoostCheckoutCompleted` | `pending → paid` transition | `boosted:<boostId>` |
| `question.asked` / `topic.suggested` | `pages/api/v2/topics/index.ts` after insert | event key chosen by `topics.type` (question vs statement) | `<eventKey>:<topicId>` |
| `campaign.shared` | `pages/api/v2/nomination-shares/index.ts` POST | a **new** row is inserted (skip the idempotent-dup path) **and** an email is resolvable | `shared:<shareId>` |
| `newsletter.subscribed` | `pages/api/v2/newsletter/subscribe.ts` (added trigger only) | after existing logic | `newsletter:<email>` |

### Notes per event

- **Comment fires from the route, not the service** (matching how `campaign.voted` already fires).
  The create path fires `comment.added` in addition to `campaign.voted` when the request includes a
  comment; the PUT edit route — which fires nothing today — gains a `comment.added` trigger.
  Comments always carry full guest + podcast context. Repeated edits re-firing is acceptable
  (best-effort).
- **Boost** fires only on the `pending → paid` transition; the ops-runner `sourceId` dedupe is the
  second line of defense against Stripe webhook retries. Full context (email, `nominee_profile_id`
  → guest, `podcast_id` → podcast, amount) is on the `nomination_boosts` row.
- **Question vs topic:** one firing point in `topics/index.ts`; the event key is `question.asked`
  when `topics.type = 'question'`, else `topic.suggested`. Context resolved from the topic's
  `nomination_id` / `podcast_id` / `speaker_x_handle`.
- **Share** is the server chokepoint **downstream of `useShare`**: `useShare.persistGuestShare()`
  POSTs every guest-share platform to `/api/v2/nomination-shares`, which inserts the row. We fire
  from that route. Email = `profiles[sharer_id].email` for an authenticated sharer, else
  `sharer_email` if provided, else **skip** (no contact possible). Fire only on a genuinely new
  insert, not the idempotent-duplicate path.
- **Email is the contact key and must be resolved server-side.** For comment/question/topic the
  route has only a `profile_id`; we look up `profiles.email`. No email → skip; the enricher backfills
  everything else.

### Newsletter — minimal change + `alwaysOn`

`subscribe.ts` is **not rewritten**: its existing logic (including the legacy hardcoded-audience
Resend call) stays untouched; we only **add** a fire-and-forget `newsletter.subscribed` trigger. That
event's registry entry sets **`alwaysOn: true`** so it syncs even when `DEBUG_RESEND_SYNC` is off,
preserving today's ungated behavior.

> **Dual gate-check (must not be missed):** `alwaysOn` has to be honored at **both** gate points.
> Today the ops-runner HTTP route (`/resend/supporter-event`) returns `skipped` and never enqueues
> when the gate is off, and `recordSupporterEvent` also early-returns on `!enabled`. Both must check
> the registry entry's `alwaysOn`, or the newsletter job is dropped before it is queued.

> **Accepted consequence:** `alwaysOn` means newsletter syncs from **every** environment (staging +
> prod) to the single shared Resend workspace, regardless of the gate — already true today via the
> direct audience call, so not a regression. Making it env-aware is deferred.

> **Accepted duplication:** newsletter now writes via two paths (the legacy audience call in
> `subscribe.ts` + the new global-contact/segment sync). Resend upserts by email, so this is safe;
> consolidating onto the segment model is deferred to tech-debt.

## §4 — Provisioning + migration

- **One migration:** the `build_supporter_resend_contact_properties` RPC, `GRANT EXECUTE … TO
  service_role` only. Must pass `MIGRATION_BASE=dLogos npm run migrations:check-order` (later than
  `main`/`develop` heads).
- **`bootstrap-resend.ts`:** change the event-definition step from the hardcoded single
  `campaign.voted` to **iterate over `EVENT_REGISTRY` entries**, so each newly added event is
  provisioned automatically. Properties (all 14) and global segments (all 8) are already fully
  provisioned and unchanged; every referenced global segment already exists. Per-action dynamic
  segments stay lazily created at first contact write (cache-first), same as today.
- **Automations/templates** remain marketing-owned. `BASE_AUTOMATIONS` already declares all of them;
  bootstrap only logs the reminder. No code creates automations.

## §5 — Delivery, testing, docs

### Staged PRs to `develop` (branch `feature/resend-phase4-supporter-events` off fresh `develop`)

- **PR 0 — Foundation** (no new events): RPC migration + `buildSupporterResendContactProperties` +
  `supporter_type` precedence + `EventEffect` shape change + optional payload `guest`/`podcast` +
  new segment factories + `alwaysOn` + dual gate-check + `bootstrap-resend` iterating the registry.
  **Retrofit `campaign.voted` onto the enricher** — this PR alone closes the property-fill gap for
  votes and proves the foundation against the already-live event.
- **PR 1** — `comment.added` (create-with-comment + PUT edit).
- **PR 2** — `campaign.boosted` (Stripe webhook).
- **PR 3** — `campaign.shared` (nomination-shares route, downstream of `useShare`).
- **PR 4** — `question.asked` + `topic.suggested` (shared route + scope-aware segments).
- **PR 5** — `newsletter.subscribed` (added trigger only, `alwaysOn`).

### Testing

- ops-runner Jest: extended registry-validation; `supporter_type` precedence unit tests; a helper
  test driving a faked RPC row → asserting the full 14-property map (incl. top-level
  `first_name`/`last_name` resolved from the enricher).
- Per-event testnet E2E (operator runs the manual action; verify): contact created with **all**
  properties filled + correct conditional segments + the event in the Resend log. Explicitly re-run
  the vote E2E to confirm the property-fill fix.

### Docs (in the same PRs)

- `docs/archive/resend/architecture.md`: universal enricher, conditional/scope-aware segment
  model, per-event firing table, `supporter_type` precedence, `alwaysOn`; and back-fill the tunables
  the PR audit flagged as undocumented (throttle `RESEND_MIN_INTERVAL_MS = 250`, retry backoff
  `[500,1000,2000]`, route status codes 202/200).
- `docs/tech-debt.md`: tick off `supporter_type` + `total_*`; keep open items (non-API vote paths
  unsynced, prod backfill, newsletter dual-write accepted, `WORKER_API_KEY → OPS_RUNNER_API_KEY`
  rename).
- `docs/runbooks/resend-maintainers.md`: all 7 automations/templates now expected
  (question + topic are distinct).
- `docs/README.md`: bump phase status.

### Unchanged guardrail

Do **not** promote `develop → main` until the prod automations/templates exist **and**
`DEBUG_RESEND_SYNC` is on in the prod droplet. Each new event also needs its dashboard
automation+template before it sends mail; the sync (contacts/segments/events) works once the gate is
on regardless.

## Out of scope / deferred

- `milestone.reached` (system event, not a user action).
- Prod backfill of existing contacts (a one-shot enrich-everyone pass) — final phase.
- `WORKER_API_KEY → OPS_RUNNER_API_KEY` rename — final phase.
- Newsletter dual-write consolidation and env-aware `alwaysOn`.
- Non-API vote paths (admin imports, bulk backfills, `x`/`google` source rows) — unchanged from
  Phase 1.
