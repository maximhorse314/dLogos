# Resend Phase 2 — Move the Sync into ops-runner

**Date:** 2026-06-25
**Status:** Approved design, pre-implementation
**Branch:** `feature/resend-phase2-opsrunner-sync` (off `develop`)

## Why now (the forcing evidence)

Testnet E2E surfaced **HTTP 429 `rate_limit_exceeded`** on a single vote — Resend caps at
**5 requests/second**, and one cold-path vote fires ~15–18 calls in a burst:

| Step | Resend calls | Note |
|---|---|---|
| `ensurePhase1Properties` | ~6–9 `contactProperties.create` | **Dead weight** — provisioning already created all 14 property *definitions*; every call returns "already exists" and burns the rate budget first |
| `ensureSegments` | ~3 `segments.create` | globals are cache hits; the 3 dynamic per-nomination segments are genuinely new |
| `upsertContact` | 1 (+1 on update) | property *values* are already set in this one call |
| `addToSegments` | 4 `segments.add` | no bulk API |
| `emitEvent` | 1 | |

Two structural truths follow:

1. **The runtime property-ensure is redundant.** Property *definitions* are owned by
   provisioning (the `bootstrap-resend` script, and later the Phase-3 deploy workflow). The runtime
   loop re-creates them every cold instance for nothing. **Drop it.**
2. **`waitUntil` in serverless cannot enforce a global rate limit.** Each Vercel invocation
   is isolated — N concurrent votes = N instances each firing ~9 calls/s, with no way to
   share a token bucket. The *only* place a ≤5/s guarantee can hold is a **single-instance
   worker**. This is why the architecture doc lists "move the sync into ops-runner" as the
   intended fix; the 429s make it **not optional at any real vote volume**, and it must land
   **before** we wire 7 more events (each event multiplies the traffic).

## Goal

Move the entire Resend contact/segment/event sync out of the Next API (`waitUntil`) and into
**ops-runner**, where a durable, status-tracked job runs it serially (concurrency 1) behind a
**simple throttle (≈4/s) + retry-on-429**. The Next API **fires-and-forgets** a `SupporterPayload`
and never blocks or fails a vote. Drop the dead runtime property-ensure in the same move.

This is the **spine of the rest of the program**. It makes the testnet E2E green *correctly* and
is the foundation every later phase (3, 4+, backfill) rides on.

> **Email vs. sync.** ops-runner still does not *send* email — Resend does, via dashboard
> automations. ops-runner only does the **contact/segment/event side-effect work** (a
> documented ops-runner concern: notifications/side-effects, durable work with retries).
> CLAUDE.md's Resend section + `docs/archive/resend/architecture.md` are updated to
> reflect that the helper now runs in ops-runner, called fire-and-forget from the API.

## Phasing (where this fits)

Each phase is its own branch **off `develop`** → **PR targeting `develop`** → merge → then a
**fresh branch off `develop`** for the next phase (not stacked).

- **Phase 1.5 (done, #1889 + #1890):** provisioning script + runbook; gate renamed →
  `DEBUG_RESEND_SYNC`; legacy vote email dropped; 409-aware "already exists" fix.
- **Phase 2 — this spec:** move the runtime sync to ops-runner (fire-and-forget + job + serial
  throttle + retry; drop property-ensure; one-call contact write). Move + rename
  `provision-resend.ts` → `bootstrap-resend.ts` in ops-runner.
- **Phase 3 — later:** grow `bootstrap-resend.ts` (reconcile-by-name + create-if-missing
  automations/templates) and a **GitHub Actions workflow** that runs it **on merge to `main`
  only (prod)**. Must be **idempotent** (create-if-missing + by-name reconcile, never
  blind-create) and **prod-guarded** (the workflow triggers on `main` only; the script also
  refuses to run unless explicitly targeting prod, so a stray/repeat run can't pollute the
  shared workspace). Testnet is provisioned manually.
- **→ E2E test** (after Phases 2–3): the full vote path validated through ops-runner +
  provisioning on testnet.
- **Phase 4+ — later:** per-event phases (commenting → boosting → sharing → question → topic →
  newsletter → milestone), one event per phase, with `supporter_type`/`total_*` rollups landing
  alongside — all on the ops-runner spine.
- **Final phase — one-off prod backfill + cleanup:** a **run-once** script that walks existing
  prod data (voters/signatures, etc.) and ensures contacts + segments + properties in Resend,
  **emitting NO events** (no automations/emails fire on historical data). Also do the deferred
  env rename **`WORKER_API_KEY` → `OPS_RUNNER_API_KEY`** (coordinated across the Next app +
  droplet + `config.ts` — safest at the very end, not mid-stream). Last things we do.

## Decisions (locked)

| Decision | Choice |
|---|---|
| Sync home | **All Resend code lives in ops-runner.** The Next app only builds a `SupporterPayload` and fires it; `constants/resend/` is the shared registry both sides read. |
| Transport | Next → ops-runner `POST /resend/supporter-event`, **fire-and-forget** via `runInBackground(submitSupporterEvent(payload))` (a slow/down worker can never affect a vote). |
| Job type | **One discriminated job type** `resend-supporter-event` (`eventKey` in the payload), *not* per-event or per-operation types. Per-event visibility comes from filtering `background_jobs`; per-operation jobs would reintroduce the ordering hazard. |
| Durability | A `defineBackgroundJob("resend-supporter-event")` — `background_jobs` row tracks status/result/error. (Durable redelivery across restart is still the deferred real-queue swap.) |
| Queue / concurrency | **Concurrency 1 (fully serial).** The job type's own `InMemoryQueue` *is* the dedicated serial Resend lane, isolated from `ai-generate`/`admin-write`. Seriality means no two Resend jobs ever run at once → **no cross-job segment race, no mutex needed.** |
| Rate limit | **A simple serial throttle** (`RESEND_MIN_INTERVAL_MS`, constant ≈ 250ms ≈ 4/s) for **intra-event spacing** — the 6–9 calls *within* one event burst back-to-back, so the throttle waits the remainder of the interval before each call. Concurrency 1 makes a token bucket unnecessary; this is its simple serial equivalent, swappable for a bucket only if we ever go concurrent. |
| Retry | Retry-on-429 honoring the `Retry-After` header; bounded backoff fallback. Same wrapper as the throttle. |
| Segment cache access | **Hot path direct** — the worker reads/writes `resend_segments` via its in-process service-role client (no self-HTTP). A managed add/fetch surface for admin visibility + the reconcile is **Phase 3**. |
| Property-ensure | **Deleted.** Property definitions owned solely by provisioning. Runtime sets property *values* in the contact write. |
| Contact write | **Optimistic one-call create** — `resend.post('/contacts', { email, first_name, last_name, unsubscribed:false, properties, segments:[{ id }] })` sets properties **and** all segment memberships in a **single** call (must be raw `post`; the typed `contacts.create` strips `segments`; live API confirmed, key is `id`). **Fallback** on "already exists": `contacts.update({ properties })` + per-segment `segments.add` (update has no `segments`; there's no bulk add). If E2E shows `create` upserts, drop the fallback → every contact is 1 call. |
| Segment create | **Always check the cache first; create only what's missing.** Each dynamic segment (campaign·podcast·guest) is looked up independently in `resend_segments`; we create only the ones not already there — so a vote may create **0, 1, 2, or 3** segments depending on what already exists (e.g. the guest's segment may exist from another podcast while the campaign one is new). No fixed assumption about which are new. |
| Dedupe key | A generic **`sourceId`** = the originating action's row id (vote → `nomination_signatures` id; later comment → comment id, …), carried in the request body. Dedupe is two-layer (in-memory `live` Set + durable `findActiveJob`) and **active-only**, so it collapses true in-flight double-submits and never blocks a later distinct action. Per-action-unique → never wrongly reused. |
| Gate location | `DEBUG_RESEND_SYNC` + `RESEND_API_KEY` now read from the **ops-runner droplet env**, not Vercel. Testnet enablement = set them on the **staging** droplet. |
| Shared registry | Add `constants/resend` to `ops-runner/src/shared.ts` + worker `tsconfig.json` `include` (both build-enforced). It's pure TS (self-imports only) → contract-safe. |
| Provisioning | Move + rename `scripts/resend/provision-resend.ts` → `ops-runner/src/scripts/bootstrap-resend.ts`, reusing the worker's `resend` services. Run via `cd ops-runner && npx tsx src/scripts/bootstrap-resend.ts`. (Phase 3 grows **this same file in place** — reconcile-by-name + create-if-missing automations/templates + the workflow. The vague `sync-registry`/`provision-resend` names are retired in favor of `bootstrap-resend`.) |

## Components

### 1. Shared contract — `constants/resend` becomes shared
- `ops-runner/src/shared.ts`: add `export * from "../../constants/resend";`.
- worker `tsconfig.json` `include`: add `../constants/resend`.
- `SupporterPayload` (in `constants/resend/types.ts`) is the wire contract for the route +
  job body. No SDK/`@/`/zod-runtime imports leak in (pure TS today).

### 2. Move `services/resend/` → `ops-runner/src/services/resend/`
- Port `contacts.ts`, `segments.ts`, `events.ts`, `index.ts` (`recordSupporterEvent`),
  `errors.ts`, `client.ts` — re-point `@/constants/resend` → `../../shared`.
- Supabase: use the worker's `getSupabase()` service client (reads `SUPABASE_URL` +
  `SUPABASE_SERVICE_ROLE_KEY`).
- Resend client: a worker-side `getResendClient()` reading `RESEND_API_KEY` from worker env.
- **Delete** `properties.ts` runtime ensure and its call at `index.ts` (the
  `await ensurePhase1Properties(deps)` line). `recordSupporterEvent` no longer touches
  property *definitions*.
- **`contacts.ts` — collapse upsert + adds into one call.** `recordSupporterEvent` order
  becomes: `ensureSegments` (ids) → **`upsertContact(properties + segments)`** → (fallback adds
  if needed) → `emitEvent`. `upsertContact` does the optimistic raw `post('/contacts', …)` with
  `properties` + `segments:[{ id }]`; on "already exists" → `contacts.update({ properties })` +
  `addToSegments(ids)`. `addToSegments` stays (used only by the fallback now).
- **Delete the Next `services/resend/`** once nothing imports it (the signature API switches
  to `submitSupporterEvent`).

### 3. Throttle + retry — `ops-runner/src/services/resend/callResend.ts`
- A `callResend(fn)` wrapper that every Resend call in `contacts/segments/events` routes through:
  1. **Serial throttle:** a module-level `lastCallAt`; before running, `await` the remainder of
     `RESEND_MIN_INTERVAL_MS` (constant ≈ 250ms) since the previous call. (Simple because
     concurrency 1 means there's never a concurrent caller to coordinate.)
  2. Run `fn()`.
  3. **Retry-on-429:** if the result/error is a 429 (`error.name === "rate_limit_exceeded"` /
     `statusCode === 429`), wait `Retry-After` (or a bounded backoff fallback) and retry, capped
     at a few attempts.
- Unit-tested for the min-interval spacing and the 429 retry/`Retry-After` behavior.

### 4. Job — `ops-runner/src/queue/jobs/resendSupporterEvent.ts`
- `defineBackgroundJob<ResendSupporterEventBody, ResendSupporterEventPayload>({ type:
  "resend-supporter-event", concurrency: 1, work })` — **concurrency 1**, so this job type's
  own queue is the single serial Resend lane.
- `work(payload)` builds `deps` (`{ resend: getResendClient(), supabase: getSupabase(),
  enabled: isResendSyncEnabled() }`) and calls `recordSupporterEvent(eventKey, payload, deps)`;
  returns a minimal `JobOutcome` (e.g. `{ result: { eventKey } }`) — just enough for the
  `background_jobs` row.
- Body = `{ eventKey: string; payload: SupporterPayload; sourceId: string }`. Dedupe key =
  `sourceId` (the originating action's row id — the vote's `nomination_signatures` id).

### 5. HTTP route — `ops-runner/src/http/routes/resend.ts`
- `POST /resend/supporter-event` (api-key auth, fail-closed, same as other routes).
- Zod-validates the body (`eventKey` + `SupporterPayload` shape + `sourceId`), calls
  `resendSupporterEventJob.submit(body, body.sourceId)`, responds with the standard
  `{success,data,message,error}` envelope (`data = { jobId, deduped }`).
- Register in `http/server.ts` alongside `ai` / `adminWrite` / `jobs`.

### 6. Next side
- `services/opsRunner/client.ts`: add `submitSupporterEvent(body: { eventKey: string; payload:
  SupporterPayload; sourceId: string }): Promise<SubmitResult>` → `POST /resend/supporter-event`. Re-export.
- Signature API
  (`pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts`): replace
  `runInBackground(recordSupporterEvent("campaign.voted", payload, …))` with
  `runInBackground(submitSupporterEvent({ eventKey: "campaign.voted", payload, sourceId: <new signature id> }))`. Payload
  building (guest/podcast slug+name + identity) stays in the route, producing a
  `SupporterPayload`. `runInBackground` keeps even the POST off the response path.

### 7. Provisioning move + rename
- Move + rename `scripts/resend/provision-resend.ts` →
  `ops-runner/src/scripts/bootstrap-resend.ts`, importing `ensureSegment` + registry from the
  worker's own modules / `../shared`. Update the runbook (`docs/runbooks/resend-phase1.5-e2e.md`)
  command to `cd ops-runner && npx tsx src/scripts/bootstrap-resend.ts` (env: `RESEND_API_KEY`,
  `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`).

### 8. Worker config + env
- `ops-runner/src/config.ts`: add `resendApiKey`, `debugResendSync` (`=== "true"`).
  `RESEND_MIN_INTERVAL_MS` is a constant in the throttle module (no env knob day one).
- Droplet env (staging first, for the E2E): `RESEND_API_KEY` (Full access),
  `DEBUG_RESEND_SYNC=true`. Documented in `deploy.md`.

## Call-count after the move

Reflecting the one-call contact write:

| Path | Resend calls | Note |
|---|---|---|
| New contact, cached segments (steady state) | 1 create(props+segments) + 1 emit = **2** | the common case once a nomination is warm |
| New contact, new nomination (cold) | 3 segment creates + 1 create(props+segments) + 1 emit = **5** | |
| Existing contact, cached segments | 1 create→409 + 1 update + ≤4 adds + 1 emit = **≤7** | drops to **2** if `create` upserts (E2E will tell) |
| Burst of votes | processed **one event at a time** (concurrency 1) | the queue absorbs the burst; retries cover any straggler |

(Pre-move baseline was ~9–18 calls/vote; dropping the property-ensure + the one-call write is the bulk of the reduction.)

## Extensibility (the clean-architecture payoff)

Adding the next event (comment, boost, …) touches **only two places**:
1. a **registry entry** in `constants/resend/events.ts` (its segments/properties/`resendEvent`), and
2. **one caller** — that action's API route fires `submitSupporterEvent({ eventKey, payload })`.

The worker job, route, throttle, and `recordSupporterEvent` are **generic over `eventKey`** and
never change. The `SupporterPayload` can grow optional fields per event (e.g. newsletter has no
guest/podcast) without breaking existing callers. That "new event = registry + caller, no plumbing"
property is the test that the architecture is right.

## Ordering, seriality & idempotency (why this is race-free)

The unit of queued work is **one coarse job per supporter-event** — never per Resend call.
That, plus concurrency 1, makes the whole path race-free by construction:

- **Ordering within a job** is guaranteed by sequential `await`s, and segments are ensured
  **first** *so their ids can ride along in the single contact call*:
  `ensureSegments` (cache → create only what's missing → all ids) → `upsertContact` (one call
  carrying `properties` **and** `segments:[{id}]`; fallback `update` + `addToSegments` only on
  "already exists") → `emitEvent`. The throttle only inserts *delay*; it never reorders. So the
  contact call can never reference a not-yet-created segment.
- **No cross-job race.** Concurrency 1 means two jobs never run simultaneously, so two votes on
  the same brand-new nomination can't both `segments.create` the same segment. (This is why no
  keyed mutex is needed — seriality already provides it.)
- **Idempotent re-run.** If a job fails partway, re-running converges: `ensureSegment` hits the
  cache (no duplicate), the contact write upserts, the fallback adds retry. Every step is
  create-if-missing / upsert, so the whole job is safe to re-submit.
- **Backstops for the rare cases** (lost cache row, remotely-deleted segment, a duplicate that
  somehow slips in across a restart): the `resend_segments` `onConflict` claim at write time and
  the Phase-3 by-name reconcile.

## Testing (TDD — `ops-runner/src/__tests__/`)
- `callResend`: min-interval spacing + 429 retry / `Retry-After`.
- `recordSupporterEvent` (worker copy): registry-driven segment list, property map,
  create→update fallback, `resend_segments` create-if-missing, disabled no-op, **and that no
  property-definition create is attempted** (regression guard for the dropped ensure).
- Route: auth fail-closed, zod validation, submit/dedupe (active-only).
- Keep the existing `constants/resend` Jest registry test green from both contexts.

## Migration / ops notes
- No DB migration (reuses `resend_segments` + `background_jobs`).
- After merge + droplet env set, re-run the testnet E2E from the runbook (now: enable on the
  **staging droplet**, not Vercel). Verify contact / 4 segments / `campaign.voted` event /
  `resend_segments` rows / the distinct Resend email — and **no 429s** in the worker log.
- `services/resend/` (Next) deleted; `next build` + `npx tsc --noEmit` clean.
- Update `CLAUDE.md` Resend section + `docs/archive/resend/architecture.md` (helper now
  runs in ops-runner; gate read by the worker) + `docs/tech-debt.md` (tick the ops-runner
  move; note property-ensure dropped) in the same PR.

## Non-goals (this phase)
- The provisioning **GitHub Actions workflow** + the grown `bootstrap-resend.ts` (by-name
  reconcile + create-if-missing automations/templates, idempotent + prod-guarded) — Phase 3.
- Wiring the other 7 events; `supporter_type` / `total_*` — Phase 4+.
- Durable cross-restart redelivery (real message queue) — still the deferred queue swap.
- Non-API vote paths (admin imports/backfills/`x`·`google` source) — later.
- Newsletter route reconciliation; deleting the dead edge function; ops-runner email-stub
  removal — tracked tech debt, not this PR.

## Tradeoffs & limitations
- **In-memory queue is not durable** — a worker restart drops in-flight supporter-event jobs
  (the `background_jobs` row stays `running`; the boot reaper fails it). Acceptable: best-effort,
  same as today, and the real-queue swap is the documented fix.
- **Single instance is the rate guard** — correct for one PM2 app per env; if ops-runner ever
  scales horizontally, the throttle must move to a shared store (or a real token bucket). Noted.
- **Extra hop** (API → ops-runner) adds latency to the *background* work only; the vote
  response is unaffected (`runInBackground`).