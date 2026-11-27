# Optimistic + Batched Editing + Shared Polling — Phase C Design

**Status:** Planned
**Date:** 2026-06-27
**Branch:** `feature/optimistic-batched-editing-phase-c` (stacked on Phase B)
**Architecture doc:** extends `docs/features/admin-ops/architecture.md` and `docs/features/seeding/architecture.md` (update in the implementing PR)

## Where this sits

**Phase C** of the four-phase admin seeding/manage program (A debug gates · B primitives **(done, PR #1906)** · **C this spec** · D admin manage modal). It brings optimistic, batched, per-section editing and one shared poller to the seeding **Review step**, building every piece as a **shared, reusable unit** so Phase D's manage modal composes the same logic with no review-specific forks.

Depends on Phase B's primitives (`SectionCard` status/poll slot, `FullScreenModal`). TanStack Query only — no new SWR.

## Goals

1. **Optimistic editing** in the Review step: add / edit / soft-delete / restore / reorder a section's items with **no backend call until Save**.
2. **Soft-delete UX:** deleting an existing row keeps it visible, **darkened with an overlay + a Restore button**; nothing is removed and no request fires until Save.
3. **Batched, per-section save:** footer **Save** submits **one** ops-runner admin-write job **per dirty section**, each carrying that section's full diff (inserts + updates + deletes). Jobs resolve independently; the modal is closable once all are terminal.
4. **One shared TanStack poller** that ticks all in-flight jobs in a **single request per tick**, so each section finalizes independently while killing the chatty N-poller tech-debt.
5. **Full CRUD for all five review tables**, including the two currently insert-only ones.

## Non-goals (deferred)

- The **manage modal** itself (Phase D). Phase C only wires the Review step, but all logic lands in shared units D will reuse.
- An ops-runner *batch status route*. The batch poll is a **Next-side** endpoint that loops the existing ops-runner `getJob`; no new ops-runner HTTP route.
- Section-key consolidation (`section_id`/`prompt_key`) — separate tech-debt, untouched here.
- Migrations. The ops-runner policy change is contract + worker code only; no schema change.

## Current state (grounding)

- **Save path (today):** `useSeedingFlow.runAllApply` → `useSeedRunner.runSave` → `useBatchJobs` runs per-section tasks in parallel; each task `submitSave(sectionId, data,…)` → `POST /api/v2/admin/seed?action=save` → `section.formatRows(data)` → `submitWrite([op])` (one insert/upsert op) → one ops-runner job; then `seedClient.pollJob` runs a manual `for(;;)` fetch loop every 2.5s, **N independent pollers**.
- **A diff/queue model already exists** for the ManualEditModal path: `OpsQueue<Row> = { inserts, updates, deletes }`, consumed by `save.buildPayload(rows, ctx, { queue })` in the section registry (e.g. `topicsQuestions.ts`), with `chunkOpsQueue(queue, 50)` and `stripTempId`. The Review step does **not** use it yet (it sends insert-only `formatRows`).
- **Write policy (ops-runner `WRITE_TABLE_POLICY`):** `topics` insert+delete · `nomination_catalysts` insert+upsert+delete · `podcast_nomination_metadata` upsert+update · **`podcast_embedded_media` insert-only** · **`nomination_updates` insert-only**. The `updateSchema`s for the two insert-only tables already exist; only the `actions` arrays + `matchableColumns` need expanding.
- **Row UI (`RowListEditor` in `ui/shared/`):** `remove` deletes from the array immediately via `onChange(items.filter…)`; `add` appends; `move` swaps for reorder. All optimistic against the local draft array, none soft.

## Design

### 1. Per-section optimistic edit model — marked rows + derived `OpsQueue`

Each reviewable section keeps the existing **row-array** draft, but rows carry explicit markers and the **original loaded rows** are kept for diffing. The `OpsQueue<Row>` (`{ inserts, updates, deletes }`) is **derived once at Save** by a pure `deriveOpsQueue(originals, rows)` — not maintained in a stateful editor hook. (Chosen over a stateful `useOpsQueueEditor` to avoid over-engineering; markers keep the diff robust.)

| Action (existing row) | Row marker / effect | Derived at save | UI |
| --- | --- | --- | --- |
| Delete | set `_deleted: true` (row stays in array) | id → `deletes` | row stays, **darkened overlay + Restore button** |
| Restore | clear `_deleted` | (no entry) | row returns to normal |
| Edit | mutate row values in place (has `id`) | id + changed values → `updates` | subtle "edited" marker |
| Reorder (order-column tables) | array reorder | affected rows → `updates` with new order value | up/down controls (existing `showOrderControls`) |
| Add | new row w/ `_tempId`, no `id` | → `inserts` | normal editable row |
| Delete an unsaved add | remove the `_tempId` row from the array | (no entry) | row vanishes (no overlay) |

`deriveOpsQueue(originals, rows)`: `deletes` = ids of `_deleted` rows; `inserts` = rows with a `_tempId` and no `id`; `updates` = existing rows (by `id`) whose values or order differ from `originals`. Identity is always stable (`id` or `_tempId`), so the diff is reliable — not the fragile inference of pure snapshot-diff. A section is **dirty** iff `deriveOpsQueue` yields any insert/update/delete.

### 2. Soft-delete / restore / reorder in `RowListEditor`

Add the per-row pending behavior to `RowListEditor` while keeping its existing `items: Row[]` / `onChange(next)` contract (no new stateful hook, no dual-mode editor):
- Render `_deleted` existing rows with an overlay (`bg-black/…` muted) + a **Restore** button; suppress edit controls on them.
- `remove` no longer filters the array: for an existing row (has `id`) it sets `_deleted: true`; for an unsaved add (`_tempId`, no `id`) it removes the row outright.
- Restore clears `_deleted`. `move`/reorder keeps swapping array order (order is derived from position at save for order-column sections). Edits mutate the row in place; adds append a `_tempId` row.
The contract barely moves — review components and `makeRowReview` keep passing `items`/`onChange`; only the delete/restore affordance is added. The section holds `originals` (the generated/loaded rows) alongside the current array and calls `deriveOpsQueue(originals, rows)` at save. Reorder controls stay gated to sections with an order column (embedded media, catalysts).

### 3. Unified batched, per-section save (server-side op building)

**Plan-time finding that shapes this section:** the manage save endpoint `/api/v2/admin/save` **does not exist** (only the broken ManualEditModal stub references it); the client-side `save.buildPayload` lives in the React-importing registry (`components/admin/sections/registry/`) so it **cannot run server-side**; and attribution must be server-resolved. So op-building moves **server-side** rather than mapping a client `SaveOperation`.

Mechanism:
- The **server-safe** registry (`constants/seedSectionRegistry.ts` — already owns `formatRows`, no React imports) gains a per-section **`buildWriteOps(queue, ctx) → WriteOp[]`** that emits `insert`/`update`/`delete` ops from the section's `OpsQueue`, chunked by 50, stamping a **server-resolved `attribution_id`** and constant columns. Respects each table's allowed actions (§5).
- The existing async-job endpoint `POST /api/v2/admin/seed?action=save` is extended to accept `{ section_id, queue, postAsDlogos }` (instead of insert-only `data`), resolve attribution, call `buildWriteOps`, `submitWrite(ops)` → return its `{ jobId }` exactly as today. **One job per section.**
- The client sends only the section id + its `OpsQueue` (row ids + edited values) + `postAsDlogos` — never WriteOps, `attribution_id`, or constant columns. Any such fields in a client payload are ignored/overwritten server-side. This preserves today's `formatRows` security guarantee.

On footer **Save**, for each **dirty** section: POST its `{ section_id, queue }` → collect the returned `jobId`. Clean sections submit nothing. This **retires the review-only insert-only `formatRows` save** in favor of `buildWriteOps`, and is the **same endpoint** Phase D's manage modal will call (the never-built `/api/v2/admin/save` is not resurrected). The client registry's `save.buildPayload` shrinks to metadata (`target`, `attributable` for the post-as toggle); op-building no longer lives client-side.

### 4. Shared batched polling (inside `useSectionSaves`)

There is **no separate poll hook** — the batched poll lives directly in `useSectionSaves` (§6). A single TanStack `useQuery` (with `refetchInterval`) over the in-flight section job ids:
- Stops once **every** job is terminal (`succeeded`/`failed`).
- One tick = **one** request to a new `GET /api/v2/admin/seed?jobIds=a,b,c` that loops the existing ops-runner `getJob` server-side and returns `{ [jobId]: { status, result, error } }`.
- Each `SectionCard` reads **its own** job id from the status map and renders status in the Phase-B **status/poll slot** — independent per-section finalization, 1 request/tick instead of N.
- Replaces `seedClient.pollJob`'s manual `for(;;)` loop. The modal's `closeBlocked` clears when all jobs are terminal.

Keys go in `lib/queryKeys.ts`. (A standalone `useJobPoll` primitive is intentionally **not** built — single consumer = YAGNI; extract only if the generate step later wants the same poller.)

### 5. ops-runner CRUD expansion

In `ops-runner/src/services/writes/policy.ts`, add `update` and `delete` to `actions` for **`podcast_embedded_media`** and **`nomination_updates`**, with appropriate `matchableColumns` (`id`, plus the existing scoping columns). Their `updateSchema`s already exist. Add worker tests asserting the new actions validate and that disallowed columns/actions are still rejected. This is a **shared-contract + worker** change (zod-only, via `ops-runner/src/shared.ts`); **no migration**. With it, all five review tables support full insert/update/delete diffs.

### 6. Where the logic lives (reuse for Phase D)

The save path collapses to **one new hook** and **drops its use of the `useSeedRunner.runSave` → `useBatchJobs` sandwich** (where polling was buried inside each task's `run()`, the cause of the N independent pollers). `useBatchJobs` and `useSeedRunner` **stay** for the generate step and prompt management; only `runSave` is removed.

- **`useSectionSaves(...)`** — `hooks/queries/useSectionSaves.ts` (one new file). On Save it submits each dirty section's batched job, holds `{ sectionId → jobId }`, runs the §4 batched poll over those ids internally, and exposes per-section status + `allDone`. The unit Phase D's manage modal reuses verbatim. (No separate poll primitive — §4.)
- **`deriveOpsQueue(originals, rows)`** plus `OpsQueue`/`chunkOpsQueue`/`stripTempId` — all in the **existing** `utils/admin/saveTargets/opsQueue.ts` (where `OpsQueue` already lives). No new file.
- **Server op-building** — `constants/seedSectionRegistry.ts` `buildWriteOps(queue, ctx)` (server-safe; stamps attribution/constants). The client registry's `save.buildPayload` is **not** used for op-building.
- **Soft-delete / restore / dirty / reorder** — added to the **existing** `RowListEditor` (`ui/shared/`). Per-section status reuses the existing Phase-B `SectionCard` poll slot. No new components.

So the save data layer goes from `useSeedingFlow → useSeedRunner.runSave → useBatchJobs (poll buried per task)` to `useSeedingFlow → useSectionSaves (submit + batched poll)` — fewer moving parts, and `useSectionSaves` is Review-agnostic for Phase D. `useSeedingFlow` remains the modal controller (UI state, not a data hook).

### 7. Error handling

- Per-section job failure surfaces in that section's poll slot (Phase B copy-error affordance) — `success:false` envelope with user-facing `message` + developer `error`; other sections are unaffected.
- The batch status endpoint returns each job's `error` independently; a single failed job never blocks the others' display.
- Optimistic edits never call the backend, so there's nothing to roll back pre-Save; on a failed save the queue is retained so the user can retry that section.

## 8. Prompt model persistence (added requirement)

Persist the chosen **model** (not just provider) on the `ai_prompts` row, driven by a single canonical constant.

- **One canonical constant** `AI_MODELS` (`constants/aiModels.ts`) — a list of `{ id, tier, label }` per provider, every currently **active** version per tier (cheap → expensive). Single source of truth: the **worker's** per-provider `DEFAULT_MODEL`s (`ops-runner/src/services/llm/providers/*`) collapse to import from it (reached via `ops-runner/src/shared.ts`), and the **app** prompt-editor reads it for the model menu. Plain constant map (no app/worker imports; shared-contract rules).
  - **Authoritative Claude ids** (from the claude-api model catalog): Opus has three active versions — `claude-opus-4-8`, `claude-opus-4-7`, `claude-opus-4-6`; **Sonnet** has `claude-sonnet-4-6` + legacy `claude-sonnet-4-5`; **Haiku** has only `claude-haiku-4-5` active (its predecessors are retired). So "keep ~3 versions per tier" holds for Opus but **not** Sonnet/Haiku — list each tier's *active* versions rather than padding with deprecated/retired ids. Default per provider = the newest/most-capable tier's latest (`claude-opus-4-8`).
  - **OpenAI** `gpt-5` / `gpt-5-mini` / `gpt-5-nano` (from current codebase usage); **Grok** starts from `grok-4` — confirm exact tier/version ids against the xAI SDK at implementation; do not guess silently.
- **Configure-step prompt editor** gains a per-provider **model selector** — a styled Radix `Select` placed beside the existing provider tab-strip, matching the modal/section visual language — populated from `AI_MODELS`, defaulting to the prompt's stored `model` (or the provider's default). Saving the prompt persists `model` via the existing admin `ai-prompts` update (confirm the update accepts `model`).
- The worker already reads `ai_prompts.model` at generation time (`req.model ?? DEFAULT_MODEL`), so no generation-path change beyond the constant.

This is a delineated sub-feature of Phase C (Configure step / prompt management), independent of the review-step optimistic editing above.

## Testing

- **Queue diff builder:** add/edit/delete/restore/reorder produce the correct `{inserts, updates, deletes}`; add-then-delete drops from `inserts`; edit-then-delete of an existing row ends as a delete.
- **`RowListEditor`:** delete shows overlay + Restore and does **not** drop the row; Restore reverts; reorder records order updates; unsaved-add delete removes it.
- **`useJobPoll`:** mocked fetch — many ids polled in one request/tick; each section's terminal status independent; query stops when all terminal; `closeBlocked` clears.
- **Batched save:** dirty sections → one job each; clean sections → none; correct `WriteOp[]` per section; attribution stamped server-side.
- **ops-runner policy:** `embedded_media`/`updates` accept `update`/`delete` (schema-validated), reject disallowed actions/columns — worker tests.
- **Parity:** open Review, change nothing, Save → no jobs submitted; existing seeding e2e suite stays green.

## Risks

- **Save-path unification touches a load-bearing path.** Locate the current SaveOperation→WriteOp mapping (manage path) before rewriting the review save, and keep the seeding e2e suite green as the guard.
- **`RowListEditor` contract change** ripples to `makeRowReview` + every review component. Do it as a contained change with the queue model behind a stable card API so call sites barely move.
- **Insert-only → CRUD** for embedded_media/updates must respect existing columns (`order`, `status`, attribution) on update; cover with worker tests.
