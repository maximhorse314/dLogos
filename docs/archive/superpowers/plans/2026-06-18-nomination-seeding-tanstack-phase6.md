# Nomination-seeding TanStack Migration (Phase 6) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate the nomination-seeding generate/save data layer from imperative `fetch` + `Promise.allSettled`/`pollJob` to TanStack Query via a reusable, op-agnostic batch-jobs primitive + a thin seeding wrapper.

**Architecture:** A generic `useBatchJobs` primitive holds per-item job status in a local `useReducer` and runs fan-out tasks inside a `useMutation` (await-all); a thin `useSeedRunner` wrapper builds generate/save tasks over `seedClient` and composes the existing `{generate, apply}` UI shape. `useSeedingFlow` keeps drafts/step/selection in React state and re-exposes `sectionState`/`isSaving` from the runner. The query cache is used only for mutation keys; transient status is NOT stored in the cache.

**Tech Stack:** Next.js (Pages Router) + TypeScript, `@tanstack/react-query` v5, Jest + `@testing-library/react`, `sonner` toasts.

## Global Constraints

- **Gate every commit on:** `npm run build` && `npx tsc --noEmit` && `npx jest`. App jest baseline = **4 failed suites / 4 tests** (pre-existing, unrelated: `NominationSignForm.vote`, `useNominationSignatures`, `useTopicEngagement`, `speakers/getServerSideProps`). **No new failures.**
- **No worker changes** this phase → do **not** run/modify `ops-runner`. No migration, no new env var, no shared contract file, no Railway change.
- **TanStack Query is the data-fetching standard; add no new SWR.** Centralize query keys in `lib/queryKeys.ts`.
- **Never** `import "server-only"` in Pages-Router-reachable code.
- The query cache stores only mutation keys + (optional) invalidation targets — **not** job status (status lives in the primitive's reducer).
- Remote is `dLogos`; **the human pushes branches / opens PRs.** Single PR for the phase.
- Branch: `feature/nomination-seeding-tanstack-phase-6` (already created off Phase-5 head).

---

## File Structure

- `lib/queryKeys.ts` — **modify**: add the `seedingKeys` factory (mutation keys only).
- `hooks/queries/useBatchJobs.ts` — **create**: generic batch-jobs primitive (reducer status + `useMutation` fan-out).
- `hooks/queries/useSeedRunner.ts` — **create**: seeding wrapper over `useBatchJobs` + `seedClient`.
- `components/admin/manage/SeedingModal/seedClient.ts` — **modify**: `SeedError` carrying user-facing `message` + dev `detail`; throw it on all failure paths.
- `components/admin/manage/SeedingModal/useSeedingFlow.ts` — **modify**: rewire generate/save to the runner; drop the local `sectionState`/`isSaving` state and `updateGenerate`/`updateApply`; toasts surface `message`.
- Tests: `lib/__tests__/queryKeys.test.ts`, `hooks/queries/__tests__/useBatchJobs.test.tsx`, `hooks/queries/__tests__/useSeedRunner.test.tsx` (create); `components/admin/manage/SeedingModal/__tests__/{seedClient,useSeedingFlow,seedingFlow.e2e}.test.tsx?` (modify).
- Docs: `docs/features/admin-ops/architecture.md` (create), `docs/README.md`, `docs/features/seeding/architecture.md`, `CLAUDE.md`, `docs/tech-debt.md` (modify).

---

### Task 1: `seedingKeys` query-key factory

**Files:**
- Modify: `lib/queryKeys.ts` (append after `adminPromptKeys`)
- Test: `lib/__tests__/queryKeys.test.ts` (create)

**Interfaces:**
- Produces: `seedingKeys.all: readonly ['admin','seeding']`; `seedingKeys.batch(surface: string): readonly ['admin','seeding','batch', string]`.

- [ ] **Step 1: Write the failing test**

```ts
// lib/__tests__/queryKeys.test.ts
import { seedingKeys } from "@/lib/queryKeys";

describe("seedingKeys", () => {
  it("exposes a stable root", () => {
    expect(seedingKeys.all).toEqual(["admin", "seeding"]);
  });
  it("builds a per-surface batch mutation key", () => {
    expect(seedingKeys.batch("nomination")).toEqual(["admin", "seeding", "batch", "nomination"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest lib/__tests__/queryKeys.test.ts`
Expected: FAIL — `seedingKeys` is not exported.

- [ ] **Step 3: Add the factory**

```ts
// lib/queryKeys.ts — append at end of file
export const seedingKeys = {
  all: ["admin", "seeding"] as const,
  // Batch mutation key for a surface ('nomination' | 'podcast' | …). Op type
  // ('generate' | 'save') is distinguished by the runner's reducer, not the key,
  // because one useMutation carries one static key. Future admin ops add their own.
  batch: (surface: string) => ["admin", "seeding", "batch", surface] as const,
} as const;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest lib/__tests__/queryKeys.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Gate + commit**

```bash
npx tsc --noEmit && npx jest lib/__tests__/queryKeys.test.ts
git add lib/queryKeys.ts lib/__tests__/queryKeys.test.ts
git commit -m "feat(seed): add seedingKeys query-key factory (Phase 6)"
```

---

### Task 2: `seedClient` envelope conformance (`SeedError`)

**Files:**
- Modify: `components/admin/manage/SeedingModal/seedClient.ts`
- Test: `components/admin/manage/SeedingModal/__tests__/seedClient.test.ts`

**Interfaces:**
- Produces: `class SeedError extends Error { detail: string }`. `submitGenerate`/`submitSave`/`pollJob` signatures unchanged, but throw `SeedError` (user-facing `message` + dev `detail`) on every failure path.
- Consumes: nothing new.

- [ ] **Step 1: Update + add failing tests**

Replace the `pollJob` "throws with the worker error when the job fails" test and add envelope tests:

```ts
// components/admin/manage/SeedingModal/__tests__/seedClient.test.ts
import { submitGenerate, submitSave, pollJob, SeedError } from "../seedClient";
// ...existing mockFetch/ok/ctx/beforeEach unchanged...

const fail = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });

describe("envelope conformance", () => {
  it("postSeed throws a SeedError carrying message (user) + error (detail)", async () => {
    mockFetch.mockResolvedValueOnce(
      fail(400, { success: false, message: "Couldn't start seeding.", error: "BAD_INPUT" }),
    );
    await expect(submitGenerate("catalysts", ctx, "tok")).rejects.toMatchObject({
      message: "Couldn't start seeding.",
      detail: "BAD_INPUT",
    });
  });

  it("pollJob job-failure keeps the worker error as detail, generic user message", async () => {
    mockFetch.mockResolvedValueOnce(ok({ status: "failed", error: "boom" }));
    const err = await pollJob("job-1", "tok", { intervalMs: 1, timeoutMs: 1000 }).catch((e) => e);
    expect(err).toBeInstanceOf(SeedError);
    expect((err as SeedError).detail).toBe("boom");
    expect((err as SeedError).message).not.toBe("boom"); // user-facing, not the raw error
  });

  it("falls back to a generic message on a malformed envelope", async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 500, json: async () => { throw new Error("nope"); } });
    await expect(submitGenerate("catalysts", ctx, "tok")).rejects.toMatchObject({ detail: expect.any(String) });
  });
});
```

Delete the now-superseded test case `it("throws with the worker error when the job fails", ...)` (its `rejects.toThrow("boom")` is replaced by the detail assertion above).

- [ ] **Step 2: Run to verify failure**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/seedClient.test.ts`
Expected: FAIL — `SeedError` not exported; failure paths still throw plain `Error`.

- [ ] **Step 3: Implement**

```ts
// components/admin/manage/SeedingModal/seedClient.ts — replace the body below the header comment
export type SeedClientContext = { podcast_id: string; x_handle: string };

const DEFAULT_INTERVAL_MS = 1500;
const DEFAULT_TIMEOUT_MS = 120_000;
const GENERIC_MESSAGE = "Something went wrong. Please try again.";

/** Error carrying a user-facing `message` (for toasts) and a developer-facing
 *  `detail` (for the Copy action / logs) — the {success,data,message,error} split. */
export class SeedError extends Error {
  detail: string;
  constructor(message: string, detail: string) {
    super(message);
    this.name = "SeedError";
    this.detail = detail;
  }
}

type JobLifecycle = "queued" | "running" | "succeeded" | "failed";
interface JobStatus {
  status: JobLifecycle;
  result?: unknown;
  error?: string | null;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function postSeed(body: Record<string, unknown>, accessToken: string): Promise<string> {
  const res = await fetch("/api/v2/admin/seed", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(body),
  });
  const json = await readJson(res);
  if (!res.ok || !json.success) {
    throw new SeedError(
      (json.message as string) || GENERIC_MESSAGE,
      (json.error as string) || `HTTP ${res.status}`,
    );
  }
  const jobId = (json.data as { jobId?: string } | undefined)?.jobId;
  if (!jobId) throw new SeedError(GENERIC_MESSAGE, "seed submit returned no jobId");
  return jobId;
}

export function submitGenerate(
  sectionId: string,
  context: SeedClientContext,
  accessToken: string,
  providerOverride?: string,
): Promise<string> {
  return postSeed(
    { action: "generate", section_id: sectionId, context, ...(providerOverride ? { providerOverride } : {}) },
    accessToken,
  );
}

export function submitSave(
  sectionId: string,
  data: unknown,
  context: SeedClientContext,
  accessToken: string,
  postAsDlogos?: boolean,
): Promise<string> {
  return postSeed(
    { action: "save", section_id: sectionId, data, context, ...(typeof postAsDlogos === "boolean" ? { postAsDlogos } : {}) },
    accessToken,
  );
}

export async function pollJob(
  jobId: string,
  accessToken: string,
  opts: { intervalMs?: number; timeoutMs?: number } = {},
): Promise<unknown> {
  const intervalMs = opts.intervalMs ?? DEFAULT_INTERVAL_MS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const res = await fetch(`/api/v2/admin/seed?jobId=${encodeURIComponent(jobId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const json = await readJson(res);
    if (!res.ok || !json.success) {
      throw new SeedError(
        (json.message as string) || GENERIC_MESSAGE,
        (json.error as string) || `HTTP ${res.status}`,
      );
    }
    const status = json.data as JobStatus;
    if (status.status === "succeeded") return status.result;
    if (status.status === "failed") {
      throw new SeedError("Seeding failed. Please try again.", status.error || "Seeding job failed");
    }
    if (Date.now() > deadline) {
      throw new SeedError("Seeding timed out. Please try again.", "Seeding job timed out");
    }
    await sleep(intervalMs);
  }
}
```

(The existing "throws on timeout" test asserts `/timed out/i` — still passes against `"Seeding timed out. Please try again."`.)

- [ ] **Step 4: Run to verify pass**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/seedClient.test.ts`
Expected: PASS (all cases).

- [ ] **Step 5: Gate + commit**

```bash
npx tsc --noEmit && npx jest components/admin/manage/SeedingModal/__tests__/seedClient.test.ts
git add components/admin/manage/SeedingModal/seedClient.ts components/admin/manage/SeedingModal/__tests__/seedClient.test.ts
git commit -m "fix(seed): seedClient surfaces user-facing message + dev detail (SeedError, Phase 6)"
```

---

### Task 3: `useBatchJobs` generic primitive

**Files:**
- Create: `hooks/queries/useBatchJobs.ts`
- Test: `hooks/queries/__tests__/useBatchJobs.test.tsx`

**Interfaces:**
- Consumes: `@tanstack/react-query` `useMutation`, `QueryKey`.
- Produces:
  - `type JobStatus<T> = {kind:'idle'} | {kind:'running'} | {kind:'done'; result:T} | {kind:'error'; message:string; detail?:string}`
  - `type BatchTask<T> = { key: string; run: () => Promise<T> }`
  - `type BatchOutcome<T> = { key:string; ok:true; result:T } | { key:string; ok:false; error:string; detail?:string }`
  - `useBatchJobs(opts:{ mutationKey: QueryKey }): { runBatch<T>(opType, tasks: BatchTask<T>[]): Promise<BatchOutcome<T>[]>; status(opType, itemKey): JobStatus; isRunning(opType): boolean; setStatus(opType, itemKey, status: JobStatus): void; reset(opType?): void }`

- [ ] **Step 1: Write the failing test**

```tsx
// hooks/queries/__tests__/useBatchJobs.test.tsx
import React from "react";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useBatchJobs } from "../useBatchJobs";

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: qc }, children);
}
const opts = { mutationKey: ["test", "batch"] as const };

it("runs tasks and moves each to done", async () => {
  const { result } = renderHook(() => useBatchJobs(opts), { wrapper: makeWrapper() });
  let outcomes: unknown;
  await act(async () => {
    outcomes = await result.current.runBatch("op", [
      { key: "a", run: async () => 1 },
      { key: "b", run: async () => 2 },
    ]);
  });
  expect(outcomes).toEqual([
    { key: "a", ok: true, result: 1 },
    { key: "b", ok: true, result: 2 },
  ]);
  expect(result.current.status("op", "a")).toEqual({ kind: "done", result: 1 });
});

it("captures a failure (message + detail) without aborting siblings", async () => {
  const { result } = renderHook(() => useBatchJobs(opts), { wrapper: makeWrapper() });
  let outcomes: any;
  await act(async () => {
    outcomes = await result.current.runBatch("op", [
      { key: "a", run: async () => { const e: any = new Error("nope"); e.detail = "DEV"; throw e; } },
      { key: "b", run: async () => 2 },
    ]);
  });
  expect(outcomes[0]).toEqual({ key: "a", ok: false, error: "nope", detail: "DEV" });
  expect(outcomes[1]).toEqual({ key: "b", ok: true, result: 2 });
  expect(result.current.status("op", "a")).toMatchObject({ kind: "error", message: "nope", detail: "DEV" });
});

it("isRunning true during flight, false after; reset clears", async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  const { result } = renderHook(() => useBatchJobs(opts), { wrapper: makeWrapper() });
  let p: Promise<unknown> = Promise.resolve();
  act(() => { p = result.current.runBatch("op", [{ key: "a", run: async () => { await gate; return 1; } }]); });
  await waitFor(() => expect(result.current.isRunning("op")).toBe(true));
  await act(async () => { release(); await p; });
  expect(result.current.isRunning("op")).toBe(false);
  act(() => { result.current.reset("op"); });
  expect(result.current.status("op", "a")).toEqual({ kind: "idle" });
});

it("setStatus writes a status directly", () => {
  const { result } = renderHook(() => useBatchJobs(opts), { wrapper: makeWrapper() });
  act(() => { result.current.setStatus("op", "a", { kind: "done", result: { rows: [] } }); });
  expect(result.current.status("op", "a")).toEqual({ kind: "done", result: { rows: [] } });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx jest hooks/queries/__tests__/useBatchJobs.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```ts
// hooks/queries/useBatchJobs.ts
import { useCallback, useReducer } from "react";
import { useMutation, type QueryKey } from "@tanstack/react-query";

export type JobStatus<T = unknown> =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "done"; result: T }
  | { kind: "error"; message: string; detail?: string };

export type BatchTask<T> = { key: string; run: () => Promise<T> };
export type BatchOutcome<T = unknown> =
  | { key: string; ok: true; result: T }
  | { key: string; ok: false; error: string; detail?: string };

const IDLE: JobStatus = { kind: "idle" };
const slot = (op: string, key: string) => `${op}:${key}`;

type State = Record<string, JobStatus>;
type Action =
  | { type: "set"; op: string; key: string; status: JobStatus }
  | { type: "reset"; op?: string };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "set":
      return { ...state, [slot(action.op, action.key)]: action.status };
    case "reset": {
      if (!action.op) return {};
      const next: State = {};
      for (const k of Object.keys(state)) if (!k.startsWith(`${action.op}:`)) next[k] = state[k];
      return next;
    }
    default:
      return state;
  }
}

function messageDetail(e: unknown): { message: string; detail?: string } {
  if (e instanceof Error) {
    const detail = (e as { detail?: unknown }).detail;
    return { message: e.message, detail: typeof detail === "string" ? detail : undefined };
  }
  return { message: "Something went wrong. Please try again." };
}

/**
 * Generic batch-jobs primitive: runs N labelled async tasks concurrently, tracks
 * per-(op,item) status in a local reducer (transient UI state — NOT the query
 * cache), and awaits all. Transport-agnostic: a task's `run` may submit→poll,
 * POST, or DELETE. The reusable substrate for any admin op (seeding wraps it).
 */
export function useBatchJobs(opts: { mutationKey: QueryKey }) {
  const [state, dispatch] = useReducer(reducer, {});

  const mutation = useMutation({
    mutationKey: opts.mutationKey,
    mutationFn: async ({ opType, tasks }: { opType: string; tasks: BatchTask<unknown>[] }) =>
      // Each task catches its own error, so Promise.all never rejects → allSettled semantics.
      Promise.all(
        tasks.map(async (t): Promise<BatchOutcome> => {
          dispatch({ type: "set", op: opType, key: t.key, status: { kind: "running" } });
          try {
            const result = await t.run();
            dispatch({ type: "set", op: opType, key: t.key, status: { kind: "done", result } });
            return { key: t.key, ok: true, result };
          } catch (e) {
            const { message, detail } = messageDetail(e);
            dispatch({ type: "set", op: opType, key: t.key, status: { kind: "error", message, detail } });
            return { key: t.key, ok: false, error: message, detail };
          }
        }),
      ),
  });

  const runBatch = useCallback(
    <T,>(opType: string, tasks: BatchTask<T>[]): Promise<BatchOutcome<T>[]> =>
      mutation.mutateAsync({ opType, tasks }) as Promise<BatchOutcome<T>[]>,
    [mutation],
  );

  const status = useCallback(
    (opType: string, itemKey: string): JobStatus => state[slot(opType, itemKey)] ?? IDLE,
    [state],
  );

  const isRunning = useCallback(
    (opType: string): boolean =>
      Object.entries(state).some(([k, v]) => k.startsWith(`${opType}:`) && v.kind === "running"),
    [state],
  );

  const setStatus = useCallback(
    (opType: string, itemKey: string, s: JobStatus) => dispatch({ type: "set", op: opType, key: itemKey, status: s }),
    [],
  );

  const reset = useCallback((opType?: string) => dispatch({ type: "reset", op: opType }), []);

  return { runBatch, status, isRunning, setStatus, reset };
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx jest hooks/queries/__tests__/useBatchJobs.test.tsx`
Expected: PASS (4 tests).

- [ ] **Step 5: Gate + commit**

```bash
npx tsc --noEmit && npx jest hooks/queries/__tests__/useBatchJobs.test.tsx
git add hooks/queries/useBatchJobs.ts hooks/queries/__tests__/useBatchJobs.test.tsx
git commit -m "feat(seed): useBatchJobs generic batch-jobs primitive (Phase 6)"
```

---

### Task 4: `useSeedRunner` seeding wrapper

**Files:**
- Create: `hooks/queries/useSeedRunner.ts`
- Test: `hooks/queries/__tests__/useSeedRunner.test.tsx`

**Interfaces:**
- Consumes: `useBatchJobs` (Task 3); `seedingKeys` (Task 1); `submitGenerate`/`submitSave`/`pollJob` (Task 2); `SectionRuntimeState`/`GenerateStatus`/`ApplyStatus`/`Surface` from `components/admin/manage/types`; `SeedClientContext` from `seedClient`.
- Produces:
  - `type GenerateTask = { sectionId: string; ctx: SeedClientContext; accessToken: string; providerOverride?: string }`
  - `type SaveTask = { sectionId: string; data: unknown; ctx: SeedClientContext; accessToken: string; postAsDlogos?: boolean }`
  - `useSeedRunner(opts:{ surface: Surface; sectionIds: string[]; resultToRows:(sectionId,result)=>unknown[] }): { jobs: Record<string, SectionRuntimeState>; runGenerate(tasks: GenerateTask[]): Promise<BatchOutcome<{rows:unknown[]}>[]>; runSave(tasks: SaveTask[]): Promise<BatchOutcome<{itemsCreated:number}>[]>; isGenerating: boolean; isSaving: boolean; markGenerated(sectionId, rows): void; resetJobs(): void }`

- [ ] **Step 1: Write the failing test**

```tsx
// hooks/queries/__tests__/useSeedRunner.test.tsx
import React from "react";
import { renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSeedRunner } from "../useSeedRunner";
import { submitGenerate, submitSave, pollJob } from "@/components/admin/manage/SeedingModal/seedClient";

jest.mock("@/components/admin/manage/SeedingModal/seedClient", () => ({
  submitGenerate: jest.fn(async () => "gen-1"),
  submitSave: jest.fn(async () => "save-1"),
  pollJob: jest.fn(),
}));

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: qc }, children);
}
const ctx = { podcast_id: "p1", x_handle: "@n" };
const opts = {
  surface: "nomination" as const,
  sectionIds: ["catalysts"],
  resultToRows: (_id: string, r: unknown) => (r as { catalysts?: unknown[] }).catalysts ?? [],
};

beforeEach(() => {
  (pollJob as jest.Mock).mockImplementation(async (jobId: string) =>
    jobId.startsWith("gen") ? { catalysts: [{ name: "Jo" }] } : { results: [{ items_affected: 3 }] },
  );
});

it("runGenerate composes a ready generate job with rows", async () => {
  const { result } = renderHook(() => useSeedRunner(opts), { wrapper: makeWrapper() });
  let out: any;
  await act(async () => { out = await result.current.runGenerate([{ sectionId: "catalysts", ctx, accessToken: "tok" }]); });
  expect(submitGenerate).toHaveBeenCalledWith("catalysts", ctx, "tok", undefined);
  expect(out[0]).toMatchObject({ key: "catalysts", ok: true });
  expect(result.current.jobs.catalysts.generate).toEqual({ kind: "ready", rows: [{ name: "Jo" }] });
});

it("runSave composes a done apply job with itemsCreated", async () => {
  const { result } = renderHook(() => useSeedRunner(opts), { wrapper: makeWrapper() });
  await act(async () => {
    await result.current.runSave([{ sectionId: "catalysts", data: { catalysts: [] }, ctx, accessToken: "tok", postAsDlogos: true }]);
  });
  expect(submitSave).toHaveBeenCalledWith("catalysts", { catalysts: [] }, ctx, "tok", true);
  expect(result.current.jobs.catalysts.apply).toEqual({ kind: "done", itemsCreated: 3 });
});

it("markGenerated flips a section to ready", () => {
  const { result } = renderHook(() => useSeedRunner(opts), { wrapper: makeWrapper() });
  act(() => { result.current.markGenerated("catalysts", []); });
  expect(result.current.jobs.catalysts.generate).toEqual({ kind: "ready", rows: [] });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx jest hooks/queries/__tests__/useSeedRunner.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```ts
// hooks/queries/useSeedRunner.ts
import { useCallback } from "react";
import { useBatchJobs, type BatchOutcome, type JobStatus } from "@/hooks/queries/useBatchJobs";
import { seedingKeys } from "@/lib/queryKeys";
import {
  submitGenerate, submitSave, pollJob, type SeedClientContext,
} from "@/components/admin/manage/SeedingModal/seedClient";
import type { SectionRuntimeState, GenerateStatus, ApplyStatus, Surface } from "@/components/admin/manage/types";

export type GenerateTask = { sectionId: string; ctx: SeedClientContext; accessToken: string; providerOverride?: string };
export type SaveTask = { sectionId: string; data: unknown; ctx: SeedClientContext; accessToken: string; postAsDlogos?: boolean };

type GenResult = { rows: unknown[] };
type SaveResult = { itemsCreated: number };

function toGenerate(s: JobStatus): GenerateStatus {
  switch (s.kind) {
    case "idle": return { kind: "idle" };
    case "running": return { kind: "running" };
    case "done": return { kind: "ready", rows: (s.result as GenResult).rows };
    case "error": return { kind: "error", message: s.message };
  }
}
function toApply(s: JobStatus): ApplyStatus {
  switch (s.kind) {
    case "idle": return { kind: "idle" };
    case "running": return { kind: "running" };
    case "done": return { kind: "done", itemsCreated: (s.result as SaveResult).itemsCreated };
    case "error": return { kind: "error", message: s.message };
  }
}

/**
 * Seeding wrapper over useBatchJobs: builds generate/save tasks via seedClient
 * (submit→poll) and composes the existing { generate, apply } UI shape per section.
 * A future admin op writes its own thin wrapper over useBatchJobs the same way.
 */
export function useSeedRunner(opts: {
  surface: Surface;
  sectionIds: string[];
  resultToRows: (sectionId: string, result: unknown) => unknown[];
}) {
  const batch = useBatchJobs({ mutationKey: seedingKeys.batch(opts.surface) });
  const { resultToRows } = opts;

  // Composed, reducer-derived per-section status (recomputed each render — cheap).
  const jobs: Record<string, SectionRuntimeState> = {};
  for (const id of opts.sectionIds) {
    jobs[id] = { generate: toGenerate(batch.status("generate", id)), apply: toApply(batch.status("save", id)) };
  }

  // NOTE: depend on the STABLE primitive members (batch.runBatch / batch.setStatus /
  // batch.reset), NOT the whole `batch` object (a new literal each render). batch.reset
  // and batch.setStatus are useCallback([])-stable, so resetJobs/markGenerated are stable
  // — required because useSeedingFlow puts resetJobs in a mount useEffect (Task 5); a
  // dep on the whole `batch` would make resetJobs change every render → infinite loop /
  // mid-run status wipe.
  const { runBatch, setStatus, reset } = batch;

  const runGenerate = useCallback(
    (tasks: GenerateTask[]): Promise<BatchOutcome<GenResult>[]> =>
      runBatch<GenResult>("generate", tasks.map((t) => ({
        key: t.sectionId,
        run: async () => {
          const jobId = await submitGenerate(t.sectionId, t.ctx, t.accessToken, t.providerOverride);
          const result = await pollJob(jobId, t.accessToken);
          return { rows: resultToRows(t.sectionId, result) };
        },
      }))),
    [runBatch, resultToRows],
  );

  const runSave = useCallback(
    (tasks: SaveTask[]): Promise<BatchOutcome<SaveResult>[]> =>
      runBatch<SaveResult>("save", tasks.map((t) => ({
        key: t.sectionId,
        run: async () => {
          const jobId = await submitSave(t.sectionId, t.data, t.ctx, t.accessToken, t.postAsDlogos);
          const result = await pollJob(jobId, t.accessToken);
          const itemsCreated =
            (result as { results?: Array<{ items_affected?: number }> })?.results?.[0]?.items_affected ?? 0;
          return { itemsCreated };
        },
      }))),
    [runBatch],
  );

  const markGenerated = useCallback(
    (sectionId: string, rows: unknown[]) =>
      setStatus("generate", sectionId, { kind: "done", result: { rows } }),
    [setStatus],
  );

  const resetJobs = useCallback(() => reset(), [reset]);

  return {
    jobs,
    runGenerate,
    runSave,
    isGenerating: batch.isRunning("generate"),
    isSaving: batch.isRunning("save"),
    markGenerated,
    resetJobs,
  };
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx jest hooks/queries/__tests__/useSeedRunner.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Gate + commit**

```bash
npx tsc --noEmit && npx jest hooks/queries/__tests__/useSeedRunner.test.tsx
git add hooks/queries/useSeedRunner.ts hooks/queries/__tests__/useSeedRunner.test.tsx
git commit -m "feat(seed): useSeedRunner wrapper over useBatchJobs (Phase 6)"
```

---

### Task 5: Rewire `useSeedingFlow` to the runner

**Files:**
- Modify: `components/admin/manage/SeedingModal/useSeedingFlow.ts`
- Modify: `components/admin/manage/SeedingModal/__tests__/useSeedingFlow.test.tsx`
- Modify: `components/admin/manage/SeedingModal/__tests__/seedingFlow.e2e.test.tsx`

**Interfaces:**
- Consumes: `useSeedRunner` (Task 4). The returned hook surface is unchanged for consumers (`sectionState`, `drafts`, `runAllGenerate`, `runAllApply`, `isSaving`, `handleFooterAdd`, `reviewableCount`, `savedCount`, `failedCount`, etc. all still present).

- [ ] **Step 1: Add `QueryClientProvider` wrapper to the two existing flow tests (they fail without it once `useMutation` is in the chain)**

In **both** `__tests__/useSeedingFlow.test.tsx` and `__tests__/seedingFlow.e2e.test.tsx`, add at the top (after imports):

```tsx
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: qc }, children);
}
```

Then change every `renderHook(() => useSeedingFlow(...))` call to pass the wrapper, e.g.:

```tsx
const { result } = renderHook(() => useSeedingFlow(props), { wrapper: makeWrapper() });
```

(Lines to update — `useSeedingFlow.test.tsx`: the three `renderHook` calls at ~28, ~41, ~63; `seedingFlow.e2e.test.tsx`: the one at ~54.)

- [ ] **Step 2: Add a close-gate regression test to `useSeedingFlow.test.tsx`**

```tsx
it("blocks close while generating, unblocks after save completes", async () => {
  mockFetch
    .mockResolvedValueOnce(ok({ jobId: "g1", deduped: false }))
    .mockResolvedValueOnce(ok({ status: "succeeded", result: {
      catalysts: [{ name: "Jo", comment: "aligned", descriptor: "", social_url: "", image_url: "" }],
    } }))
    .mockResolvedValueOnce(ok({ jobId: "s1", deduped: false }))
    .mockResolvedValueOnce(ok({ status: "succeeded", result: { results: [{ items_affected: 1 }] } }));
  const { result } = renderHook(() => useSeedingFlow(props), { wrapper: makeWrapper() });
  expect(result.current.closeBlocked).toBe(false);
  await act(async () => { await result.current.runAllGenerate(); });
  // generate initiated → close stays blocked until save completes
  expect(result.current.closeBlocked).toBe(true);
  await act(async () => { await result.current.runAllApply(); });
  await waitFor(() => expect(result.current.saveCompleted).toBe(true));
  expect(result.current.closeBlocked).toBe(false);
});
```

- [ ] **Step 3: Run the two flow tests to verify they FAIL (no provider / not-yet-rewired)**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/useSeedingFlow.test.tsx components/admin/manage/SeedingModal/__tests__/seedingFlow.e2e.test.tsx`
Expected: FAIL — `No QueryClient set` (provider) and/or the new close-gate test, until the rewire lands.

- [ ] **Step 4: Rewire the hook**

In `components/admin/manage/SeedingModal/useSeedingFlow.ts`:

(a) **Imports** — replace the direct seedClient import with the runner; keep `getAdapter`:

```ts
// REMOVE:
// import { submitGenerate, submitSave, pollJob } from '@/components/admin/manage/SeedingModal/seedClient';
// ADD:
import { useSeedRunner } from '@/hooks/queries/useSeedRunner';
```

(b) **Construct the runner** (place near the top of the hook body, after `sections` is defined):

```ts
const runner = useSeedRunner({
  surface: props.surface,
  sectionIds: useMemo(() => sections.map((s) => s.id), [sections]),
  resultToRows: useCallback((id: string, r: unknown) => getAdapter(id).resultToRows(r), []),
});
```

(c) **Remove** the local `sectionState` state and its helpers, and the `isSaving` state:

```ts
// REMOVE these:
//   const [sectionState, setSectionState] = useState<Record<string, SectionRuntimeState>>(() => initialSectionState(sections));
//   const [isSaving, setIsSaving] = useState(false);
//   const updateGenerate = useCallback(...)   // both
//   const updateApply = useCallback(...)
//   the initialSectionState helper (now unused)
// ADD (derive from the runner):
const sectionState = runner.jobs;
const isSaving = runner.isSaving;
```

(d) **Reset on mount** (replaces the old `useState` initializer):

```ts
// eslint-disable-next-line react-hooks/exhaustive-deps
useEffect(() => { runner.resetJobs(); }, [runner.resetJobs]);
```

(e) **Replace `runGenerate` + `runAllGenerate`** with a single runner-driven `runAllGenerate` (delete the old standalone `runGenerate`):

```ts
const runAllGenerate = useCallback(async () => {
  if (!accessToken) { toast.error('Not authenticated'); return; }
  setHasInitiatedGenerate(true);
  setStep(2);
  const targets = sections.filter((s) => selected.has(s.id));
  const ctx = { podcast_id: props.context.podcast_id, x_handle: String(props.context.x_handle ?? '') };
  const outcomes = await runner.runGenerate(targets.map((s) => ({ sectionId: s.id, ctx, accessToken })));
  setDrafts((prev) => {
    const next = { ...prev };
    for (const o of outcomes) if (o.ok) next[o.key] = o.result.rows;
    return next;
  });
  for (const o of outcomes) {
    if (!o.ok) {
      const label = sections.find((s) => s.id === o.key)?.label ?? o.key;
      toast.error(`${label}: ${o.error}`, {
        action: { label: 'Copy', onClick: () => navigator.clipboard?.writeText(o.detail ?? o.error) },
      });
    }
  }
  setReviewOpenIds(targets.map((s) => s.id));
  setStep(3);
}, [accessToken, sections, selected, props.context.podcast_id, props.context.x_handle, runner.runGenerate]);
```

(Depend on the stable `runner.runGenerate`, not the whole `runner` object.)

(f) **Replace `runAllApply`** (drop `setIsSaving`; use runner + outcomes):

```ts
const runAllApply = useCallback(async () => {
  if (!accessToken) return;
  setSaveCompleted(false);
  setReviewOpenIds([]);
  const ctx = { podcast_id: props.context.podcast_id, x_handle: String(props.context.x_handle ?? '') };
  const targets = sections.filter(
    (s) => selected.has(s.id) && sectionState[s.id]?.generate.kind === 'ready',
  );
  if (targets.length === 0) { toast('Nothing to save'); return; }
  const outcomes = await runner.runSave(targets.map((s) => ({
    sectionId: s.id,
    data: getAdapter(s.id).rowsToData(drafts[s.id] ?? []),
    ctx,
    accessToken,
    postAsDlogos: postAsDlogos[s.id] !== false,
  })));
  for (const o of outcomes) {
    if (!o.ok) {
      const label = sections.find((s) => s.id === o.key)?.label ?? o.key;
      toast.error(`${label}: ${o.error}`, {
        action: { label: 'Copy', onClick: () => navigator.clipboard?.writeText(o.detail ?? o.error) },
      });
    }
  }
  if (outcomes.every((o) => o.ok)) toast.success('Seeding complete');
  setSaveCompleted(true);
}, [accessToken, sections, selected, sectionState, drafts, postAsDlogos, props.context.podcast_id, props.context.x_handle, runner.runSave]);
```

(Depend on the stable `runner.runSave`, not the whole `runner` object.)

(g) **Update `handleFooterAdd`** to flip a section to ready via the runner (replaces `updateGenerate(...)`):

```ts
const handleFooterAdd = useCallback((s: ManageSection, apply: (current: unknown[], ctx: ModalContext) => unknown[]) => {
  setDrafts((prev) => ({ ...prev, [s.id]: apply(prev[s.id] ?? [], props.context) }));
  if (sectionState[s.id]?.generate.kind !== 'ready') {
    runner.markGenerated(s.id, []);
  }
}, [props.context, sectionState, runner.markGenerated]);
```

(Depend on the stable `runner.markGenerated`, not the whole `runner` object. The mount-reset effect in step (d) depends on the stable `runner.resetJobs`, so it runs once — not every render.)

(h) Leave **unchanged**: `drafts`, `step`, `selected`, `postAsDlogos`, `reviewOpenIds`, `saveCompleted`, `hasInitiatedGenerate`, `closeBlocked`/`closeBlockedMessage`, `handleClose`/`handleShellClose` (reload), `savedCount`/`failedCount`/`reviewableCount` (they already read `sectionState`), the prompt-editor block (Phase 5), `sectionInputs`, the commented Phase-7 paste blocks, and the hook's `return { ... }` object (same field names). Remove the now-unused `SectionRuntimeState` import only if TypeScript flags it as unused.

- [ ] **Step 5: Run the flow tests to verify they PASS**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/useSeedingFlow.test.tsx components/admin/manage/SeedingModal/__tests__/seedingFlow.e2e.test.tsx`
Expected: PASS (existing assertions on `sectionState`/`drafts`/save body unchanged + new close-gate test).

- [ ] **Step 6: Full gate**

Run: `npm run build && npx tsc --noEmit && npx jest`
Expected: build ✓, tsc ✓, jest = **4 failed / 4 tests** baseline (no new failures).

- [ ] **Step 7: Commit**

```bash
git add components/admin/manage/SeedingModal/useSeedingFlow.ts components/admin/manage/SeedingModal/__tests__/useSeedingFlow.test.tsx components/admin/manage/SeedingModal/__tests__/seedingFlow.e2e.test.tsx
git commit -m "refactor(seed): rewire useSeedingFlow generate/save to useSeedRunner (Phase 6)"
```

---

### Task 6: Documentation

**Files:**
- Create: `docs/features/admin-ops/architecture.md`
- Modify: `docs/README.md`, `docs/features/seeding/architecture.md`, `CLAUDE.md`, `docs/tech-debt.md`

(No tests; this is documentation written to reflect the implemented code. Gate = build/tsc/jest still green from Task 5; commit.)

- [ ] **Step 1: Create `docs/features/admin-ops/architecture.md`**

Write the doc per spec §10 — **tight**. Sections, in order: **Design pillars** (one reusable shell; capability-slot `ManageSection` registry; one generic `useBatchJobs` primitive under thin per-op wrappers; common envelope). **Core components + files** (`manage/shell/AdminFullScreenShell`, `manage/AdminManageTrigger`, `manage/registry/*`, `manage/types.ts`, shared `manage/fields|reviews|setups/*`; data layer `hooks/queries/useBatchJobs.ts` + `useSeedRunner.ts` + `useAdminPromptsQuery`; the two operation modes `SeedingModal` and `ManualEditModal`). **Trade-offs / strengths / weaknesses.** **Extension recipe (add an admin op):** (1) register capability slots in `manage/registry/*`; (2) pick an operation mode; (3) batch/long-running op → thin `useBatchJobs` wrapper (like `useSeedRunner`); simple single op → plain `useMutation`; keys under `['admin', …]`. Not abstracted yet: review components + shell (await a 2nd consumer). **North-star: universal admin-ops modal** (absorb all admin ops — content seeding + manual edit across podcast/nomination/speaker, and non-content actions: bulk voter add, set hosts, social feed, share templates, delete comments, edit updates — each via the recipe, backed by ops-runner `POST /admin/write` + `POST /ai/generate`; direction only). **Feedback & improvements** — cross-reference `docs/tech-debt.md`. Include **one Mermaid diagram**: shell + registry + operation modes + data layer (`useBatchJobs`/`useSeedRunner`) → ops-runner. Verify it renders (```` ```mermaid ````, `flowchart TD`, valid node syntax).

- [ ] **Step 2: Register the doc in the index**

In `docs/README.md`, add a row to the "Feature sets" table:

```markdown
| [admin-ops-modal.md](admin-ops-modal.md) | Reusable admin-modal framework: shell + capability-slot registry + operation modes (SeedingModal / ManualEditModal) + `useBatchJobs`/`useSeedRunner` data layer; north-star = universal admin-ops modal | Active |
```

- [ ] **Step 3: Cross-reference from `seeding.md`**

In `docs/features/seeding/architecture.md` (near the top / "Core components" section), add one line: the **frontend modal framework** (shell, capability-slot registry, operation modes, the `useSeedRunner` data layer) is documented in [admin-ops-modal.md](admin-ops-modal.md); this doc covers the **backend pipeline** only. Update any mention of the client data layer to point at `useSeedRunner`/`useBatchJobs` (no longer raw imperative fetch).

- [ ] **Step 4: Update `CLAUDE.md`**

In the "Adding a new seeding section" recipe (step 8, the client adapter area), add one line: the browser data layer is now `hooks/queries/useSeedRunner.ts` (over the generic `hooks/queries/useBatchJobs.ts`) with keys in `lib/queryKeys.ts` (`seedingKeys`); the section adapter's `resultToRows`/`rowsToData` plug into it.

- [ ] **Step 5: Update `docs/tech-debt.md`**

(a) **Close + correct** the stale line-118 follow-up note. Replace it with a `[x] [RESOLVED Phase 6]` entry: nomination-seeding data layer migrated to TanStack Query (`useBatchJobs` + `useSeedRunner`); correct the paths to `components/admin/manage/SeedingModal/seedClient.ts` + `…/useSeedingFlow.ts`; note the dependency was inverted (this migration landed *ahead* of podcast seeding).

(b) **Add** the deferred items from spec §8 as new open entries: declarative `refetchInterval`/`useQueries` polling model (deferred — batch-gated flow is cleaner imperatively); `useBatchJobs` client concurrency cap (unbounded fan-out; add before a large-N op reuses it); cross-mount draft/generation persistence (reducer is per-mount; no `localStorage initialData`). Mark `window.location.reload()` after save as an **intentional** decoupling (not debt).

- [ ] **Step 6: Gate + commit**

```bash
npm run build && npx tsc --noEmit && npx jest
git add docs/features/admin-ops/architecture.md docs/README.md docs/features/seeding/architecture.md CLAUDE.md docs/tech-debt.md
git commit -m "docs(seed): admin-ops-modal architecture + tech-debt/CLAUDE updates (Phase 6)"
```

---

## Self-Review (completed during planning)

- **Spec coverage:** §4.1 → Task 1; §4.6 envelope → Task 2; §4.2/§4.3 primitive → Task 3; §4.4 wrapper → Task 4; §4.5 flow rewire (incl. single-source `isSaving`, toasts surface `message`, `markGenerated` for `handleFooterAdd`) → Task 5; §6/§7 tests distributed across tasks; §8 deferrals + §10 doc → Task 6. All covered.
- **Placeholder scan:** none — every code step has complete code.
- **Type consistency:** `JobStatus`/`BatchTask`/`BatchOutcome` defined in Task 3 and consumed verbatim in Task 4; `seedingKeys.batch(surface)` (Task 1) consumed in Task 4; `SeedError`/`submitGenerate`/`submitSave`/`pollJob` (Task 2) consumed in Task 4; `GenerateStatus`/`ApplyStatus`/`SectionRuntimeState`/`Surface`/`ModalContext`/`ManageSection` from `components/admin/manage/types`; runner surface (`jobs`/`runGenerate`/`runSave`/`isGenerating`/`isSaving`/`markGenerated`/`resetJobs`) consumed in Task 5.
- **Note on a deliberate spec→plan concretization:** the primitive takes `{ mutationKey }` and `seedingKeys.batch(surface)` drops the `opType` segment (one `useMutation` ⇒ one static key); op type is distinguished via the reducer + `isRunning(op)`, exactly as the spec's single-source decision intends.
