# Seeding Orchestrator (Phase 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Next-app seam that ties the ops-runner seeder (Phase 1) and admin-ops writer (Phase 2) together: one server-side worker client + one auth-gated async `admin/seed` API (generate / save / poll), plus a small `section_id` registry and server-side variable hydration. Adds one tiny generic `GET /jobs/:id` to the worker.

**Architecture:** The browser never talks to the worker. `pages/api/v2/admin/seed.ts` (dLogos-admin gated) submits jobs to ops-runner through the single `services/opsRunner` client and returns a `jobId`; the client polls `GET /jobs/:id`. Generation variables are finalized server-side from `(podcast_id, x_handle)` and sent complete in the payload (the worker only injects them). Saving formats reviewed rows per-section into the generic `{table, action, rows}` shape `/admin/write` already accepts, stamping attribution server-side.

**Tech Stack:** Next.js Pages Router + TypeScript; Jest (`next/jest`) + `node-mocks-http` for the app; the worker is Express + Jest + `supertest`; Supabase (service role); shared Zod v3 schemas under `schemas/seeding`.

## Global Constraints

- **ops-runner is consumed as-is except one small, generic endpoint:** `GET /jobs/:id`. No new worker job, no new migration, no change to the generate/write jobs.
- **No browser→worker calls.** `services/opsRunner` is server-only; env vars `OPS_RUNNER_URL` + `WORKER_API_KEY` are server-only (never `NEXT_PUBLIC_`).
- **No new schemas.** Reuse `schemas/seeding/*` (validation) and `schemas/admin-ops/*` (worker-side write validation).
- **Attribution is resolved server-side** (`resolveAuthorId`) and stamped onto rows; the worker performs no identity lookup; the browser never supplies identity.
- **Response envelope** is `{ success, error, data }` everywhere (`successResponse`/`errorResponse`).
- **Idempotency is deferred** (tech debt): natural per-section write only (`why_this_matters` → upsert; `topics_questions` → insert).
- **Green gates before every commit:** app `npx tsc --noEmit` + `npx jest <changed test>`; worker `cd ops-runner && npm run typecheck && npm test`.
- **Record tech debt continually** in `docs/tech-debt.md` (Phase 3 entries already seeded).
- One PR for the phase into `feature/bld-2225`; the human pushes/opens it.

---

## File Structure

| File | Responsibility |
|---|---|
| `ops-runner/src/http/routes/jobs.ts` (modify) | Add generic `GET /jobs/:id` (type-agnostic status). |
| `ops-runner/src/__tests__/jobs.route.test.ts` (create) | Test the new GET route. |
| `ops-runner/README.md` (modify) | One-line doc for `GET /jobs/:id`. |
| `services/opsRunner/client.ts` (create) | Server-only worker client: `submitGeneration`, `submitWrite`, `getJob`, `OpsRunnerError`, `WriteOp`. |
| `services/opsRunner/index.ts` (create) | Re-export the client surface. |
| `services/opsRunner/__tests__/client.test.ts` (create) | Client tests (mock `fetch`). |
| `.env.local.example` (modify) | Add `OPS_RUNNER_URL`, `WORKER_API_KEY`. |
| `constants/seedSectionRegistry.ts` (create) | `section_id → { promptKey, table, action, onConflict?, formatRows }`. |
| `constants/__tests__/seedSectionRegistry.test.ts` (create) | Registry + formatter tests. |
| `services/seeding/hydrateVariables.ts` (create) | `buildSeedVariables(supabase, section, context)` → finalized prompt variables. |
| `services/seeding/__tests__/hydrateVariables.test.ts` (create) | Hydration tests (mock Supabase). |
| `pages/api/v2/admin/seed.ts` (create) | The auth-gated route: `POST` generate/save, `GET` poll. |
| `pages/api/v2/admin/__tests__/seed.test.ts` (create) | Route tests (mock deps). |

Tasks are independent and ordered so each commit compiles & passes: 1 (worker) → 2 (client) → 3 (registry) → 4 (hydration, imports 3) → 5 (route, imports 2/3/4).

---

### Task 1: Worker generic `GET /jobs/:id`

**Files:**
- Modify: `ops-runner/src/http/routes/jobs.ts`
- Test: `ops-runner/src/__tests__/jobs.route.test.ts`
- Modify: `ops-runner/README.md`

**Interfaces:**
- Consumes: `getJob(id) => Promise<BackgroundJob | null>` from `ops-runner/src/services/jobs/backgroundJobs.ts` (`BackgroundJob` has `status`, `result`, `stats`, `error`); `successResponse`/`errorResponse` from `../respond`.
- Produces: `GET /jobs/:id` → `{ success, data: { status, result, stats, error } }` (200) or `{ success:false }` (404/500). The Next client (Task 2) calls this.

- [ ] **Step 1: Write the failing test**

Create `ops-runner/src/__tests__/jobs.route.test.ts`:

```typescript
import request from "supertest";
import express from "express";
import jobRoutes from "../http/routes/jobs";

jest.mock("../services/jobs/backgroundJobs", () => ({ getJob: jest.fn() }));
import { getJob } from "../services/jobs/backgroundJobs";

function app() {
  const a = express();
  a.use(express.json());
  a.use(jobRoutes);
  return a;
}

describe("GET /jobs/:id", () => {
  beforeEach(() => jest.clearAllMocks());

  it("404 when the job is missing", async () => {
    (getJob as jest.Mock).mockResolvedValue(null);
    const res = await request(app()).get("/jobs/nope");
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it("returns status/result/stats/error for an existing job", async () => {
    (getJob as jest.Mock).mockResolvedValue({
      id: "j1", type: "ai-generate", status: "succeeded",
      result: { items: [] }, stats: { attempts: 1 }, error: null,
    });
    const res = await request(app()).get("/jobs/j1");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({
      status: "succeeded", result: { items: [] }, stats: { attempts: 1 }, error: null,
    });
  });

  it("500 when the lookup throws", async () => {
    (getJob as jest.Mock).mockRejectedValue(new Error("db down"));
    const res = await request(app()).get("/jobs/j1");
    expect(res.status).toBe(500);
    expect(res.body.error).toContain("db down");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/jobs.route.test.ts`
Expected: FAIL — the GET route doesn't exist yet (404 test may pass by accident via Express default, but the "returns status..." test fails because there's no handler returning the body).

- [ ] **Step 3: Add the GET handler**

Replace the contents of `ops-runner/src/http/routes/jobs.ts` with:

```typescript
import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { getRegistration } from "../../queue/registry";
import { getJob } from "../../services/jobs/backgroundJobs";

const router = Router();

router.post("/jobs/:type", (req, res) => {
  const { type } = req.params;
  const reg = getRegistration(type);
  if (!reg) {
    res.status(404).json(errorResponse(`Unknown job type: ${type}`));
    return;
  }
  const payload = req.body ?? {};
  const dedupeKey = reg.dedupeKeyOf(payload);
  const { deduped } = reg.queue.enqueue(dedupeKey, payload);
  res.status(202).json(successResponse({ type, deduped }));
});

router.get("/jobs/:id", async (req, res) => {
  try {
    const job = await getJob(req.params.id);
    if (!job) {
      res.status(404).json(errorResponse("Job not found"));
      return;
    }
    res.status(200).json(
      successResponse({
        status: job.status,
        result: job.result,
        stats: job.stats,
        error: job.error,
      }),
    );
  } catch (err) {
    res
      .status(500)
      .json(errorResponse(err instanceof Error ? err.message : "Unknown error"));
  }
});

export default router;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ops-runner && npx jest src/__tests__/jobs.route.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Document it in the worker README**

In `ops-runner/README.md`, add this subsection immediately after the "Admin Write API" section:

```markdown
### Generic job status

`GET /jobs/:id` (under `x-api-key`) → `{ success, data: { status, result, stats, error } }` for **any**
job type; reads `background_jobs` by id; `404` if unknown. This is the type-agnostic read counterpart to
`POST /jobs/:type`, so callers (the Next `admin/seed` API, future `admin/manage`, the harness) poll every
job the same way instead of via the per-type `GET /ai/generations/:id` / `GET /admin/writes/:id`.
```

- [ ] **Step 6: Verify worker green, then commit**

Run: `cd ops-runner && npm run typecheck && npm test`
Expected: typecheck clean; all worker tests pass.

```bash
git add ops-runner/src/http/routes/jobs.ts ops-runner/src/__tests__/jobs.route.test.ts ops-runner/README.md
git commit -m "feat(ops-runner): generic GET /jobs/:id for type-agnostic job status"
```

---

### Task 2: Next-app worker client (`services/opsRunner`)

**Files:**
- Create: `services/opsRunner/client.ts`
- Create: `services/opsRunner/index.ts`
- Test: `services/opsRunner/__tests__/client.test.ts`
- Modify: `.env.local.example`

**Interfaces:**
- Consumes: `process.env.OPS_RUNNER_URL`, `process.env.WORKER_API_KEY`; the worker endpoints `POST /ai/generate`, `POST /admin/write`, `GET /jobs/:id`.
- Produces (imported by Task 5):
  - `submitGeneration({ promptKey: string; variables: Record<string,string>; providerOverride?: string }) => Promise<{ jobId: string; deduped: boolean }>`
  - `submitWrite(operations: WriteOp[]) => Promise<{ jobId: string; deduped: boolean }>`
  - `getJob(jobId: string) => Promise<JobStatus>`
  - `class OpsRunnerError extends Error`
  - `type WriteOp` (insert/upsert/update/delete union)

- [ ] **Step 1: Write the failing test**

Create `services/opsRunner/__tests__/client.test.ts`:

```typescript
import { submitGeneration, submitWrite, getJob, OpsRunnerError } from "../client";

const OLD_ENV = process.env;
beforeEach(() => {
  process.env = { ...OLD_ENV, OPS_RUNNER_URL: "https://worker.test", WORKER_API_KEY: "secret" };
  global.fetch = jest.fn();
});
afterEach(() => {
  process.env = OLD_ENV;
  jest.restoreAllMocks();
});

function mockJson(status: number, body: unknown) {
  (global.fetch as jest.Mock).mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
}

it("submitGeneration POSTs /ai/generate with x-api-key and returns data", async () => {
  mockJson(202, { success: true, error: null, data: { jobId: "g1", deduped: false } });
  const out = await submitGeneration({
    promptKey: "nomination.why_this_matters",
    variables: { podcast_name: "P", nominee_name: "N" },
  });
  expect(out).toEqual({ jobId: "g1", deduped: false });
  const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
  expect(url).toBe("https://worker.test/ai/generate");
  expect(init.method).toBe("POST");
  expect(init.headers["x-api-key"]).toBe("secret");
  expect(JSON.parse(init.body)).toEqual({
    promptKey: "nomination.why_this_matters",
    variables: { podcast_name: "P", nominee_name: "N" },
  });
});

it("submitWrite POSTs /admin/write wrapping operations", async () => {
  mockJson(202, { success: true, error: null, data: { jobId: "w1", deduped: false } });
  const ops = [{ table: "topics", action: "insert" as const, rows: [{ title: "x" }] }];
  const out = await submitWrite(ops);
  expect(out).toEqual({ jobId: "w1", deduped: false });
  const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
  expect(url).toBe("https://worker.test/admin/write");
  expect(JSON.parse(init.body)).toEqual({ operations: ops });
});

it("getJob GETs /jobs/:id and unwraps the envelope", async () => {
  mockJson(200, {
    success: true, error: null,
    data: { status: "succeeded", result: { ok: 1 }, stats: null, error: null },
  });
  const out = await getJob("j1");
  expect(out.status).toBe("succeeded");
  const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
  expect(url).toBe("https://worker.test/jobs/j1");
  expect(init.method).toBe("GET");
});

it("throws OpsRunnerError when success:false", async () => {
  mockJson(400, { success: false, error: "bad", data: null });
  await expect(getJob("j1")).rejects.toThrow(OpsRunnerError);
});

it("throws OpsRunnerError on network failure", async () => {
  (global.fetch as jest.Mock).mockRejectedValue(new Error("ECONN"));
  await expect(getJob("j1")).rejects.toThrow(/ops-runner request failed/);
});

it("fails closed when env is missing", async () => {
  delete process.env.OPS_RUNNER_URL;
  await expect(getJob("j1")).rejects.toThrow(/not configured/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest services/opsRunner/__tests__/client.test.ts`
Expected: FAIL — `../client` does not exist.

- [ ] **Step 3: Write the client**

Create `services/opsRunner/client.ts`:

```typescript
// services/opsRunner/client.ts
// Server-ONLY client for the ops-runner worker. The single module that talks to
// the worker — never import this from a browser/client component. Env vars
// OPS_RUNNER_URL + WORKER_API_KEY are server-only (no NEXT_PUBLIC_).

export interface SubmitResult {
  jobId: string;
  deduped: boolean;
}

export type JobLifecycleStatus = "queued" | "running" | "succeeded" | "failed";

export interface JobStatus<T = unknown> {
  status: JobLifecycleStatus;
  result?: T;
  stats?: unknown;
  error?: string | null;
}

// Generic write operation accepted by the worker's /admin/write endpoint.
// Local structural type — the app does not import worker code; the worker
// validates against its own policy.
export type WriteOp =
  | { table: string; action: "insert"; rows: Record<string, unknown>[] }
  | { table: string; action: "upsert"; rows: Record<string, unknown>[]; onConflict?: string }
  | { table: string; action: "update"; values: Record<string, unknown>; match: Record<string, unknown> }
  | { table: string; action: "delete"; match: Record<string, unknown> };

export class OpsRunnerError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = "OpsRunnerError";
  }
}

function getConfig(): { baseUrl: string; apiKey: string } {
  const baseUrl = process.env.OPS_RUNNER_URL;
  const apiKey = process.env.WORKER_API_KEY;
  if (!baseUrl || !apiKey) {
    throw new OpsRunnerError(
      "ops-runner is not configured: set OPS_RUNNER_URL and WORKER_API_KEY",
    );
  }
  return { baseUrl: baseUrl.replace(/\/$/, ""), apiKey };
}

async function request<T>(path: string, init: { method: string; body?: unknown }): Promise<T> {
  const { baseUrl, apiKey } = getConfig();
  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method: init.method,
      headers: { "content-type": "application/json", "x-api-key": apiKey },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch (err) {
    throw new OpsRunnerError(
      `ops-runner request failed: ${err instanceof Error ? err.message : "network error"}`,
    );
  }
  let json: { success: boolean; error: string | null; data: T | null };
  try {
    json = await res.json();
  } catch {
    throw new OpsRunnerError(`ops-runner returned a non-JSON response (HTTP ${res.status})`, res.status);
  }
  if (!res.ok || !json.success) {
    throw new OpsRunnerError(json?.error ?? `ops-runner error (HTTP ${res.status})`, res.status);
  }
  return json.data as T;
}

export function submitGeneration(body: {
  promptKey: string;
  variables: Record<string, string>;
  providerOverride?: string;
}): Promise<SubmitResult> {
  return request<SubmitResult>("/ai/generate", { method: "POST", body });
}

export function submitWrite(operations: WriteOp[]): Promise<SubmitResult> {
  return request<SubmitResult>("/admin/write", { method: "POST", body: { operations } });
}

export function getJob(jobId: string): Promise<JobStatus> {
  return request<JobStatus>(`/jobs/${encodeURIComponent(jobId)}`, { method: "GET" });
}
```

Create `services/opsRunner/index.ts`:

```typescript
export * from "./client";
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest services/opsRunner/__tests__/client.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Add env vars to the example file**

In `.env.local.example`, add:

```bash
# ops-runner worker (server-only; never expose with NEXT_PUBLIC_)
OPS_RUNNER_URL=
WORKER_API_KEY=
```

- [ ] **Step 6: Verify app typecheck, then commit**

Run: `npx tsc --noEmit`
Expected: clean.

```bash
git add services/opsRunner/client.ts services/opsRunner/index.ts services/opsRunner/__tests__/client.test.ts .env.local.example
git commit -m "feat(seed): server-only ops-runner worker client"
```

---

### Task 3: Section registry + formatters (`constants/seedSectionRegistry.ts`)

**Files:**
- Create: `constants/seedSectionRegistry.ts`
- Test: `constants/__tests__/seedSectionRegistry.test.ts`

**Interfaces:**
- Consumes: `WhyThisMattersSchema`, `TopicsQuestionsSchema` from `@/schemas/seeding`; `PromptKey` from `@/constants/ai_prompt_registry`.
- Produces (imported by Tasks 4 & 5):
  - `interface SeedWriteCtx { podcast_id: string; x_handle: string; attribution_id: string }`
  - `interface SeedSection { promptKey: PromptKey; table: string; action: 'insert'|'upsert'; onConflict?: string; formatRows(data: unknown, ctx: SeedWriteCtx): Record<string,unknown>[] }`
  - `const SEED_SECTIONS: Record<string, SeedSection>`
  - `getSeedSection(sectionId: string): SeedSection | undefined`

- [ ] **Step 1: Write the failing test**

Create `constants/__tests__/seedSectionRegistry.test.ts`:

```typescript
import { getSeedSection, SEED_SECTIONS } from "../seedSectionRegistry";

const ctx = { podcast_id: "p1", x_handle: "@nominee", attribution_id: "admin-1" };

it("getSeedSection returns known sections and undefined for unknown", () => {
  expect(getSeedSection("why_this_matters")).toBe(SEED_SECTIONS.why_this_matters);
  expect(getSeedSection("topics_questions")).toBe(SEED_SECTIONS.topics_questions);
  expect(getSeedSection("nope")).toBeUndefined();
});

it("why_this_matters formats one upsert row and drops sources", () => {
  const rows = SEED_SECTIONS.why_this_matters.formatRows(
    { why_this_matters: "Because X", sources: [{ title: "t", url: "https://e.com" }] },
    ctx,
  );
  expect(rows).toEqual([{ podcast_id: "p1", x_handle: "@nominee", why_this_matters: "Because X" }]);
});

it("topics_questions maps items to topic rows with attribution + source", () => {
  const rows = SEED_SECTIONS.topics_questions.formatRows(
    {
      items: [
        { type: "question", title: "Why now?" },
        { type: "statement", title: "Big claim", description: "d" },
      ],
    },
    ctx,
  );
  expect(rows).toEqual([
    { type: "question", title: "Why now?", description: null, podcast_id: "p1", speaker_x_handle: "@nominee", creator_id: "admin-1", source: "ai" },
    { type: "statement", title: "Big claim", description: "d", podcast_id: "p1", speaker_x_handle: "@nominee", creator_id: "admin-1", source: "ai" },
  ]);
});

it("throws when data does not match the seed schema", () => {
  expect(() => SEED_SECTIONS.topics_questions.formatRows({ items: [] }, ctx)).toThrow();
  expect(() => SEED_SECTIONS.why_this_matters.formatRows({ why_this_matters: "" }, ctx)).toThrow();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest constants/__tests__/seedSectionRegistry.test.ts`
Expected: FAIL — `../seedSectionRegistry` does not exist.

- [ ] **Step 3: Write the registry**

Create `constants/seedSectionRegistry.ts`:

```typescript
// constants/seedSectionRegistry.ts
// Bridges a section_id to its prompt (generation) and its table + row formatting
// (saving). Keyed by section_id today; see docs/tech-debt.md — once section_id ==
// prompt_key this registry collapses. The new system reshapes the worker's
// already-validated JSON into table rows; it is NOT the legacy utils/ai parsers.

import { WhyThisMattersSchema, TopicsQuestionsSchema } from "@/schemas/seeding";
import type { PromptKey } from "@/constants/ai_prompt_registry";

export interface SeedWriteCtx {
  podcast_id: string;
  x_handle: string;
  attribution_id: string;
}

export interface SeedSection {
  promptKey: PromptKey;
  table: string;
  action: "insert" | "upsert";
  onConflict?: string;
  formatRows: (data: unknown, ctx: SeedWriteCtx) => Record<string, unknown>[];
}

export const SEED_SECTIONS: Record<string, SeedSection> = {
  why_this_matters: {
    promptKey: "nomination.why_this_matters",
    table: "podcast_nomination_metadata",
    action: "upsert",
    onConflict: "podcast_id,x_handle",
    formatRows: (data, ctx) => {
      const d = WhyThisMattersSchema.parse(data);
      // d.sources intentionally dropped — no column yet (see docs/tech-debt.md).
      return [
        { podcast_id: ctx.podcast_id, x_handle: ctx.x_handle, why_this_matters: d.why_this_matters },
      ];
    },
  },
  topics_questions: {
    promptKey: "nomination.topics_questions",
    table: "topics",
    action: "insert",
    formatRows: (data, ctx) => {
      const d = TopicsQuestionsSchema.parse(data);
      return d.items.map((it) => ({
        type: it.type,
        title: it.title,
        description: it.description ?? null,
        podcast_id: ctx.podcast_id,
        speaker_x_handle: ctx.x_handle,
        creator_id: ctx.attribution_id,
        source: "ai",
      }));
    },
  },
};

export function getSeedSection(sectionId: string): SeedSection | undefined {
  return Object.prototype.hasOwnProperty.call(SEED_SECTIONS, sectionId)
    ? SEED_SECTIONS[sectionId]
    : undefined;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest constants/__tests__/seedSectionRegistry.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Verify typecheck, then commit**

Run: `npx tsc --noEmit`
Expected: clean.

```bash
git add constants/seedSectionRegistry.ts constants/__tests__/seedSectionRegistry.test.ts
git commit -m "feat(seed): section_id registry + per-section row formatters"
```

---

### Task 4: Server-side variable hydration (`services/seeding/hydrateVariables.ts`)

**Files:**
- Create: `services/seeding/hydrateVariables.ts`
- Test: `services/seeding/__tests__/hydrateVariables.test.ts`

**Interfaces:**
- Consumes: `SupabaseClient` (service-role, from the route); `SeedSection` from `@/constants/seedSectionRegistry`; `promptRegistry` from `@/constants/ai_prompt_registry`.
- Produces (imported by Task 5):
  - `interface SeedContext { podcast_id: string; x_handle: string }`
  - `buildSeedVariables(supabase: SupabaseClient, section: SeedSection, context: SeedContext) => Promise<Record<string,string>>`

- [ ] **Step 1: Write the failing test**

Create `services/seeding/__tests__/hydrateVariables.test.ts`:

```typescript
import { buildSeedVariables } from "../hydrateVariables";
import { SEED_SECTIONS } from "@/constants/seedSectionRegistry";

// Minimal Supabase stub: from(table) -> select -> eq -> maybeSingle -> { data }.
function supabaseMock(podcast: unknown, profile: unknown) {
  const make = (data: unknown) => ({
    select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data, error: null }) }) }),
  });
  return { from: (t: string) => make(t === "podcasts" ? podcast : profile) } as never;
}

it("returns podcast_name + nominee_name from the db", async () => {
  const sb = supabaseMock({ name: "The Pod" }, { first_name: "Ada", last_name: "Lovelace" });
  const vars = await buildSeedVariables(sb, SEED_SECTIONS.why_this_matters, {
    podcast_id: "p1", x_handle: "@ada",
  });
  expect(vars).toEqual({ podcast_name: "The Pod", nominee_name: "Ada Lovelace" });
});

it("throws when the podcast is missing", async () => {
  const sb = supabaseMock(null, { first_name: "Ada" });
  await expect(
    buildSeedVariables(sb, SEED_SECTIONS.why_this_matters, { podcast_id: "p1", x_handle: "@ada" }),
  ).rejects.toThrow(/podcast not found/);
});

it("throws when the nominee profile is missing", async () => {
  const sb = supabaseMock({ name: "P" }, null);
  await expect(
    buildSeedVariables(sb, SEED_SECTIONS.why_this_matters, { podcast_id: "p1", x_handle: "@ada" }),
  ).rejects.toThrow(/profile not found/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest services/seeding/__tests__/hydrateVariables.test.ts`
Expected: FAIL — `../hydrateVariables` does not exist.

- [ ] **Step 3: Write the hydration helper**

Create `services/seeding/hydrateVariables.ts`:

```typescript
// services/seeding/hydrateVariables.ts
// Server-side: finalize the COMPLETE prompt variables map from (podcast_id,
// x_handle). Sent whole in the payload to ops-runner, which only injects them
// into the ai_prompts template — the worker never queries Supabase for domain
// data. Keys must cover the prompt's declaredVars (see docs/tech-debt.md re:
// key reconciliation).

import type { SupabaseClient } from "@supabase/supabase-js";
import type { SeedSection } from "@/constants/seedSectionRegistry";
import { promptRegistry } from "@/constants/ai_prompt_registry";

export interface SeedContext {
  podcast_id: string;
  x_handle: string;
}

function normalizeHandle(handle: string): string {
  const trimmed = handle.trim().toLowerCase();
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

export async function buildSeedVariables(
  supabase: SupabaseClient,
  section: SeedSection,
  context: SeedContext,
): Promise<Record<string, string>> {
  const { data: podcast } = await supabase
    .from("podcasts")
    .select("name")
    .eq("id", context.podcast_id)
    .maybeSingle();
  if (!podcast?.name) {
    throw new Error(`[buildSeedVariables] podcast not found for id=${context.podcast_id}`);
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("first_name, last_name")
    .eq("x_handle", normalizeHandle(context.x_handle))
    .maybeSingle();
  if (!profile) {
    throw new Error(`[buildSeedVariables] nominee profile not found for x_handle=${context.x_handle}`);
  }
  const nomineeName = [profile.first_name, profile.last_name].filter(Boolean).join(" ").trim();

  const variables: Record<string, string> = {
    podcast_name: podcast.name,
    nominee_name: nomineeName,
  };

  // Guard the contract: every declared variable for this prompt must have a value.
  const declared = promptRegistry[section.promptKey].declaredVars;
  const missing = declared.filter((k) => !(k in variables));
  if (missing.length > 0) {
    throw new Error(
      `[buildSeedVariables] no value for declared vars: ${missing.join(", ")} (promptKey=${section.promptKey})`,
    );
  }
  return variables;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest services/seeding/__tests__/hydrateVariables.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Verify typecheck, then commit**

Run: `npx tsc --noEmit`
Expected: clean.

```bash
git add services/seeding/hydrateVariables.ts services/seeding/__tests__/hydrateVariables.test.ts
git commit -m "feat(seed): server-side prompt variable hydration"
```

---

### Task 5: The `admin/seed` route (`pages/api/v2/admin/seed.ts`)

**Files:**
- Create: `pages/api/v2/admin/seed.ts`
- Test: `pages/api/v2/admin/__tests__/seed.test.ts`

**Interfaces:**
- Consumes: `requireAdmin` (`@/pages/api/v2/admin/_shared/adminGate`) → `{ adminEmail, serviceClient } | null`; `getDeepAuthUserIds` (`@/utils/auth`) → `{ supabaseUserId, email }`; `resolveAuthorId` (`@/utils/admin/resolveAuthorId`); `getSeedSection` (Task 3); `buildSeedVariables` (Task 4); `submitGeneration`/`submitWrite`/`getJob`/`OpsRunnerError`/`WriteOp` (Task 2); `successResponse`/`errorResponse` (`@/utils/apiHelpers`); `ApiResponse` (`@/types/api`).
- Produces: HTTP contract `POST {action:'generate'|'save', ...}` → `{ jobId, deduped }`; `GET ?jobId=` → `{ status, result, stats?, error }`.

- [ ] **Step 1: Write the failing test**

Create `pages/api/v2/admin/__tests__/seed.test.ts`:

```typescript
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "../seed";

jest.mock("@/pages/api/v2/admin/_shared/adminGate", () => ({
  requireAdmin: jest.fn(() => Promise.resolve({ adminEmail: "a@dlogos.xyz", serviceClient: {} })),
}));
jest.mock("@/utils/auth", () => ({
  getDeepAuthUserIds: jest.fn(() => Promise.resolve({ supabaseUserId: "uid-1", email: "a@dlogos.xyz" })),
}));
jest.mock("@/utils/admin/resolveAuthorId", () => ({
  resolveAuthorId: jest.fn(() => Promise.resolve("attr-1")),
}));
jest.mock("@/services/seeding/hydrateVariables", () => ({
  buildSeedVariables: jest.fn(() => Promise.resolve({ podcast_name: "P", nominee_name: "N" })),
}));
jest.mock("@/services/opsRunner", () => ({
  submitGeneration: jest.fn(),
  submitWrite: jest.fn(),
  getJob: jest.fn(),
  OpsRunnerError: class OpsRunnerError extends Error {},
}));

import { requireAdmin } from "@/pages/api/v2/admin/_shared/adminGate";
import { resolveAuthorId } from "@/utils/admin/resolveAuthorId";
import { submitGeneration, submitWrite, getJob } from "@/services/opsRunner";

beforeEach(() => jest.clearAllMocks());

async function run(opts: Record<string, unknown>) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>(opts as never);
  await handler(req, res);
  return res;
}

it("generate: submits with promptKey + hydrated variables", async () => {
  (submitGeneration as jest.Mock).mockResolvedValue({ jobId: "g1", deduped: false });
  const res = await run({
    method: "POST",
    body: { action: "generate", section_id: "why_this_matters", context: { podcast_id: "p1", x_handle: "@n" } },
  });
  expect(res._getStatusCode()).toBe(200);
  expect(submitGeneration).toHaveBeenCalledWith({
    promptKey: "nomination.why_this_matters",
    variables: { podcast_name: "P", nominee_name: "N" },
    providerOverride: undefined,
  });
  expect(JSON.parse(res._getData()).data).toEqual({ jobId: "g1", deduped: false });
});

it("generate: 400 unknown section, nothing submitted", async () => {
  const res = await run({
    method: "POST",
    body: { action: "generate", section_id: "nope", context: { podcast_id: "p1", x_handle: "@n" } },
  });
  expect(res._getStatusCode()).toBe(400);
  expect(submitGeneration).not.toHaveBeenCalled();
});

it("generate: 400 missing context", async () => {
  const res = await run({ method: "POST", body: { action: "generate", section_id: "why_this_matters" } });
  expect(res._getStatusCode()).toBe(400);
  expect(submitGeneration).not.toHaveBeenCalled();
});

it("save: resolves attribution, formats rows, submits write (topics)", async () => {
  (submitWrite as jest.Mock).mockResolvedValue({ jobId: "w1", deduped: false });
  const res = await run({
    method: "POST",
    body: {
      action: "save", section_id: "topics_questions",
      data: { items: [{ type: "question", title: "Q" }] },
      context: { podcast_id: "p1", x_handle: "@n" },
    },
  });
  expect(res._getStatusCode()).toBe(200);
  expect(resolveAuthorId).toHaveBeenCalledWith({}, undefined, "uid-1");
  expect(submitWrite).toHaveBeenCalledWith([
    {
      table: "topics", action: "insert",
      rows: [{ type: "question", title: "Q", description: null, podcast_id: "p1", speaker_x_handle: "@n", creator_id: "attr-1", source: "ai" }],
    },
  ]);
  expect(JSON.parse(res._getData()).data).toEqual({ jobId: "w1", deduped: false });
});

it("save: why_this_matters builds an upsert op with onConflict", async () => {
  (submitWrite as jest.Mock).mockResolvedValue({ jobId: "w1", deduped: false });
  await run({
    method: "POST",
    body: { action: "save", section_id: "why_this_matters", data: { why_this_matters: "X" }, context: { podcast_id: "p1", x_handle: "@n" } },
  });
  expect(submitWrite).toHaveBeenCalledWith([
    { table: "podcast_nomination_metadata", action: "upsert", rows: [{ podcast_id: "p1", x_handle: "@n", why_this_matters: "X" }], onConflict: "podcast_id,x_handle" },
  ]);
});

it("save: 400 on invalid data, nothing submitted", async () => {
  const res = await run({
    method: "POST",
    body: { action: "save", section_id: "topics_questions", data: { items: [] }, context: { podcast_id: "p1", x_handle: "@n" } },
  });
  expect(res._getStatusCode()).toBe(400);
  expect(submitWrite).not.toHaveBeenCalled();
});

it("save: postAsDlogos:false routes attribution to the admin id", async () => {
  (submitWrite as jest.Mock).mockResolvedValue({ jobId: "w1", deduped: false });
  await run({
    method: "POST",
    body: { action: "save", section_id: "why_this_matters", data: { why_this_matters: "X" }, context: { podcast_id: "p1", x_handle: "@n" }, postAsDlogos: false },
  });
  expect(resolveAuthorId).toHaveBeenCalledWith({}, false, "uid-1");
});

it("poll: returns job status", async () => {
  (getJob as jest.Mock).mockResolvedValue({ status: "succeeded", result: { ok: 1 } });
  const res = await run({ method: "GET", query: { jobId: "j1" } });
  expect(res._getStatusCode()).toBe(200);
  expect(getJob).toHaveBeenCalledWith("j1");
  expect(JSON.parse(res._getData()).data).toEqual({ status: "succeeded", result: { ok: 1 } });
});

it("poll: 400 when jobId missing", async () => {
  const res = await run({ method: "GET", query: {} });
  expect(res._getStatusCode()).toBe(400);
  expect(getJob).not.toHaveBeenCalled();
});

it("unknown action: 400", async () => {
  const res = await run({ method: "POST", body: { action: "frobnicate" } });
  expect(res._getStatusCode()).toBe(400);
});

it("bails when the admin gate fails", async () => {
  (requireAdmin as jest.Mock).mockResolvedValueOnce(null);
  await run({ method: "POST", body: { action: "generate", section_id: "why_this_matters", context: { podcast_id: "p1", x_handle: "@n" } } });
  expect(submitGeneration).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest pages/api/v2/admin/__tests__/seed.test.ts`
Expected: FAIL — `../seed` does not exist.

- [ ] **Step 3: Write the route**

Create `pages/api/v2/admin/seed.ts`:

```typescript
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/pages/api/v2/admin/_shared/adminGate";
import { getDeepAuthUserIds } from "@/utils/auth";
import { resolveAuthorId } from "@/utils/admin/resolveAuthorId";
import { getSeedSection } from "@/constants/seedSectionRegistry";
import { buildSeedVariables } from "@/services/seeding/hydrateVariables";
import { submitGeneration, submitWrite, getJob, OpsRunnerError, type WriteOp } from "@/services/opsRunner";

interface SeedBody {
  action?: string;
  section_id?: string;
  context?: unknown;
  data?: unknown;
  postAsDlogos?: boolean;
  providerOverride?: string;
}

function parseContext(raw: unknown): { podcast_id: string; x_handle: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  if (typeof c.podcast_id !== "string" || !c.podcast_id.trim()) return null;
  if (typeof c.x_handle !== "string" || !c.x_handle.trim()) return null;
  return { podcast_id: c.podcast_id, x_handle: c.x_handle };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["GET", "POST"] });
  if (!gate) return;
  const { serviceClient } = gate;

  try {
    if (req.method === "GET") {
      const jobId = typeof req.query.jobId === "string" ? req.query.jobId.trim() : "";
      if (!jobId) {
        res.status(400).json(errorResponse("jobId is required"));
        return;
      }
      const status = await getJob(jobId);
      res.status(200).json(successResponse(status));
      return;
    }

    const body = (req.body ?? {}) as SeedBody;

    if (body.action === "generate") {
      const section = getSeedSection(body.section_id ?? "");
      if (!section) {
        res.status(400).json(errorResponse(`Unknown section_id: ${body.section_id}`));
        return;
      }
      const context = parseContext(body.context);
      if (!context) {
        res.status(400).json(errorResponse("context.podcast_id and context.x_handle are required"));
        return;
      }
      let variables: Record<string, string>;
      try {
        variables = await buildSeedVariables(serviceClient, section, context);
      } catch (err) {
        res.status(400).json(errorResponse(err instanceof Error ? err.message : "Hydration failed"));
        return;
      }
      const out = await submitGeneration({
        promptKey: section.promptKey,
        variables,
        providerOverride: typeof body.providerOverride === "string" ? body.providerOverride : undefined,
      });
      res.status(200).json(successResponse(out));
      return;
    }

    if (body.action === "save") {
      const section = getSeedSection(body.section_id ?? "");
      if (!section) {
        res.status(400).json(errorResponse(`Unknown section_id: ${body.section_id}`));
        return;
      }
      const context = parseContext(body.context);
      if (!context) {
        res.status(400).json(errorResponse("context.podcast_id and context.x_handle are required"));
        return;
      }
      const { supabaseUserId } = await getDeepAuthUserIds(req);
      const attribution_id = await resolveAuthorId(serviceClient, body.postAsDlogos, supabaseUserId);

      let rows: Record<string, unknown>[];
      try {
        rows = section.formatRows(body.data, { ...context, attribution_id });
      } catch (err) {
        res.status(400).json(errorResponse(err instanceof Error ? err.message : "Invalid data"));
        return;
      }

      const op = {
        table: section.table,
        action: section.action,
        rows,
        ...(section.action === "upsert" && section.onConflict ? { onConflict: section.onConflict } : {}),
      } as WriteOp;

      const out = await submitWrite([op]);
      res.status(200).json(successResponse(out));
      return;
    }

    res.status(400).json(errorResponse("Unknown or missing action (expected 'generate' or 'save')"));
  } catch (err) {
    if (err instanceof OpsRunnerError) {
      res.status(502).json(errorResponse(err.message));
    } else {
      res.status(500).json(errorResponse(err instanceof Error ? err.message : "Internal error"));
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest pages/api/v2/admin/__tests__/seed.test.ts`
Expected: PASS (11 tests).

- [ ] **Step 5: Verify full app gates green, then commit**

Run: `npx tsc --noEmit && npx jest services/opsRunner constants/__tests__/seedSectionRegistry.test.ts services/seeding pages/api/v2/admin/__tests__/seed.test.ts`
Expected: typecheck clean; all Phase-3 app tests pass.

```bash
git add pages/api/v2/admin/seed.ts pages/api/v2/admin/__tests__/seed.test.ts
git commit -m "feat(seed): admin/seed API — async generate/save/poll over ops-runner"
```

---

## Final verification (before opening the PR)

- [ ] App: `npx tsc --noEmit` clean; `npx jest` green (at least the new suites).
- [ ] Worker: `cd ops-runner && npm run typecheck && npm test` green.
- [ ] `git log --oneline` shows the 5 task commits; branch is `feature/seeding-orchestrator-phase-3`.
- [ ] Hand off to the human to push the branch and open the PR into `feature/bld-2225`.

## Self-Review (completed by plan author)

- **Spec coverage:** generic `GET /jobs/:id` (Task 1); server-only client w/ `submitGeneration`/`submitWrite`/`getJob` (Task 2); `section_id` registry + formatters incl. dropped `sources` and natural per-section action (Task 3); server-side variable hydration + declaredVars guard (Task 4); auth-gated async route w/ generate/save/poll, server-side attribution, validation→400, OpsRunnerError→502 (Task 5); env vars + no-NEXT_PUBLIC_ (Task 2). All spec sections map to a task.
- **Deferred/known (already in `docs/tech-debt.md`):** idempotency (insert/upsert only); `why_this_matters.sources` dropped; variable-key reconciliation (hydration guards declaredVars; if a seeded prompt template uses different tokens, update the hydrator + rows together); confirm the `podcasts` PK column is `id` and `profiles` display name = `first_name`+`last_name` at first run.
- **Type consistency:** `SeedSection`/`SeedWriteCtx`/`getSeedSection` (Task 3) used verbatim in Tasks 4–5; `WriteOp`/`submit*`/`getJob`/`OpsRunnerError` (Task 2) used verbatim in Task 5; `requireAdmin` returns `{ adminEmail, serviceClient }` and the route fetches `supabaseUserId` separately via `getDeepAuthUserIds` (matches `adminGate.ts`).
- **No placeholders:** every code/test step is complete and runnable.
