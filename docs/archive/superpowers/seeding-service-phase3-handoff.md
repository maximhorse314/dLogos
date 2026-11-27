# Seeding Service — Phase 3 Handoff

**Purpose:** Everything needed to start Phase 3 (Seeding Orchestrator) in a fresh session.
**As of:** end of Phase 2 (Admin Write API). Phases 1 & 2 are built, reviewed, and green.

---

## Program overview & status

A standalone `ops-runner` worker owns all seeding. The work was decomposed into 4 phases,
each its own spec → plan → implementation → single PR:

1. **AI Core** — ✅ DONE, merged. Provider wrapper (Claude/GPT/Grok behind a pluggable
   registry + middleware), prompt registry/assembly over `ai_prompts`, structured-output
   helper (prompt-and-parse + Zod validate, ≤2 retries), queued generation with durable
   status in `background_jobs`. Spec: `docs/superpowers/specs/2026-06-16-ai-core-seeding-design.md`.
   Plan: `docs/superpowers/plans/2026-06-16-ai-core-phase1.md`.
2. **Admin Write API** — ✅ DONE (this branch, `feature/admin-write-api-phase-2`).
   Generic queued writes to seeded tables. Spec:
   `docs/superpowers/specs/2026-06-16-admin-write-api-design.md`. Plan:
   `docs/superpowers/plans/2026-06-16-admin-write-api-phase2.md`.
3. **Seeding Orchestrator** — ⬜ NEXT (this handoff). Ties generation + writes together.
4. **Frontend wiring** — ⬜ later. Point the modal at the worker; replace legacy seeding.
   Constraint already captured (see memory `phase4-ops-runner-wiring`): the Next app talks
   to ops-runner ONLY through one server-side singleton helper; no browser/frontend calls.

## Branch / PR strategy (IMPORTANT)

- One PR per phase. Phase 2's PR (branch `feature/admin-write-api-phase-2`) is being merged
  into remote **`feature/bld-2225`** (the program integration branch).
- **Phase 3 branches FROM `feature/bld-2225`** (after the Phase 2 PR merges) with a
  **"Phase 3" suffix**, e.g. `feature/seeding-orchestrator-phase-3`.
- Remote is named **`dLogos`** (not `origin`). Migration order check:
  `MIGRATION_BASE=dLogos npm run migrations:check-order`.
- The human pushes branches / opens PRs (no git credentials in the agent environment).

## How we work (process — follow exactly)

- Superpowers skills, in order: **brainstorming** (design + approval gate) → **writing-plans**
  (TDD, bite-sized, full code) → **subagent-driven-development** (fresh subagent per task,
  two-stage review: spec compliance then code quality; batch interdependent tasks to avoid
  broken intermediate commits) → **finishing-a-development-branch**.
- TDD throughout; keep `cd ops-runner && npm run typecheck && npm test` green before each commit.
- Record tech debt continually in `docs/tech-debt.md` (standing rule now in CLAUDE.md).

## Locked conventions (do NOT re-litigate)

- **Shared contract files** live at repo root and import **only `zod` (v3)**:
  `schemas/seeding/*` (generation output schemas), `schemas/admin-ops/*` (write table
  schemas), `constants/ai_prompt_registry.ts` (promptKey → {outputSchema, declaredVars}).
  The worker imports them via `ops-runner/src/shared.ts` (relative bridge) — **never the
  `@/` alias** (tsx won't resolve it at runtime). The Next app uses `@/`.
- **`defineBackgroundJob({ type, work, concurrency })`** (`ops-runner/src/queue/defineBackgroundJob.ts`)
  is THE way to declare a durable, dedup'd, status-tracked job. It owns queue creation,
  registration, the `background_jobs` lifecycle, and `submit(body, dedupeKey)`. `work(payload)`
  returns `JobOutcome { result?, stats?, error? }` (error present ⇒ recorded failed, result
  kept). Declare jobs in `ops-runner/src/queue/jobs/<name>.ts`; routes call `.submit()`.
  Callers depend only on the factory surface — never construct `InMemoryQueue` directly.
  This is the single swap-point for a future durable message queue (deferred).
- **`background_jobs`** table is the durable record for ALL job types (`type='ai-generate'`,
  `type='admin-write'`, …). In-memory queue is just the scheduler. Poll for status.
- **Attribution is caller-supplied**: the worker does NO Supabase identity lookups. The
  caller puts the resolved profile id into row columns (`creator_id`/`author_id`/`created_by`).
- **Queued + poll** everywhere; **synchronous validation up front** (fast 400) where inputs
  are validatable.

## What exists now (Phase 1 + 2 surface the orchestrator builds on)

All under `x-api-key` auth; `{ success, error, data }` envelope.

**Generation (Phase 1):**
- `POST /ai/generate` `{ promptKey, variables, providerOverride? }` → `{ jobId, deduped }`
  (202 new / 200 deduped). `POST /ai/generate/batch` `{ items: [...] }`.
- `GET /ai/generations/:id` → `{ status, result, stats, error }`. `result` is the
  Zod-validated structured data for that prompt key.
- `PATCH /ai/prompts/:key` → update the active prompt row in place (modal editor).
- Internals: `services/structured/generateStructured`, `services/prompts/*`,
  `services/llm/*` (getLLM + resolveProviderName + providers), `queue/jobs/aiGenerate.ts`.

**Admin Write API (Phase 2):**
- `POST /admin/write` `{ operations: WriteOp[] }` → validate synchronously (400 with
  `data.issues` on failure, nothing enqueued) → queue → `{ jobId, deduped }` (202/200).
- `GET /admin/writes/:id` → `{ status, result: { results: [{ table, action, items_affected, error? }] }, error }`.
- `WriteOp` union: `{table, action:'insert', rows}` | `{...,'upsert', rows, onConflict?}` |
  `{...,'update', values, match}` | `{...,'delete', match}`. Ops run in array order.
- Allowlist/policy in `services/writes/policy.ts` (tables: `topics`, `nomination_catalysts`,
  `podcast_nomination_metadata` so far; add a schema + policy entry to support more).
  `validate.ts`, `execute.ts`, `queue/jobs/adminWrite.ts`.
- Idempotent re-seeding = ordered `delete` + `insert` in one batch, caller-supplied attribution.

## Phase 3 — Seeding Orchestrator (scope to brainstorm)

Goal: tie generation + writes together. From the original brief: *"a service that works as
seeding orchestrator. If autosave/save-without-review is enabled, after a correct LLM
response it calls the admin API to save; otherwise it returns results for review, and the
client requests the admin API separately (with helpers usable by both this service and the
app) to save the reviewed results."*

Likely responsibilities (confirm during brainstorming):
- **Orchestrate generate → validate → (autosave ? write : return-for-review).**
- **Map a "section" to write operations.** Today the section→payload knowledge lives in the
  Next app's manage registry (`components/admin/manage/registry/*`, `buildPayload`,
  `SaveOperation { target, payload, mode, as_user_id }`). Phase 3 must decide where the
  section→`WriteOp[]` mapping lives (worker? shared? app?), and how autosave composes
  generation output → write ops (incl. the idempotent delete+insert pattern and `onConflict`
  for catalysts/metadata — see tech debt).
- **Attribution:** caller resolves the admin/seeder profile id and passes it; orchestrator
  threads it into the write rows. (Worker still does no identity lookup.)
- **Shared save helpers** usable by both the worker (autosave) and the app (review→save).

Key open questions for the brainstorm:
1. Where does section→WriteOp mapping live, given the existing app registry + the shared-zod
   boundary? (The app's `buildPayload` shapes are documented in the Phase 2 spec's Background.)
2. Is the orchestrator a new worker endpoint (e.g. `POST /seed`/`POST /seed/section`) that
   internally calls generate + (optionally) write, or a thin coordinator the app drives?
3. Autosave vs review contract: what the worker returns in review mode, and how the app then
   calls `/admin/write`.
4. Batching multiple sections; partial-failure semantics across generate+write.

## Pointers

- Specs: `docs/superpowers/specs/2026-06-16-{ops-runner-design,ai-core-seeding-design,admin-write-api-design}.md`
- Plans: `docs/superpowers/plans/2026-06-16-{ai-core-phase1,admin-write-api-phase2}.md`
- Worker docs: `ops-runner/README.md` (AI Core + Admin Write API sections)
- Conventions/guidelines: `CLAUDE.md` (Standalone Backend Services → ops-runner; Development
  guidelines; Deployment & maintenance; Tech debt)
- Tech debt: `docs/tech-debt.md` (note especially: upsert `onConflict`, conservative
  `schemas/admin-ops` column subset, legacy `seed-nomination/*`+`seed-page/*` endpoints to retire)
- Memory: `phase4-ops-runner-wiring` (server-side singleton), `seeding-service-program-status`.

## Suggested kickoff prompt for the new session

> Continue the dLogos seeding service with **Phase 3 (Seeding Orchestrator)**. Read
> `docs/superpowers/seeding-service-phase3-handoff.md` first for full context. Phases 1 & 2
> (AI Core, Admin Write API) are merged into `feature/bld-2225`. Create a new branch from
> `feature/bld-2225` with a "Phase 3" suffix, then brainstorm → spec → plan → execute
> (subagent-driven, two-stage review, one PR at the end), exactly as Phases 1 & 2.
