# Seeding Orchestrator (Seeding Service Phase 3) — Design Spec

**Date:** 2026-06-17
**Status:** Approved design, pending implementation plan
**Phase:** 3 of 4 (Seeding Orchestrator) in the seeding-service program
**Branch:** `feature/seeding-orchestrator-phase-3` (off `feature/bld-2225`)
**Depends on:** Phase 1 (AI Core — `/ai/generate`) and Phase 2 (Admin Write API — `/admin/write`).
Both are consumed as-is, plus **one small, generic addition to ops-runner**: `GET /jobs/:id`
(type-agnostic job status), so the app polls every job type the same way.

---

## Background

Phases 1 + 2 built the two server-side capabilities in the `ops-runner` worker:

- **The seeder** (Phase 1): an `ai-generate` job + queue that assembles a prompt from `ai_prompts`,
  calls the LLM provider singleton, validates the structured output against a shared Zod schema, and
  records the result in `background_jobs`. Surface: `POST /ai/generate`, `GET /ai/generations/:id`.
- **The admin-ops writer** (Phase 2): an `admin-write` job + queue that performs generic
  `insert/upsert/update/delete` on allowlisted tables (service-role, bypassing RLS), validated by
  hand-written Zod schemas, recorded in `background_jobs`. Surface: `POST /admin/write`,
  `GET /admin/writes/:id`. The request body is a generic `WriteOp[]` (`{table, action, rows|match}`).

These are the "two singletons with their own queues." **Nothing ties them to the Next app yet, and the
Next app has no way to call the worker.** Phase 3 builds that seam — almost entirely in the Next app —
so an admin can generate seeded content and (after review) save it, with the browser never talking to
the worker directly.

We are building a **new, robust, reusable** seeding system and **retiring the existing one** (the new
one-modal seeding ships in Phases 4–5; the legacy stack is deleted in Phase 6).
The original Phase-3 brief imagined an *orchestrator job inside the worker*; we **dropped that**: the
worker already exposes generate and write as independent, pollable jobs, so "orchestration" is just an
app-side coordinator that submits a job and polls for the result. This keeps ops-runner generic and
reusable (a future `admin/manage` API and a separate harness will call the same worker endpoints).

### Legacy being retired (do NOT build on; superseded by this system — replaced as the new modal ships in Phases 4–5, deleted in Phase 6)

So implementers don't accidentally extend the old engine, these are the legacy artifacts the new system
replaces. The new `seedSectionRegistry` reshapes the worker's **already-validated** JSON into table
rows; it is **not** related to the legacy text-parsing engine below.

- `utils/ai/` — `templates.ts`, `assembleFullPrompt.ts`, `parsers/index.ts`, `parsers/parseOutput.ts`,
  `parsers/_extractJson.ts`, and `parsers/schemas/*` (per-section LLM-text parsers). Superseded by the
  worker's prompt assembly + structured-output + shared `schemas/seeding/*`.
- Legacy app routes: `pages/api/v2/admin/why-this-matters/generate.ts`, `seed-page/prompts.ts`,
  `seed-nomination/*`, `seed-page/*` (direct-LLM generate + per-section saves).
- The seeding modal's current calls to **not-yet-existing** endpoints (`/api/v2/admin/ai/generate`,
  `/api/v2/admin/ai/prompts`, `/api/v2/admin/save`) — Phase 4 replaces the seed modal with the new
  one-modal nomination seeding that calls this system's `admin/seed` API instead.

### Program decomposition (only Phase 3 is specced here)

1. **AI Core** (shipped) — seeder.
2. **Admin Write API** (shipped) — admin-ops writer.
3. **Seeding Orchestrator** (this spec) — generic worker `GET /jobs/:id`; a Next-app server-side worker
   client; one auth-gated `admin/seed` API (async submit/poll) with server-side variable hydration and
   server-side attribution; a small `section_id` registry bridging sections → prompts + tables.
4. **Nomination seeding** (later) — ONE lazy-loaded modal that replaces the existing seed modal and
   seeds ALL nomination-page sections from one place (whole-page seeding; section-specific seeding
   deferred to Phase 6). Loaded with its child components only when the admin taps the button;
   refreshes the page on save/completion; minimal coupling to the app (smallest possible bundle/perf
   footprint). For E2E testing; ship to testnet + prod. A prompt-management proxy is added here. (See
   memory `phase4-seeding-ui-plan`.)
5. **Podcast seeding** (later) — the same one-modal approach for the podcast page; ship to testnet + prod.
6. **Section-specific wiring + cleanup** (later) — per-section seeding triggers, then remove the dead
   legacy seeding stack (listed below) entirely.

---

## Goals (Phase 3)

- **One generic, type-agnostic job-status endpoint in ops-runner:** `GET /jobs/:id` → reads
  `background_jobs` by id (via the existing `getJob`) → `{ status, result, stats, error }`. Lets every
  caller (this API, future `admin/manage`, the harness) poll any job type uniformly. (The worker
  already has a generic `POST /jobs/:type`; this is its read counterpart.)
- **One server-side worker client** (`services/opsRunner/`) — the *only* module that talks to
  ops-runner. Holds `OPS_RUNNER_URL` + `WORKER_API_KEY`, sends `x-api-key`, exposes **generic**
  primitives (`submitGeneration`, `submitWrite`, `getJob`) reusable by future callers. No
  browser→worker calls, ever. (Memory `phase4-ops-runner-wiring`.)
- **One auth-gated Next API** `pages/api/v2/admin/seed.ts` (dLogos-email admin gate), **fully async**:
  `POST` submits a worker job and returns a `jobId`; `GET ?jobId=` relays the worker job's status/result.
  No long-blocking serverless polling.
- **Server-side variable hydration.** Generate takes a `context { podcast_id, x_handle }`; the API
  fetches the podcast/nominee data and builds the prompt `variables` itself (the client does not supply
  or spoof them) — matching the existing system's behavior.
- **Unified `context`.** The same `context { podcast_id, x_handle }` drives generate (→ variables) and
  save (→ row columns + attribution scope), so the two paths are symmetric.
- **Server-side attribution.** The API resolves the seeder/admin profile id (`resolveAuthorId`) and
  stamps it onto the rows (`creator_id`, `source:'ai'`). The browser never supplies identity; the worker
  performs no identity lookup.
- **Reuse the shared seed schemas for validation** — `schemas/seeding/*` validate the reviewed rows
  before save. **No new schemas.**
- **A small `section_id` registry + format helpers:** `section_id → { promptKey, table, action,
  onConflict?, formatRows }`. The worker's `/admin/write` receives the simple shape it already accepts:
  **table + rows.**

## Non-goals (Phase 3)

- **Anything beyond the one generic `GET /jobs/:id` in ops-runner.** No new worker job, no orchestrator
  job, no change to the generate/write jobs.
- **Re-seed idempotency / replace semantics.** Deferred (tech debt): re-seeding can mean replace,
  append, or update, varying per section. Phase 3 ships the **natural per-section write only**
  (`why_this_matters` → upsert on its natural key; `topics_questions` → insert/append). The Phase 4 UI
  must guard against accidental double-save until this is modeled.
- **Prompt management.** The modal's prompt editor + `admin_profile_id` lookup (worker has
  `PATCH /ai/prompts/:key`) is **deferred to Phase 4**.
- **The frontend** — Phase 4 (nomination) & Phase 5 (podcast): one lazy-loaded modal seeding all
  sections from one place. **Section-specific wiring + deleting the legacy stack** — Phase 6.
- **Covering every section.** Ships `why_this_matters` and `topics_questions` (they have prompt keys +
  Phase-2 tables). The registry is extensible.
- **Key consolidation.** Making `section_id` *be* the `prompt_key` is tech debt; Phase 3 carries the
  small bridging registry until then.
- **`why_this_matters.sources` persistence** — no column (tech debt); the formatter writes only
  `why_this_matters`.

---

## Key decisions (locked during brainstorming)

| Decision | Choice |
|---|---|
| Orchestrator location | **Next app, app-driven** (no worker-internal orchestrator job). |
| ops-runner change | **One small generic endpoint:** `GET /jobs/:id` (type-agnostic status). Nothing else. |
| Worker access | **One server-side singleton client** (`services/opsRunner/`); no browser→worker calls. |
| API surface | **One** route `pages/api/v2/admin/seed.ts`: `POST` (generate / save) + `GET` (poll). |
| Async model | **Submit → `jobId`; poll `GET ?jobId=`** (type-agnostic, via `GET /jobs/:id`). No `kind` param. |
| Variables | **Hydrated server-side** from `context`; client does not supply the prompt variables. |
| Section bridging | **`section_id` registry** in the app → `{ promptKey, table, action, onConflict?, formatRows }`. |
| Save payload to worker | The shape `/admin/write` already accepts: **`{ table, action, rows }`** (a `WriteOp`). |
| Validation | **Shared `schemas/seeding/*`** validate reviewed rows before save. No new schemas. |
| Attribution | **Server-side** (`resolveAuthorId`), stamped onto rows. Worker does no lookup. |
| Idempotency | **Deferred.** Natural per-section write only. |
| Prompt management | **Deferred to Phase 4.** |
| Subset this phase | `why_this_matters` (→ `podcast_nomination_metadata`), `topics_questions` (→ `topics`). |
| Auth | **`requireAdmin` + `isDLogosEmail`** (existing `pages/api/v2/admin/_shared/adminGate.ts`). |

---

## Architecture

```
ops-runner/src/http/routes/jobs.ts   # MODIFY: add GET /jobs/:id (reads background_jobs via getJob)
                                      # (small, generic; the only worker change this phase)

Next app:
services/opsRunner/
  client.ts            # NEW server-only worker client (the single seam)
  index.ts             # re-exports
  # submitGeneration(promptKey, variables, providerOverride?) -> { jobId, deduped }   POST /ai/generate
  # submitWrite(operations)                                   -> { jobId, deduped }   POST /admin/write
  # getJob(jobId)      -> { status, result, stats?, error }                           GET  /jobs/:id
  # holds OPS_RUNNER_URL + WORKER_API_KEY; sends x-api-key; {success,error,data} aware

constants/
  seedSectionRegistry.ts  # NEW section_id -> { promptKey, table, action, onConflict?, formatRows }

services/seeding/
  hydrateVariables.ts     # NEW buildSeedVariables(serviceClient, section, context) -> Record<string,string>

pages/api/v2/admin/
  seed.ts              # NEW auth-gated route: POST (generate|save), GET (poll)

config / env
  OPS_RUNNER_URL, WORKER_API_KEY  # NEW server-side env (+ .env.local.example, env validation)
```

### Unit 0 — Worker: generic `GET /jobs/:id` (`ops-runner/src/http/routes/jobs.ts`)

The worker has `POST /jobs/:type` (generic enqueue) but no generic status read. Add its read
counterpart so the app polls any job type uniformly:

```ts
router.get("/jobs/:id", async (req, res) => {
  const job = await getJob(req.params.id);            // existing services/jobs/backgroundJobs helper
  if (!job) { res.status(404).json(errorResponse("Job not found")); return; }
  res.status(200).json(successResponse({
    status: job.status, result: job.result, stats: job.stats, error: job.error,
  }));
});
```

Mounted where `jobRoutes` already mounts (under `x-api-key`). No change to the generate/write jobs.
Tested like the existing routes (found / 404). `ops-runner/README.md` gains a one-line note.

### Unit 1 — Worker client (`services/opsRunner/client.ts`)

Server-only; the single module that performs HTTP to ops-runner. Generic (not seed-specific) so
`admin/manage` and the harness reuse it. Fails closed (clear error) if `OPS_RUNNER_URL`/`WORKER_API_KEY`
are missing.

```ts
interface SubmitResult { jobId: string; deduped: boolean }
interface JobStatus<T = unknown> { status: 'queued'|'running'|'succeeded'|'failed'; result?: T; stats?: unknown; error?: string }

submitGeneration(body: { promptKey: string; variables: Record<string,string>; providerOverride?: string }): Promise<SubmitResult>   // POST /ai/generate
submitWrite(operations: WriteOp[]): Promise<SubmitResult>                                                                          // POST /admin/write { operations }
getJob(jobId: string): Promise<JobStatus>                                                                                          // GET  /jobs/:id
```

- One private `request()` helper: builds the URL, sets `x-api-key` + `content-type`, parses the
  `{ success, error, data }` envelope, throws a typed `OpsRunnerError` on transport failure or
  `success:false`.
- Submits stay type-specific (the `/ai/generate` and `/admin/write` routes do validation + the durable
  `background_jobs` row + dedupe; the generic `POST /jobs/:type` does **not** create that durable row,
  so it is not used here). Only **status reads** are generic (`getJob`).
- `WriteOp` is a small **local** type in the app (`{ table, action, rows|match|values|onConflict }`) —
  the app does not import worker code; the worker validates against its own policy. (Minor, accepted
  drift; see tech debt if it grows.)

### Unit 2 — Section registry + format helpers (`constants/seedSectionRegistry.ts`, app-side, imports schemas via `@/`)

```ts
interface SeedWriteCtx { podcast_id: string; x_handle: string; attribution_id: string }
interface SeedSection {
  promptKey: PromptKey;                  // for generation + to fetch the shared output schema
  table: string;                         // admin-ops target (must be in the worker policy)
  action: 'insert' | 'upsert';           // natural per-section write (idempotency deferred)
  onConflict?: string;
  formatRows: (data: unknown, ctx: SeedWriteCtx) => Record<string, unknown>[];
}
export const SEED_SECTIONS: Record<string, SeedSection> = {
  why_this_matters: {
    promptKey: 'nomination.why_this_matters',
    table: 'podcast_nomination_metadata',
    action: 'upsert',
    onConflict: 'podcast_id,x_handle',
    formatRows: (data, ctx) => {
      const d = WhyThisMattersSchema.parse(data);            // validate w/ SHARED seed schema
      return [{ podcast_id: ctx.podcast_id, x_handle: ctx.x_handle, why_this_matters: d.why_this_matters }];
      // d.sources dropped — no column yet (tech debt).
    },
  },
  topics_questions: {
    promptKey: 'nomination.topics_questions',
    table: 'topics',
    action: 'insert',
    formatRows: (data, ctx) => {
      const d = TopicsQuestionsSchema.parse(data);           // validate w/ SHARED seed schema
      return d.items.map((it) => ({
        type: it.type, title: it.title, description: it.description ?? null,
        podcast_id: ctx.podcast_id, speaker_x_handle: ctx.x_handle,
        creator_id: ctx.attribution_id, source: 'ai',
      }));
    },
  },
};
export function getSeedSection(sectionId: string): SeedSection | undefined;
```

`formatRows` is the small "prepare the data for the payload" step: validate the reviewed JSON against
the shared schema, add context/attribution columns, unwrap list shapes. Attribution (`creator_id`) and
`source:'ai'` come from `ctx`, never the client. Extensible: a new section = one entry (its table must
already be in the worker `WRITE_TABLE_POLICY`).

### Unit 3 — Variable hydration (`services/seeding/hydrateVariables.ts`)

`buildSeedVariables(serviceClient, section, context)` runs **in the Next app** (it has the service-role
client). It fetches the data the prompt needs from `context.podcast_id` + `context.x_handle` (podcast
name/description; nominee profile name) and returns the **fully-finalized** `variables` map **keyed to
match `promptRegistry[section.promptKey].declaredVars` / the seeded prompt template's `{{tokens}}`**
(reconcile key names against the seeded `ai_prompts` rows at implementation).

This map is sent **complete in the payload** to ops-runner. The worker does **not** query Supabase for
domain data — it reads only the `ai_prompts` template row and injects the supplied variables into the
`{{tokens}}` (exactly how Phase 1's `assemblePrompt` already works). All domain-data fetching lives
app-side; the client never supplies prompt variables.

### Unit 4 — The `admin/seed` route (`pages/api/v2/admin/seed.ts`)

Auth-gated by the existing `requireAdmin` (enforces `isDLogosEmail`; returns a service-role Supabase
client + the admin email/uid). Fully async.

- **`POST { action:'generate', section_id, context: { podcast_id, x_handle }, providerOverride? }`**
  1. `requireAdmin` (POST). 2. `getSeedSection(section_id)` → 400 if unknown. 3.
  `buildSeedVariables(serviceClient, section, context)`. 4.
  `submitGeneration({ promptKey: section.promptKey, variables, providerOverride })`. 5. →
  `successResponse({ jobId, deduped })`.

- **`POST { action:'save', section_id, data, context: { podcast_id, x_handle }, postAsDlogos? }`**
  (`data` = the JSON the client received from generate and reviewed/edited.)
  1. `requireAdmin` (POST). 2. `getSeedSection(section_id)` → 400. 3.
  `attribution_id = resolveAuthorId(serviceClient, postAsDlogos, adminAuthUid)`. 4.
  `rows = section.formatRows(data, { ...context, attribution_id })` (validates `data` vs the shared
  schema; ZodError → 400 with issues, nothing submitted). 5.
  `submitWrite([{ table: section.table, action: section.action, rows, onConflict: section.onConflict }])`.
  6. → `successResponse({ jobId, deduped })`.

- **`GET ?jobId=<id>`** → `requireAdmin` (GET) → `getJob(jobId)` → `successResponse({ status, result,
  stats, error })`. Type-agnostic — no `kind`.

Standard `{ success, error, data }` envelope. `context.podcast_id`/`x_handle` validated as present
strings.

### Unit 5 — Config / env

Add `OPS_RUNNER_URL` + `WORKER_API_KEY` to server-side env (+ `.env.local.example` + env validation).
Server-only (no `NEXT_PUBLIC_`). The worker client fails closed with a clear error if missing.

---

## Contract

```ts
// POST /api/v2/admin/seed
type SeedRequest =
  | { action: 'generate'; section_id: string; context: { podcast_id: string; x_handle: string }; providerOverride?: string }
  | { action: 'save'; section_id: string; data: unknown; context: { podcast_id: string; x_handle: string }; postAsDlogos?: boolean };
// -> { success: true, data: { jobId: string, deduped: boolean } }

// GET /api/v2/admin/seed?jobId=<id>
// -> { success: true, data: { status, result?, stats?, error? } }
```

## Data flow

```
generate:
  browser ─POST {action:'generate', section_id, context}─▶ /api/v2/admin/seed
    requireAdmin ; section=getSeedSection ; variables=buildSeedVariables(serviceClient, section, context)
    opsRunner.submitGeneration({ promptKey, variables }) ─POST /ai/generate─▶ worker
    ◀─ { jobId, deduped }
  browser ─GET ?jobId (poll)─▶ /api/v2/admin/seed ─ opsRunner.getJob ─GET /jobs/:id─▶ worker(background_jobs)
    ◀─ { status, result(validated seed JSON), stats, error }
  ... admin reviews the JSON (Phase 4 UI) ...

save:
  browser ─POST {action:'save', section_id, data, context, postAsDlogos?}─▶ /api/v2/admin/seed
    requireAdmin ; attribution_id=resolveAuthorId(...) ; rows=section.formatRows(data, {...context, attribution_id})
      (validates w/ seed schema; 400 on fail)
    opsRunner.submitWrite([{ table, action, rows, onConflict }]) ─POST /admin/write─▶ worker
    ◀─ { jobId, deduped }
  browser ─GET ?jobId (poll)─▶ /api/v2/admin/seed ─ opsRunner.getJob ─GET /jobs/:id─▶ worker
    ◀─ { status, result:{ results:[{ table, action, items_affected, error? }] }, error }
```

## Error handling

| Condition | Behavior |
|---|---|
| Not authenticated / not a dLogos admin | `requireAdmin` 401/403; nothing submitted. |
| Unknown `section_id` | 400; nothing submitted. |
| Missing/invalid `context.podcast_id`/`x_handle` | 400; nothing submitted. |
| Hydration finds no podcast/nominee | 400 with a clear message; nothing submitted. |
| `save` `data` fails the shared seed schema | 400 with Zod issues; nothing submitted. |
| Attribution profile not found | 500 with a clear message (mirrors existing seeder); nothing submitted. |
| `OPS_RUNNER_URL`/`WORKER_API_KEY` missing | Fail closed: 500 config error. |
| Worker transport error / `success:false` | `OpsRunnerError` → 502 with the worker's message. |
| Worker job ends `failed` | Surfaced verbatim via `GET` as `{ status:'failed', error }` (worker keeps `result`). |
| `GET` missing/blank `jobId` | 400. |

## Testing strategy (TDD)

Worker tests: existing Jest in `ops-runner/`. App tests: existing `next/jest` + `node-mocks-http`
(pattern: `pages/api/v2/admin/__tests__/me.test.ts`).

- **Worker `GET /jobs/:id`** (mock `getJob`): found → `{status,result,stats,error}`; missing → 404.
- **Worker client** (mock `fetch`): `submitGeneration`/`submitWrite` POST the right URL + `x-api-key`
  + body; `getJob` GETs `/jobs/:id` and unwraps the envelope; transport error and `success:false` throw
  `OpsRunnerError`; missing env fails closed.
- **Section registry / formatters**: `getSeedSection` known/unknown; `formatRows` per section produces
  the right rows incl. stamped `creator_id`/`source`/context; invalid `data` throws (Zod);
  `why_this_matters` drops `sources`.
- **Hydration** (mock Supabase): `buildSeedVariables` fetches podcast/nominee and returns the expected
  variable keys; missing podcast/nominee → throws (→ 400 in route).
- **Route — generate**: auth gate rejects non-admin/non-dLogos; unknown `section_id` → 400; invalid
  `context` → 400; valid → hydrates + `submitGeneration(promptKey, variables)` → `{ jobId, deduped }`.
- **Route — save**: invalid `data` → 400 (nothing submitted); valid → resolves attribution, stamps it,
  `submitWrite([{table,action,rows,onConflict}])` → `{ jobId, deduped }`; `postAsDlogos:false` routes
  attribution to the admin id.
- **Route — poll**: missing `jobId` → 400; valid → `getJob` relays `status/result/error`.

Mock the worker client + attribution + hydration in route tests; mock `fetch` in client tests; mock
`getJob` in the worker route test. Keep `npm test` + `npx tsc --noEmit` (app) and
`cd ops-runner && npm run typecheck && npm test` green before each commit.

## Files

- **Worker (modify):** `ops-runner/src/http/routes/jobs.ts` (add `GET /jobs/:id`) + test;
  `ops-runner/README.md` (one-line note).
- **App (new):** `services/opsRunner/{client,index}.ts`; `constants/seedSectionRegistry.ts`;
  `services/seeding/hydrateVariables.ts`; `pages/api/v2/admin/seed.ts`; tests for each.
- **App (modify):** server env validation/config + `.env.local.example` (add `OPS_RUNNER_URL`,
  `WORKER_API_KEY`).
- **Docs:** `docs/tech-debt.md` already updated (key consolidation; deferred idempotency; dropped
  `sources`).
- **Unchanged:** `schemas/seeding/*`, `schemas/admin-ops/*`, `constants/ai_prompt_registry.ts`, the
  generate/write jobs. **No migration.**

## PR

Single PR for the phase (one-PR-per-phase), branch `feature/seeding-orchestrator-phase-3`, into
`feature/bld-2225`. The human pushes / opens the PR.

## Open questions / deferred (tracked in `docs/tech-debt.md`)

- **Key consolidation:** make `section_id` *be* the `prompt_key` so the bridging registry collapses.
- **Re-seed idempotency:** model per-section replace/append/update when the Phase 4 review UI needs it.
- **`why_this_matters.sources`:** pick a column/representation and extend the admin-ops schema + formatter.
- **Variable-key reconciliation:** `buildSeedVariables`' output keys must match the seeded `ai_prompts`
  template tokens / `declaredVars` (camelCase vs snake_case) — confirm against the rows at implementation.
- **Prompt management:** Phase 4 (prompt-edit proxy + `admin_profile_id`). **New one-modal seeding:**
  Phase 4 (nomination) & Phase 5 (podcast). **Section-specific wiring + delete legacy stack:** Phase 6.
