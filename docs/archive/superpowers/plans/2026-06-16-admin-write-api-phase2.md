# Admin Write API (Phase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a generic, queued Admin Write API in `ops-runner` that performs schema-validated `insert/upsert/update/delete` on the seeded tables, tracked in `background_jobs`, and introduce a `defineBackgroundJob` factory that both the new `admin-write` job and the refactored Phase-1 `ai-generate` job run on.

**Architecture:** Generic `WriteOp` contract validated synchronously against hand-written Zod table schemas (`schemas/admin-ops/`) gated by a table allowlist/policy, then executed in the background via the Phase-1 `background_jobs` machinery. A `defineBackgroundJob({type, work, concurrency})` factory owns queue creation, registration, the job lifecycle, and `submit()`; callers depend only on the factory surface so the queue transport can be swapped later without touching handlers/routes.

**Tech Stack:** TypeScript, Express, `@supabase/supabase-js`, `zod` (v3), Jest + ts-jest. Worker is CommonJS + `tsx`.

**Spec:** `docs/superpowers/specs/2026-06-16-admin-write-api-design.md`

**Conventions:**
- Work from repo root `/mnt/files/Projects/dLogos Worktrees/seeding_service`; branch `feature/admin-write-api-phase-2`.
- Worker commands run inside `ops-runner/`: `npm test`, `npm run typecheck`. Tests live in `ops-runner/src/__tests__/`.
- Single PR for the phase. Commit per task; do not push until the end.
- Shared Zod files import **only `zod`** and are zod-v3 (match the root + Phase 1 contract).

---

## File structure

```
schemas/admin-ops/                       # NEW shared, zod-only (v3)
  topics.ts                              # topicsInsertSchema, topicsUpdateSchema (+ types)
  nominationCatalysts.ts                 # catalystsInsertSchema, catalystsUpdateSchema
  podcastNominationMetadata.ts           # whyThisMattersInsertSchema, whyThisMattersUpdateSchema
  index.ts                               # re-exports

ops-runner/
  tsconfig.json                          # MODIFY: include ../schemas/admin-ops
  src/
    shared.ts                            # MODIFY: also re-export schemas/admin-ops
    services/jobs/dedupe.ts              # MODIFY: add hashForDedupe(value)
    services/writes/
      policy.ts                          # NEW: WRITE_TABLE_POLICY + getTablePolicy
      validate.ts                        # NEW: WriteOp type + validateOperations
      execute.ts                         # NEW: executeOperation(op)
    queue/
      registry.ts                        # MODIFY: pure Map (remove ai-generate creation)
      defineBackgroundJob.ts             # NEW: factory (queue + register + lifecycle + submit)
      handlers/aiGenerate.ts             # MODIFY: export runAiGenerateWork -> JobOutcome
      handlers/adminWrite.ts             # NEW: runAdminWriteWork -> JobOutcome
      jobs/aiGenerate.ts                 # NEW: aiGenerateJob = defineBackgroundJob(...)
      jobs/adminWrite.ts                 # NEW: adminWriteJob = defineBackgroundJob(...)
    http/routes/
      ai.ts                              # MODIFY: use aiGenerateJob.submit (drop acceptOne dup)
      adminWrite.ts                      # NEW: POST /admin/write, GET /admin/writes/:id
    http/server.ts                       # MODIFY: mount adminWrite routes
    __tests__/
      dedupe.test.ts                     # MODIFY: + hashForDedupe cases
      defineBackgroundJob.test.ts        # NEW
      aiGenerate.handler.test.ts         # MODIFY: test runAiGenerateWork
      ai.route.test.ts                   # MODIFY: mock queue/jobs/aiGenerate
      writesPolicyValidate.test.ts       # NEW
      writesExecute.test.ts              # NEW
      adminWrite.handler.test.ts         # NEW
      adminWrite.route.test.ts           # NEW
```

No migration (Phase 1's `background_jobs` exists).

---

## Task 1: Shared admin-ops table schemas

**Files:**
- Create: `schemas/admin-ops/topics.ts`, `nominationCatalysts.ts`, `podcastNominationMetadata.ts`, `index.ts`
- Modify: `ops-runner/tsconfig.json`, `ops-runner/src/shared.ts`

- [ ] **Step 1: Create `schemas/admin-ops/topics.ts`**

Columns (from `topics` migrations): `type` (NOT NULL, statement|question), `title` (NOT NULL), `creator_id` (NOT NULL FK); optional `description`, `podcast_id`, `speaker_x_handle`, `nomination_id`, `source_url`, `source` ('user'|'ai').

```ts
import { z } from "zod";

export const topicsInsertSchema = z
  .object({
    type: z.enum(["statement", "question"]),
    title: z.string().min(1),
    creator_id: z.string().uuid(),
    description: z.string().nullish(),
    podcast_id: z.string().uuid().nullish(),
    speaker_x_handle: z.string().nullish(),
    nomination_id: z.string().uuid().nullish(),
    source_url: z.string().url().nullish(),
    source: z.enum(["user", "ai"]).optional(),
  })
  .strict();

export const topicsUpdateSchema = topicsInsertSchema.partial();

export type TopicsInsert = z.infer<typeof topicsInsertSchema>;
export type TopicsUpdate = z.infer<typeof topicsUpdateSchema>;
```

- [ ] **Step 2: Create `schemas/admin-ops/nominationCatalysts.ts`**

Columns: `podcast_id` (NOT NULL), `x_handle` (NOT NULL), `name` (NOT NULL, ≤200); optional `descriptor`, `social_url`, `image_url`, `display_order`, `created_by`.

```ts
import { z } from "zod";

export const catalystsInsertSchema = z
  .object({
    podcast_id: z.string().uuid(),
    x_handle: z.string().min(1),
    name: z.string().min(1).max(200),
    descriptor: z.string().nullish(),
    social_url: z.string().url().nullish(),
    image_url: z.string().url().nullish(),
    display_order: z.number().int().nullish(),
    created_by: z.string().uuid().nullish(),
  })
  .strict();

export const catalystsUpdateSchema = catalystsInsertSchema.partial();

export type CatalystsInsert = z.infer<typeof catalystsInsertSchema>;
export type CatalystsUpdate = z.infer<typeof catalystsUpdateSchema>;
```

- [ ] **Step 3: Create `schemas/admin-ops/podcastNominationMetadata.ts`**

Columns: `podcast_id` (NOT NULL), `x_handle` (NOT NULL); optional `why_this_matters`. (No `sources` column exists on this table.)

```ts
import { z } from "zod";

export const whyThisMattersInsertSchema = z
  .object({
    podcast_id: z.string().uuid(),
    x_handle: z.string().min(1),
    why_this_matters: z.string().nullish(),
  })
  .strict();

export const whyThisMattersUpdateSchema = whyThisMattersInsertSchema.partial();

export type WhyThisMattersInsert = z.infer<typeof whyThisMattersInsertSchema>;
export type WhyThisMattersUpdate = z.infer<typeof whyThisMattersUpdateSchema>;
```

- [ ] **Step 4: Create `schemas/admin-ops/index.ts`**

```ts
export * from "./topics";
export * from "./nominationCatalysts";
export * from "./podcastNominationMetadata";
```

- [ ] **Step 5: Include the new dir in `ops-runner/tsconfig.json`**

In the `include` array, add `"../schemas/admin-ops/**/*.ts"` so it becomes:

```json
  "include": [
    "src",
    "../schemas/seeding/**/*.ts",
    "../schemas/admin-ops/**/*.ts",
    "../constants/ai_prompt_registry.ts"
  ]
```

- [ ] **Step 6: Extend the worker bridge `ops-runner/src/shared.ts`**

```ts
// Single bridge from worker code to the shared (zero-dep-but-zod) contract files.
export * from "../../constants/ai_prompt_registry";
export * from "../../schemas/admin-ops";
```

- [ ] **Step 7: Typecheck**

Run: `cd ops-runner && npm run typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add schemas/admin-ops ops-runner/tsconfig.json ops-runner/src/shared.ts
git commit -m "feat(admin-ops): shared zod schemas for topics/catalysts/nomination-metadata writes"
```

---

## Task 2: `hashForDedupe` in dedupe.ts

**Files:**
- Modify: `ops-runner/src/services/jobs/dedupe.ts`
- Modify: `ops-runner/src/__tests__/dedupe.test.ts`

- [ ] **Step 1: Add failing tests** to `ops-runner/src/__tests__/dedupe.test.ts` (append inside the file):

```ts
import { hashForDedupe } from "../services/jobs/dedupe";

describe("hashForDedupe", () => {
  it("is stable regardless of object key order", () => {
    const a = hashForDedupe({ operations: [{ table: "topics", action: "insert", rows: [{ x: 1, y: 2 }] }] });
    const b = hashForDedupe({ operations: [{ action: "insert", table: "topics", rows: [{ y: 2, x: 1 }] }] });
    expect(a).toBe(b);
  });

  it("differs when content differs", () => {
    expect(hashForDedupe({ a: 1 })).not.toBe(hashForDedupe({ a: 2 }));
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd ops-runner && npx jest dedupe -v`
Expected: FAIL (`hashForDedupe` not exported).

- [ ] **Step 3: Implement** — in `ops-runner/src/services/jobs/dedupe.ts`, export a generic hash that reuses the existing `canonical` helper, and refactor `dedupeKeyFor` to use it:

```ts
import { createHash } from "crypto";

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`).join(",")}}`;
}

// Stable sha256 over canonical JSON (key-order independent). Generic dedup hash.
export function hashForDedupe(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

export function dedupeKeyFor(
  promptKey: string,
  variables: Record<string, unknown>,
  providerOverride?: string,
): string {
  return hashForDedupe({ promptKey, variables, providerOverride: providerOverride ?? "" });
}
```

- [ ] **Step 4: Run to verify pass**

Run: `cd ops-runner && npx jest dedupe -v`
Expected: PASS (existing `dedupeKeyFor` tests + new `hashForDedupe` tests).

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/services/jobs/dedupe.ts ops-runner/src/__tests__/dedupe.test.ts
git commit -m "feat(ops-runner): add generic hashForDedupe; dedupeKeyFor reuses it"
```

---

## Task 3: `defineBackgroundJob` factory + refactor `ai-generate` onto it

This is one cohesive task: introduce the factory, make `registry.ts` a pure Map, move the `ai-generate` queue/lifecycle onto the factory, and keep the full suite green. Do it in order; only commit at the end when green.

**Files:**
- Create: `ops-runner/src/queue/defineBackgroundJob.ts`
- Create: `ops-runner/src/queue/jobs/aiGenerate.ts`
- Modify: `ops-runner/src/queue/registry.ts` (make pure)
- Modify: `ops-runner/src/queue/handlers/aiGenerate.ts` (work fn)
- Modify: `ops-runner/src/http/routes/ai.ts` (use `aiGenerateJob.submit`)
- Create test: `ops-runner/src/__tests__/defineBackgroundJob.test.ts`
- Modify tests: `ops-runner/src/__tests__/aiGenerate.handler.test.ts`, `ai.route.test.ts`

- [ ] **Step 1: Make `registry.ts` a pure Map** — replace `ops-runner/src/queue/registry.ts` with:

```ts
import { InMemoryQueue } from "./InMemoryQueue";

export interface JobRegistration<T = unknown> {
  type: string;
  queue: InMemoryQueue<T>;
  dedupeKeyOf: (payload: T) => string;
}

const registry = new Map<string, JobRegistration<any>>();

export function register<T>(reg: JobRegistration<T>): void {
  registry.set(reg.type, reg);
}

export function getRegistration(type: string): JobRegistration<any> | undefined {
  return registry.get(type);
}
```

- [ ] **Step 2: Create the factory `ops-runner/src/queue/defineBackgroundJob.ts`**

```ts
import { InMemoryQueue } from "./InMemoryQueue";
import { register } from "./registry";
import {
  enqueueJob,
  markRunning,
  markSucceeded,
  markFailed,
} from "../services/jobs/backgroundJobs";

// What a job's `work` returns. `error` present => recorded as failed (result still kept).
export interface JobOutcome {
  result?: unknown;
  stats?: unknown;
  error?: string;
}

export interface BackgroundJobDef<TBody, TPayload extends { jobId: string }> {
  type: string;
  concurrency?: number;
  work: (payload: TPayload) => Promise<JobOutcome>;
  // Build the in-memory payload from the durable body + jobId. Defaults to {jobId, ...body}.
  toPayload?: (body: TBody, jobId: string) => TPayload;
}

export interface BackgroundJobHandle<TBody> {
  submit: (body: TBody, dedupeKey: string) => Promise<{ jobId: string; deduped: boolean }>;
}

export function defineBackgroundJob<
  TBody extends Record<string, unknown>,
  TPayload extends { jobId: string },
>(def: BackgroundJobDef<TBody, TPayload>): BackgroundJobHandle<TBody> {
  const toPayload =
    def.toPayload ?? ((body: TBody, jobId: string) => ({ jobId, ...body }) as unknown as TPayload);

  const queue = new InMemoryQueue<TPayload>({
    name: def.type,
    concurrency: def.concurrency,
    handler: async (payload) => {
      await markRunning(payload.jobId);
      try {
        const outcome = await def.work(payload);
        if (outcome.error) await markFailed(payload.jobId, outcome.error, outcome.result);
        else await markSucceeded(payload.jobId, outcome.result, outcome.stats);
      } catch (err) {
        await markFailed(payload.jobId, err instanceof Error ? err.message : String(err));
      }
    },
  });

  register({ type: def.type, queue, dedupeKeyOf: (p) => p.jobId });

  return {
    async submit(body, dedupeKey) {
      const { job, deduped } = await enqueueJob(def.type, dedupeKey, body);
      if (!deduped) queue.enqueue(job.id, toPayload(body, job.id));
      return { jobId: job.id, deduped };
    },
  };
}
```

- [ ] **Step 3: Convert the ai-generate handler to a `work` fn** — replace `ops-runner/src/queue/handlers/aiGenerate.ts` with:

```ts
import { promptRegistry, type PromptKey } from "../../shared";
import { generateStructured, StructuredOutputError } from "../../services/structured";
import type { GenerateStructuredArgs } from "../../services/structured";
import type { JobOutcome } from "../defineBackgroundJob";
import type { LLMProviderName } from "../../services/llm/types";
import type { ZodType } from "zod";

export interface AiGeneratePayload {
  jobId: string;
  promptKey: string;
  variables: Record<string, string>;
  providerOverride?: LLMProviderName;
}

export async function runAiGenerateWork(payload: AiGeneratePayload): Promise<JobOutcome> {
  const { promptKey, variables, providerOverride } = payload;
  try {
    const { outputSchema } = promptRegistry[promptKey as PromptKey];
    const out = await generateStructured({
      schema: outputSchema as unknown as ZodType<unknown>,
      promptKey: promptKey as PromptKey,
      variables,
      providerOverride,
    } as GenerateStructuredArgs<unknown>);
    return { result: out.data, stats: out.stats };
  } catch (err) {
    if (err instanceof StructuredOutputError) return { error: err.message, result: err.rawOutput };
    throw err; // unexpected -> factory marks failed
  }
}
```

- [ ] **Step 4: Create the ai-generate job module `ops-runner/src/queue/jobs/aiGenerate.ts`**

```ts
import { defineBackgroundJob } from "../defineBackgroundJob";
import { config } from "../../config";
import { runAiGenerateWork, type AiGeneratePayload } from "../handlers/aiGenerate";
import type { LLMProviderName } from "../../services/llm/types";

export interface AiGenerateBody {
  promptKey: string;
  variables: Record<string, string>;
  providerOverride?: LLMProviderName;
}

export const aiGenerateJob = defineBackgroundJob<AiGenerateBody, AiGeneratePayload>({
  type: "ai-generate",
  concurrency: config.queueConcurrency,
  work: runAiGenerateWork,
});
```

- [ ] **Step 5: Update the ai route** — replace `ops-runner/src/http/routes/ai.ts` with (uses `aiGenerateJob.submit`, drops the local `acceptOne`/`InMemoryQueue` coupling):

```ts
import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { isPromptKey } from "../../shared";
import { dedupeKeyFor } from "../../services/jobs/dedupe";
import { getJob } from "../../services/jobs/backgroundJobs";
import { aiGenerateJob, type AiGenerateBody } from "../../queue/jobs/aiGenerate";

const router = Router();

async function acceptOne(body: AiGenerateBody): Promise<{ jobId: string; deduped: boolean }> {
  const dedupeKey = dedupeKeyFor(body.promptKey, body.variables, body.providerOverride);
  return aiGenerateJob.submit(body, dedupeKey);
}

router.post("/ai/generate", async (req, res) => {
  const body = (req.body ?? {}) as AiGenerateBody;
  if (!isPromptKey(body.promptKey)) {
    res.status(400).json(errorResponse(`Unknown prompt key: ${body.promptKey}`));
    return;
  }
  try {
    const out = await acceptOne(body);
    res.status(out.deduped ? 200 : 202).json(successResponse(out));
  } catch (err) {
    res.status(500).json(errorResponse(err instanceof Error ? err.message : String(err)));
  }
});

router.post("/ai/generate/batch", async (req, res) => {
  const items = (req.body?.items ?? []) as AiGenerateBody[];
  for (const it of items) {
    if (!isPromptKey(it.promptKey)) {
      res.status(400).json(errorResponse(`Unknown prompt key: ${it.promptKey}`));
      return;
    }
  }
  try {
    const jobs = [];
    for (const it of items) jobs.push(await acceptOne(it));
    res.status(202).json(successResponse({ jobs }));
  } catch (err) {
    res.status(500).json(errorResponse(err instanceof Error ? err.message : String(err)));
  }
});

router.get("/ai/generations/:id", async (req, res) => {
  try {
    const job = await getJob(req.params.id);
    if (!job) {
      res.status(404).json(errorResponse("Generation not found"));
      return;
    }
    res.status(200).json(
      successResponse({ status: job.status, result: job.result, stats: job.stats, error: job.error }),
    );
  } catch (err) {
    res.status(500).json(errorResponse(err instanceof Error ? err.message : String(err)));
  }
});

export default router;
```

- [ ] **Step 6: Write the factory test `ops-runner/src/__tests__/defineBackgroundJob.test.ts`**

Mock `InMemoryQueue` so we can invoke the captured handler directly, and mock `backgroundJobs` + `registry`:

```ts
jest.mock("../queue/InMemoryQueue", () => ({
  InMemoryQueue: jest.fn().mockImplementation((opts) => ({
    name: opts.name,
    handler: opts.handler,
    enqueue: jest.fn(),
  })),
}));
jest.mock("../queue/registry", () => ({ register: jest.fn() }));
jest.mock("../services/jobs/backgroundJobs", () => ({
  enqueueJob: jest.fn(),
  markRunning: jest.fn(),
  markSucceeded: jest.fn(),
  markFailed: jest.fn(),
}));

import { defineBackgroundJob } from "../queue/defineBackgroundJob";
import { InMemoryQueue } from "../queue/InMemoryQueue";
import { register } from "../queue/registry";
import { enqueueJob, markRunning, markSucceeded, markFailed } from "../services/jobs/backgroundJobs";

function lastQueue() {
  const results = (InMemoryQueue as unknown as jest.Mock).mock.results;
  return results[results.length - 1].value as { handler: (p: any) => Promise<void>; enqueue: jest.Mock };
}

describe("defineBackgroundJob", () => {
  beforeEach(() => jest.clearAllMocks());

  it("registers the job type and creates a queue named after it", () => {
    defineBackgroundJob({ type: "demo", work: async () => ({ result: 1 }) });
    expect(register).toHaveBeenCalledWith(expect.objectContaining({ type: "demo" }));
    expect(InMemoryQueue).toHaveBeenCalledWith(expect.objectContaining({ name: "demo" }));
  });

  it("handler marks running then succeeded with result+stats", async () => {
    defineBackgroundJob({ type: "demo", work: async () => ({ result: { a: 1 }, stats: { n: 2 } }) });
    await lastQueue().handler({ jobId: "j1" });
    expect(markRunning).toHaveBeenCalledWith("j1");
    expect(markSucceeded).toHaveBeenCalledWith("j1", { a: 1 }, { n: 2 });
    expect(markFailed).not.toHaveBeenCalled();
  });

  it("handler marks failed (with result) when work returns an error", async () => {
    defineBackgroundJob({ type: "demo", work: async () => ({ error: "bad", result: "RAW" }) });
    await lastQueue().handler({ jobId: "j1" });
    expect(markFailed).toHaveBeenCalledWith("j1", "bad", "RAW");
    expect(markSucceeded).not.toHaveBeenCalled();
  });

  it("handler marks failed when work throws unexpectedly", async () => {
    defineBackgroundJob({ type: "demo", work: async () => { throw new Error("boom"); } });
    await lastQueue().handler({ jobId: "j1" });
    expect(markFailed).toHaveBeenCalledWith("j1", "boom");
  });

  it("submit enqueues a new job and returns identity", async () => {
    (enqueueJob as jest.Mock).mockResolvedValue({ job: { id: "j1" }, deduped: false });
    const job = defineBackgroundJob<{ a: number }, { jobId: string; a: number }>({ type: "demo", work: async () => ({ result: 1 }) });
    const out = await job.submit({ a: 5 }, "key");
    expect(out).toEqual({ jobId: "j1", deduped: false });
    expect(lastQueue().enqueue).toHaveBeenCalledWith("j1", { jobId: "j1", a: 5 });
  });

  it("submit does not re-enqueue a deduped job", async () => {
    (enqueueJob as jest.Mock).mockResolvedValue({ job: { id: "j1" }, deduped: true });
    const job = defineBackgroundJob<{ a: number }, { jobId: string; a: number }>({ type: "demo", work: async () => ({ result: 1 }) });
    const out = await job.submit({ a: 5 }, "key");
    expect(out).toEqual({ jobId: "j1", deduped: true });
    expect(lastQueue().enqueue).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 7: Rewrite `ops-runner/src/__tests__/aiGenerate.handler.test.ts`** to test `runAiGenerateWork` (returns outcomes; no lifecycle):

```ts
jest.mock("../services/structured", () => ({
  generateStructured: jest.fn(),
  StructuredOutputError: class extends Error {
    rawOutput: string;
    constructor(message: string, rawOutput: string) {
      super(message);
      this.rawOutput = rawOutput;
    }
  },
}));
import { runAiGenerateWork } from "../queue/handlers/aiGenerate";
import { generateStructured, StructuredOutputError } from "../services/structured";

const payload = {
  jobId: "j1",
  promptKey: "nomination.why_this_matters",
  variables: { podcast_name: "A", nominee_name: "B" },
};

describe("runAiGenerateWork", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns result+stats on success", async () => {
    (generateStructured as jest.Mock).mockResolvedValue({ data: { why_this_matters: "x", sources: [] }, stats: { attempts: 1 } });
    const out = await runAiGenerateWork(payload);
    expect(out).toEqual({ result: { why_this_matters: "x", sources: [] }, stats: { attempts: 1 } });
  });

  it("returns error+rawOutput on StructuredOutputError", async () => {
    (generateStructured as jest.Mock).mockRejectedValue(new StructuredOutputError("bad output", "RAW_TEXT"));
    const out = await runAiGenerateWork(payload);
    expect(out).toEqual({ error: "bad output", result: "RAW_TEXT" });
  });

  it("rethrows unexpected errors (factory will mark failed)", async () => {
    (generateStructured as jest.Mock).mockRejectedValue(new Error("boom"));
    await expect(runAiGenerateWork(payload)).rejects.toThrow("boom");
  });
});
```

- [ ] **Step 8: Update `ops-runner/src/__tests__/ai.route.test.ts`** to mock the job module instead of the registry/queue. Replace the mock + imports block at the top:

```ts
import request from "supertest";
import express from "express";
import aiRoutes from "../http/routes/ai";

jest.mock("../services/jobs/backgroundJobs", () => ({ getJob: jest.fn() }));
jest.mock("../queue/jobs/aiGenerate", () => ({ aiGenerateJob: { submit: jest.fn() } }));
import { getJob } from "../services/jobs/backgroundJobs";
import { aiGenerateJob } from "../queue/jobs/aiGenerate";
```

Then update the assertions that referenced `enqueueJob`/`aiGenerateQueue` to use `aiGenerateJob.submit`:
- 400 case: assert `aiGenerateJob.submit` not called.
- new-job case: `(aiGenerateJob.submit as jest.Mock).mockResolvedValue({ jobId: "j1", deduped: false })`; expect 202 and `data` `{ jobId: "j1", deduped: false }`.
- deduped case: `mockResolvedValue({ jobId: "j1", deduped: true })`; expect 200 and `{ jobId: "j1", deduped: true }`.
- batch tests: same `submit` mock; keep the `getJob` tests unchanged.

Keep all existing test names; only the mock target and the success-path assertions change.

- [ ] **Step 9: Run the full worker suite + typecheck**

Run: `cd ops-runner && npm run typecheck && npm test`
Expected: PASS. (No more references to the old `runAiGenerateJob` or `aiGenerateQueue`.)

- [ ] **Step 10: Commit**

```bash
git add ops-runner/src/queue ops-runner/src/http/routes/ai.ts ops-runner/src/__tests__/defineBackgroundJob.test.ts ops-runner/src/__tests__/aiGenerate.handler.test.ts ops-runner/src/__tests__/ai.route.test.ts
git commit -m "refactor(ops-runner): add defineBackgroundJob factory; run ai-generate through it"
```

---

## Task 4: Write policy + validation

**Files:**
- Create: `ops-runner/src/services/writes/policy.ts`
- Create: `ops-runner/src/services/writes/validate.ts`
- Test: `ops-runner/src/__tests__/writesPolicyValidate.test.ts`

- [ ] **Step 1: Create `ops-runner/src/services/writes/policy.ts`**

```ts
import type { ZodType } from "zod";
import {
  topicsInsertSchema,
  topicsUpdateSchema,
  catalystsInsertSchema,
  catalystsUpdateSchema,
  whyThisMattersInsertSchema,
  whyThisMattersUpdateSchema,
} from "../../shared";

export type WriteAction = "insert" | "upsert" | "update" | "delete";

export interface TablePolicy {
  actions: readonly WriteAction[];
  insertSchema: ZodType;
  updateSchema: ZodType;
  // If set, `update` values keys must be a subset.
  updatableColumns?: readonly string[];
  // Columns allowed in update/delete `match`.
  matchableColumns: readonly string[];
}

export const WRITE_TABLE_POLICY: Record<string, TablePolicy> = {
  topics: {
    actions: ["insert", "delete"],
    insertSchema: topicsInsertSchema,
    updateSchema: topicsUpdateSchema,
    matchableColumns: ["id", "podcast_id", "speaker_x_handle", "creator_id", "source", "nomination_id"],
  },
  nomination_catalysts: {
    actions: ["insert", "upsert", "delete"],
    insertSchema: catalystsInsertSchema,
    updateSchema: catalystsUpdateSchema,
    matchableColumns: ["id", "podcast_id", "x_handle", "created_by", "name"],
  },
  podcast_nomination_metadata: {
    actions: ["upsert", "update"],
    insertSchema: whyThisMattersInsertSchema,
    updateSchema: whyThisMattersUpdateSchema,
    updatableColumns: ["why_this_matters"],
    matchableColumns: ["id", "podcast_id", "x_handle"],
  },
};

export function getTablePolicy(table: string): TablePolicy | undefined {
  return WRITE_TABLE_POLICY[table];
}
```

- [ ] **Step 2: Write the failing test `ops-runner/src/__tests__/writesPolicyValidate.test.ts`**

```ts
import { validateOperations } from "../services/writes/validate";

const goodTopicInsert = {
  table: "topics",
  action: "insert",
  rows: [{ type: "question", title: "Why now?", creator_id: "11111111-1111-1111-1111-111111111111" }],
};

describe("validateOperations", () => {
  it("accepts a valid insert batch", () => {
    const res = validateOperations([goodTopicInsert]);
    expect(res.ok).toBe(true);
  });

  it("rejects an unknown table", () => {
    const res = validateOperations([{ table: "secrets", action: "insert", rows: [{}] }]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues[0].error).toMatch(/table/i);
  });

  it("rejects a disallowed action for the table", () => {
    const res = validateOperations([{ table: "topics", action: "update", values: { title: "x" }, match: { id: "1" } }]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues[0].error).toMatch(/action/i);
  });

  it("rejects rows that fail the table insert schema", () => {
    const res = validateOperations([{ table: "topics", action: "insert", rows: [{ title: "no type, no creator" }] }]);
    expect(res.ok).toBe(false);
  });

  it("rejects update values touching a non-updatable column", () => {
    const res = validateOperations([
      { table: "podcast_nomination_metadata", action: "update", values: { x_handle: "@evil" }, match: { id: "1" } },
    ]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues[0].error).toMatch(/updatable/i);
  });

  it("rejects delete with empty or illegal match", () => {
    expect(validateOperations([{ table: "topics", action: "delete", match: {} }]).ok).toBe(false);
    expect(validateOperations([{ table: "topics", action: "delete", match: { bogus: 1 } }]).ok).toBe(false);
  });
});
```

- [ ] **Step 3: Run to verify it fails**

Run: `cd ops-runner && npx jest writesPolicyValidate -v`
Expected: FAIL (module missing).

- [ ] **Step 4: Implement `ops-runner/src/services/writes/validate.ts`**

```ts
import { getTablePolicy, type WriteAction } from "./policy";

export type WriteOp =
  | { table: string; action: "insert"; rows: Record<string, unknown>[] }
  | { table: string; action: "upsert"; rows: Record<string, unknown>[]; onConflict?: string }
  | { table: string; action: "update"; values: Record<string, unknown>; match: Record<string, unknown> }
  | { table: string; action: "delete"; match: Record<string, unknown> };

export interface ValidationIssue {
  index: number;
  error: string;
}

export type ValidateResult =
  | { ok: true; operations: WriteOp[] }
  | { ok: false; issues: ValidationIssue[] };

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function validateOperations(operations: unknown): ValidateResult {
  if (!Array.isArray(operations)) {
    return { ok: false, issues: [{ index: -1, error: "operations must be an array" }] };
  }
  const issues: ValidationIssue[] = [];

  operations.forEach((raw, index) => {
    const add = (error: string) => issues.push({ index, error });
    if (!isObject(raw)) return add("operation must be an object");
    const table = raw.table as string;
    const action = raw.action as WriteAction;
    const policy = getTablePolicy(table);
    if (!policy) return add(`unknown or disallowed table: ${String(table)}`);
    if (!policy.actions.includes(action)) return add(`action not allowed for ${table}: ${String(action)}`);

    if (action === "insert" || action === "upsert") {
      const rows = raw.rows;
      if (!Array.isArray(rows) || rows.length === 0) return add("rows must be a non-empty array");
      rows.forEach((row, ri) => {
        const parsed = policy.insertSchema.safeParse(row);
        if (!parsed.success) {
          add(`row[${ri}] invalid: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
        }
      });
    } else if (action === "update") {
      const values = raw.values;
      const match = raw.match;
      if (!isObject(values)) return add("values must be an object");
      const parsed = policy.updateSchema.safeParse(values);
      if (!parsed.success) {
        add(`values invalid: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
      }
      if (policy.updatableColumns) {
        const bad = Object.keys(values).filter((k) => !policy.updatableColumns!.includes(k));
        if (bad.length) add(`non-updatable column(s): ${bad.join(", ")}`);
      }
      if (!isObject(match) || Object.keys(match).length === 0) return add("match must be a non-empty object");
      const badMatch = Object.keys(match).filter((k) => !policy.matchableColumns.includes(k));
      if (badMatch.length) add(`illegal match column(s): ${badMatch.join(", ")}`);
    } else if (action === "delete") {
      const match = raw.match;
      if (!isObject(match) || Object.keys(match).length === 0) return add("match must be a non-empty object");
      const badMatch = Object.keys(match).filter((k) => !policy.matchableColumns.includes(k));
      if (badMatch.length) add(`illegal match column(s): ${badMatch.join(", ")}`);
    }
  });

  return issues.length ? { ok: false, issues } : { ok: true, operations: operations as WriteOp[] };
}
```

- [ ] **Step 5: Run to verify pass**

Run: `cd ops-runner && npx jest writesPolicyValidate -v`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/services/writes/policy.ts ops-runner/src/services/writes/validate.ts ops-runner/src/__tests__/writesPolicyValidate.test.ts
git commit -m "feat(ops-runner): write-op allowlist/policy + synchronous validation"
```

---

## Task 5: Operation execution

**Files:**
- Create: `ops-runner/src/services/writes/execute.ts`
- Test: `ops-runner/src/__tests__/writesExecute.test.ts`

- [ ] **Step 1: Write the failing test `ops-runner/src/__tests__/writesExecute.test.ts`**

A chainable Supabase mock whose terminal call resolves `{ data, error }`:

```ts
jest.mock("../services/supabase", () => ({ getSupabase: jest.fn() }));
import { getSupabase } from "../services/supabase";
import { executeOperation } from "../services/writes/execute";

function mockSupabase() {
  const calls: any = {};
  const builder: any = {};
  builder.insert = jest.fn(() => builder);
  builder.upsert = jest.fn(() => builder);
  builder.update = jest.fn(() => builder);
  builder.delete = jest.fn(() => builder);
  builder.match = jest.fn(() => builder);
  builder.select = jest.fn(() => Promise.resolve({ data: [{ id: "a" }, { id: "b" }], error: null }));
  const from = jest.fn(() => builder);
  (getSupabase as jest.Mock).mockReturnValue({ from });
  calls.from = from;
  calls.builder = builder;
  return calls;
}

describe("executeOperation", () => {
  beforeEach(() => jest.clearAllMocks());

  it("insert calls .insert(rows).select() and counts affected", async () => {
    const m = mockSupabase();
    const res = await executeOperation({ table: "topics", action: "insert", rows: [{ a: 1 }, { a: 2 }] } as any);
    expect(m.from).toHaveBeenCalledWith("topics");
    expect(m.builder.insert).toHaveBeenCalledWith([{ a: 1 }, { a: 2 }]);
    expect(res).toEqual({ table: "topics", action: "insert", items_affected: 2 });
  });

  it("update calls .update(values).match(match)", async () => {
    const m = mockSupabase();
    await executeOperation({ table: "podcast_nomination_metadata", action: "update", values: { why_this_matters: "x" }, match: { id: "1" } } as any);
    expect(m.builder.update).toHaveBeenCalledWith({ why_this_matters: "x" });
    expect(m.builder.match).toHaveBeenCalledWith({ id: "1" });
  });

  it("delete calls .delete().match(match)", async () => {
    const m = mockSupabase();
    await executeOperation({ table: "topics", action: "delete", match: { creator_id: "c" } } as any);
    expect(m.builder.delete).toHaveBeenCalled();
    expect(m.builder.match).toHaveBeenCalledWith({ creator_id: "c" });
  });

  it("captures a DB error into the result instead of throwing", async () => {
    const m = mockSupabase();
    m.builder.select.mockResolvedValueOnce({ data: null, error: { message: "fk violation" } });
    const res = await executeOperation({ table: "topics", action: "insert", rows: [{ a: 1 }] } as any);
    expect(res.error).toBe("fk violation");
    expect(res.items_affected).toBe(0);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd ops-runner && npx jest writesExecute -v`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement `ops-runner/src/services/writes/execute.ts`**

```ts
import { getSupabase } from "../supabase";
import type { WriteOp } from "./validate";

export interface WriteOpResult {
  table: string;
  action: WriteOp["action"];
  items_affected: number;
  error?: string;
}

export async function executeOperation(op: WriteOp): Promise<WriteOpResult> {
  const base = { table: op.table, action: op.action };
  try {
    const supabase = getSupabase();
    let data: unknown[] | null = null;
    let error: { message: string } | null = null;

    if (op.action === "insert") {
      ({ data, error } = await supabase.from(op.table).insert(op.rows).select("id"));
    } else if (op.action === "upsert") {
      ({ data, error } = await supabase
        .from(op.table)
        .upsert(op.rows, op.onConflict ? { onConflict: op.onConflict } : undefined)
        .select("id"));
    } else if (op.action === "update") {
      ({ data, error } = await supabase.from(op.table).update(op.values).match(op.match).select("id"));
    } else {
      ({ data, error } = await supabase.from(op.table).delete().match(op.match).select("id"));
    }

    if (error) return { ...base, items_affected: 0, error: error.message };
    return { ...base, items_affected: data?.length ?? 0 };
  } catch (err) {
    return { ...base, items_affected: 0, error: err instanceof Error ? err.message : String(err) };
  }
}
```

- [ ] **Step 4: Run to verify pass**

Run: `cd ops-runner && npx jest writesExecute -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/services/writes/execute.ts ops-runner/src/__tests__/writesExecute.test.ts
git commit -m "feat(ops-runner): execute write operations via service-role supabase"
```

---

## Task 6: admin-write job (handler + factory wiring)

**Files:**
- Create: `ops-runner/src/queue/handlers/adminWrite.ts`
- Create: `ops-runner/src/queue/jobs/adminWrite.ts`
- Test: `ops-runner/src/__tests__/adminWrite.handler.test.ts`

- [ ] **Step 1: Write the failing handler test `ops-runner/src/__tests__/adminWrite.handler.test.ts`**

```ts
jest.mock("../services/writes/execute", () => ({ executeOperation: jest.fn() }));
import { runAdminWriteWork } from "../queue/handlers/adminWrite";
import { executeOperation } from "../services/writes/execute";

const ops = [
  { table: "topics", action: "delete", match: { creator_id: "c" } },
  { table: "topics", action: "insert", rows: [{ a: 1 }] },
] as any;

describe("runAdminWriteWork", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns results and succeeds when all ops succeed", async () => {
    (executeOperation as jest.Mock)
      .mockResolvedValueOnce({ table: "topics", action: "delete", items_affected: 3 })
      .mockResolvedValueOnce({ table: "topics", action: "insert", items_affected: 1 });
    const out = await runAdminWriteWork({ jobId: "j1", operations: ops });
    expect(out.error).toBeUndefined();
    expect(out.result).toEqual({ results: [
      { table: "topics", action: "delete", items_affected: 3 },
      { table: "topics", action: "insert", items_affected: 1 },
    ] });
    expect(executeOperation).toHaveBeenCalledTimes(2);
  });

  it("reports failure (with all results) when an op errors", async () => {
    (executeOperation as jest.Mock)
      .mockResolvedValueOnce({ table: "topics", action: "delete", items_affected: 0, error: "boom" })
      .mockResolvedValueOnce({ table: "topics", action: "insert", items_affected: 1 });
    const out = await runAdminWriteWork({ jobId: "j1", operations: ops });
    expect(out.error).toMatch(/1 operation/i);
    expect((out.result as any).results).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd ops-runner && npx jest adminWrite.handler -v`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement `ops-runner/src/queue/handlers/adminWrite.ts`**

```ts
import type { JobOutcome } from "../defineBackgroundJob";
import { executeOperation, type WriteOpResult } from "../../services/writes/execute";
import type { WriteOp } from "../../services/writes/validate";

export interface AdminWritePayload {
  jobId: string;
  operations: WriteOp[];
}

export async function runAdminWriteWork(payload: AdminWritePayload): Promise<JobOutcome> {
  const results: WriteOpResult[] = [];
  for (const op of payload.operations) {
    results.push(await executeOperation(op));
  }
  const failed = results.filter((r) => r.error).length;
  return failed
    ? { error: `${failed} operation(s) failed`, result: { results } }
    : { result: { results } };
}
```

- [ ] **Step 4: Implement `ops-runner/src/queue/jobs/adminWrite.ts`**

```ts
import { defineBackgroundJob } from "../defineBackgroundJob";
import { config } from "../../config";
import { runAdminWriteWork, type AdminWritePayload } from "../handlers/adminWrite";
import type { WriteOp } from "../../services/writes/validate";

export interface AdminWriteBody {
  operations: WriteOp[];
}

export const adminWriteJob = defineBackgroundJob<AdminWriteBody, AdminWritePayload>({
  type: "admin-write",
  concurrency: config.queueConcurrency,
  work: runAdminWriteWork,
});
```

- [ ] **Step 5: Run to verify pass + typecheck**

Run: `cd ops-runner && npx jest adminWrite.handler -v && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/queue/handlers/adminWrite.ts ops-runner/src/queue/jobs/adminWrite.ts ops-runner/src/__tests__/adminWrite.handler.test.ts
git commit -m "feat(ops-runner): admin-write job handler + factory wiring"
```

---

## Task 7: Admin write endpoints

**Files:**
- Create: `ops-runner/src/http/routes/adminWrite.ts`
- Modify: `ops-runner/src/http/server.ts`
- Test: `ops-runner/src/__tests__/adminWrite.route.test.ts`

- [ ] **Step 1: Write the failing route test `ops-runner/src/__tests__/adminWrite.route.test.ts`**

```ts
import request from "supertest";
import express from "express";
import adminWriteRoutes from "../http/routes/adminWrite";

jest.mock("../services/jobs/backgroundJobs", () => ({ getJob: jest.fn() }));
jest.mock("../queue/jobs/adminWrite", () => ({ adminWriteJob: { submit: jest.fn() } }));
import { getJob } from "../services/jobs/backgroundJobs";
import { adminWriteJob } from "../queue/jobs/adminWrite";

function app() {
  const a = express();
  a.use(express.json());
  a.use(adminWriteRoutes);
  return a;
}

const validOp = {
  table: "topics",
  action: "insert",
  rows: [{ type: "question", title: "Why now?", creator_id: "11111111-1111-1111-1111-111111111111" }],
};

describe("POST /admin/write", () => {
  beforeEach(() => jest.clearAllMocks());

  it("400s with issues on an invalid batch (nothing submitted)", async () => {
    const res = await request(app()).post("/admin/write").send({ operations: [{ table: "secrets", action: "insert", rows: [{}] }] });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.data.issues.length).toBeGreaterThan(0);
    expect(adminWriteJob.submit).not.toHaveBeenCalled();
  });

  it("202 enqueues a valid batch", async () => {
    (adminWriteJob.submit as jest.Mock).mockResolvedValue({ jobId: "j1", deduped: false });
    const res = await request(app()).post("/admin/write").send({ operations: [validOp] });
    expect(res.status).toBe(202);
    expect(res.body.data).toEqual({ jobId: "j1", deduped: false });
  });

  it("200 when deduped", async () => {
    (adminWriteJob.submit as jest.Mock).mockResolvedValue({ jobId: "j1", deduped: true });
    const res = await request(app()).post("/admin/write").send({ operations: [validOp] });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ jobId: "j1", deduped: true });
  });
});

describe("GET /admin/writes/:id", () => {
  it("404 when missing", async () => {
    (getJob as jest.Mock).mockResolvedValue(null);
    const res = await request(app()).get("/admin/writes/x");
    expect(res.status).toBe(404);
  });

  it("returns status/result/error", async () => {
    (getJob as jest.Mock).mockResolvedValue({ status: "succeeded", result: { results: [] }, error: null });
    const res = await request(app()).get("/admin/writes/j1");
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("succeeded");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd ops-runner && npx jest adminWrite.route -v`
Expected: FAIL (route module missing).

- [ ] **Step 3: Implement `ops-runner/src/http/routes/adminWrite.ts`**

```ts
import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { validateOperations } from "../../services/writes/validate";
import { hashForDedupe } from "../../services/jobs/dedupe";
import { adminWriteJob } from "../../queue/jobs/adminWrite";
import { getJob } from "../../services/jobs/backgroundJobs";

const router = Router();

router.post("/admin/write", async (req, res) => {
  const validated = validateOperations(req.body?.operations);
  if (!validated.ok) {
    res.status(400).json({ success: false, error: "Invalid operations", data: { issues: validated.issues } });
    return;
  }
  try {
    const dedupeKey = hashForDedupe(validated.operations);
    const out = await adminWriteJob.submit({ operations: validated.operations }, dedupeKey);
    res.status(out.deduped ? 200 : 202).json(successResponse(out));
  } catch (err) {
    res.status(500).json(errorResponse(err instanceof Error ? err.message : String(err)));
  }
});

router.get("/admin/writes/:id", async (req, res) => {
  try {
    const job = await getJob(req.params.id);
    if (!job) {
      res.status(404).json(errorResponse("Write job not found"));
      return;
    }
    res.status(200).json(successResponse({ status: job.status, result: job.result, error: job.error }));
  } catch (err) {
    res.status(500).json(errorResponse(err instanceof Error ? err.message : String(err)));
  }
});

export default router;
```

- [ ] **Step 4: Mount in `ops-runner/src/http/server.ts`**

Add `import adminWriteRoutes from "./routes/adminWrite";` with the other route imports, and `app.use(adminWriteRoutes);` immediately after the existing `app.use(aiRoutes);` line.

- [ ] **Step 5: Run route test + full suite + typecheck**

Run: `cd ops-runner && npx jest adminWrite.route -v && npm run typecheck && npm test`
Expected: PASS (whole suite green).

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/http/routes/adminWrite.ts ops-runner/src/http/server.ts ops-runner/src/__tests__/adminWrite.route.test.ts
git commit -m "feat(ops-runner): POST /admin/write + GET /admin/writes/:id"
```

---

## Task 8: Documentation

**Files:**
- Modify: `ops-runner/README.md`

- [ ] **Step 1: Add an "Admin Write API" subsection** to the AI Core area of `ops-runner/README.md` (real prose):

```markdown
### Admin Write API

Generic, queued writes to the seeded tables. `POST /admin/write` with
`{ operations: WriteOp[] }` where each op is one of:

- `{ table, action: 'insert', rows }`
- `{ table, action: 'upsert', rows, onConflict? }`
- `{ table, action: 'update', values, match }`
- `{ table, action: 'delete', match }`

Operations are validated synchronously against a per-table allowlist/policy
(`services/writes/policy.ts`) and hand-written Zod schemas (`schemas/admin-ops/`).
An invalid batch returns `400` with `data.issues` and nothing is enqueued. A valid
batch is queued (`type='admin-write'` in `background_jobs`) and returns
`{ jobId, deduped }` (202 new / 200 deduped). Operations run in array order; idempotent
re-seeding is expressed as an ordered `delete` + `insert` batch. Attribution
(`creator_id`/`author_id`/`created_by`) is supplied by the caller in the rows — the worker
performs no identity lookups.

Poll `GET /admin/writes/:id` → `{ status, result: { results: [{ table, action, items_affected, error? }] }, error }`.

Adding a table: add its Zod schemas under `schemas/admin-ops/`, then a `WRITE_TABLE_POLICY`
entry (allowed actions, schemas, updatable/matchable columns).

Both the `ai-generate` and `admin-write` job types are declared via the shared
`defineBackgroundJob({ type, work, concurrency })` factory (`queue/defineBackgroundJob.ts`),
which owns queue creation, registration, the `background_jobs` lifecycle, and `submit()`.
Callers depend only on that surface, so the queue transport can later be swapped for a
durable message queue without changing handlers or routes.
```

- [ ] **Step 2: Commit**

```bash
git add ops-runner/README.md
git commit -m "docs(ops-runner): document the Admin Write API + defineBackgroundJob factory"
```

---

## Final verification

- [ ] **Run the whole suite + typecheck**

Run: `cd ops-runner && npm run typecheck && npm test`
Expected: all green (Phase 1 suites + new factory/policy/validate/execute/handler/route suites).

- [ ] **Smoke (manual, optional)** — with the worker running and Supabase configured:

```bash
curl -s -XPOST localhost:8080/admin/write -H 'x-api-key: dev' -H 'content-type: application/json' \
  -d '{"operations":[{"table":"podcast_nomination_metadata","action":"upsert","rows":[{"podcast_id":"<uuid>","x_handle":"@guest","why_this_matters":"…"}],"onConflict":"podcast_id,x_handle"}]}'
# then GET /admin/writes/<jobId>
```
Expected: 202 + jobId, poll → succeeded with `results`.

---

## Self-review notes (coverage check)

- Generic WriteOp contract + endpoints → Tasks 4 (validate), 5 (execute), 6 (handler), 7 (routes).
- Hand-written schemas under `schemas/admin-ops/` → Task 1 (authored against real migration columns; `podcast_nomination_metadata` has no `sources` column).
- Allowlist + policy (actions, updatable/matchable columns) → Task 4.
- Queued + poll via `background_jobs` (`type='admin-write'`) → Tasks 6–7.
- `defineBackgroundJob` factory + `ai-generate` refactored onto it → Task 3.
- Caller-supplied attribution (no Supabase identity lookup) → reflected in schemas (attribution columns are caller-filled) and execute (rows passed through); no seeder helper built.
- Dedup via generic `hashForDedupe` → Task 2; used by the route in Task 7.
- Docs → Task 8.
- No migration (background_jobs reused).
