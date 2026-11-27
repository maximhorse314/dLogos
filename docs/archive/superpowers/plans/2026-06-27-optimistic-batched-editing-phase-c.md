# Optimistic + Batched Editing + Shared Polling (Phase C) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the seeding Review step edit optimistically (add/edit/soft-delete-with-restore/reorder, no backend call until Save), save one batched ops-runner job per dirty section, and poll all jobs through one shared TanStack query in a single request per tick.

**Architecture:** Client keeps the row-array draft but marks rows (`_deleted`/`_tempId`) and keeps the originals; `deriveOpsQueue(originals, rows)` produces an `OpsQueue` at Save. Op-building is **server-side** in the React-free `seedSectionRegistry` (`buildWriteOps(queue, ctx) → WriteOp[]`), called by the existing async-job `seed.ts action=save` (extended to take a queue). A new `GET …?jobIds=` batch-status endpoint is polled by one TanStack query that lives **inside** `useSectionSaves` (no separate poll hook). ops-runner write policy is expanded to full CRUD for the two insert-only tables.

**Tech Stack:** Next.js Pages Router + TS, TanStack Query (no new SWR), Radix, Tailwind, jest 30 + RTL 16; ops-runner (tsx + jest), zod v3 shared contracts.

## Global Constraints

- **TanStack Query only** for new data fetching/polling/mutations; do **not** add SWR.
- **Attribution/constants stay server-side.** Client sends only `{ section_id, queue, postAsDlogos }` — never `attribution_id`, constant columns, or WriteOps. Server ignores/overwrites any such client fields. (CLAUDE.md.)
- **One job per dirty section**; clean sections submit nothing; modal `closeBlocked` until all section jobs terminal.
- **Batch poll = one request/tick, independent per-section finalization** (not a completion barrier).
- **Fewer files / less code is a goal.** Add a new file only when it's the natural home; otherwise extend existing files. Net-new source files for this phase are `hooks/queries/useSectionSaves.ts` and `constants/aiModels.ts` (plus tests).
- `npx tsc --noEmit` green; `npx eslint .` 0 errors (`quotes` is warn-level). ops-runner: `cd ops-runner && npm run typecheck && npm test` green.
- **Shared contract files import only zod v3** (`schemas/admin-ops/*`, `constants/aiModels.ts`); worker reaches them via `ops-runner/src/shared.ts` (never `@/`).
- **No migrations.** ops-runner policy change is contract + worker code only.
- Existing seeding e2e suite (`components/admin/seeding/__tests__/`) stays green (parity guard).
- Branch: `feature/optimistic-batched-editing-phase-c` (stacked on Phase B).

**Key existing symbols (verified):**
- `OpsQueue<T>`, `chunkOpsQueue(queue, max=50)`, `stripTempId(row)` — `utils/admin/saveTargets/opsQueue.ts` (add `deriveOpsQueue` here too).
- `WriteOp` union (insert/upsert/update/delete) — `services/opsRunner/client.ts:30`.
- `WRITE_TABLE_POLICY` — `ops-runner/src/services/writes/policy.ts`; allowed today: topics(insert,delete), nomination_catalysts(insert,upsert,delete), podcast_nomination_metadata(upsert,update), podcast_embedded_media(**insert**), nomination_updates(**insert**).
- `SEED_SECTIONS` w/ `formatRows` — `constants/seedSectionRegistry.ts` (React-free; add `buildWriteOps`).
- `seed.ts action=save` (async job, returns `{jobId,deduped}`) — `pages/api/v2/admin/seed.ts:128-173`; GET poll branch returns `JobStatus`.
- `seedClient.submitSave`/`pollJob` (manual loop) — `components/admin/seeding/seedClient.ts`.
- `useSeedRunner.runSave`/`runGenerate` — `hooks/queries/useSeedRunner.ts`; `useBatchJobs` — `hooks/queries/useBatchJobs.ts`.
- `RowListEditor` (`items`,`onChange`,`renderRow`,`showOrderControls`,`onAddRow`,`hideInternalAdd`,`getKey` via `_tempId`→`id`→idx) — `components/admin/ui/shared/RowListEditor.tsx`; `makeRowReview` — same dir; `ReviewProps<TRow>` — `components/admin/manage/types.ts`.
- `seedingKeys` — `lib/queryKeys.ts:50`.
- Review step state `drafts[sectionId]: unknown[]` + `setDrafts` — `components/admin/seeding/useSeedingFlow.ts`; rendered in `steps/ReviewStep.tsx`.
- Provider default models (collapse into `aiModels.ts`): `ops-runner/src/services/llm/providers/{claude,grok,openai}.ts` (`claude-opus-4-8` / `grok-4` / `gpt-5`).

---

### Task 1: ops-runner CRUD policy — embedded_media + updates

Add `update` + `delete` actions to the two insert-only tables so the diff save can persist edits/deletes/reorders.

**Files:**
- Modify: `ops-runner/src/services/writes/policy.ts`
- Test: `ops-runner/src/__tests__/writes.policy.test.ts` (create or extend)

**Interfaces:**
- Produces: `WRITE_TABLE_POLICY.podcast_embedded_media.actions = ["insert","update","delete"]`, `.nomination_updates.actions = ["insert","update","delete"]`, each with `matchableColumns` incl. `"id"`.

- [ ] **Step 1: Failing test**

```ts
// ops-runner/src/__tests__/writes.policy.test.ts
import { WRITE_TABLE_POLICY } from "../services/writes/policy";
import { validateOperations } from "../services/writes/validate";

describe("write policy — embedded_media + updates CRUD", () => {
  it("allows update and delete for podcast_embedded_media and nomination_updates", () => {
    expect(WRITE_TABLE_POLICY.podcast_embedded_media.actions).toEqual(
      expect.arrayContaining(["insert", "update", "delete"]),
    );
    expect(WRITE_TABLE_POLICY.nomination_updates.actions).toEqual(
      expect.arrayContaining(["insert", "update", "delete"]),
    );
    expect(WRITE_TABLE_POLICY.podcast_embedded_media.matchableColumns).toContain("id");
    expect(WRITE_TABLE_POLICY.nomination_updates.matchableColumns).toContain("id");
  });

  it("validates an update op on podcast_embedded_media", () => {
    const r = validateOperations([
      { table: "podcast_embedded_media", action: "update", values: { order: 2 }, match: { id: "abc" } },
    ]);
    expect(r.ok).toBe(true);
  });

  it("validates a delete op on nomination_updates", () => {
    const r = validateOperations([
      { table: "nomination_updates", action: "delete", match: { id: "abc" } },
    ]);
    expect(r.ok).toBe(true);
  });
});
```

- [ ] **Step 2: Run, expect FAIL** — `cd ops-runner && npx jest writes.policy` (actions arrays lack update/delete).

- [ ] **Step 3: Implement** — extend the two policy entries (keep existing `insertSchema`/`updateSchema`; add actions + ensure `id` matchable):

```ts
podcast_embedded_media: {
  actions: ["insert", "update", "delete"],
  insertSchema: podcastEmbeddedMediaInsertSchema,
  updateSchema: podcastEmbeddedMediaUpdateSchema,
  matchableColumns: ["id", "podcast_id", "x_handle", "asset_url", "creator_id", "show_on_nomination"],
},
nomination_updates: {
  actions: ["insert", "update", "delete"],
  insertSchema: nominationUpdatesInsertSchema,
  updateSchema: nominationUpdatesUpdateSchema,
  matchableColumns: ["id", "podcast_id", "x_handle", "author_id"],
},
```

If a needed updatable column (`order`, `title`, `content`, `description`) is missing from an update schema, add it in the zod-only schema file.

- [ ] **Step 4: Run, expect PASS** — `cd ops-runner && npx jest writes.policy && npm run typecheck`.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/services/writes/policy.ts ops-runner/src/__tests__/writes.policy.test.ts schemas/admin-ops/
git commit -m "feat(ops-runner): allow update+delete for embedded_media and nomination_updates"
```

---

### Task 2: Server-side `buildWriteOps(queue, ctx)` in the React-free registry

Add per-section op-building to `constants/seedSectionRegistry.ts` so the server turns an `OpsQueue` into `WriteOp[]`, stamping attribution/constants.

**Files:**
- Modify: `constants/seedSectionRegistry.ts`
- Create: `constants/__tests__/seedSectionRegistry.buildWriteOps.test.ts`

**Interfaces:**
- Consumes: `OpsQueue` (`utils/admin/saveTargets/opsQueue.ts`), `WriteOp` (`services/opsRunner/client.ts`), allowed actions (Task 1).
- Produces, on each `SeedSection`: `buildWriteOps: (queue: OpsQueue<Record<string, unknown>>, ctx: SeedWriteCtx) => WriteOp[]`. Rules: `inserts` → one `insert` op (rows mapped via the section's column mapping + `ctx.attribution_id` + constants, chunked by 50); `updates` → one `update` op per row (`values` = editable columns only, `match: { id }`); `deletes` → one `delete` op per id (`match: { id }`). Never read attribution/constants from queue rows — always stamp from `ctx`. Only emit actions the table allows (Task 1).

- [ ] **Step 1: Failing test**

```ts
// constants/__tests__/seedSectionRegistry.buildWriteOps.test.ts
import { getSeedSection } from "../seedSectionRegistry";

const ctx = { podcast_id: "p1", x_handle: "@h", attribution_id: "admin-1" } as never;

test("topics: inserts→insert op, deletes→delete ops, server-stamped attribution", () => {
  const s = getSeedSection("topics_questions")!;
  const ops = s.buildWriteOps(
    { inserts: [{ _tempId: "t1", type: "question", title: "Q1", description: "" }], updates: [], deletes: ["d1", "d2"] },
    ctx,
  );
  const insert = ops.find((o) => o.action === "insert") as Extract<typeof ops[number], { action: "insert" }>;
  expect(insert.table).toBe("topics");
  expect(insert.rows[0]).toMatchObject({ title: "Q1", creator_id: "admin-1", source: "ai" });
  expect(insert.rows[0]).not.toHaveProperty("_tempId");
  const deletes = ops.filter((o) => o.action === "delete");
  expect(deletes).toHaveLength(2);
  expect(deletes[0]).toMatchObject({ table: "topics", match: { id: "d1" } });
});

test("embedded_media: edited row → update op with id match and editable values only", () => {
  const s = getSeedSection("embedded_media")!;
  const ops = s.buildWriteOps(
    { inserts: [], updates: [{ id: "m1", url: "u", description: "d", order: 3 }], deletes: [] },
    ctx,
  );
  const upd = ops.find((o) => o.action === "update") as Extract<typeof ops[number], { action: "update" }>;
  expect(upd.table).toBe("podcast_embedded_media");
  expect(upd.match).toEqual({ id: "m1" });
  expect(upd.values).toMatchObject({ order: 3 });
  expect(upd.values).not.toHaveProperty("id");
});

test("ignores client-supplied attribution; always uses ctx", () => {
  const s = getSeedSection("topics_questions")!;
  const ops = s.buildWriteOps(
    { inserts: [{ _tempId: "t1", type: "statement", title: "X", description: "", creator_id: "HACKER" } as never], updates: [], deletes: [] },
    ctx,
  );
  const insert = ops.find((o) => o.action === "insert") as Extract<typeof ops[number], { action: "insert" }>;
  expect(insert.rows[0].creator_id).toBe("admin-1");
});
```

- [ ] **Step 2: Run, expect FAIL** — `npx jest seedSectionRegistry.buildWriteOps` (`buildWriteOps is not a function`).

- [ ] **Step 3: Implement** `buildWriteOps` per section. Factor a shared `mapInsertRow(row, ctx)` from each existing `formatRows` so inserted columns stay identical to today's seeding. Example (topics):

```ts
import type { OpsQueue } from "@/utils/admin/saveTargets/opsQueue";
import type { WriteOp } from "@/services/opsRunner/client";
const chunk = <T,>(a: T[], n = 50): T[][] => { const o: T[][] = []; for (let i=0;i<a.length;i+=n) o.push(a.slice(i,i+n)); return o; };

// topics_questions.buildWriteOps:
buildWriteOps: (queue, ctx): WriteOp[] => {
  const ops: WriteOp[] = [];
  const inserts = queue.inserts
    .map((r) => ({
      type: (r as { type?: string }).type, title: (r as { title?: string }).title,
      description: (r as { description?: string }).description ?? null,
      podcast_id: ctx.podcast_id, speaker_x_handle: ctx.x_handle,
      creator_id: ctx.attribution_id, source: "ai",
    }))
    .filter((r) => (r.title ?? "").toString().trim().length > 0);
  for (const c of chunk(inserts)) ops.push({ table: "topics", action: "insert", rows: c });
  for (const id of queue.deletes) ops.push({ table: "topics", action: "delete", match: { id } } as WriteOp);
  return ops; // topics rows aren't edited in place in review → no updates
},
```

For `embedded_media`/`updates`/`catalysts`/`why_this_matters`: emit `update` ops for `queue.updates` (editable columns for that table, `match:{id}`), `delete` ops for `queue.deletes`, `insert` ops for `queue.inserts` (with constants/attribution + computed columns like `order`/`status`/`approved_at` for media). For `why_this_matters` (single-item `podcast_nomination_metadata`), one update/upsert keyed by `{podcast_id,x_handle}`. Respect each table's allowed actions (Task 1).

- [ ] **Step 4: Run, expect PASS** — `npx jest seedSectionRegistry.buildWriteOps && npx tsc --noEmit`.

- [ ] **Step 5: Commit**

```bash
git add constants/seedSectionRegistry.ts constants/__tests__/seedSectionRegistry.buildWriteOps.test.ts
git commit -m "feat(seeding): server-side buildWriteOps(queue,ctx) for the unified diff save"
```

---

### Task 3: Extend `seed.ts action=save` to accept a queue

Switch the save endpoint from insert-only `data`+`formatRows` to `queue`+`buildWriteOps`, returning the same async `{jobId}`.

**Files:**
- Modify: `pages/api/v2/admin/seed.ts` (the `action==="save"` branch, ~128-173)
- Test: `pages/api/v2/admin/__tests__/seed.save.test.ts` (create)

**Interfaces:**
- Consumes: `getSeedSection(id).buildWriteOps` (Task 2), `resolveAuthorId`, `submitWrite`.
- Produces: `POST /api/v2/admin/seed { action:"save", section_id, queue, postAsDlogos? }` → `{ success, data: { jobId, deduped } }` (or `{ jobId: null, noop: true }` for an empty queue). `queue: { inserts: object[]; updates: object[]; deletes: string[] }`.

- [ ] **Step 1: Failing test** — mock `submitWrite`; assert a queue body produces `buildWriteOps` ops + a jobId, and `attribution_id` is resolved server-side (not taken from body). Use the existing admin-route test harness under `pages/api/v2/admin/__tests__/`.

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement** — replace the save branch body:

```ts
if (body.action === "save") {
  const section = getSeedSection(body.section_id ?? "");
  if (!section) { res.status(400).json(errorResponse(`Unknown section_id: ${body.section_id}`)); return; }
  const context = parseContext(body.context);
  if (!context) { res.status(400).json(errorResponse("context.podcast_id and context.x_handle are required")); return; }
  const { supabaseUserId } = await getDeepAuthUserIds(req);
  if (!supabaseUserId) { res.status(401).json(errorResponse("Authentication required")); return; }
  const attribution_id = await resolveAuthorId(serviceClient, body.postAsDlogos, supabaseUserId);

  const queue = parseQueue(body.queue); // { inserts:[], updates:[], deletes:[] } with safe defaults
  if (!queue) { res.status(400).json(errorResponse("queue is required")); return; }

  let ops;
  try { ops = section.buildWriteOps(queue, { ...context, attribution_id }); }
  catch (err) { res.status(400).json(errorResponse(err instanceof Error ? err.message : "Invalid data")); return; }

  if (ops.length === 0) { res.status(200).json(successResponse({ jobId: null, deduped: false, noop: true })); return; }

  const out = await submitWrite(ops);
  res.status(200).json(successResponse(out));
  return;
}
```

Add a small `parseQueue` guard (arrays default to `[]`; `deletes` are strings). Remove the old `data`/`formatRows` save path (the Review step is the only caller; Task 7 switches it).

- [ ] **Step 4: Run, expect PASS** — `npx jest seed.save && npx tsc --noEmit`.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/admin/seed.ts pages/api/v2/admin/__tests__/seed.save.test.ts
git commit -m "feat(seeding): seed.ts action=save accepts an OpsQueue and builds batched WriteOps"
```

---

### Task 4: Batch job-status endpoint `GET …?jobIds=a,b,c`

One request returns the status of many jobs.

**Files:**
- Modify: `pages/api/v2/admin/seed.ts` (GET branch)
- Test: `pages/api/v2/admin/__tests__/seed.batchstatus.test.ts`

**Interfaces:**
- Produces: `GET /api/v2/admin/seed?jobIds=a,b,c` → `{ success, data: { [jobId]: { status, result, error } } }`. The single-`jobId` GET stays for back-compat.

- [ ] **Step 1: Failing test** — mock `getJob`; assert `?jobIds=a,b` returns a map keyed by job id; a failed `getJob` for one id yields that id's `error` without failing the others.

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement** — in the GET handler, branch on `jobIds`:

```ts
const jobIdsParam = (req.query.jobIds as string | undefined)?.trim();
if (jobIdsParam) {
  const ids = jobIdsParam.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 50);
  const entries = await Promise.all(ids.map(async (id) => {
    try { const s = await getJob(id); return [id, { status: s.status, result: s.result, error: s.error }] as const; }
    catch (e) { return [id, { status: "failed", result: null, error: e instanceof Error ? e.message : "poll failed" }] as const; }
  }));
  res.status(200).json(successResponse(Object.fromEntries(entries)));
  return;
}
// ...existing single jobId branch unchanged...
```

- [ ] **Step 4: Run, expect PASS** — `npx jest seed.batchstatus && npx tsc --noEmit`.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/admin/seed.ts pages/api/v2/admin/__tests__/seed.batchstatus.test.ts
git commit -m "feat(seeding): batch job-status endpoint GET ?jobIds= (one request per tick)"
```

---

### Task 5: Marked-row soft-delete in `RowListEditor` + `deriveOpsQueue`

Optimistic editing without a new stateful hook: rows carry `_deleted`/`_tempId`; a pure `deriveOpsQueue(originals, rows)` builds the `OpsQueue` at Save.

**Files:**
- Modify: `utils/admin/saveTargets/opsQueue.ts` (add `deriveOpsQueue`)
- Modify: `components/admin/ui/shared/RowListEditor.tsx`
- Test: `utils/admin/saveTargets/__tests__/deriveOpsQueue.test.ts`, `components/admin/ui/shared/__tests__/RowListEditor.softdelete.test.tsx`

**Interfaces:**
- Consumes: `OpsQueue`, `stripTempId` (same file).
- Produces:
  ```ts
  // opsQueue.ts
  type Row = { id?: string; _tempId?: string; _deleted?: boolean; [k: string]: unknown };
  function deriveOpsQueue<T extends Row>(originals: T[], rows: T[], opts?: { orderField?: string }): OpsQueue<T>;
  // deletes = ids of rows with _deleted; inserts = rows with _tempId and no id (stripTempId);
  // updates = existing rows (by id) whose values OR position-derived order differ from originals.
  ```
- `RowListEditor` keeps `items: T[]` / `onChange(next)`. Behavior change: `remove(idx)` sets `_deleted: true` on a row that has an `id` (kept in the array, rendered with `bg-black/40` overlay + a **Restore** button, edit controls suppressed) and filters out a row that has only `_tempId`. Restore clears `_deleted`. `move`/add/edit unchanged in shape.

- [ ] **Step 1: Failing test (deriveOpsQueue)** — write full assertions:

```ts
// utils/admin/saveTargets/__tests__/deriveOpsQueue.test.ts
import { deriveOpsQueue, chunkOpsQueue } from "../opsQueue";

test("delete existing → deletes; restore (no _deleted) → no entry", () => {
  const originals = [{ id: "a", title: "A" }];
  expect(deriveOpsQueue(originals, [{ id: "a", title: "A", _deleted: true }]).deletes).toEqual(["a"]);
  expect(deriveOpsQueue(originals, [{ id: "a", title: "A" }]).deletes).toEqual([]);
});
test("add (_tempId) → inserts without _tempId; edit existing → updates by id", () => {
  const q = deriveOpsQueue(
    [{ id: "a", title: "A" }],
    [{ id: "a", title: "A2" }, { _tempId: "t1", title: "New" }],
  );
  expect(q.updates).toEqual([{ id: "a", title: "A2" }]);
  expect(q.inserts).toEqual([{ title: "New" }]);
});
test("unchanged existing → no update; chunkOpsQueue round-trips", () => {
  const q = deriveOpsQueue([{ id: "a", title: "A" }], [{ id: "a", title: "A" }]);
  expect(q.updates).toEqual([]);
  expect(chunkOpsQueue(q)).toBeDefined();
});
test("reorder with orderField → updates carry new order", () => {
  const o = [{ id: "a", order: 0 }, { id: "b", order: 1 }];
  const q = deriveOpsQueue([{ id: "b", order: 0 }, { id: "a", order: 1 }], o, { orderField: "order" });
  expect(q.updates).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "a", order: 1 }),
    expect.objectContaining({ id: "b", order: 0 }),
  ]));
});
```

- [ ] **Step 2: Run, expect FAIL** — `npx jest deriveOpsQueue`.

- [ ] **Step 3: Implement `deriveOpsQueue`** in `opsQueue.ts` (pure; compare `rows` to `originals` by `id`; when `orderField` given, set it from array index before diffing).

- [ ] **Step 4: Implement `RowListEditor` soft-delete** — change `remove` to mark `_deleted` (existing) or filter (insert); render `_deleted` rows with the muted overlay + Restore button (reuse Phase B overlay style); suppress edit controls on deleted rows. Keep `items`/`onChange`.

- [ ] **Step 5: Failing UI test** — `RowListEditor.softdelete.test.tsx`: render with an existing row, click delete → row still present, overlay shown, Restore visible, `onChange` called with `_deleted: true`; click Restore → `_deleted` cleared. Run FAIL then PASS after Step 4.

- [ ] **Step 6: Run all + typecheck + lint** — `npx jest deriveOpsQueue RowListEditor.softdelete && npx tsc --noEmit && npx eslint components/admin/ui/shared utils/admin/saveTargets`.

- [ ] **Step 7: Commit**

```bash
git add utils/admin/saveTargets/ components/admin/ui/shared/RowListEditor.tsx components/admin/ui/shared/__tests__/RowListEditor.softdelete.test.tsx
git commit -m "feat(admin-ui): marked-row soft-delete in RowListEditor + deriveOpsQueue"
```

---

### Task 6: `useSectionSaves` (submit dirty sections + internal batched poll); drop `runSave`

One new hook: submit each dirty section's queue → collect jobIds → poll all via one internal TanStack query over `GET ?jobIds=` → per-section status. Remove the `useSeedRunner.runSave`→`useBatchJobs` save sandwich.

**Files:**
- Create: `hooks/queries/useSectionSaves.ts`
- Modify: `lib/queryKeys.ts` (add a `jobsPoll` key under `seedingKeys`)
- Modify: `components/admin/seeding/seedClient.ts` (add `submitSaveQueue(...) → {jobId|null}`; old `submitSave(data)`+`pollJob` loop no longer used by save — keep `pollJob` only if generate still imports it)
- Modify: `hooks/queries/useSeedRunner.ts` (remove `runSave`/`SaveTask`/`SaveResult`; keep `runGenerate`)
- Test: `hooks/queries/__tests__/useSectionSaves.test.tsx`

**Interfaces:**
- Consumes: `submitSaveQueue` (seedClient), `deriveOpsQueue`/`OpsQueue` (Task 5), `GET ?jobIds=` (Task 4).
- Produces:
  ```ts
  type JobState = { status: "queued"|"running"|"succeeded"|"failed"; result?: unknown; error?: string | null };
  type SectionSaveInput = { sectionId: string; queue: OpsQueue<unknown>; postAsDlogos: boolean; ctx: SeedClientContext };
  function useSectionSaves(accessToken: string): {
    submit: (inputs: SectionSaveInput[]) => Promise<void>;   // submits dirty (non-empty) sections, sets jobIds
    statusBySection: Record<string, JobState | { status: "noop" }>;
    isSaving: boolean;   // any section job non-terminal
    allDone: boolean;    // every submitted section terminal (or noop)
    reset: () => void;
  };
  ```
  Internally: holds `jobIds: Record<sectionId,jobId>` in state; one `useQuery` keyed `seedingKeys.jobsPoll(Object.values(jobIds))` with `refetchInterval` (2500ms) until all terminal, hitting `GET ?jobIds=`; maps the status map back to sections. `submit` skips empty-queue sections (marks `noop`, no POST).

- [ ] **Step 1: Failing test** — mock `submitSaveQueue` (returns jobIds) + `fetch` for the batch poll; assert dirty sections submit (one each), empty-queue sections are `noop`, `statusBySection` reflects per-section status, `allDone` flips when all terminal, and only ONE poll request per tick for many ids.

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement** `useSectionSaves` (submit + internal poll `useQuery`). Add `submitSaveQueue` to seedClient (POST `{action:"save", section_id, queue, postAsDlogos}` → `jobId` or `null` for `noop`). Add to `lib/queryKeys.ts`:

```ts
// inside seedingKeys
jobsPoll: (ids: string[]) => ["admin", "seeding", "jobs", [...ids].sort().join(",")] as const,
```

- [ ] **Step 4: Remove `runSave`** from `useSeedRunner` + its `SaveTask`/`SaveResult` types; confirm nothing else imports them (`grep -rn "runSave\|SaveTask" hooks components`). Keep `runGenerate`/`useBatchJobs`.

- [ ] **Step 5: Run + typecheck** — `npx jest useSectionSaves && npx tsc --noEmit && (grep -rn "runSave" hooks components || echo clean)`.

- [ ] **Step 6: Commit**

```bash
git add hooks/queries/useSectionSaves.ts hooks/queries/useSeedRunner.ts components/admin/seeding/seedClient.ts lib/queryKeys.ts hooks/queries/__tests__/useSectionSaves.test.tsx
git commit -m "feat(hooks): useSectionSaves (submit dirty sections + internal batched poll); drop runSave"
```

---

### Task 7: Wire the Review step — optimistic editing + per-section batched save + poll slot

Connect: each section's draft becomes marked rows + originals; footer Save runs `useSectionSaves`; each `SectionCard` shows its own job status in the Phase-B poll slot; `closeBlocked` until `allDone`.

**Files:**
- Modify: `components/admin/seeding/useSeedingFlow.ts` (keep `drafts` as the row array but add per-section `originals`; replace `runAllApply` with `deriveOpsQueue` + `useSectionSaves`)
- Modify: `components/admin/seeding/steps/ReviewStep.tsx` (render per-section save status in the `SectionCard.Review` status/poll slot; keep the "Add" footer wired to append a `_tempId` row)
- Modify: `components/admin/sections/registry/nomination/*` only if metadata (`orderField`/`attributable`) is needed (no op-building — server-side now)
- Test: existing `components/admin/seeding/__tests__/seedingFlow.e2e.test.tsx` updated for the queue model; add `__tests__/reviewSave.batched.test.tsx`

**Interfaces:**
- Consumes: `deriveOpsQueue` (Task 5), `useSectionSaves` (Task 6), `SectionCard.Review` status slot (Phase B).

- [ ] **Step 1: Baseline** — `npm test -- components/admin/seeding/__tests__/` (record count).

- [ ] **Step 2: Failing test** — `reviewSave.batched.test.tsx`: generate 2 sections, soft-delete a row in one, edit a row in the other, click Save → two queue POSTs (one per dirty section) with the right `{inserts,updates,deletes}`; each section's poll slot shows running→done; modal closable only after both terminal; an unchanged section submits nothing.

- [ ] **Step 3: Run, expect FAIL.**

- [ ] **Step 4: Implement** — `useSeedingFlow`: keep `drafts[s.id]` as the row array; capture `originals[s.id]` when generation results land (originals = the generated rows; soft-delete/edit/add mutate `drafts`). Replace `runAllApply` with: for each section compute `deriveOpsQueue(originals[s.id], drafts[s.id])`, drop empties, call `useSectionSaves.submit(...)`. `closeBlocked = isGenerating || (hasSubmittedSave && !allDone)`. In `ReviewStep`, feed `statusBySection[s.id]` into the `SectionCard.Review` `status` slot (running shimmer / done / error+copy); footer "Add" appends a `_tempId` row to `drafts[s.id]`.

- [ ] **Step 5: Update the existing e2e test** to the queue POST shape (do NOT weaken assertions). Run the full suite, expect the recorded count green.

- [ ] **Step 6: Run + typecheck + lint** — `npm test -- components/admin/seeding/__tests__/ && npx tsc --noEmit && npx eslint components/admin/seeding`.

- [ ] **Step 7: Commit**

```bash
git add components/admin/seeding/ components/admin/sections/registry/
git commit -m "feat(seeding): optimistic per-section batched save + shared poll in the Review step"
```

---

### Task 8: Docs

**Files:**
- Modify: `docs/features/seeding/architecture.md`, `docs/features/admin-ops/architecture.md`, `docs/tech-debt.md`

- [ ] **Step 1: Update architecture** — in `seeding.md` describe the new save flow (marked rows → `deriveOpsQueue` → `seed.ts action=save` with queue → server `buildWriteOps` → one job/section → `useSectionSaves`'s internal batched poll); in `admin-ops-modal.md` note the optimistic-editing pieces (`deriveOpsQueue`, `RowListEditor` soft-delete, `useSectionSaves`) Phase D reuses. Keep brief (docs SOP).

- [ ] **Step 2: Update tech-debt** — mark **"Seeding poll — chatty per-section status polling"** resolved (batch `?jobIds=` + one query in `useSectionSaves`, 1 request/tick). Note the legacy `seed-nomination`/`seed-page`/`topics`/`why-this-matters` per-section save routes are superseded by the unified `action=save` queue path (flag for deletion once no callers remain).

- [ ] **Step 3: Commit**

```bash
git add docs/features/seeding/architecture.md docs/features/admin-ops/architecture.md docs/tech-debt.md
git commit -m "docs(seeding): record Phase C optimistic+batched save and shared polling"
```

---

## Sub-feature: Prompt model persistence (added requirement)

Delineated from the review-step editing — these touch the Configure step / prompt management. Independent of Tasks 1–8.

### Task 9: Canonical `AI_MODELS` constant

**Files:**
- Create: `constants/aiModels.ts`
- Modify: `ops-runner/src/services/llm/providers/{claude,grok,openai}.ts` (import default from the constant)
- Modify: `ops-runner/src/shared.ts` (+ `ops-runner/tsconfig.json` `include` if needed — build-enforced per CLAUDE.md)
- Test: `constants/__tests__/aiModels.test.ts`, `ops-runner/src/__tests__/providers.defaultModel.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Provider = "claude" | "openai" | "grok";
  export const AI_MODELS: Record<Provider, { id: string; tier: string; label: string }[]>;
  export function modelsForProvider(p: Provider): { id: string; tier: string; label: string }[];
  export function defaultModelFor(p: Provider): string; // first entry = newest/most-capable
  ```
  **Authoritative Claude ids (from the claude-api catalog) — every *active* version per tier, cheap→expensive:**
  - claude: `{id:"claude-opus-4-8",tier:"opus"}`, `{id:"claude-opus-4-7",tier:"opus"}`, `{id:"claude-opus-4-6",tier:"opus"}`, `{id:"claude-sonnet-4-6",tier:"sonnet"}`, `{id:"claude-sonnet-4-5",tier:"sonnet"}`, `{id:"claude-haiku-4-5",tier:"haiku"}`. (Opus has 3 active versions; Sonnet 2; Haiku only 1 — do NOT pad with retired ids.) `defaultModelFor("claude") = "claude-opus-4-8"`.
  - openai: `gpt-5` / `gpt-5-mini` / `gpt-5-nano` (current codebase usage).
  - grok: start `grok-4`; confirm exact tier/version ids against the xAI SDK at implementation — do not guess silently.
  - Order each provider's array newest/most-capable first so `defaultModelFor` returns the right default.

- [ ] **Step 1: Failing test** — `defaultModelFor("claude") === "claude-opus-4-8"`; `modelsForProvider("openai")` has 3 tiers incl. `gpt-5-nano`; each entry has `id`/`tier`/`label`; the file imports nothing from app/worker.

- [ ] **Step 2: Run, expect FAIL** — `npx jest aiModels`.

- [ ] **Step 3: Implement** `constants/aiModels.ts` (plain const map + helpers). Keep `tier` labels stable.

- [ ] **Step 4: Collapse worker defaults** — replace each provider's `const DEFAULT_MODEL = "…"` with `defaultModelFor("claude"|"grok"|"openai")` imported via `ops-runner/src/shared.ts`. Add `providers.defaultModel.test.ts` asserting each provider default equals `defaultModelFor(...)`.

- [ ] **Step 5: Run** — `npx jest aiModels && cd ops-runner && npm run typecheck && npx jest providers.defaultModel`.

- [ ] **Step 6: Commit**

```bash
git add constants/aiModels.ts constants/__tests__/aiModels.test.ts ops-runner/src/services/llm/providers/ ops-runner/src/shared.ts ops-runner/src/__tests__/providers.defaultModel.test.ts ops-runner/tsconfig.json
git commit -m "feat(ai): canonical AI_MODELS constant (active versions per provider per tier); worker defaults import it"
```

### Task 10: Configure-step model selector + persist on prompt save

**Files:**
- Modify: `components/admin/seeding/steps/ConfigureStep.tsx` (styled Radix `Select` beside the provider tab-strip, from `modelsForProvider(draftProvider)`)
- Modify: `components/admin/seeding/useSeedingFlow.ts` (`EditState` gains `draftModel`; `handleSavePromptEdits` sends `model`)
- Modify: ai-prompts update client/route so `model` persists (confirm `pages/api/v2/admin/ai-prompts/*` + `hooks/queries/useAdminPrompts.ts` accept `model`)
- Test: `components/admin/seeding/__tests__/configureModel.test.tsx`

**Interfaces:**
- Consumes: `modelsForProvider`/`defaultModelFor` (Task 9).

- [ ] **Step 1: Failing test** — render Configure; a model `Select` shows the provider's tiers; changing provider repopulates models; saving calls the prompt-update with the selected `model`; default = stored `model` or `defaultModelFor(provider)`.

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement** — `draftModel` in `EditState` (default = stored prompt `model` or `defaultModelFor(draftProvider)`); render the Radix `Select` beside the provider strip, styled to match the modal/section components; on provider change reset `draftModel` to that provider's default; include `model` in the save payload. Confirm the ai-prompts update route persists `model` (add it if dropped).

- [ ] **Step 4: Run + typecheck + lint** — `npx jest configureModel && npx tsc --noEmit && npx eslint components/admin/seeding`.

- [ ] **Step 5: Commit**

```bash
git add components/admin/seeding/ pages/api/v2/admin/ai-prompts/ hooks/queries/useAdminPrompts.ts
git commit -m "feat(seeding): per-provider model selector in Configure; persist model on the prompt"
```

---

## Self-Review

**Spec coverage:**
- Optimistic edit model / soft-delete-restore / reorder → Task 5 (+ Task 7 wiring). ✓
- Marked rows + derived `OpsQueue` (no stateful editor hook) → Task 5. ✓
- Unified server save (`buildWriteOps`, client sends queue, attribution server-side) → Tasks 2,3 (tests assert client attribution ignored). ✓
- One job per dirty section → Tasks 3,6,7. ✓
- Shared batched poll, 1 request/tick, independent finalization, **no separate poll hook** → Task 4 + Task 6 (internal query). ✓
- ops-runner full CRUD for insert-only tables → Task 1. ✓
- One new hook (`useSectionSaves`); drop runSave sandwich → Task 6. ✓
- Docs + chatty-poll tech-debt resolved → Task 8. ✓
- Prompt model persistence: `AI_MODELS` (active versions per tier; worker defaults collapse) → Task 9; Configure Radix `Select` + persist `model` → Task 10. ✓

**Placeholder scan:** Task 5 Step 1 has full test assertions. All code steps carry concrete code or exact edits. Grok tier ids are flagged for implementation-time confirmation (not guessed), not a vague requirement.

**Type consistency:** `OpsQueue<T>` (`{inserts,updates,deletes}`), `deriveOpsQueue(originals,rows,opts?)→OpsQueue`, `buildWriteOps(queue,ctx)→WriteOp[]`, `JobState`, `useSectionSaves(token)→{submit,statusBySection,isSaving,allDone,reset}`, `AI_MODELS`/`modelsForProvider`/`defaultModelFor` are consistent across tasks. `WriteOp` matches `services/opsRunner/client.ts`.

**Open verification during implementation:** Task 2 — factor insert mapping from each `formatRows` without changing seeded columns; Task 5 — confirm `RowListEditor` overlay classes against the file; Task 7 — keep the e2e assertions strong while migrating to the queue POST shape; Task 9 — confirm Grok tier ids.
