# Resend Contact Sync — Phase 1 (Voting) Design

**Date:** 2026-06-24
**Status:** Approved design, pre-implementation
**Branch:** `feature/resend-contact-triggers`

## Goal

Drive Resend email/segmentation from what people do on dLogos campaign pages
(see `dLogos Resend Events & Segmentation Plan`). The plan's MVP covers eight events
feeding a contact's **properties** and **segment** membership, which then power
broadcasts and automations.

**Phase 1 implements the voting event only.** On a vote we: upsert a **global Resend
contact** with properties, ensure + add it to the relevant **segments**, and emit a
`campaign.voted` **event** (so dashboard automations are plug-and-play later). The
whole taxonomy — which event sets which properties, ensures which segments, triggers
which event — lives in **registry constants**; a single helper reads the registry and
does the work. Later phases wire the remaining events by adding registry entries, with
no new architecture and no change to the caller.

## Contact model: global contacts + segments (Resend's go-forward model)

Resend is replacing **Audiences** with **global Contacts + Segments + Topics**
(confirmed via docs + the installed `resend@6.5.2` SDK):

- **Contacts are global** — one record per email. `contacts.create({ ... })` with
  `audienceId` **omitted**. *(Implementation task: verify the account accepts an
  audience-less create; if it rejects it, pass a single fallback audience id. Behind the
  service, so the caller is unaffected either way.)*
- **Upsert** — `contacts.create`; on an "already exists" error → `contacts.update` by
  email. A repeat vote refreshes properties instead of erroring/duplicating.
- **Segments** are flat, name-based, **static-membership** groups:
  `segments.create({ name }) → { id, name }`; `contacts.segments.add({ email, segmentId })`
  (also `.remove`, `.list`). `add`/`remove` need the segment **UUID**, not its name.
- **Properties** (string|number) personalize emails and support filtering; each key must
  be pre-created (`contactProperties.create`) or a contact write referencing it fails.
- **Topics** = per-email-type unsubscribe (proper consent). Deferred; Phase 1 sets
  `unsubscribed: false`.

The legacy newsletter route keeps its `audienceId` during migration (tech debt).

## Decisions (locked)

| Decision | Choice |
|---|---|
| Architecture | **One helper called from the signature API** (no DB trigger / edge function for the new sync). |
| Public surface | **`recordSupporterEvent(eventKey, payload)`** — one event key + a payload. Caller never changes; internals are swappable. |
| Canonical source | **Registry constants** (`constants/resend/`) encode the doc's taxonomy: events, properties, segments, per-event effects, and (per-event phases) **base automations + email templates**. The ONLY place these names/definitions are written; the deploy check provisions them to Resend (add-missing). |
| Contact model | **Global contacts** (omit `audienceId`; verify + fallback). Grouping via segments. |
| Segment membership store | **`resend_segments` table** maps a stable `key → { name, resend_segment_id }` for **both** global and dynamic segments. Needed because `segments.add` requires the Resend UUID, Resend doesn't enforce unique names, and we must avoid re-creating / re-listing per vote. |
| Campaign segment | **Action-scoped** per nomination — a vote uses `Campaign Voters` (key `campaign:{guest}_{podcast}:voters`). Phase-2 actions get their own per-nomination segments (preserves "email all Saylor JRE voters"). |
| Segment naming | **Readable name + slug key.** `resend_segments.key` is slug-based & stable; `resend_segments.name` (the Resend segment name) is human-readable for the dashboard. |
| On a vote, attach segments | `All Voters` (global) + this nomination's `Campaign Voters` + `{Podcast} Supporters` + `{Guest} Supporters`. |
| Delivery | **Non-blocking** via Vercel `waitUntil(...)` (`@vercel/functions`). Vote response first; sync after. Best-effort, never throws. |
| Env gate | **`DEBUG_RESEND_SYNC`** — optional, OFF by default, **debug-only**. `"true"` ONLY on testnet to debug; unset everywhere else (incl. prod for now — prod rollout enables it deliberately). |
| Provisioning | **Phase 1: lazy runtime ensure** of touched properties/segments/event-definition. **Phase 1.5: a temporary one-off script** creates the properties + global segments (manual dry-run of the deploy step). **Phase 2: a registry→Resend deploy script** (properties + segments + event definitions + reconcile, **plus create-if-missing automations + email templates** — scaffold only, NOT synced; marketing owns them after) as a **post-merge deploy step** (testnet on `develop`, prod on `main`) — never on an open PR (PRs target `develop`). **No dedicated CI workflow** — a **registry-validation unit test** in the existing Jest suite (every PR) is the "is everything okay?" check. |
| Source of truth | **Our DB/registry is authoritative for *what should exist*** (registry globals + the enumerable set of nominations/podcasts/guests). `resend_segments` is a **rebuildable cache** of `key → id`; Resend holds the live segments. The full drift-reconcile design is **deferred (Phase 2)** and specced in `docs/tech-debt.md` → Resend. |
| No inline literals | Every call site imports the constant (event / property / segment name) from `constants/resend/`. |
| Legacy email on vote | **Phase 1.5, NOT Phase 1.** Keep `nomination-signatures-email-sender` live until the Resend automation+template path is E2E-proven; only then disable the email path of the vote trigger (Slack + in-app untouched). Avoids an email gap. |
| Property writes Phase 1 | Identity + campaign **string** properties (`last_campaign/guest/podcast_supported`, `last_activity_at`, `first_campaign_supported` on create, name/`user_id`). **`supporter_type` and numeric `total_*` rollups are NOT written in Phase 1** (deferred). |

## Registry constants (`constants/resend/`) — the canonical taxonomy

Mirrors the repo's registry SOP (`ai_prompt_registry.ts`, `seedSectionRegistry.ts`).
One directory, re-exported from `index.ts`.

### `properties.ts` — the property catalog (17)
Each with `key`, `type`, `fallbackValue`. Drives type-safe writes, the Phase 1 lazy
ensure, and the Phase 2 initializer.
- `string`: `email`*, `first_name`, `last_name`, `display_name`, `user_id`,
  `first_campaign_supported`, `last_campaign_supported`, `last_guest_supported`,
  `last_podcast_supported`, `last_activity_at`, `supporter_type`
- `number`: `total_votes`, `total_boosts`, `total_shares`, `total_comments`,
  `total_questions`, `total_topics_suggested`
- `supporter_type` allowed values: `voter`, `booster`, `sharer`, `commenter`,
  `question_asker`, `topic_suggester`, `newsletter_subscriber`, `high_intent_supporter`

(*`email` is the contact's own field, not a custom property; listed for completeness.)

### `segments.ts` — the segment catalog
**Static / global** (key `global:*`, fixed readable name):
`All Voters`, `All Boosters`, `All Sharers`, `All Commenters`, `All Question Askers`,
`All Topic Suggesters`, `Newsletter Subscribers`, `High Intent Supporters`.

**Dynamic kinds** (each a `{ key(payload), name(payload) }` descriptor):
| kind | key (stable, slug-based) | name (readable, in Resend) |
|---|---|---|
| `podcast` | `podcast:{podcastSlug}` | `{Podcast Name} Supporters` |
| `guest` | `guest:{guestSlug}` | `{Guest Name} Supporters` |
| `campaignVoters` | `campaign:{guestSlug}_{podcastSlug}:voters` | `{Guest Name} × {Podcast Name} — Voters` |

(Phase 2 adds `campaignBoosters`, `campaignSharers`, … with the same shape.)

### `events.ts` — event definitions + event→effects mapping
Keyed by the canonical event-name constant. Holds:
1. **Event definition** `{ name, payloadSchema? }` — for the Phase 2 initializer (Create
   Event API); Phase 1 lazily ensures `campaign.voted`.
2. **Effects** consumed by `recordSupporterEvent`:
```
"campaign.voted": {
  resendEvent: EVENTS.CAMPAIGN_VOTED,
  globalSegments: [GLOBAL.ALL_VOTERS],
  dynamicSegments: ["campaignVoters", "podcast", "guest"],
  properties: (p) => ({
    last_campaign_supported: `${p.guest.name} on ${p.podcast.name}`,
    last_guest_supported: p.guest.name,
    last_podcast_supported: p.podcast.name,
    last_activity_at: <ISO>,
    // first_campaign_supported set ONLY when the contact is created
    // display_name / first_name / last_name / user_id from payload
  }),
}
```
**`supporter_type` is deliberately NOT written in Phase 1** (it's a single-value field that
would need cross-action precedence to avoid downgrading richer supporters — deferred to
Phase 2). It stays in the property catalog for later. All 8 MVP events are **declared**;
Phase 1 **wires** only `campaign.voted`. Voters are **not** added to `High Intent
Supporters` (per the doc that's boost/share/comment/question/topic) — the registry encodes
that so Phase 2 adds it where right.

## Architecture

```mermaid
flowchart TD
    A[User votes] --> B["POST /api/v2/.../signatures"]
    B --> C{New signature created?}
    C -- "already signed" --> R1[Return 200, no sync]
    C -- "yes, new vote" --> D[Gather guest+podcast slug & name]
    D --> J["res 201 — respond immediately"]
    D --> W["waitUntil(recordSupporterEvent('campaign.voted', payload))"]
    W --> F{DEBUG_RESEND_SYNC?}
    F -- no --> N[no-op]
    F -- yes --> X[read registry entry]
    X --> S["ensure dynamic segments (campaignVoters, podcast, guest)\nvia resend_segments: lookup key -> create if missing -> upsert row"]
    S --> G[upsert global contact + registry properties]
    G --> T["add contact to: All Voters + the 3 dynamic segment ids"]
    T --> E["emit registry event campaign.voted"]
    W -. try/catch best-effort .-> L[log failure, never throw]
```

## Components

### 1. `services/resend/` (new service, SOP directory)
- `index.ts` — public surface: **`recordSupporterEvent(eventKey, payload, deps)`**.
- `types.ts` — `SupporterPayload` (`email`, `firstName`, `lastName`, `displayName`,
  `userId?`, `guest {slug,name}`, `podcast {slug,name}`), `ResendDeps`
  (`{ resend, supabase, enabled }`).
- `client.ts` — `getResendClient()`, `isResendSyncEnabled()` (reads `DEBUG_RESEND_SYNC`).
- `contacts.ts` — `upsertContact(...)`: `contacts.create` (no `audienceId`; verified
  fallback) → on exists → `contacts.update` by email. Properties from the registry;
  `first_campaign_supported` only on create.
- `segments.ts` — `ensureSegment(key, name, deps)`: read `resend_segments` by key; if
  absent `segments.create({ name })` + upsert row (conflict → re-read); returns id.
  `ensureSegments(descriptors, deps)` and `addToSegments(email, ids, deps)`.
- `events.ts` — `emitEvent(resendEvent, email, payload, deps)` → `events.send`.

**`recordSupporterEvent(eventKey, payload, deps)`** (the one helper):
1. `if (!deps.enabled) return`.
2. Look up the registry entry for `eventKey`.
3. Resolve the descriptor list = entry.globalSegments + entry.dynamicSegments mapped
   over `payload`; `ensureSegments(...)` → segment ids.
4. `upsertContact(...)` with `entry.properties(payload)`.
5. `addToSegments(email, ids)`.
6. `emitEvent(entry.resendEvent, email, payload)`.
7. Catches + logs all errors; never throws.

The same `ensureSegments` is reusable from a nomination-creation path (if/where one
exists) to pre-create the podcast/guest/campaign segments; votes always ensure
defensively, so nothing is ever missed even without that hook.

**Pure-ish / testable:** Resend + Supabase clients injected via `deps`; unit tests mock
both and assert the registry-driven segment list, property map, create→update fallback,
the `resend_segments` create-if-missing, and the disabled no-op.

### 2. DB migration — `resend_segments` table
`key TEXT PRIMARY KEY`, `name TEXT NOT NULL`, `resend_segment_id TEXT NOT NULL`,
`created_at timestamptz default now()`. Stores **global + dynamic** entries. Service-role
only (`REVOKE ... FROM public, anon, authenticated; GRANT ... TO service_role`).
Run `MIGRATION_BASE=dLogos npm run migrations:check-order`.

### 3. Provisioning — lazy ensure (Phase 1); initializer script (Phase 2)
**Phase 1: no script.** The voting path ensures only what it touches (idempotent
create-if-missing, in the `waitUntil` background, guarded by a module-level in-memory
"already ensured" set so it's attempted ~once per warm instance): `ensureProperties(...)`
for the voting subset, `ensureSegment(...)` (global + dynamic), `ensureEvent("campaign.voted")`.

**Phase 2 (deferred — see `docs/tech-debt.md` → Resend):** `scripts/resend/sync-registry.ts`
reconciles the **entire** registry into Resend (all properties, all global segments, all
event definitions) **and repairs segment drift**. It runs **as a post-merge deploy step**
against the environment's Resend workspace (testnet on `develop`, prod on `main`) — never on
an open PR (feature PRs target `develop`). The only CI addition is a **registry-validation
unit test** in the existing Jest suite (unique keys, valid property types, every event's
referenced properties/segments exist, deterministic/unique names) — it runs on every PR, so
**no dedicated Resend CI workflow** is needed. When the deploy step is added, update
**`CI.md`** in the same change.

### 4. API route change
[pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts](pages/api/v2/podcasts/%5Bid%5D/nominations/%5BxHandle%5D/signatures/index.ts),
POST new-signature path only:
- Gather guest `{slug,name}` (resolved nominee) and podcast `{slug,name}` (cheap select).
- Send `res.status(201).json(...)` **first**.
- `waitUntil(recordSupporterEvent("campaign.voted", payload, { resend: getResendClient(), supabase: serviceClient, enabled: isResendSyncEnabled() }))`
  (`waitUntil` from `@vercel/functions`). No `await`; the service swallows its errors.

### 5. Disable legacy email-on-vote edge function — **Phase 1.5, NOT Phase 1**
**Do not do this in Phase 1.** The existing `nomination-signatures-email-sender` stays live
until the Resend automation+template path is proven end-to-end (Phase 1.5), so voters never
fall into an email gap. When that's validated, apply this surgically (not `DROP TRIGGER`):
audit confirmed a **single shared** trigger function fans out email + Slack + in-app.
- **Trigger:** `nomination_signatures_notification_hook` (AFTER INSERT on `nomination_signatures`).
- **Trigger function:** `call_nomination_signature_notifications()` — latest defn in
  `supabase/migrations/20260512090002_notifications_v1_extend_signature_trigger.sql`. Three
  `net.http_post`s: (a) `nomination-signatures-slack-notifier` [keep], (b)
  **`nomination-signatures-email-sender` [REMOVE]**, (c) `nomination-milestone-inapp-fanout`
  [keep] — plus an in-app `NOMINATION_SIGNED` insert [keep].
- **Action:** new migration `CREATE OR REPLACE FUNCTION call_nomination_signature_notifications()`
  from the `20260512090002` body with only the email `net.http_post` removed. The
  `nomination-signatures-email-sender` function is left in place but no longer invoked
  (full deletion is tech debt). `migrations:check-order` must pass.
- Not affected (different tables): `campaign-signatures-email-sender` (`campaign_signatures`),
  `podcast-nomination-votes-notifier` (legacy `podcast_nomination_votes`).

## Sync & reconciliation (`resend_segments` ↔ Resend)

`resend_segments` is a **cache**, not the source of truth — our DB/registry is
authoritative for *what should exist*; Resend owns the live segment + id.

**Phase 1 (built now) — runtime only, kept cheap:**
- trust the cache; on a cache miss, `segments.create` + upsert the row (`key` PK +
  `ON CONFLICT DO NOTHING` + re-read, so concurrent first-votes settle on one row, and the
  losing creator best-effort deletes its orphan);
- never list all of Resend per vote.

**Drift is an accepted Phase-1 limitation** and is NOT self-corrected now. A lost cache
row, a remotely-deleted segment, or a duplicate from a create race is rare. The full
**idempotent reconcile** (enumerate desired → one paginated `segments.list` snapshot →
match by deterministic name; repair lost rows, recreate deleted remotes, dedupe by
canonical-earliest + merge, log orphans) plus the deterministic-name requirement is
**Phase 2** and fully specced in [`tech-debt.md`](../../../tech-debt.md) → Resend. Segment
names must stay deterministic and **never hand-edited** — the name is the only durable
re-link handle (Resend segments carry no metadata field for our key).

## Environment variables
- `RESEND_API_KEY` — present.
- `DEBUG_RESEND_SYNC` — new; **optional, OFF by default, debug-only**. Gates all Resend
  writes from campaign actions. Set `"true"` ONLY on testnet to debug; unset everywhere
  else (incl. prod for now).
- `@vercel/functions` — new dep, for `waitUntil(...)`.

## Phasing & rollout

Each phase ships on its own branch off `develop`, **PR → `develop`**, merge, then `git pull`
`develop` before starting the next phase.

- **Phase 1 (this plan):** registry + `recordSupporterEvent` + `resend_segments` + route
  wiring on vote. Contact + segments + `campaign.voted` event. **Legacy vote email left
  untouched.** Lazy runtime ensure only.
- **Phase 1.5 — E2E proof:** run a **temporary one-off provisioning script** (like a manual
  dry-run of the future deploy step) that creates the **properties + global segments**. Set
  up **one Resend automation + one email template**, deliberately styled differently from the
  existing edge-function email so it's identifiable as "from Resend." Trigger it off the
  `campaign.voted` event. Validate E2E: vote → contact upserted → added to the right segments
  → automation fires → email sends. Polish. **Then drop the voting email-notifier edge
  function** (component 5 above). (During 1.5 testing both emails send on testnet — that's the
  point of the distinct template.)
- **Phase 2 — deploy step (add-missing check):** `scripts/resend/sync-registry.ts` reads the
  registry and, **after `main` is merged**, **adds anything missing in Resend** — properties,
  global segments, event definitions, **and base automations + email templates** —
  **create-if-missing only, never synced/overwritten**. We supply the base
  automations/templates so the **marketing & outreach team has a working setup to take over**;
  once created they own them. Includes the segment drift reconcile. Runs as a post-merge deploy
  step (testnet on `develop`, prod on `main`) + registry-validation test in CI.
- **Per-event phases (each its own branch/PR/phase):** commenting, then boosting, then
  sharing, question, topic, newsletter, milestone — one event per phase. Each phase adds: the
  registry entry, the wiring at that action's API, any new segments/properties, **and that
  event's base automation + email template into the registry** so the add-missing check
  provisions them for the marketing/outreach team. `supporter_type` precedence and numeric
  `total_*` rollups come in alongside these (ideally after the ops-runner move).

## Non-goals (Phase 1 — see Phasing above for where each lands)
- **Disabling the legacy vote email edge function** — Phase 1.5 (after E2E proof).
- Temporary provisioning script + one automation + one (distinct) email template + E2E — Phase 1.5.
- Registry→Resend deploy step (+ create-if-missing automations/templates, + drift reconcile) — Phase 2.
- **Syncing votes added via non-API paths** (admin imports, bulk/migration backfills,
  `x`/`google` source rows) — Phase 1 covers only the main signature API.
- The other 7 events — **each in its own later phase** (commenting, boosting, sharing, …).
- `supporter_type` (not written in Phase 1; needs cross-action precedence) — later phase.
- Numeric `total_*` rollups — later phase (with the ops-runner move).
- Topics (per-type unsubscribe); broadcasts — later.
- Backfill of existing voters — later (optional).

## Tradeoffs & limitations
- **Coverage:** only the signature API path syncs; non-API inserts (admin imports, bulk
  backfills, `x`/`google` source) are not synced in Phase 1 (Phase 2).
- **Best-effort, no durability/retries:** a Resend outage or 429 drops that sync (logged,
  not retried). **Strong candidate to move into ops-runner** (queue + retries + rate-limit
  handling; APIs fire-and-forget a payload) — see tech debt. The `services/resend/` service
  is written so that move needs no rewrite of the Resend logic.
- **Per-vote call count:** cold path ≈ 3 segment creates + upsert + 4 adds + emit; warm
  cache collapses the ensures to DB reads (≈ upsert + 4 adds + emit). Bursts multiply ~6×
  against Resend rate limits — tolerable because it's off-request (`waitUntil`), and the
  ops-runner move would solve it properly.
- **Drift:** lost rows / deleted remotes / duplicate segments are not self-healed in Phase 1
  (rare); the Phase-2 reconcile is the fix (tech debt).
- **Latency:** none added — sync runs via `waitUntil`.

## Tech debt (logged in `docs/tech-debt.md` → Resend)
Phase-2 deploy script (post-merge deploy step; testnet on `develop`, prod on `main`) + full segment drift-reconcile design;
**move the whole sync into ops-runner** (queue/retries/rate-limits, fire-and-forget from
APIs); cover non-API vote paths (admin imports/backfills); `supporter_type` with
precedence; numeric `total_*` rollups; admin-features testnet debug flag; drop the dead
email-on-vote edge function once Resend automations are live; move Slack notifiers to
ops-runner; remove the ops-runner email stub; migrate the newsletter route to global
contacts + segments/topics.
