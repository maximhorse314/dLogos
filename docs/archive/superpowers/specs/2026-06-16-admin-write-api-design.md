# Admin Write API (Seeding Service Phase 2) — Design Spec

**Date:** 2026-06-16
**Status:** Approved design, pending implementation plan
**Phase:** 2 of 4 (Admin Write API) in the seeding-service program
**Branch:** `feature/admin-write-api` (off `feature/ai-core-phase1`)
**Depends on:** Phase 1 (AI Core) — reuses `background_jobs`, the queue/registry, `respond`/auth,
dedupe hashing, and the shared-schema boundary conventions.

---

## Background

Phase 1 built the AI Core: it generates schema-validated content into `background_jobs`
for review but writes **nothing** to the seeded tables. Phase 2 is the **save layer** — a
generic, admin-facing write API in the `ops-runner` worker that performs
insert/update/upsert/delete operations on the seeded tables, validated by hand-written Zod
schemas, executed in the background with durable status tracking.

The Next app's seeding modal (`useSeedingFlow.runAllApply`) already POSTs to a
`/api/v2/admin/save` endpoint that **does not exist yet**. Today, saving is a sprawl of
per-section endpoints under `pages/api/v2/admin/seed-nomination/*` and `seed-page/*`, each
with its own three-mode logic, idempotency, and attribution. Phase 2 replaces that with one
generic write API in the worker. (Wiring the modal/Next proxy to it is Phase 4.)

### Program decomposition (only Phase 2 is specced here)

1. **AI Core** (shipped) — provider wrapper, prompt registry/assembly, structured output, queued generation.
2. **Admin Write API** (this spec) — generic table-write API + hand-written table schemas, queued, tracked via `background_jobs`.
3. **Seeding Orchestrator** — generate → validate → `autosave ? write : review`; maps sections → write operations; resolves attribution ids.
4. **Frontend wiring** — point the modal at the worker (Next `/api/v2/admin/save` proxy), replace legacy nomination seeding.

---

## Goals (Phase 2)

- One **generic** write API in `ops-runner` that performs `insert | upsert | update | delete`
  on the seeded tables — not per-section hand-coded handlers.
- **Hand-written, generalized Zod schemas** under `schemas/admin-ops/` (one per seeded
  table: an `Insert` schema and a partial `Update` schema), shared and zod-v3, importing only `zod`.
- A **table allowlist + per-table policy** so "generic" never means "write any table/column."
- **Queued + poll** execution with durable status/results via the Phase 1 `background_jobs`
  table (`type='admin-write'`); synchronous validation at request time for fast 400 feedback.
- A **shared `defineBackgroundJob` factory** that fully owns queue creation, registry
  registration, the `background_jobs` lifecycle, and a `submit()` helper — reused by
  `admin-write` AND by Phase 1's `ai-generate` (refactored onto it in this PR). **Callers
  depend only on the factory surface** (`defineBackgroundJob` + the returned `submit`, plus
  `getJob` for status) and never import `InMemoryQueue` directly. This makes the queue
  transport a single swap point: adopting a real message queue (BullMQ/pg-boss/SQS) later is
  a change inside the factory + a new adapter, with **no handler/route changes**. The same
  factory is how future job types (episode processing, email, notifications) will be declared.
  The abstract transport/driver interface itself is **deferred** until that second
  implementation actually lands (no speculative port now).

## Non-goals (Phase 2)

- **Attribution lookups.** ops-runner does **not** query Supabase for identity (no
  `@dlogosxyz` seeder lookup). The caller (orchestrator/app, Phase 3/4) resolves the admin/
  author profile id and sends it in the payload row columns (`creator_id`/`author_id`/`created_by`).
- Orchestration of generate→save and the autosave/review decision — Phase 3.
- Section → write-operation mapping — Phase 3/4.
- The Next `/api/v2/admin/save` proxy and modal rewiring — Phase 4.
- DB-schema codegen (supabase gen types / supazod). Schemas are **hand-written**.
- Covering every seeded table now. Ships a representative subset (`topics`,
  `nomination_catalysts`, `podcast_nomination_metadata`); the generic engine handles any
  table once its schema + policy entry are added.

---

## Key decisions (locked during brainstorming)

| Decision | Choice |
|---|---|
| Execution model | **Queued + poll** (consistent with Phase 1). |
| Tracking table | **Reuse `background_jobs`** with `type='admin-write'`. No new table. |
| API shape | **Generic table operations** (`insert/upsert/update/delete`), not per-section handlers. |
| Validation source | **Hand-written generalized Zod schemas** under `schemas/admin-ops/`. No codegen. |
| Safety | **Table allowlist + per-table policy** (allowed actions, updatable/matchable columns). |
| Attribution | **Caller-supplied** profile id in the payload row columns. Worker performs no identity lookup. |
| Job/queue plumbing | **Shared `defineBackgroundJob` factory**; Phase 1 `ai-generate` refactored onto it. |
| Subset this phase | `topics`, `nomination_catalysts`, `podcast_nomination_metadata`. |
| Location | All in `ops-runner`; Next proxy deferred to Phase 4. |

---

## Architecture

```
schemas/admin-ops/                  # SHARED, hand-written, zod-only (zod v3)
  topics.ts                         # topicsInsertSchema, topicsUpdateSchema (+ types)
  nominationCatalysts.ts            # catalystsInsertSchema, catalystsUpdateSchema
  podcastNominationMetadata.ts      # whyThisMattersInsertSchema, ...UpdateSchema
  index.ts                          # re-exports

ops-runner/src/
  shared.ts                         # extend: also re-export schemas/admin-ops
  queue/
    defineBackgroundJob.ts          # NEW factory: queue + register + lifecycle + submit
    registry.ts                     # unchanged registry; ai-generate + admin-write defined via factory
    handlers/aiGenerate.ts          # REFACTOR: export a `work` fn; lifecycle moves to factory
    handlers/adminWrite.ts          # NEW: `work` fn that runs the operations
  services/writes/
    policy.ts                       # WRITE_TABLE_POLICY: table -> { actions, insertSchema, updateSchema, updatableColumns?, matchableColumns? }
    validate.ts                     # validateOperations(ops) -> typed ops | issues[]
    execute.ts                      # executeOperation(op, supabase) -> WriteOpResult
  http/routes/
    ai.ts                           # REFACTOR: use the factory's submit() (drop local acceptOne dup)
    adminWrite.ts                   # NEW: POST /admin/write, GET /admin/writes/:id
  http/server.ts                    # mount adminWrite routes
  services/jobs/dedupe.ts           # add a generic hashForDedupe(value) used by admin-write
```

No new migration (Phase 1's generic `background_jobs` already exists).

### Unit 1 — The `defineBackgroundJob` factory (`queue/defineBackgroundJob.ts`)

Encapsulates the pattern both job types share.

```ts
export interface JobOutcome {
  result?: unknown;   // stored in background_jobs.result
  stats?: unknown;    // stored in background_jobs.stats
  error?: string;     // present => job recorded as failed (result still kept)
}

export interface BackgroundJobDef<TPayload extends { jobId: string }> {
  type: string;
  concurrency?: number;
  work: (payload: TPayload) => Promise<JobOutcome>;
}

export interface BackgroundJobHandle<TBody> {
  // durable dedup + enqueue; returns identity for polling
  submit: (body: TBody, dedupeKey: string) => Promise<{ jobId: string; deduped: boolean }>;
}

export function defineBackgroundJob<TBody, TPayload extends { jobId: string }>(
  def: BackgroundJobDef<TPayload>,
): BackgroundJobHandle<TBody>;
```

Internally it:
1. Creates an `InMemoryQueue<TPayload>` whose handler does the lifecycle:
   `markRunning(jobId)` → `const outcome = await work(payload)` →
   `outcome.error ? markFailed(jobId, outcome.error, outcome.result) : markSucceeded(jobId, outcome.result, outcome.stats)`;
   an unexpected throw → `markFailed(jobId, message(err))`.
2. `register({ type, queue, dedupeKeyOf: p => p.jobId })`.
3. Returns `submit(body, dedupeKey)`: `enqueueJob(type, dedupeKey, body)` → if `!deduped`,
   `queue.enqueue(job.id, { jobId: job.id, ...body })` → return `{ jobId, deduped }`.

`ai-generate` is refactored onto this: its handler becomes a `work` fn returning
`{ result: out.data, stats: out.stats }` on success, and catching `StructuredOutputError`
to return `{ error: err.message, result: err.rawOutput }`. The `ai.ts` route calls the
returned `submit()` instead of its own `acceptOne`.

### Unit 2 — Hand-written table schemas (`schemas/admin-ops/`)

One file per seeded table; each exports an **Insert** schema (required columns reflect
`NOT NULL`/no-default; optional reflect nullable/defaulted) and an **Update** schema
(`.partial()` of writable columns), plus `z.infer` types. Import only `zod`; zod v3 to match
the root + Phase 1 contract. Authored against the actual migration columns (verify each
against `supabase/migrations` at implementation):

- `topics`: insert requires `type` (`'statement'|'question'`), `title`, `podcast_id`,
  `creator_id`; optional `description`, `speaker_x_handle`, `nomination_id`,
  `source` (`'user'|'ai'`).
- `nomination_catalysts`: insert requires `podcast_id`, `x_handle`, `name`; optional
  `descriptor`, `social_url`, `image_url`, `display_order`, `created_by`.
- `podcast_nomination_metadata`: insert requires `podcast_id`, `x_handle`; optional
  `why_this_matters` and any sources representation (confirm column shape in the migration).

Attribution columns (`creator_id`/`created_by`) are ordinary schema fields the caller fills.

### Unit 3 — Policy + allowlist (`services/writes/policy.ts`)

```ts
interface TablePolicy {
  actions: ReadonlyArray<'insert' | 'upsert' | 'update' | 'delete'>;
  insertSchema: ZodType;            // validates insert/upsert rows
  updateSchema: ZodType;            // validates update `values` (partial)
  updatableColumns?: readonly string[];   // if set, update `values` keys must be a subset
  matchableColumns?: readonly string[];   // columns allowed in update/delete `match`
}
export const WRITE_TABLE_POLICY: Record<string, TablePolicy> = { /* the 3 subset tables */ };
```
Tables absent from the map are rejected; actions absent from a table's `actions` are rejected.
`updatableColumns`/`matchableColumns` keep a generic `update`/`delete` from touching identity
columns or running unbounded.

### Unit 4 — Validation (`services/writes/validate.ts`)

`validateOperations(operations)` runs synchronously and returns typed operations or
`{ index, error }[]`:
- table in `WRITE_TABLE_POLICY`; action in that table's `actions`;
- `insert`/`upsert`: each row parsed by `insertSchema` (collect per-row issues);
- `update`: `values` parsed by `updateSchema`; if `updatableColumns` set, keys ⊆ set; `match`
  non-empty and keys ⊆ `matchableColumns`;
- `delete`: `match` non-empty and keys ⊆ `matchableColumns` (no unbounded deletes).

### Unit 5 — Execution (`services/writes/execute.ts`)

`executeOperation(op, supabase)` uses the service-role client:
- `insert` → `.from(table).insert(rows).select('id')`; `items_affected = rows.length`.
- `upsert` → `.upsert(rows, { onConflict })` (from op or the table's natural key).
- `update` → `.update(values).match(match)`.
- `delete` → `.delete().match(match)`.
Returns `WriteOpResult = { table, action, items_affected, error? }`. DB CHECK/FK violations
are caught and recorded as that op's `error` (not thrown out of the batch).

### Unit 6 — admin-write job + endpoints

- **`work`** (`queue/handlers/adminWrite.ts`): `runAdminWriteWork({ jobId, operations })`
  runs `executeOperation` for each op in array order, collects `results`, returns
  `{ result: { results } }` if all succeed, else `{ error: 'N operation(s) failed', result: { results } }`.
  Wired via `defineBackgroundJob({ type: 'admin-write', concurrency, work })`.
- **`POST /admin/write`** `{ operations: WriteOp[] }`: `validateOperations` → any error → **400**
  with the issue list (nothing enqueued); else `hashForDedupe(operations)` →
  `adminWrite.submit({ operations }, dedupeKey)` → return `{ jobId, deduped }` (202 new / 200 deduped).
- **`GET /admin/writes/:id`** → reads `background_jobs` via the Phase 1 `getJob`; returns
  `{ status, result, error }`.

All under `x-api-key`; `{ success, error, data }` envelope.

---

## Contract

```ts
type WriteOp =
  | { table: string; action: 'insert'; rows: Record<string, unknown>[] }
  | { table: string; action: 'upsert'; rows: Record<string, unknown>[]; onConflict?: string }
  | { table: string; action: 'update'; values: Record<string, unknown>; match: Record<string, unknown> }
  | { table: string; action: 'delete'; match: Record<string, unknown> };
```

Idempotent re-seeding is the caller's ordered batch (attribution id supplied by the caller):
```json
{ "operations": [
  { "table": "topics", "action": "delete", "match": { "podcast_id": "…", "speaker_x_handle": "…", "source": "ai", "creator_id": "<admin_profile_id>" } },
  { "table": "topics", "action": "insert", "rows": [ { "type": "question", "title": "…", "podcast_id": "…", "speaker_x_handle": "…", "creator_id": "<admin_profile_id>", "source": "ai" } ] }
] }
```
Operations within a job run **in array order**.

## Data flow

```
caller ──POST /admin/write {operations}──▶ worker
  validateOperations (allowlist + policy + zod) ; invalid → 400 (nothing enqueued)
  hashForDedupe(operations) ; adminWrite.submit({operations}, key) → {jobId, deduped}
  queue handler (from factory): background_jobs ▶ running ; work() runs ops ; ▶ succeeded|failed (results kept)
caller ──GET /admin/writes/:id (poll)──▶ {status, result:{results}, error}
```

## Error handling

| Condition | Behavior |
|---|---|
| Unknown table / disallowed action | 400 at request, nothing enqueued. |
| Row/values fail Zod, or match keys not allowed/empty | 400 with per-operation issues. |
| DB CHECK/FK/constraint violation at execute | Recorded as that op's `error`; job ends `failed`, all results retained. |

## Testing strategy (TDD)

- **factory:** lifecycle running→succeeded (work returns result/stats); work returning
  `{error}` → failed with result retained; unexpected throw → failed; `submit` does durable
  dedup (enqueues once; deduped second call doesn't re-enqueue). Mock `background_jobs` +
  `InMemoryQueue`/`enqueueJob`.
- **ai-generate refactor:** existing ai-generate tests still pass against the factory-based
  wiring (success, retry-then-succeed via generateStructured mock, StructuredOutputError →
  failed with rawOutput).
- **policy/validate:** unknown table/action rejected; valid vs invalid insert rows; update
  with non-updatable column rejected; delete with empty/illegal match rejected.
- **execute:** mocked Supabase — each action calls the right builder with the right args;
  `items_affected` counted; DB error captured into result.
- **route:** 400 on invalid batch (nothing enqueued); 202 enqueues; 200 deduped doesn't
  re-enqueue; `GET` returns status/result/404.

## Files

- Create shared: `schemas/admin-ops/{topics,nominationCatalysts,podcastNominationMetadata}.ts` + `index.ts`.
- Worker new: `queue/defineBackgroundJob.ts`, `queue/handlers/adminWrite.ts`,
  `services/writes/{policy,validate,execute}.ts`, `http/routes/adminWrite.ts`.
- Worker modified: `queue/registry.ts` + `queue/handlers/aiGenerate.ts` + `http/routes/ai.ts`
  (refactor `ai-generate` onto the factory), `services/jobs/dedupe.ts` (add `hashForDedupe`),
  `http/server.ts` (mount), `src/shared.ts` (re-export `schemas/admin-ops`).
- Docs: extend `ops-runner/README.md` with an "Admin Write API" section.
- No migration.

## PR

Single PR for the phase (one-PR-per-phase rule), branch `feature/admin-write-api`.

## Open questions / deferred

- Exact `podcast_nomination_metadata` sources column shape — confirm against the migration
  when authoring its schema.
- Whether `update`/`delete` should additionally cap affected rows — current design relies on
  required non-empty `match` over allowlisted columns; revisit if needed.
- **Message-queue transport (deferred).** `defineBackgroundJob` is the single swap point for
  the queue backend. When we adopt a durable message queue (BullMQ/pg-boss/SQS) — and as more
  job types arrive (episode processing, email, notifications) — we introduce a `JobTransport`
  adapter inside the factory and flip configuration; handlers/routes (which depend only on the
  factory surface) stay unchanged. The abstract transport interface is intentionally **not**
  built in this phase (no second driver yet).
