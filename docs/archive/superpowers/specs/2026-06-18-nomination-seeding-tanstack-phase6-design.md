# Phase 6 — Nomination-seeding TanStack migration: Design

**Status:** Approved (brainstorm complete)
**Date:** 2026-06-18
**Branch:** `feature/nomination-seeding-tanstack-phase-6` (off Phase-5 head `4c3249f4`)
**Program:** ops-runner seeding service, phase 6 of 8. See memories
`seeding-service-program-status`, `phase6-kickoff`, `phase5-kickoff`, and
`docs/superpowers/seeding-service-phase3-handoff.md`.

---

## 1. Goal

Migrate the Phase-4 nomination-seeding **data layer** from imperative `fetch` +
`Promise.allSettled`/`pollJob` to **TanStack Query**, matching the data layer
landed in Phase 5 (the prompt editor). The migration is delivered as a **reusable,
surface-agnostic seed-runner factory** so Phase 7 (podcast seeding) and any future
speaker-profile seeding drop in without re-implementing the orchestration.

**Scope is nomination only** this phase; the factory is *built* generic. Per the
kickoff: do the straightforward wiring, **defer the genuinely complex
backend↔frontend bits** and log them (§8).

This phase also **records the reusable admin-modal architecture** in a new
`docs/features/admin-ops/architecture.md` (§10) — the `components/admin/manage/`
framework that already underpins seeding, and its north-star: an incremental
evolution into a **universal admin-ops modal hosting all admin operations**. The
`useSeedRunner` factory is one step toward that generic data layer.

There is **no SWR** to migrate in this flow — the only SWR nearby is the legacy
`SeedPageModal` (a different, Phase-8-deletion stack). The seeding flow is
all writes (generate + save); there is no read-query to convert.

## 2. The shape we are migrating

The flow is two **job-based, fan-out** operations, each a per-section
`submit (POST) → poll (GET until terminal)` chain:

- **Generate** — `runAllGenerate` fires `Promise.allSettled(targets.map(runGenerate))`;
  each `runGenerate` does `submitGenerate → pollJob`, converts the result to rows
  via the section adapter, and seeds `drafts`.
- **Save** — `runAllApply` fires `Promise.all(targets.map(submitSave → pollJob))`,
  counts `items_affected`, and on completion the modal close → `window.location.reload()`.

Per-section status lives in a local `sectionState` `useState` map
(`Record<id, { generate: GenerateStatus; apply: ApplyStatus }>`); editable rows
live in a local `drafts` map.

**Hard requirement (user):** the admin cannot close the modal until *all* jobs in
the active leg resolve — generate jobs gate entry to review; save jobs gate close +
reload. The factory must support "fan out N, await all, then proceed."

## 3. Decisions (locked in brainstorm)

1. **Poll model = mutation with internal poll.** Each `submit → poll` chain runs
   inside a `useMutation`'s `mutationFn` (trivially `await`-able), *not* a
   declarative `refetchInterval` query. The textbook single-job polling-query
   pattern (`useQuery` + `refetchInterval`) does not compose into the batch-gated
   "await all N then proceed" requirement without dynamic `useQueries` + a
   submit→ids→poll two-phase — explicitly **deferred** (§8). `seedClient` stays the
   raw transport (mirrors Phase-5 `promptClient.ts`).
2. **`useMutation` owns orchestration; transient status is local (simplified).**
   There is no durable, shared *server* state to cache here: each job is fired once
   and its result is copied straight into an editable draft (cross-mount persistence
   is deferred, §8). So generate/save are `useMutation`s, and per-item **in-flight
   status lives in the primitive's local reducer** — the correct home for transient
   UI state. The query cache is **not** used as a status store (no `useQuery`-as-
   store, no `setQueryData`-driven state, no `staleTime/gcTime` gymnastics); it is
   used only for **mutation keys** and **invalidation targets**. This is the honest
   application of the TanStack standard and supersedes the earlier "status in the
   cache" framing after the simplification review. Editable **drafts** stay in React
   state.
3. **One source of truth for status & in-flight.** Per-item status = the
   primitive's reducer; `isRunning(op)` derives from it; the wrapper's
   `isGenerating`/`isSaving` and the modal close-gate all read that **one** source.
   The duplicate local `setIsSaving` flag is dropped. The local `sectionState`
   `useState` map is removed; `useSeedingFlow` **re-exposes a `sectionState`-shaped
   object derived from the reducer**, so `GenerateStep`/`ReviewStep` and the
   existing hook tests stay drop-in.
4. **Keep `window.location.reload()` after save.** This is a deliberate decoupling
   (admin components do not reconcile user-facing SSR/SWR caches), **not** tech
   debt. Documented as intentional.
5. **Reusable, two-layer factory.** A generic batch-jobs primitive
   (`useBatchJobs`) owns the fan-out/cache/await-all orchestration for *any* admin
   op; a thin seeding wrapper (`useSeedRunner`) builds generate/save tasks over it.
   Future admin ops (delete comments, edit updates, bulk voter add, …) add their own
   thin wrapper — the deliberate seam for the universal-admin-ops north-star (§10).

## 4. Architecture

Two layers: a **generic batch-jobs primitive** (the reusable substrate for *any*
admin op) and a thin **seeding wrapper** built on it. This is the deliberate
generalization for the universal-admin-ops north-star — new ops (e.g. delete
comments, bulk voter add) reuse the primitive instead of re-implementing
orchestration. (YAGNI guardrails: only generate+save are *built* this phase; no key
rename; no review/shell re-abstraction — see §10.)

```
SeedingModal (presentation)
   │ useSeedingFlow(props)  — drafts, step, selection, postAsDlogos, adapters,
   │   close-gate UX, reload  (LOCAL React state)
   ▼
useSeedRunner(...)                          ← seeding wrapper (NEW; one of many future wrappers)
   │  • jobs: Record<id,{generate,apply}>   ← composes two per-op statuses for the UI
   │  • runGenerate / runSave               ← build tasks via seedClient, call the primitive
   │  • isGenerating / isSaving             ← from useBatchJobs.isRunning (single source)
   ▼
useBatchJobs(opts)                           ← GENERIC primitive (NEW; the reusable substrate)
   │  • runBatch(opType, tasks: {key, run}[]) → useMutation, fan-out, await-all
   │  • per-item status held in a LOCAL REDUCER (transient UI state, not the cache)
   │  • status(opType, key) reads the reducer; isRunning(opType) derives from it
   ▼
queryClient cache (seedingKeys.*)            ← mutation keys + invalidation targets ONLY (no status store)
   ▲
seedClient.ts  submitGenerate / submitSave / pollJob   ← raw transport (unchanged role)
   │ POST/GET  /api/v2/admin/seed   (Bearer admin token)        (future ops bring their own transport)
   ▼
Next seed route → ops-runner (hydrate, attribute, worker call)   [UNCHANGED]
```

### 4.1 Keys (`lib/queryKeys.ts`) — slim

`seedingKeys` holds only what the cache is genuinely used for — **mutation keys**
(so `useMutation`/`useIsMutating` and devtools can identify batches) and an
**invalidation root**. Rooted under `['admin', …]` so a broader `adminOpsKeys` can
join later without collision. No per-item job keys (status is the reducer, §4.3):

```ts
export const seedingKeys = {
  all: ['admin', 'seeding'] as const,
  // batch mutation key:  opType ∈ 'generate' | 'save' (future ops add their own)
  batch: (surface: string, opType: string) => ['admin', 'seeding', 'batch', surface, opType] as const,
} as const;
```

### 4.2 Status shape — one generic `JobStatus` per (op, item)

Held in the primitive's reducer (§4.3), keyed by `(opType, itemKey)`:

```ts
type JobStatus<T = unknown> =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'done'; result: T }      // generate: { rows }; save: { itemsCreated }
  | { kind: 'error'; message: string };
```

- The **generate-op** `done.result` carries `{ rows }` (adapter-converted rows — the
  copy `useSeedingFlow` reads into editable `drafts`); the **save-op** `done.result`
  carries `{ itemsCreated }`.
- `useSeedingFlow` composes the existing `SectionRuntimeState` (`{ generate, apply }`)
  for the UI from the two per-op statuses for a section — so `GenerateStep`/
  `ReviewStep` and the hook tests stay drop-in. **This `JobStatus → {generate,
  apply}` translation lives only in the wrapper** — components never re-derive it.

### 4.3 The generic primitive — `hooks/queries/useBatchJobs.ts` (NEW)

The reusable substrate. Transport-agnostic: a task's `run` may submit→poll, plain
`POST`, or `DELETE` — the primitive only orchestrates the fan-out + tracks status.

```ts
useBatchJobs(opts: { batchKey: (opType: string) => QueryKey }): {
  runBatch: <T>(opType: string, tasks: { key: string; run: () => Promise<T> }[])
              => Promise<{ key: string; ok: boolean; result?: T; error?: string }[]>;
  status: (opType: string, itemKey: string) => JobStatus;   // reads the local reducer
  isRunning: (opType: string) => boolean;                   // derived from the reducer
  reset: (opType?: string) => void;                         // reset entries to idle
};
```

- **Status is a local `useReducer`** mapping `${opType}:${itemKey}` → `JobStatus` —
  plain, idiomatic React state; no `useQuery`-as-store. `status`/`isRunning` read it
  (one source of truth); `isRunning(op)` = any item for `op` in `running`.
- `runBatch` is a `useMutation` (`mutationKey: opts.batchKey(opType)`) whose
  `mutationFn` does `Promise.allSettled(tasks.map(t => chain(t)))`, `chain` =
  dispatch `running` → `await t.run()` → dispatch `done{result}` / on throw
  `error{message}`; returns per-task outcomes (`allSettled` — one failure never
  aborts siblings). `useMutation` gives the batch lifecycle + key; the reducer gives
  per-item granularity the mutation alone can't (one hook can't track N items).
- **`itemKey` is opaque to the primitive** — a string the caller composes however it
  likes (seeding flattens `podcastId|xHandle|sectionId`; other ops use their own
  identity). Do **not** generalize `seedingKeys` itself until a second caller exists.
- **Client concurrency is currently unbounded** (all tasks fire at once) — fine for
  N≈5–7 sections. An optional concurrency cap is a documented future knob for
  large-N ops (e.g. bulk delete); **not built now** (§8).
- Optional `onSettled`-style invalidation of `seedingKeys.all` (or caller-supplied
  targets) is available for ops whose result other cached reads depend on. **Seeding
  does not need it** — the page reloads after a successful save; it would only ever
  matter on the no-reload partial-failure path. Left out of the seeding wrapper.

### 4.4 The seeding wrapper — `hooks/queries/useSeedRunner.ts` (NEW)

Thin; builds tasks via `seedClient` and adapts the primitive to the seeding UI:

```ts
useSeedRunner(opts: {
  surface: Surface; podcastId: string; xHandle: string; sectionIds: string[];
  resultToRows: (sectionId: string, result: unknown) => unknown[];
}): {
  jobs: Record<string, SectionRuntimeState>;          // { generate, apply } per section, composed from useBatchJobs.status
  runGenerate: (tasks: GenerateTask[]) => Promise<...>; // run = submitGenerate → pollJob → { rows }
  runSave:     (tasks: SaveTask[])     => Promise<...>; // run = submitSave → pollJob → { itemsCreated }
  isGenerating: boolean; isSaving: boolean;            // useBatchJobs.isRunning('generate'|'save')
  resetJobs: () => void;
};
```

`GenerateTask` = `{ sectionId; ctx; accessToken; providerOverride? }`; `SaveTask` =
`{ sectionId; data; ctx; accessToken; postAsDlogos? }`. The caller
(`useSeedingFlow`) builds the task lists from the selected sections; the wrapper
maps each to a `useBatchJobs` task whose `run` does the submit→poll chain and
returns `{ rows }` / `{ itemsCreated }`. **A future admin op writes its own such
wrapper over the same `useBatchJobs`** — that is the extension seam (§10).

### 4.5 `useSeedingFlow.ts` rewire

- Construct `useSeedRunner({ surface, podcastId, xHandle, sectionIds, resultToRows: (id, r) => getAdapter(id).resultToRows(r) })`.
- Replace the local `sectionState` `useState` + `updateGenerate`/`updateApply` with
  the wrapper's reducer-derived `jobs`; **re-export it as `sectionState`** (drop-in
  for `GenerateStep`/`ReviewStep`).
- `runAllGenerate`: set step 2, call `runGenerate(tasks)`, on resolve copy each
  ok outcome's rows into `drafts`, open review accordions, set step 3.
- `runAllApply`: build per-section `data` via `getAdapter(id).rowsToData(drafts[id])`
  + `postAsDlogos`, call `runSave(tasks)`, compute the success toast from returned
  outcomes, set `saveCompleted`.
- `resetJobs()` on modal mount so a fresh open starts idle (replaces the old
  `useState` initializer reset).
- **Unchanged / still local:** `drafts`, `step`, `selected`, `postAsDlogos`,
  `reviewOpenIds`, `saveCompleted`, `hasInitiatedGenerate`, the close-gate
  (`closeBlocked`/`closeBlockedMessage`), `handleClose` → `window.location.reload()`,
  the prompt-editor state (already TanStack via `useAdminPromptsQuery`, Phase 5),
  `sectionInputs` (dormant), the commented-out Phase-7 paste blocks.
- **Single source for in-flight (firm).** Drop the manual `setIsSaving`
  `useState`; `isSaving = runner.isSaving`, `isGenerating = runner.isGenerating`
  (both from `useBatchJobs.isRunning`). The close-gate (`closeBlocked`) reads these
  — no parallel flag to drift.
- **Toasts surface the user-facing `message`** (see §4.6), keeping `error` for the
  copy-to-clipboard / log path.

### 4.6 Envelope conformance (good-practice fix, in-scope)

Today `seedClient` throws `new Error(json.error)` and the flow **toasts that to the
user** — i.e. it shows the *developer-facing* `error` and discards the *user-facing*
`message`, inverting the CLAUDE.md envelope contract. Since we are rewiring exactly
this client, bring it to standard:

- `postSeed`/`pollJob` capture **both** fields from the failure envelope and throw
  an error that carries the user-facing `message` (for the toast) and the
  developer-facing `error` (for the copy-to-clipboard / log action). A small
  `SeedError extends Error { message; detail }` (or an attached field) is enough.
- Toasts in the wrapper/flow show `message`; the existing "Copy" toast action copies
  `detail`/`error`. On a malformed/absent envelope, fall back to a generic
  user-facing message.

## 5. What stays unchanged

- `seedClient.ts` transport functions (`submitGenerate`, `submitSave`, `pollJob`) —
  request/response **behavior** unchanged; the only change is capturing the
  user-facing `message` alongside `error` on failures (§4.6). Their *callers* move
  into the wrapper. (`pollJob` may gain timer dependency-injection only if a test
  needs it; no behavior change.)
- The Next seed route (`pages/api/v2/admin/seed.ts`), ops-runner, schemas,
  adapters (`sectionAdapters.ts`), registries, review components, and the
  three-step modal UX. **No worker changes → no `ops-runner` typecheck/test needed
  for this phase** (run them only if a shared file is touched; none is expected).
- No migration, no new env var, no new shared contract file → **no Railway
  `watchPatterns` change.**

## 6. Files touched (summary)

**New:**
- `hooks/queries/useBatchJobs.ts` (the generic batch-jobs primitive)
- `hooks/queries/useSeedRunner.ts` (the seeding wrapper over the primitive)
- Tests: `hooks/queries/__tests__/useBatchJobs.test.tsx`,
  `hooks/queries/__tests__/useSeedRunner.test.tsx`

**Modified:**
- `lib/queryKeys.ts` (+ `seedingKeys`)
- `components/admin/manage/SeedingModal/seedClient.ts` (envelope fix §4.6 —
  capture user-facing `message` alongside `error`) + its
  `__tests__/seedClient.test.ts`
- `components/admin/manage/SeedingModal/useSeedingFlow.ts` (rewire to wrapper;
  drop `setIsSaving`; toasts surface `message`)
- `components/admin/manage/SeedingModal/__tests__/useSeedingFlow.test.tsx`,
  `seedingFlow.e2e.test.tsx` (wrap renders in a `QueryClientProvider`; assertions
  on `sectionState`/`drafts` should hold unchanged)
- `docs/tech-debt.md` (fix + close the line-118 follow-up note; record §8 deferrals)
- `docs/README.md` (+ index row for the new modal doc)
- `docs/features/seeding/architecture.md` (one-line cross-reference to the new modal doc;
  data layer now = `useSeedRunner` — no overlap, the modal framework moves to §10)
- `CLAUDE.md` "Adding a new seeding section" recipe: note the runner/`seedingKeys`
  as the client data layer (one or two lines)

**New (docs):**
- `docs/features/admin-ops/architecture.md` (§10).

**Deleted:** none.

## 7. Testing (TDD)

- **`hooks/queries/__tests__/useBatchJobs.test.tsx`** (new, the generic primitive):
  - `runBatch` fans out and moves each item `running → done` in the reducer
    (observed via `status(op,key)`), returns outcomes; a failing task → `error` and
    does not abort siblings (`allSettled`). Transport is an injected fake `run` — no
    seeding coupling, proving the primitive is op-agnostic.
  - `status(op,key)` reflects transitions; `isRunning(op)` reflects in-flight
    batches; `reset` returns entries to idle.
- **`hooks/queries/__tests__/useSeedRunner.test.tsx`** (new, the seeding wrapper):
  - `runGenerate`/`runSave` build tasks via `seedClient` and surface composed
    `jobs[id] = { generate, apply }`; `done.result` carries `{ rows }` /
    `{ itemsCreated }`; `isGenerating`/`isSaving` track the batches. Mock
    `seedClient` (`submitGenerate`/`submitSave`/`pollJob`).
- **`seedClient.test.ts`** (existing, extend): a failure envelope's user-facing
  `message` is preserved on the thrown error (for the toast) alongside `error`
  (§4.6); malformed envelope falls back to a generic message.
- **`useSeedingFlow.test.tsx` / `seedingFlow.e2e.test.tsx`** (existing): keep the
  `sectionState.*.kind` and `drafts.*` assertions green after rewire; add a
  `QueryClientProvider` wrapper. Add an assertion that the close-gate stays blocked
  while a batch is in flight (guards the single-source `isRunning` switch). These
  are the regression guard that the reducer-derived `sectionState` is behaviorally
  identical.
- **Gate every commit:** `npm run build` + `npx tsc --noEmit` + `npx jest`. App
  jest baseline = **4 failed suites / 4 tests** (pre-existing, unrelated:
  `NominationSignForm.vote`, `useNominationSignatures`, `useTopicEngagement`,
  `speakers/getServerSideProps`); **no new failures**. Worker is untouched, so
  `ops-runner` typecheck/test only if a shared file is touched (not expected).

## 8. Deferred + logged (the genuinely complex bits)

Record in `docs/tech-debt.md`:

- **Declarative polling model.** `useQuery` + `refetchInterval` / `useQueries`
  per-job lifecycle (the "textbook" pattern). Deferred because the batch-gated
  "await all then proceed" flow is cleaner imperatively; revisit if per-job live
  status (queued vs running) or cancellation is needed.
- **Cross-system post-save reconciliation.** Replacing `window.location.reload()`
  with targeted cache invalidation is **intentionally not done** — the user-facing
  pages are SSR + SWR, and decoupling admin from user-facing caches is by design.
  Logged as a *known intentional decision*, not as a debt to "fix."
- **Full optimistic-with-rollback for save.** No client cache row represents the
  seeded content (the page reloads), so there is nothing to optimistically mutate /
  roll back. The per-section status pills already give instant feedback (same
  stance as the Phase-5 prompt editor).
- **Cross-mount draft/generation persistence.** Status + results live in the
  primitive's reducer (per-mount) this phase; no `localStorage` `initialData`
  seeding (`useFavoritePodcastsQuery`-style). Deferrable; low value for a one-shot
  run.
- **`useBatchJobs` concurrency cap.** The primitive fires all tasks at once
  (unbounded). Fine for N≈5–7; add an optional concurrency limit before a large-N op
  (e.g. bulk delete) reuses it.
- **Fix/close the stale note** (`docs/tech-debt.md` line 118): correct the paths
  (`components/admin/manage/SeedingModal/seedClient.ts` +
  `…/useSeedingFlow.ts`, not `services/opsRunner/*` / `hooks/seeding/*`), correct
  the now-inverted dependency (this migration was renumbered *ahead* of podcast
  seeding), and mark it **resolved** by this phase.

## 9. Conventions (program-wide, unchanged)

TanStack Query is the data-fetching standard; no new SWR. Shared contract files
import only zod v3 (none touched here). Never `import "server-only"`. Key factories
centralized in `lib/queryKeys.ts`; keys match between any prefetch and `useQuery`.
Remote is `dLogos`; the human pushes branches / opens PRs. **Single PR for the
phase.** Update the architecture doc in the same change (SOP).

## 10. New architecture doc — `admin-ops-modal.md`

Written near the end of execution so it documents the **implemented** factory, per
the architecture-doc SOP. **Brevity is a hard requirement** (trim relentlessly).
Registered as a row in `docs/README.md`.

**Delineation (no overlap with `seeding.md`).** `seeding.md` owns the **backend
pipeline** (the `/api/v2/admin/seed` route → ops-runner generate + write, the data
boundary, durable-job lifecycle, the "add a seeding section" recipe).
`admin-ops-modal.md` owns the **frontend admin-modal framework** — the reusable
shell, the capability-slot registry, the operation modes, and the client data
layer. Each cross-references the other; neither repeats the other's content.

**Contents (the standard architecture-doc sections):**
- **Design pillars** — one reusable modal shell; capability-slot section registry
  (`ManageSection` = `ai` / `manage` / `save` / `review` slots) as the single
  source of truth shared across operations and surfaces; **one generic batch-jobs
  primitive** (`useBatchJobs`) under thin per-operation wrappers; common transport +
  the standard `{success,data,message,error}` envelope.
- **Core components + files** — `manage/shell/AdminFullScreenShell`,
  `manage/AdminManageTrigger`, the `manage/registry/*` capability registry,
  `manage/types.ts` (the slot model), the shared `manage/fields|reviews|setups/*`
  libraries; the **data layer** `hooks/queries/useBatchJobs.ts` (generic) +
  per-op wrappers (`useSeedRunner.ts`) + `useAdminPromptsQuery`; and the two current
  **operation modes** over the same registry: `SeedingModal` (AI generate → review
  → save) and `ManualEditModal` (load existing rows → edit → save).
- **Trade-offs / strengths / weaknesses** — capability-slot generality vs. the
  per-section recipe surface; one shell for many ops vs. growing prop/branch
  complexity; the deliberate admin↔user-facing cache decoupling (reload after save).
- **Extension recipe (add an admin op).** The reusable seam, documented concretely:
  (1) register the section's capability slots in `manage/registry/*`
  (`manage`/`save`/`review`, plus `ai` if generated); (2) pick an **operation
  mode** (seeding generate→review→save, or manual load→edit→save); (3) for a
  **batch / long-running** op, write a thin wrapper over `useBatchJobs` (like
  `useSeedRunner`) whose tasks' `run` hits the op's transport (ops-runner
  `POST /admin/write` job, a `POST`, or a `DELETE`); a **simple single** op uses a
  plain TanStack `useMutation`. Keys live under `['admin', …]` (a broader
  `adminOpsKeys` can join `seedingKeys` later — renamed only when a second caller
  exists). What's intentionally **not** abstracted yet: the review components and
  shell (wait for the second real consumer to reveal the right abstraction).
- **North-star: universal admin-ops modal.** Incrementally absorb **all admin
  operations** — content seeding + manual edit across podcast / nomination /
  speaker, *and* non-content admin actions (e.g. bulk voter add, set hosts, social
  feed, share templates, delete comments, edit updates) — each plugged in via the
  extension recipe above, backed by the ops-runner admin write / job APIs
  (`POST /admin/write`, `POST /ai/generate`). Stated as direction; **not built this
  phase.** Cross-reference `docs/tech-debt.md` for the consolidation items (e.g. the
  split section-identity keys) that this convergence depends on.
- **At least one Mermaid diagram** — shell + registry + operation modes + data
  layer → ops-runner.
