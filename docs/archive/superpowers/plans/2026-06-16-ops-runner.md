# ops-runner Scaffold Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up `ops-runner`, a standalone HTTP-first backend app at the repo root for mission-critical/long-running work (seeding, admin, emails, scraping, LLM), with API-key auth, in-memory dedup queues, and integration Service modules — scaffold only.

**Architecture:** A new Railway-deployed Node app (sibling to `worker/`, which is untouched). An Express server receives requests, authenticates them with an API key, and enqueues them into in-memory dedup queues that drain with bounded concurrency. Integrations (Supabase, Slack, Email, LLM) are Service modules consumed by job handlers. The LLM service is scaffolding only (stubs that throw, no SDK wiring). A `RUN_MODE` switch and empty `poll/` slot reserve space to migrate `worker/`'s polling loop later.

**Tech Stack:** TypeScript (CommonJS, `tsx`), Express, `@supabase/supabase-js`, Jest + ts-jest. Mirrors `worker/`'s tooling.

---

## File Structure

All new files under `ops-runner/` unless noted:

- `package.json`, `tsconfig.json`, `jest.config.js`, `railway.json`, `.gitignore`, `.env.example` — tooling (mirror `worker/`).
- `src/main.ts` — entrypoint; reads `RUN_MODE`, fail-closed on missing API key, starts HTTP server.
- `src/config.ts` — env loader (defaults + optional keys).
- `src/log.ts` — structured JSON logger (ported from `worker/src/log.ts`).
- `src/queue/InMemoryQueue.ts` — generic dedup queue, bounded concurrency.
- `src/queue/registry.ts` — job-type → {queue, handler} registry (ships empty).
- `src/http/respond.ts` — `{success,error,data}` response helpers.
- `src/http/auth.ts` — API-key middleware (constant-time compare).
- `src/http/routes/health.ts` — `GET /health` (unauthenticated).
- `src/http/routes/jobs.ts` — `POST /jobs/:type` (authenticated).
- `src/http/server.ts` — Express app factory + `listen`.
- `src/services/supabase.ts` — lazy service-role client.
- `src/services/slack.ts` — `postMessage` via webhook.
- `src/services/email.ts` — provider-agnostic stub.
- `src/services/llm/{types,claude,openai,grok,index}.ts` — LLM scaffolding.
- `src/poll/.gitkeep` — reserved for future `worker/` migration.
- `src/__tests__/{config,InMemoryQueue,registry,auth,llm}.test.ts` — tests.
- Repo root: `tsconfig.json` exclude + `.vercelignore` — keep ops-runner out of the Next app's typecheck/Vercel deploy.

---

### Task 1: App skeleton & tooling

**Files:**
- Create: `ops-runner/package.json`
- Create: `ops-runner/tsconfig.json`
- Create: `ops-runner/jest.config.js`
- Create: `ops-runner/railway.json`
- Create: `ops-runner/.gitignore`
- Create: `ops-runner/.env.example`
- Create: `ops-runner/src/log.ts`
- Create: `ops-runner/src/poll/.gitkeep`

- [ ] **Step 1: Create `ops-runner/package.json`**

```json
{
  "name": "dlogos-ops-runner",
  "private": true,
  "type": "commonjs",
  "scripts": {
    "start": "tsx src/main.ts",
    "test": "jest",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@supabase/supabase-js": "^2.45.0",
    "express": "^4.21.0",
    "tsx": "^4.19.0"
  },
  "devDependencies": {
    "@types/express": "^4.17.21",
    "@types/jest": "^29.5.12",
    "@types/node": "^22.5.0",
    "jest": "^29.7.0",
    "ts-jest": "^29.2.5",
    "typescript": "^5.5.4"
  }
}
```

- [ ] **Step 2: Create `ops-runner/tsconfig.json`** (mirrors `worker/tsconfig.json`)

```json
{
  "compilerOptions": {
    "module": "CommonJS",
    "moduleResolution": "node",
    "target": "ES2022",
    "strict": true,
    "types": ["node", "jest"],
    "esModuleInterop": true,
    "skipLibCheck": true,
    "outDir": "dist",
    "rootDir": "src"
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Create `ops-runner/jest.config.js`**

```js
/** @type {import('jest').Config} */
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  testMatch: ["**/src/__tests__/**/*.test.ts"],
  moduleFileExtensions: ["ts", "js", "json"],
};
```

- [ ] **Step 4: Create `ops-runner/railway.json`**

```json
{
  "$schema": "https://railway.app/railway.schema.json",
  "build": { "builder": "NIXPACKS" },
  "deploy": { "startCommand": "npm start", "restartPolicyType": "ON_FAILURE", "restartPolicyMaxRetries": 10 }
}
```

- [ ] **Step 5: Create `ops-runner/.gitignore`**

```gitignore
node_modules/
dist/
.env
.env.local
```

- [ ] **Step 6: Create `ops-runner/.env.example`**

```dotenv
# HTTP server
RUN_MODE=http
PORT=8080
WORKER_API_KEY=

# Queue
QUEUE_CONCURRENCY=2

# Supabase (service role)
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=

# Slack
SLACK_WEBHOOK_URL=

# LLM providers (not used until LLM service is implemented)
ANTHROPIC_API_KEY=
OPENAI_API_KEY=
GROK_API_KEY=
```

- [ ] **Step 7: Create `ops-runner/src/log.ts`** (ported verbatim from `worker/src/log.ts`)

```ts
type Meta = Record<string, unknown>;

function write(level: "info" | "warn" | "error", msg: string, meta?: Meta): void {
  process.stdout.write(
    JSON.stringify({ level, msg, ...meta, ts: new Date().toISOString() }) + "\n"
  );
}

export const log = {
  info(msg: string, meta?: Meta): void { write("info", msg, meta); },
  warn(msg: string, meta?: Meta): void { write("warn", msg, meta); },
  error(msg: string, meta?: Meta): void { write("error", msg, meta); },
};
```

- [ ] **Step 8: Create `ops-runner/src/poll/.gitkeep`** (empty file reserving the migration slot)

```

```

- [ ] **Step 9: Install dependencies**

Run: `cd ops-runner && npm install`
Expected: lockfile created, `node_modules/` populated, no errors.

- [ ] **Step 10: Commit**

```bash
git add ops-runner/package.json ops-runner/package-lock.json ops-runner/tsconfig.json ops-runner/jest.config.js ops-runner/railway.json ops-runner/.gitignore ops-runner/.env.example ops-runner/src/log.ts ops-runner/src/poll/.gitkeep
git commit -m "chore(ops-runner): scaffold app tooling and logger

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: Config loader

**Files:**
- Create: `ops-runner/src/config.ts`
- Test: `ops-runner/src/__tests__/config.test.ts`

- [ ] **Step 1: Write the failing test** — create `ops-runner/src/__tests__/config.test.ts`

```ts
describe("config", () => {
  const KEYS = ["RUN_MODE", "PORT", "WORKER_API_KEY", "QUEUE_CONCURRENCY", "SUPABASE_URL"];

  beforeEach(() => {
    jest.resetModules();
    for (const k of KEYS) delete process.env[k];
  });

  it("provides defaults when env is unset", () => {
    let config: any;
    jest.isolateModules(() => { config = require("../config").config; });
    expect(config.runMode).toBe("http");
    expect(config.port).toBe(8080);
    expect(config.queueConcurrency).toBe(2);
    expect(config.workerApiKey).toBeNull();
    expect(config.supabaseUrl).toBeNull();
  });

  it("reads env overrides", () => {
    process.env.PORT = "9000";
    process.env.WORKER_API_KEY = "secret";
    process.env.QUEUE_CONCURRENCY = "5";
    let config: any;
    jest.isolateModules(() => { config = require("../config").config; });
    expect(config.port).toBe(9000);
    expect(config.workerApiKey).toBe("secret");
    expect(config.queueConcurrency).toBe(5);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/config.test.ts`
Expected: FAIL — cannot find module `../config`.

- [ ] **Step 3: Write `ops-runner/src/config.ts`**

```ts
function optional(name: string): string | null {
  return process.env[name] ?? null;
}

export const config = {
  runMode: process.env.RUN_MODE ?? "http",
  port: Number(process.env.PORT ?? 8080),
  workerApiKey: optional("WORKER_API_KEY"),
  queueConcurrency: Number(process.env.QUEUE_CONCURRENCY ?? 2),
  supabaseUrl: optional("SUPABASE_URL"),
  supabaseServiceRoleKey: optional("SUPABASE_SERVICE_ROLE_KEY"),
  slackWebhookUrl: optional("SLACK_WEBHOOK_URL"),
  anthropicApiKey: optional("ANTHROPIC_API_KEY"),
  openaiApiKey: optional("OPENAI_API_KEY"),
  grokApiKey: optional("GROK_API_KEY"),
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ops-runner && npx jest src/__tests__/config.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/config.ts ops-runner/src/__tests__/config.test.ts
git commit -m "feat(ops-runner): add env config loader

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: In-memory dedup queue

**Files:**
- Create: `ops-runner/src/queue/InMemoryQueue.ts`
- Test: `ops-runner/src/__tests__/InMemoryQueue.test.ts`

- [ ] **Step 1: Write the failing test** — create `ops-runner/src/__tests__/InMemoryQueue.test.ts`

```ts
import { InMemoryQueue } from "../queue/InMemoryQueue";

function deferred<T = void>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

// Let queued microtasks/promise callbacks settle.
async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
}

describe("InMemoryQueue", () => {
  it("drops a duplicate while the key is in flight, running the handler once", async () => {
    const gate = deferred();
    const calls: string[] = [];
    const q = new InMemoryQueue<string>({
      name: "t",
      concurrency: 1,
      handler: async (p) => { calls.push(p); await gate.promise; },
    });

    const first = q.enqueue("k", "a");   // claims slot, awaits gate
    const second = q.enqueue("k", "b");  // same key, in flight → dropped

    expect(first.deduped).toBe(false);
    expect(second.deduped).toBe(true);

    gate.resolve();
    await flush();
    expect(calls).toEqual(["a"]);
  });

  it("respects the concurrency limit", async () => {
    const gate = deferred();
    let active = 0;
    let maxActive = 0;
    const q = new InMemoryQueue<number>({
      name: "t",
      concurrency: 2,
      handler: async () => { active++; maxActive = Math.max(maxActive, active); await gate.promise; active--; },
    });

    q.enqueue("1", 1);
    q.enqueue("2", 2);
    q.enqueue("3", 3);
    await flush();

    expect(q.inFlight()).toBe(2);
    expect(maxActive).toBe(2);

    gate.resolve();
    await flush();
    expect(maxActive).toBe(2);
  });

  it("isolates handler errors and releases the key", async () => {
    const q = new InMemoryQueue<string>({
      name: "t",
      concurrency: 1,
      handler: async (p) => { if (p === "bad") throw new Error("boom"); },
    });

    expect(q.enqueue("k", "bad").deduped).toBe(false);
    await flush();
    // Key released after failure → can enqueue again.
    expect(q.enqueue("k", "ok").deduped).toBe(false);
    await flush();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/InMemoryQueue.test.ts`
Expected: FAIL — cannot find module `../queue/InMemoryQueue`.

- [ ] **Step 3: Write `ops-runner/src/queue/InMemoryQueue.ts`**

```ts
import { log } from "../log";

export interface QueueOptions<T> {
  name: string;
  handler: (payload: T) => Promise<void>;
  concurrency?: number;
}

interface QueueItem<T> {
  key: string;
  payload: T;
}

/**
 * Bounded-concurrency FIFO queue that drops duplicate enqueues for a key that is
 * already pending or in flight (coalesce-to-first). In-memory only: items are
 * lost on process restart and not shared across instances.
 */
export class InMemoryQueue<T> {
  private readonly name: string;
  private readonly handler: (payload: T) => Promise<void>;
  private readonly concurrency: number;
  private readonly backlog: QueueItem<T>[] = [];
  private readonly live = new Set<string>();
  private running = 0;

  constructor(opts: QueueOptions<T>) {
    this.name = opts.name;
    this.handler = opts.handler;
    this.concurrency = opts.concurrency ?? 2;
  }

  enqueue(dedupeKey: string, payload: T): { deduped: boolean } {
    if (this.live.has(dedupeKey)) return { deduped: true };
    this.live.add(dedupeKey);
    this.backlog.push({ key: dedupeKey, payload });
    this.drain();
    return { deduped: false };
  }

  size(): number { return this.backlog.length; }
  inFlight(): number { return this.running; }

  private drain(): void {
    while (this.running < this.concurrency && this.backlog.length > 0) {
      const item = this.backlog.shift()!;
      this.running++;
      void this.process(item);
    }
  }

  private async process(item: QueueItem<T>): Promise<void> {
    try {
      await this.handler(item.payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log.error("queue handler failed", { queue: this.name, key: item.key, message });
    } finally {
      this.live.delete(item.key);
      this.running--;
      this.drain();
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ops-runner && npx jest src/__tests__/InMemoryQueue.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/queue/InMemoryQueue.ts ops-runner/src/__tests__/InMemoryQueue.test.ts
git commit -m "feat(ops-runner): add in-memory dedup queue

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: Job registry

**Files:**
- Create: `ops-runner/src/queue/registry.ts`
- Test: `ops-runner/src/__tests__/registry.test.ts`

- [ ] **Step 1: Write the failing test** — create `ops-runner/src/__tests__/registry.test.ts`

```ts
import { register, getRegistration } from "../queue/registry";
import { InMemoryQueue } from "../queue/InMemoryQueue";

describe("registry", () => {
  it("registers and retrieves a job type", () => {
    const queue = new InMemoryQueue<{ id: string }>({ name: "demo", handler: async () => {} });
    register({ type: "demo", queue, dedupeKeyOf: (p) => p.id });

    const reg = getRegistration("demo");
    expect(reg?.type).toBe("demo");
    expect(reg?.dedupeKeyOf({ id: "x" })).toBe("x");
  });

  it("returns undefined for an unknown type", () => {
    expect(getRegistration("nope")).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/registry.test.ts`
Expected: FAIL — cannot find module `../queue/registry`.

- [ ] **Step 3: Write `ops-runner/src/queue/registry.ts`**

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

// Scaffold ships with no registered job types. Register concrete jobs here as
// they are built, e.g.:
//   register({ type: "send-email", queue: emailQueue, dedupeKeyOf: (p) => p.to });
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ops-runner && npx jest src/__tests__/registry.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/queue/registry.ts ops-runner/src/__tests__/registry.test.ts
git commit -m "feat(ops-runner): add job type registry

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: HTTP response helpers & API-key auth

**Files:**
- Create: `ops-runner/src/http/respond.ts`
- Create: `ops-runner/src/http/auth.ts`
- Test: `ops-runner/src/__tests__/auth.test.ts`

- [ ] **Step 1: Write `ops-runner/src/http/respond.ts`** (no test — trivial pure helpers, exercised via auth/route tests)

```ts
export interface ApiResponse<T> {
  success: boolean;
  error: string | null;
  data: T | null;
}

export function successResponse<T>(data: T): ApiResponse<T> {
  return { success: true, error: null, data };
}

export function errorResponse(error: string): ApiResponse<never> {
  return { success: false, error, data: null };
}
```

- [ ] **Step 2: Write the failing test** — create `ops-runner/src/__tests__/auth.test.ts`

```ts
import type { Request, Response, NextFunction } from "express";

function loadAuth(apiKey: string | undefined) {
  let mod!: typeof import("../http/auth");
  jest.isolateModules(() => {
    delete process.env.WORKER_API_KEY;
    if (apiKey !== undefined) process.env.WORKER_API_KEY = apiKey;
    mod = require("../http/auth");
  });
  return mod;
}

function mockReqRes(providedKey?: string) {
  const req = { header: (n: string) => (n === "x-api-key" ? providedKey : undefined) } as unknown as Request;
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) { this.statusCode = code; return this; },
    json(b: unknown) { this.body = b; return this; },
  } as unknown as Response & { statusCode: number; body: unknown };
  const next = jest.fn() as unknown as NextFunction;
  return { req, res, next };
}

describe("apiKeyAuth", () => {
  it("calls next() when the key matches", () => {
    const { apiKeyAuth } = loadAuth("secret");
    const { req, res, next } = mockReqRes("secret");
    apiKeyAuth(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect((res as any).statusCode).toBe(200);
  });

  it("returns 401 when the key is wrong", () => {
    const { apiKeyAuth } = loadAuth("secret");
    const { req, res, next } = mockReqRes("nope");
    apiKeyAuth(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect((res as any).statusCode).toBe(401);
    expect((res as any).body).toEqual({ success: false, error: "Unauthorized", data: null });
  });

  it("returns 401 when no key is provided", () => {
    const { apiKeyAuth } = loadAuth("secret");
    const { req, res, next } = mockReqRes(undefined);
    apiKeyAuth(req, res, next);
    expect((res as any).statusCode).toBe(401);
  });

  it("returns 401 when the server has no key configured", () => {
    const { apiKeyAuth } = loadAuth(undefined);
    const { req, res, next } = mockReqRes("anything");
    apiKeyAuth(req, res, next);
    expect((res as any).statusCode).toBe(401);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/auth.test.ts`
Expected: FAIL — cannot find module `../http/auth`.

- [ ] **Step 4: Write `ops-runner/src/http/auth.ts`**

```ts
import type { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "crypto";
import { config } from "../config";
import { errorResponse } from "./respond";

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

export function apiKeyAuth(req: Request, res: Response, next: NextFunction): void {
  const expected = config.workerApiKey;
  const provided = req.header("x-api-key") ?? "";
  if (!expected || !safeEqual(provided, expected)) {
    res.status(401).json(errorResponse("Unauthorized"));
    return;
  }
  next();
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd ops-runner && npx jest src/__tests__/auth.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/http/respond.ts ops-runner/src/http/auth.ts ops-runner/src/__tests__/auth.test.ts
git commit -m "feat(ops-runner): add api-key auth and response helpers

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 6: HTTP routes & server

**Files:**
- Create: `ops-runner/src/http/routes/health.ts`
- Create: `ops-runner/src/http/routes/jobs.ts`
- Create: `ops-runner/src/http/server.ts`

No new test (server.ts is wiring; routes depend on registry/queue already covered, and auth is unit-tested). Verified end-to-end manually in Task 9 and the final smoke test.

- [ ] **Step 1: Write `ops-runner/src/http/routes/health.ts`**

```ts
import { Router } from "express";
import { successResponse } from "../respond";

const router = Router();

router.get("/health", (_req, res) => {
  res.json(successResponse({ status: "ok" }));
});

export default router;
```

- [ ] **Step 2: Write `ops-runner/src/http/routes/jobs.ts`**

```ts
import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { getRegistration } from "../../queue/registry";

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

export default router;
```

- [ ] **Step 3: Write `ops-runner/src/http/server.ts`**

```ts
import express, { type Express } from "express";
import { log } from "../log";
import { apiKeyAuth } from "./auth";
import healthRoutes from "./routes/health";
import jobRoutes from "./routes/jobs";

export function createServer(): Express {
  const app = express();
  app.use(express.json());

  // Unauthenticated.
  app.use(healthRoutes);

  // Everything below requires the API key.
  app.use(apiKeyAuth);
  app.use(jobRoutes);

  return app;
}

export function startServer(port: number): ReturnType<Express["listen"]> {
  const app = createServer();
  return app.listen(port, () => log.info("ops-runner http up", { port }));
}
```

- [ ] **Step 4: Typecheck**

Run: `cd ops-runner && npm run typecheck`
Expected: no output, exit 0.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/http/routes/health.ts ops-runner/src/http/routes/jobs.ts ops-runner/src/http/server.ts
git commit -m "feat(ops-runner): add http server, health and jobs routes

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 7: Integration services (Supabase, Slack, Email)

**Files:**
- Create: `ops-runner/src/services/supabase.ts`
- Create: `ops-runner/src/services/slack.ts`
- Create: `ops-runner/src/services/email.ts`

No new tests: supabase/slack require network/clients and email is a stub. Behavior here is lazy config validation, verified by typecheck and the smoke test.

- [ ] **Step 1: Write `ops-runner/src/services/supabase.ts`**

```ts
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config } from "../config";

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (client) return client;
  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
    throw new Error("Supabase not configured: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  }
  client = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: { persistSession: false },
  });
  return client;
}
```

- [ ] **Step 2: Write `ops-runner/src/services/slack.ts`**

```ts
import { config } from "../config";
import { log } from "../log";

export interface SlackMessage {
  text: string;
  channel?: string;
}

export async function postMessage(msg: SlackMessage): Promise<void> {
  if (!config.slackWebhookUrl) {
    throw new Error("Slack not configured: set SLACK_WEBHOOK_URL");
  }
  const res = await fetch(config.slackWebhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: msg.text, channel: msg.channel }),
  });
  if (!res.ok) {
    throw new Error(`Slack post failed: ${res.status}`);
  }
  log.info("slack message posted", { channel: msg.channel ?? null });
}
```

- [ ] **Step 3: Write `ops-runner/src/services/email.ts`**

```ts
import { log } from "../log";

export interface EmailMessage {
  to: string;
  subject: string;
  html?: string;
  text?: string;
}

/**
 * Provider-agnostic stub. Logs and no-ops until a provider (Resend/SES/etc.)
 * is wired. Swap the body for the real provider call when an email job is built.
 */
export async function send(msg: EmailMessage): Promise<void> {
  log.warn("email send stubbed (no provider configured)", { to: msg.to, subject: msg.subject });
}
```

- [ ] **Step 4: Typecheck**

Run: `cd ops-runner && npm run typecheck`
Expected: no output, exit 0.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/services/supabase.ts ops-runner/src/services/slack.ts ops-runner/src/services/email.ts
git commit -m "feat(ops-runner): add supabase, slack, email services

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 8: LLM service scaffolding

**Files:**
- Create: `ops-runner/src/services/llm/types.ts`
- Create: `ops-runner/src/services/llm/claude.ts`
- Create: `ops-runner/src/services/llm/openai.ts`
- Create: `ops-runner/src/services/llm/grok.ts`
- Create: `ops-runner/src/services/llm/index.ts`
- Test: `ops-runner/src/__tests__/llm.test.ts`

- [ ] **Step 1: Write the failing test** — create `ops-runner/src/__tests__/llm.test.ts`

```ts
import { getLLM } from "../services/llm";

describe("getLLM", () => {
  it.each(["claude", "gpt", "grok"] as const)("returns the %s provider", (name) => {
    expect(getLLM(name).name).toBe(name);
  });

  it("throws on an unknown provider", () => {
    // @ts-expect-error testing invalid input
    expect(() => getLLM("bogus")).toThrow("Unknown LLM provider: bogus");
  });

  it("stub complete() throws not implemented", async () => {
    await expect(getLLM("claude").complete({ prompt: "hi" })).rejects.toThrow("not implemented");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/llm.test.ts`
Expected: FAIL — cannot find module `../services/llm`.

- [ ] **Step 3: Write `ops-runner/src/services/llm/types.ts`**

```ts
export type LLMProviderName = "claude" | "gpt" | "grok";

export interface CompleteOptions {
  prompt: string;
  system?: string;
  model?: string;
  maxTokens?: number;
}

export interface LLMProvider {
  readonly name: LLMProviderName;
  complete(opts: CompleteOptions): Promise<string>;
}
```

- [ ] **Step 4: Write `ops-runner/src/services/llm/claude.ts`**

```ts
import type { LLMProvider, CompleteOptions } from "./types";

// Scaffold only. Real wiring uses @anthropic-ai/sdk (default model claude-opus-4-8);
// confirm SDK call shape against the claude-api skill when implementing.
export const claude: LLMProvider = {
  name: "claude",
  async complete(_opts: CompleteOptions): Promise<string> {
    throw new Error("not implemented");
  },
};
```

- [ ] **Step 5: Write `ops-runner/src/services/llm/openai.ts`**

```ts
import type { LLMProvider, CompleteOptions } from "./types";

// Scaffold only. Real wiring uses the openai SDK.
export const openai: LLMProvider = {
  name: "gpt",
  async complete(_opts: CompleteOptions): Promise<string> {
    throw new Error("not implemented");
  },
};
```

- [ ] **Step 6: Write `ops-runner/src/services/llm/grok.ts`**

```ts
import type { LLMProvider, CompleteOptions } from "./types";

// Scaffold only. Real wiring uses xAI via the OpenAI-compatible SDK (custom baseURL).
export const grok: LLMProvider = {
  name: "grok",
  async complete(_opts: CompleteOptions): Promise<string> {
    throw new Error("not implemented");
  },
};
```

- [ ] **Step 7: Write `ops-runner/src/services/llm/index.ts`**

```ts
import type { LLMProvider, LLMProviderName } from "./types";
import { claude } from "./claude";
import { openai } from "./openai";
import { grok } from "./grok";

const providers: Record<LLMProviderName, LLMProvider> = {
  claude,
  gpt: openai,
  grok,
};

export function getLLM(name: LLMProviderName): LLMProvider {
  const provider = providers[name];
  if (!provider) {
    throw new Error(`Unknown LLM provider: ${name}`);
  }
  return provider;
}

export type { LLMProvider, LLMProviderName, CompleteOptions } from "./types";
```

- [ ] **Step 8: Run test to verify it passes**

Run: `cd ops-runner && npx jest src/__tests__/llm.test.ts`
Expected: PASS (5 tests — 3 parametrized + 2).

- [ ] **Step 9: Commit**

```bash
git add ops-runner/src/services/llm ops-runner/src/__tests__/llm.test.ts
git commit -m "feat(ops-runner): add LLM provider scaffolding (claude/gpt/grok stubs)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 9: Entrypoint

**Files:**
- Create: `ops-runner/src/main.ts`

- [ ] **Step 1: Write `ops-runner/src/main.ts`**

```ts
import { config } from "./config";
import { startServer } from "./http/server";
import { log } from "./log";

function main(): void {
  if (config.runMode !== "http") {
    // `poll` mode is reserved for the future worker/ migration.
    log.warn("RUN_MODE not implemented yet, falling back to http", { runMode: config.runMode });
  }
  if (!config.workerApiKey) {
    throw new Error("WORKER_API_KEY is required to start the HTTP server");
  }
  startServer(config.port);
}

main();
```

- [ ] **Step 2: Manual smoke test — fail-closed without key**

Run: `cd ops-runner && WORKER_API_KEY= npx tsx src/main.ts`
Expected: process exits with error `WORKER_API_KEY is required to start the HTTP server`.

- [ ] **Step 3: Manual smoke test — boots and serves**

Run (terminal A): `cd ops-runner && WORKER_API_KEY=test PORT=8080 npx tsx src/main.ts`
Expected: logs `{"level":"info","msg":"ops-runner http up","port":8080,...}`.

Run (terminal B), then stop terminal A with Ctrl-C:
```bash
curl -s localhost:8080/health
# {"success":true,"error":null,"data":{"status":"ok"}}
curl -s -X POST localhost:8080/jobs/demo
# {"success":false,"error":"Unauthorized","data":null}   (401)
curl -s -X POST localhost:8080/jobs/demo -H "x-api-key: test"
# {"success":false,"error":"Unknown job type: demo","data":null}   (404, no jobs registered)
```

- [ ] **Step 4: Commit**

```bash
git add ops-runner/src/main.ts
git commit -m "feat(ops-runner): add entrypoint with fail-closed api key check

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 10: Keep ops-runner out of the Next app build

The repo-root `tsconfig.json` includes `**/*.ts`, which would pull `ops-runner/src` into the Next app's `npx tsc --noEmit`. Exclude it (mirrors the existing `.vercelignore` precedent for separate services).

**Files:**
- Modify: `tsconfig.json` (repo root) — `exclude` array
- Modify: `.vercelignore` (repo root)

- [ ] **Step 1: Add `ops-runner` to the root `tsconfig.json` exclude array**

Change:
```json
  "exclude": [
    "node_modules",
    "supabase",
    "**/*.stories.ts",
    "**/*.stories.tsx",
    ".storybook"
  ]
```
to:
```json
  "exclude": [
    "node_modules",
    "supabase",
    "**/*.stories.ts",
    "**/*.stories.tsx",
    ".storybook",
    "ops-runner"
  ]
```

- [ ] **Step 2: Append `ops-runner` to `.vercelignore`**

Resulting file:
```
# Separate services not deployed via Vercel
services/og-image-generator
ops-runner
```

- [ ] **Step 3: Verify the Next app typecheck still passes and ignores ops-runner**

Run (from repo root): `npx tsc --noEmit`
Expected: completes with the same result as before this plan (no new errors referencing `ops-runner/`).

- [ ] **Step 4: Commit**

```bash
git add tsconfig.json .vercelignore
git commit -m "chore: exclude ops-runner from Next typecheck and Vercel deploy

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 11: README & final verification

**Files:**
- Create: `ops-runner/README.md`

- [ ] **Step 1: Write `ops-runner/README.md`**

````markdown
# dLogos ops-runner

A standalone backend service for mission-critical / long-running work the Next.js
serverless functions can't be trusted with: seeding, admin tasks, emails &
notifications, scraping, and LLM work. Deployed separately on Railway.

Sibling to `worker/` (the DB-polling episode pipeline), which is unchanged.
`ops-runner` is request-driven; over time `worker/`'s polling loop will be
migrated here (see `RUN_MODE` / `src/poll/`) and `worker/` retired.

## How it works

An Express server receives authenticated requests and drops them into in-memory
dedup queues that drain with bounded concurrency. Job handlers consume the
integration **Services** (Supabase, Slack, Email, LLM).

```
HTTP (x-api-key) -> POST /jobs/:type -> InMemoryQueue (dedup) -> handler -> Services
```

### In-memory queue tradeoff

Queues are in-memory only: **items are lost on restart/redeploy** and are not
shared across instances. Use this for fire-and-forget work whose source of truth
lives elsewhere (Supabase) and whose caller can retry. Durable, must-not-drop
work should use a DB-backed queue (e.g. `worker/`'s `episode_jobs`).

## Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/health` | none | Liveness check |
| POST | `/jobs/:type` | `x-api-key` | Enqueue a job; `202 {success,data:{type,deduped}}`. `404` for unknown type. |

Auth: send `x-api-key: <WORKER_API_KEY>`. The server fails closed — it refuses to
start if `WORKER_API_KEY` is unset.

## Adding a job

1. Build a handler and an `InMemoryQueue` for it.
2. `register({ type, queue, dedupeKeyOf })` in `src/queue/registry.ts`.

## Environment variables

| Variable | Required | Default | Notes |
|----------|----------|---------|-------|
| `WORKER_API_KEY` | yes | — | Operator-generated; server won't start without it |
| `PORT` | no | `8080` | Railway provides this |
| `RUN_MODE` | no | `http` | `poll` reserved for future worker migration |
| `QUEUE_CONCURRENCY` | no | `2` | Default per-queue concurrency |
| `SUPABASE_URL` | when used | — | Service-role access |
| `SUPABASE_SERVICE_ROLE_KEY` | when used | — | Service-role key, never anon |
| `SLACK_WEBHOOK_URL` | when used | — | Incoming webhook URL |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GROK_API_KEY` | when LLM implemented | — | LLM is scaffolding only for now |

## Develop

```bash
cd ops-runner
npm install
WORKER_API_KEY=dev npm start   # tsx src/main.ts
npm test                       # jest
npm run typecheck              # tsc --noEmit
```

## Deploy (Railway)

New service from the `dLogos` repo, root directory `ops-runner/`, NIXPACKS
builder, `npm start`. Set `WORKER_API_KEY` and any integration keys in the
service env. Separate from the Vercel/Next app and the `worker/` service.

## Status

Scaffold only. Integration Services are wired; the LLM service is stubs that
throw `not implemented` (no SDK calls yet). No business job handlers registered.
````

- [ ] **Step 2: Run the full test suite**

Run: `cd ops-runner && npm test`
Expected: PASS — all suites (`config`, `InMemoryQueue`, `registry`, `auth`, `llm`), 16 tests.

- [ ] **Step 3: Run typecheck**

Run: `cd ops-runner && npm run typecheck`
Expected: no output, exit 0.

- [ ] **Step 4: Commit**

```bash
git add ops-runner/README.md
git commit -m "docs(ops-runner): add README

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Self-Review Notes

- **Spec coverage:** standalone app at root ✓ (T1), tooling mirrors worker/ ✓ (T1), config ✓ (T2), in-memory dedup queue ✓ (T3), registry ✓ (T4), API-key auth fail-closed ✓ (T5/T9), HTTP server + health + jobs ✓ (T6), Supabase/Slack/Email services ✓ (T7), LLM scaffolding (stubs, no SDK deps) ✓ (T8), RUN_MODE + poll/ slot ✓ (T1/T9), tests for queue/auth/llm (+config/registry) ✓, README with in-memory tradeoff ✓ (T11), Railway deploy notes ✓ (T1/T11), worker/ untouched ✓, kept out of Next build ✓ (T10).
- **Type consistency:** `getRegistration`/`register`/`JobRegistration` (T4) match usage in `jobs.ts` (T6); `enqueue → {deduped}` (T3) matches `jobs.ts` and tests; `LLMProvider`/`CompleteOptions`/`getLLM` (T8) consistent across files; `config.workerApiKey` (T2) used in `auth.ts` (T5) and `main.ts` (T9); provider `name` values (`claude`/`gpt`/`grok`) match the `providers` map keys and the llm test.
- **Placeholder scan:** none — every code/test step contains full content; the registry's empty state and email stub are intentional, documented scaffold behavior.
