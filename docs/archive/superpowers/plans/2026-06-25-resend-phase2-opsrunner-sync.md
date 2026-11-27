# Resend Phase 2 — Move the Sync into ops-runner — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the Resend contact/segment/event sync out of the Next API (`waitUntil`) into ops-runner, behind a durable job + serial throttle + retry-on-429, fired-and-forgotten from the signature API.

**Architecture:** `constants/resend` becomes a shared contract both sides read. All Resend logic lives in `ops-runner/src/services/resend/`. The Next signature API fires a `SupporterPayload` to `POST /resend/supporter-event`; the worker runs one discriminated `resend-supporter-event` job at **concurrency 1**, throttled to ≈4 req/s with 429 retry. The runtime property-ensure is deleted; contact upsert + segment memberships collapse into one `create` call (raw `post`, segments inline) with an update+adds fallback. The `provision-resend.ts` script moves to `ops-runner/src/scripts/bootstrap-resend.ts`.

**Tech Stack:** TypeScript, ops-runner (Express + tsx + Jest, CommonJS), Resend SDK 6.5.2, Supabase service-role client, Next.js Pages Router.

## Global Constraints

- **Spec:** `docs/superpowers/specs/2026-06-25-resend-phase2-opsrunner-sync-design.md`.
- **Shared contract files import only zod/pure TS** — `constants/resend` is pure TS (self-imports only); it must stay that way. The worker reaches it via `ops-runner/src/shared.ts` (relative), **never the `@/` alias** (tsx won't resolve it).
- **No inline Resend literals** — event names/property keys/segment names always come from `constants/resend` (`RESEND_EVENTS`, `PROP`, `GLOBAL_SEGMENTS`, `DYNAMIC_SEGMENTS`).
- **TDD** — failing test first; keep `npm test` + `npm run typecheck` green before each commit. Worker tests live in `ops-runner/src/__tests__/`.
- **Resend rate limit = 5 req/s.** Throttle constant `RESEND_MIN_INTERVAL_MS = 250` (≈4/s, headroom). Every Resend API call routes through `callResend`.
- **Concurrency 1** for the Resend job (serial — the safety guarantee; no mutex).
- **Best-effort, never throws to the caller** — `recordSupporterEvent` swallows + logs all errors.
- **Resend version:** `^6.5.2` (match the root app).
- **ops-runner deploy:** prod auto-deploys on merge to `main`, staging on `develop`; new env vars must be added to the droplet (see `deploy.md`).

---

## File Structure

**Shared (unchanged content, newly shared):**
- `constants/resend/*` — registry; add to the worker bridge + tsconfig only.

**Worker — `ops-runner/src/`:**
- `services/resend/client.ts` — `getResendClient()`, `isResendSyncEnabled()`
- `services/resend/types.ts` — `ResendDeps`
- `services/resend/errors.ts` — `isResendAlreadyExists()`
- `services/resend/callResend.ts` — serial throttle + 429 retry wrapper
- `services/resend/segments.ts` — `ensureSegment`/`ensureSegments`/`addToSegments`
- `services/resend/contacts.ts` — `upsertContact` (one-call create + fallback)
- `services/resend/events.ts` — `emitEvent`
- `services/resend/index.ts` — `recordSupporterEvent`
- `queue/jobs/resendSupporterEvent.ts` — job definition
- `http/routes/resend.ts` — `POST /resend/supporter-event`
- `scripts/bootstrap-resend.ts` — moved from `scripts/resend/provision-resend.ts`
- `config.ts`, `shared.ts`, `tsconfig.json`, `package.json` — additions

**Next app:**
- `services/opsRunner/runInBackground.ts` — moved generic waitUntil wrapper
- `services/opsRunner/client.ts` — add `submitSupporterEvent`
- `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts` — swap caller
- `services/resend/` — **deleted**
- `scripts/resend/provision-resend.ts` — **deleted** (moved)

**Docs:** `CLAUDE.md`, `docs/archive/resend/architecture.md`, `docs/tech-debt.md`, `docs/runbooks/resend-phase1.5-e2e.md`.

---

## Task 1: Share `constants/resend` with the worker + add the Resend SDK

**Files:**
- Modify: `ops-runner/src/shared.ts`
- Modify: `ops-runner/tsconfig.json:12-18`
- Modify: `ops-runner/package.json`

**Interfaces:**
- Produces: worker code can `import { ... } from "../shared"` to get `RESEND_EVENTS`, `PROP`, `GLOBAL_SEGMENTS`, `DYNAMIC_SEGMENTS`, `EVENT_REGISTRY`, `CONTACT_PROPERTIES`, `PHASE1_PROPERTY_DEFS`, type `SupporterPayload`, type `SegmentDescriptor`, type `EventEffect`.

- [ ] **Step 1: Add the re-export to the worker bridge**

In `ops-runner/src/shared.ts`, append:

```ts
export * from "../../constants/resend";
```

- [ ] **Step 2: Add the path to the worker tsconfig `include` (and exclude its tests)**

In `ops-runner/tsconfig.json`, add to the `include` array (after the `constants/providers.ts` line):

```json
    "../constants/resend/**/*.ts",
```

and add to the `exclude` array (so the registry's Jest test — which uses `@/` + jest globals — isn't pulled into the worker build):

```json
    "../constants/resend/__tests__"
```

- [ ] **Step 3: Add the Resend SDK dependency**

In `ops-runner/package.json` `dependencies`, add (keep alphabetical if the file is sorted):

```json
    "resend": "^6.5.2",
```

- [ ] **Step 4: Install**

Run: `cd ops-runner && npm install`
Expected: installs `resend@6.5.x`, no errors.

- [ ] **Step 5: Verify the worker still typechecks**

Run: `cd ops-runner && npm run typecheck`
Expected: PASS (no errors). The shared registry now resolves through `../shared`.

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/shared.ts ops-runner/tsconfig.json ops-runner/package.json ops-runner/package-lock.json
git commit -m "feat(resend): share constants/resend with ops-runner + add resend SDK"
```

---

## Task 2: Worker config, Resend client, deps + errors

**Files:**
- Modify: `ops-runner/src/config.ts`
- Create: `ops-runner/src/services/resend/client.ts`
- Create: `ops-runner/src/services/resend/types.ts`
- Create: `ops-runner/src/services/resend/errors.ts`
- Test: `ops-runner/src/__tests__/resendClient.test.ts`

**Interfaces:**
- Produces: `getResendClient(): Resend`, `isResendSyncEnabled(): boolean`, `interface ResendDeps { resend: Resend; supabase: SupabaseClient; enabled: boolean }`, `isResendAlreadyExists(error: unknown): boolean`.
- Consumes: `config` from `../../config`.

- [ ] **Step 1: Add Resend config keys**

In `ops-runner/src/config.ts`, inside the `config` object (after `slackWebhookUrl`), add:

```ts
  resendApiKey: optional("RESEND_API_KEY"),
  debugResendSync: process.env.DEBUG_RESEND_SYNC === "true",
```

- [ ] **Step 2: Write the failing test for the gate**

Create `ops-runner/src/__tests__/resendClient.test.ts`:

```ts
import { isResendAlreadyExists } from "../services/resend/errors";

describe("isResendAlreadyExists", () => {
  it("matches a 409 status code", () => {
    expect(isResendAlreadyExists({ statusCode: 409, message: "nope" })).toBe(true);
  });
  it("matches an 'already exists' message without a status", () => {
    expect(isResendAlreadyExists({ message: "Contact already exists" })).toBe(true);
  });
  it("rejects unrelated errors and non-objects", () => {
    expect(isResendAlreadyExists({ statusCode: 500, message: "boom" })).toBe(false);
    expect(isResendAlreadyExists(null)).toBe(false);
  });
});
```

- [ ] **Step 2b: Run it to verify it fails**

Run: `cd ops-runner && npx jest resendClient -t "isResendAlreadyExists"`
Expected: FAIL — cannot find module `../services/resend/errors`.

- [ ] **Step 3: Create `errors.ts`**

`ops-runner/src/services/resend/errors.ts`:

```ts
/**
 * Resend signals "already exists" as HTTP 409, with varying messages. Match on the
 * status code first, falling back to the message for shapes that omit it (test fakes).
 */
export function isResendAlreadyExists(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { statusCode?: number; message?: string | null };
  if (e.statusCode === 409) return true;
  return /already (exists|a )/i.test(e.message ?? "");
}
```

- [ ] **Step 4: Create `types.ts` and `client.ts`**

`ops-runner/src/services/resend/types.ts`:

```ts
import type { Resend } from "resend";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SupporterPayload } from "../../shared";

export type { SupporterPayload };

export interface ResendDeps {
  resend: Resend;
  supabase: SupabaseClient;
  enabled: boolean;
}
```

`ops-runner/src/services/resend/client.ts`:

```ts
import { Resend } from "resend";
import { config } from "../../config";

export function getResendClient(): Resend {
  if (!config.resendApiKey) throw new Error("RESEND_API_KEY is not set");
  return new Resend(config.resendApiKey);
}

/** The gate now lives in the worker env (DEBUG_RESEND_SYNC), not Vercel. */
export function isResendSyncEnabled(): boolean {
  return config.debugResendSync;
}
```

- [ ] **Step 5: Run the test + typecheck**

Run: `cd ops-runner && npx jest resendClient && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/config.ts ops-runner/src/services/resend/ ops-runner/src/__tests__/resendClient.test.ts
git commit -m "feat(resend): worker config + Resend client + deps/errors"
```

---

## Task 3: `callResend` — serial throttle + 429 retry

**Files:**
- Create: `ops-runner/src/services/resend/callResend.ts`
- Test: `ops-runner/src/__tests__/callResend.test.ts`

**Interfaces:**
- Produces: `callResend<T>(fn: () => Promise<T>): Promise<T>` — spaces each call ≥ `RESEND_MIN_INTERVAL_MS`, retries when the result's `.error` (or a thrown error) is a 429, honoring `Retry-After`. Also `RESEND_MIN_INTERVAL_MS` and `__resetThrottleForTests()`.

- [ ] **Step 1: Write the failing tests**

Create `ops-runner/src/__tests__/callResend.test.ts`:

```ts
import { callResend, __resetThrottleForTests } from "../services/resend/callResend";

beforeEach(() => __resetThrottleForTests());

describe("callResend", () => {
  it("returns the result of a successful call", async () => {
    const res = await callResend(async () => ({ data: { id: "x" }, error: null }));
    expect(res).toEqual({ data: { id: "x" }, error: null });
  });

  it("spaces consecutive calls by at least the min interval", async () => {
    const times: number[] = [];
    const run = () => callResend(async () => { times.push(Date.now()); return { error: null }; });
    await run();
    await run();
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(200);
  });

  it("retries on a 429 result then succeeds", async () => {
    let calls = 0;
    const res = await callResend(async () => {
      calls += 1;
      return calls < 2 ? { error: { statusCode: 429, name: "rate_limit_exceeded" } } : { error: null };
    });
    expect(calls).toBe(2);
    expect(res).toEqual({ error: null });
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd ops-runner && npx jest callResend`
Expected: FAIL — cannot find module `../services/resend/callResend`.

- [ ] **Step 3: Implement `callResend.ts`**

```ts
export const RESEND_MIN_INTERVAL_MS = 250;
const MAX_RETRIES = 3;
const BACKOFF_MS = [500, 1000, 2000];

let nextAvailable = 0;

export function __resetThrottleForTests(): void {
  nextAvailable = 0;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function is429(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { statusCode?: number; name?: string };
  return e.statusCode === 429 || e.name === "rate_limit_exceeded";
}

function retryAfterMs(err: unknown, attempt: number): number {
  const headers = (err as { headers?: Record<string, string> })?.headers;
  const ra = headers?.["retry-after"] ?? headers?.["Retry-After"];
  const secs = ra ? Number(ra) : NaN;
  return Number.isFinite(secs) ? secs * 1000 : BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)];
}

/** Serial throttle (concurrency 1) + retry-on-429. Every Resend call goes through this. */
export async function callResend<T>(fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const wait = Math.max(0, nextAvailable - now);
  nextAvailable = Math.max(now, nextAvailable) + RESEND_MIN_INTERVAL_MS;
  if (wait > 0) await sleep(wait);

  for (let attempt = 0; ; attempt++) {
    let res: T;
    try {
      res = await fn();
    } catch (thrown) {
      if (is429(thrown) && attempt < MAX_RETRIES) { await sleep(retryAfterMs(thrown, attempt)); continue; }
      throw thrown;
    }
    const err = (res as { error?: unknown } | null)?.error;
    if (is429(err) && attempt < MAX_RETRIES) { await sleep(retryAfterMs(err, attempt)); continue; }
    return res;
  }
}
```

- [ ] **Step 4: Run the tests**

Run: `cd ops-runner && npx jest callResend`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/services/resend/callResend.ts ops-runner/src/__tests__/callResend.test.ts
git commit -m "feat(resend): serial throttle + 429 retry (callResend)"
```

---

## Task 4: Segments service (cache-first, callResend-wrapped)

**Files:**
- Create: `ops-runner/src/services/resend/segments.ts`
- Test: `ops-runner/src/__tests__/resendSegments.test.ts`

**Interfaces:**
- Consumes: `ResendDeps`, `callResend`, `SegmentDescriptor` (from `../../shared`).
- Produces: `ensureSegment(desc, deps): Promise<string | null>`, `ensureSegments(descs, deps): Promise<string[]>`, `addToSegments(email, ids, deps): Promise<void>`.

- [ ] **Step 1: Write the failing test (cache-first; create only on miss)**

Create `ops-runner/src/__tests__/resendSegments.test.ts`:

```ts
import { ensureSegment } from "../services/resend/segments";
import { __resetThrottleForTests } from "../services/resend/callResend";

beforeEach(() => __resetThrottleForTests());

function depsWith(cacheId: string | null) {
  const created = { calls: 0 };
  const supabase: any = {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: cacheId ? { resend_segment_id: cacheId } : null }) }) }),
      upsert: async () => ({ error: null }),
    }),
  };
  const resend: any = { segments: { create: async () => { created.calls += 1; return { data: { id: "new-seg" }, error: null }; }, remove: async () => ({}) } };
  return { deps: { resend, supabase, enabled: true } as any, created };
}

describe("ensureSegment", () => {
  it("returns the cached id without creating when present", async () => {
    const { deps, created } = depsWith("cached-seg");
    const id = await ensureSegment({ key: "guest:x", name: "X Supporters" }, deps);
    expect(id).toBe("cached-seg");
    expect(created.calls).toBe(0);
  });

  it("creates only when the cache misses", async () => {
    const { deps, created } = depsWith(null);
    const id = await ensureSegment({ key: "guest:y", name: "Y Supporters" }, deps);
    expect(created.calls).toBe(1);
    expect(id).toBe("new-seg");
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd ops-runner && npx jest resendSegments`
Expected: FAIL — cannot find module `../services/resend/segments`.

- [ ] **Step 3: Implement `segments.ts`**

```ts
import type { SegmentDescriptor } from "../../shared";
import type { ResendDeps } from "./types";
import { callResend } from "./callResend";

const TABLE = "resend_segments";

async function readId(deps: ResendDeps, key: string): Promise<string | null> {
  const { data } = await deps.supabase.from(TABLE).select("resend_segment_id").eq("key", key).maybeSingle();
  return (data as { resend_segment_id?: string } | null)?.resend_segment_id ?? null;
}

/** Cache → create-if-missing → race-safe claim. Returns the canonical id (or null). */
export async function ensureSegment(desc: SegmentDescriptor, deps: ResendDeps): Promise<string | null> {
  const cached = await readId(deps, desc.key);
  if (cached) return cached;

  const created = await callResend(() => deps.resend.segments.create({ name: desc.name }));
  const newId = created.data?.id;
  if (!newId) {
    console.error(`[resend] segment create failed for ${desc.key}`, created.error);
    return null;
  }

  await deps.supabase
    .from(TABLE)
    .upsert({ key: desc.key, name: desc.name, resend_segment_id: newId }, { onConflict: "key", ignoreDuplicates: true });

  const canonical = (await readId(deps, desc.key)) ?? newId;
  if (canonical !== newId) {
    try { await callResend(() => deps.resend.segments.remove(newId)); } catch { /* best-effort orphan cleanup */ }
  }
  return canonical;
}

export async function ensureSegments(descs: SegmentDescriptor[], deps: ResendDeps): Promise<string[]> {
  const ids: string[] = [];
  for (const d of descs) {
    const id = await ensureSegment(d, deps);
    if (id) ids.push(id);
  }
  return ids;
}

/** Fallback path only (the create-with-segments call covers the happy path). */
export async function addToSegments(email: string, segmentIds: string[], deps: ResendDeps): Promise<void> {
  for (const segmentId of segmentIds) {
    try {
      const res = await callResend(() => deps.resend.contacts.segments.add({ email, segmentId }));
      if (res?.error) console.error(`[resend] add ${email} to segment ${segmentId}`, res.error);
    } catch (err) {
      console.error(`[resend] add ${email} to segment ${segmentId} failed`, err);
    }
  }
}
```

- [ ] **Step 4: Run the tests + typecheck**

Run: `cd ops-runner && npx jest resendSegments && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/services/resend/segments.ts ops-runner/src/__tests__/resendSegments.test.ts
git commit -m "feat(resend): worker segments service (cache-first, throttled)"
```

---

## Task 5: Contacts service — one-call create + fallback

**Files:**
- Create: `ops-runner/src/services/resend/contacts.ts`
- Test: `ops-runner/src/__tests__/resendContacts.test.ts`

**Interfaces:**
- Consumes: `ResendDeps`, `callResend`, `isResendAlreadyExists`, `addToSegments`.
- Produces: `upsertContact(deps, input): Promise<void>` where `input: { email; firstName?; lastName?; createProperties: Record<string,string>; updateProperties: Record<string,string>; segmentIds: string[] }`.

- [ ] **Step 1: Write the failing tests**

Create `ops-runner/src/__tests__/resendContacts.test.ts`:

```ts
import { upsertContact } from "../services/resend/contacts";
import { __resetThrottleForTests } from "../services/resend/callResend";

beforeEach(() => __resetThrottleForTests());

const baseInput = {
  email: "a@b.com",
  createProperties: { display_name: "A" },
  updateProperties: { display_name: "A" },
  segmentIds: ["s1", "s2"],
};

it("creates the contact with properties AND segments in one call", async () => {
  const posts: any[] = [];
  const resend: any = {
    post: async (path: string, body: any) => { posts.push({ path, body }); return { data: { id: "c1" }, error: null }; },
    contacts: { update: async () => ({ error: null }), segments: { add: async () => ({ error: null }) } },
  };
  await upsertContact({ resend, supabase: {} as any, enabled: true }, baseInput);
  expect(posts).toHaveLength(1);
  expect(posts[0].path).toBe("/contacts");
  expect(posts[0].body.segments).toEqual([{ id: "s1" }, { id: "s2" }]);
  expect(posts[0].body.properties).toEqual({ display_name: "A" });
});

it("falls back to update + per-segment adds when the contact already exists", async () => {
  const adds: string[] = [];
  let updated = false;
  const resend: any = {
    post: async () => ({ data: null, error: { statusCode: 409, message: "already exists" } }),
    contacts: {
      update: async () => { updated = true; return { error: null }; },
      segments: { add: async ({ segmentId }: any) => { adds.push(segmentId); return { error: null }; } },
    },
  };
  await upsertContact({ resend, supabase: {} as any, enabled: true }, baseInput);
  expect(updated).toBe(true);
  expect(adds).toEqual(["s1", "s2"]);
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd ops-runner && npx jest resendContacts`
Expected: FAIL — cannot find module `../services/resend/contacts`.

- [ ] **Step 3: Implement `contacts.ts`**

```ts
import type { ResendDeps } from "./types";
import { callResend } from "./callResend";
import { isResendAlreadyExists } from "./errors";
import { addToSegments } from "./segments";

export interface UpsertContactInput {
  email: string;
  firstName?: string;
  lastName?: string;
  /** Written when the contact is first created (includes first_campaign_supported). */
  createProperties: Record<string, string>;
  /** Written on a repeat action (excludes first_campaign_supported). */
  updateProperties: Record<string, string>;
  /** All segment ids to attach (ensured beforehand). */
  segmentIds: string[];
}

/**
 * Optimistic one-call create: properties AND segments in a single raw POST (the
 * typed `contacts.create` strips `segments`). On "already exists", fall back to
 * update (no segments param) + per-segment adds.
 */
export async function upsertContact(deps: ResendDeps, input: UpsertContactInput): Promise<void> {
  const { resend } = deps;
  const { error } = await callResend(() =>
    resend.post("/contacts", {
      email: input.email,
      first_name: input.firstName,
      last_name: input.lastName,
      unsubscribed: false,
      properties: input.createProperties,
      segments: input.segmentIds.map((id) => ({ id })),
    })
  );
  if (!error) return;

  if (isResendAlreadyExists(error)) {
    await callResend(() =>
      resend.contacts.update({
        email: input.email,
        firstName: input.firstName,
        lastName: input.lastName,
        properties: input.updateProperties,
      })
    );
    await addToSegments(input.email, input.segmentIds, deps);
    return;
  }
  throw new Error(`[resend] contact create failed: ${(error as { message?: string }).message}`);
}
```

- [ ] **Step 4: Run the tests + typecheck**

Run: `cd ops-runner && npx jest resendContacts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/services/resend/contacts.ts ops-runner/src/__tests__/resendContacts.test.ts
git commit -m "feat(resend): one-call contact create (props+segments) with fallback"
```

---

## Task 6: Events service + `recordSupporterEvent` orchestrator

**Files:**
- Create: `ops-runner/src/services/resend/events.ts`
- Create: `ops-runner/src/services/resend/index.ts`
- Test: `ops-runner/src/__tests__/recordSupporterEvent.test.ts`

**Interfaces:**
- Consumes: `EVENT_REGISTRY`, `DYNAMIC_SEGMENTS`, `PROP`, `SupporterPayload` (from `../../shared`); `ensureSegments`, `upsertContact`, `emitEvent`, `ResendDeps`.
- Produces: `emitEvent(deps, event, email, payload): Promise<void>`; `recordSupporterEvent(eventKey, payload, deps): Promise<void>`.

- [ ] **Step 1: Write the failing test**

Create `ops-runner/src/__tests__/recordSupporterEvent.test.ts`:

```ts
import { recordSupporterEvent } from "../services/resend/index";
import { __resetThrottleForTests } from "../services/resend/callResend";
import { RESEND_EVENTS } from "../shared";

beforeEach(() => __resetThrottleForTests());

const payload = {
  email: "v@b.com",
  displayName: "V",
  userId: "u1",
  occurredAt: "2026-06-25T00:00:00.000Z",
  guest: { slug: "guest-a", name: "Guest A" },
  podcast: { slug: "pod-b", name: "Pod B" },
};

function makeDeps(enabled: boolean) {
  const events: any[] = [];
  const posts: any[] = [];
  const propertyCreates: any[] = [];
  const resend: any = {
    post: async (path: string, body: any) => {
      if (path === "/events/send") events.push(body);
      if (path === "/contacts") posts.push(body);
      return { data: { id: "c1" }, error: null };
    },
    segments: { create: async () => ({ data: { id: "seg" }, error: null }), remove: async () => ({}) },
    contacts: { update: async () => ({ error: null }), segments: { add: async () => ({ error: null }) } },
    contactProperties: { create: async (o: any) => { propertyCreates.push(o); return { error: null }; } },
  };
  const supabase: any = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { resend_segment_id: "seg" } }) }) }), upsert: async () => ({ error: null }) }) };
  return { deps: { resend, supabase, enabled } as any, events, posts, propertyCreates };
}

it("no-ops when disabled", async () => {
  const { deps, posts } = makeDeps(false);
  await recordSupporterEvent(RESEND_EVENTS.CAMPAIGN_VOTED, payload as any, deps);
  expect(posts).toHaveLength(0);
});

it("writes the contact once (with segments) and emits, without ensuring property definitions", async () => {
  const { deps, posts, events, propertyCreates } = makeDeps(true);
  await recordSupporterEvent(RESEND_EVENTS.CAMPAIGN_VOTED, payload as any, deps);
  expect(posts).toHaveLength(1);
  expect(posts[0].segments.length).toBeGreaterThan(0);
  expect(events).toHaveLength(1);
  expect(events[0].event).toBe(RESEND_EVENTS.CAMPAIGN_VOTED);
  expect(propertyCreates).toHaveLength(0); // property-ensure is deleted
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd ops-runner && npx jest recordSupporterEvent`
Expected: FAIL — cannot find module `../services/resend/index`.

- [ ] **Step 3: Implement `events.ts`**

```ts
import type { ResendDeps } from "./types";
import { callResend } from "./callResend";

/** Emit a custom event. resend@6.5.2 has no typed `events` member; use generic POST. */
export async function emitEvent(
  deps: ResendDeps,
  event: string,
  email: string,
  payload: Record<string, unknown>
): Promise<void> {
  await callResend(() => deps.resend.post("/events/send", { event, email, payload }));
}
```

- [ ] **Step 4: Implement `index.ts`**

```ts
import { EVENT_REGISTRY, DYNAMIC_SEGMENTS, PROP } from "../../shared";
import type { SupporterPayload } from "../../shared";
import type { ResendDeps } from "./types";
import { ensureSegments } from "./segments";
import { upsertContact } from "./contacts";
import { emitEvent } from "./events";

export { getResendClient, isResendSyncEnabled } from "./client";
export type { ResendDeps } from "./types";

/**
 * The single worker-side surface. Ensures segments FIRST (so their ids ride in the
 * one contact call), writes the contact, emits the event. Best-effort, never throws.
 */
export async function recordSupporterEvent(
  eventKey: string,
  payload: SupporterPayload,
  deps: ResendDeps
): Promise<void> {
  if (!deps.enabled) return;
  try {
    const entry = EVENT_REGISTRY[eventKey];
    if (!entry) {
      console.error(`[resend] unknown event key: ${eventKey}`);
      return;
    }

    // 1. Segments first — cache-first; create only what's missing → ids.
    const descriptors = [
      ...entry.globalSegments,
      ...entry.dynamicSegments.map((kind) => DYNAMIC_SEGMENTS[kind](payload)),
    ];
    const segmentIds = await ensureSegments(descriptors, deps);

    // 2. One-call contact write (properties + segments); fallback inside upsertContact.
    const props = entry.properties(payload);
    await upsertContact(deps, {
      email: payload.email,
      firstName: payload.firstName,
      lastName: payload.lastName,
      createProperties: { ...props, [PROP.FIRST_CAMPAIGN_SUPPORTED]: props[PROP.LAST_CAMPAIGN_SUPPORTED] ?? "" },
      updateProperties: props,
      segmentIds,
    });

    // 3. Emit.
    await emitEvent(deps, entry.resendEvent, payload.email, {
      guest: payload.guest.slug,
      podcast: payload.podcast.slug,
    });
  } catch (err) {
    console.error("[resend] recordSupporterEvent failed", err);
  }
}
```

- [ ] **Step 5: Run the tests + typecheck**

Run: `cd ops-runner && npx jest recordSupporterEvent && npm run typecheck`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/services/resend/events.ts ops-runner/src/services/resend/index.ts ops-runner/src/__tests__/recordSupporterEvent.test.ts
git commit -m "feat(resend): worker recordSupporterEvent (segments-first, one-call write, no property-ensure)"
```

---

## Task 7: The durable job

**Files:**
- Create: `ops-runner/src/queue/jobs/resendSupporterEvent.ts`
- Test: `ops-runner/src/__tests__/resendSupporterEventJob.test.ts`

**Interfaces:**
- Consumes: `defineBackgroundJob`, `recordSupporterEvent`, `getResendClient`, `isResendSyncEnabled`, `getSupabase`, `SupporterPayload`.
- Produces: `resendSupporterEventJob` with `submit(body, dedupeKey)`, where `body: { eventKey: string; payload: SupporterPayload; sourceId: string }`. Job `type` = `"resend-supporter-event"`, **concurrency 1**.

- [ ] **Step 1: Write the failing test (job is registered, concurrency 1)**

Create `ops-runner/src/__tests__/resendSupporterEventJob.test.ts`:

```ts
import { resendSupporterEventJob, RESEND_SUPPORTER_EVENT_TYPE } from "../queue/jobs/resendSupporterEvent";
import { getRegistration } from "../queue/registry";

it("registers the resend-supporter-event job", () => {
  expect(RESEND_SUPPORTER_EVENT_TYPE).toBe("resend-supporter-event");
  expect(getRegistration(RESEND_SUPPORTER_EVENT_TYPE)).toBeDefined();
  expect(typeof resendSupporterEventJob.submit).toBe("function");
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd ops-runner && npx jest resendSupporterEventJob`
Expected: FAIL — cannot find module `../queue/jobs/resendSupporterEvent`.

- [ ] **Step 3: Implement the job**

`ops-runner/src/queue/jobs/resendSupporterEvent.ts`:

```ts
import { defineBackgroundJob } from "../defineBackgroundJob";
import { getSupabase } from "../../services/supabase";
import { recordSupporterEvent, getResendClient, isResendSyncEnabled } from "../../services/resend";
import type { SupporterPayload } from "../../shared";

export const RESEND_SUPPORTER_EVENT_TYPE = "resend-supporter-event";

export interface ResendSupporterEventBody {
  eventKey: string;
  payload: SupporterPayload;
  sourceId: string;
}

interface ResendSupporterEventPayload extends ResendSupporterEventBody {
  jobId: string;
}

export const resendSupporterEventJob = defineBackgroundJob<ResendSupporterEventBody, ResendSupporterEventPayload>({
  type: RESEND_SUPPORTER_EVENT_TYPE,
  concurrency: 1, // serial Resend lane — the rate-safety guarantee
  work: async ({ eventKey, payload }) => {
    await recordSupporterEvent(eventKey, payload, {
      resend: getResendClient(),
      supabase: getSupabase(),
      enabled: isResendSyncEnabled(),
    });
    return { result: { eventKey } };
  },
});
```

- [ ] **Step 4: Run the test + typecheck**

Run: `cd ops-runner && npx jest resendSupporterEventJob && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/queue/jobs/resendSupporterEvent.ts ops-runner/src/__tests__/resendSupporterEventJob.test.ts
git commit -m "feat(resend): durable resend-supporter-event job (concurrency 1)"
```

---

## Task 8: The HTTP route

**Files:**
- Create: `ops-runner/src/http/routes/resend.ts`
- Modify: `ops-runner/src/http/server.ts:7,20`
- Test: `ops-runner/src/__tests__/resendRoute.test.ts`

**Interfaces:**
- Consumes: `resendSupporterEventJob`, `isResendSyncEnabled`, `successResponse`/`errorResponse`.
- Produces: `POST /resend/supporter-event` — validates `{ eventKey, payload, sourceId }`, short-circuits when disabled (no job), else submits with `dedupeKey = sourceId`. Responds `{ success, data: { jobId, deduped } | { skipped: true }, error }`.

- [ ] **Step 1: Write the failing test (validation + disabled short-circuit)**

Create `ops-runner/src/__tests__/resendRoute.test.ts`:

```ts
import express from "express";
import request from "supertest";
import resendRoutes from "../http/routes/resend";

jest.mock("../services/resend", () => ({ isResendSyncEnabled: jest.fn() }));
jest.mock("../queue/jobs/resendSupporterEvent", () => ({
  resendSupporterEventJob: { submit: jest.fn(async () => ({ jobId: "j1", deduped: false })) },
  RESEND_SUPPORTER_EVENT_TYPE: "resend-supporter-event",
}));

import { isResendSyncEnabled } from "../services/resend";
import { resendSupporterEventJob } from "../queue/jobs/resendSupporterEvent";

function app() {
  const a = express();
  a.use(express.json());
  a.use(resendRoutes);
  return a;
}
const body = { eventKey: "campaign.voted", sourceId: "sig-1", payload: { email: "a@b.com", occurredAt: "t", guest: { slug: "g", name: "G" }, podcast: { slug: "p", name: "P" } } };

it("400s on a missing field", async () => {
  (isResendSyncEnabled as jest.Mock).mockReturnValue(true);
  const res = await request(app()).post("/resend/supporter-event").send({ eventKey: "x" });
  expect(res.status).toBe(400);
  expect(res.body.success).toBe(false);
});

it("short-circuits (no job) when sync is disabled", async () => {
  (isResendSyncEnabled as jest.Mock).mockReturnValue(false);
  const res = await request(app()).post("/resend/supporter-event").send(body);
  expect(res.status).toBe(200);
  expect(res.body.data).toEqual({ skipped: true });
  expect(resendSupporterEventJob.submit).not.toHaveBeenCalled();
});

it("submits with sourceId as the dedupe key when enabled", async () => {
  (isResendSyncEnabled as jest.Mock).mockReturnValue(true);
  const res = await request(app()).post("/resend/supporter-event").send(body);
  expect(res.status).toBe(202);
  expect(resendSupporterEventJob.submit).toHaveBeenCalledWith(
    { eventKey: "campaign.voted", sourceId: "sig-1", payload: body.payload },
    "sig-1"
  );
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd ops-runner && npx jest resendRoute`
Expected: FAIL — cannot find module `../http/routes/resend`. (If `supertest` is missing, `cd ops-runner && npm i -D supertest @types/supertest` first — check `package.json`; the existing route tests indicate the pattern in use.)

- [ ] **Step 3: Implement the route**

`ops-runner/src/http/routes/resend.ts`:

```ts
import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { isResendSyncEnabled } from "../../services/resend";
import { resendSupporterEventJob } from "../../queue/jobs/resendSupporterEvent";

const router = Router();

function validate(body: unknown): { ok: true; value: { eventKey: string; sourceId: string; payload: any } } | { ok: false } {
  if (!body || typeof body !== "object") return { ok: false };
  const b = body as Record<string, unknown>;
  const p = b.payload as Record<string, unknown> | undefined;
  if (typeof b.eventKey !== "string" || typeof b.sourceId !== "string" || !p) return { ok: false };
  if (typeof p.email !== "string" || typeof p.occurredAt !== "string" || !p.guest || !p.podcast) return { ok: false };
  return { ok: true, value: { eventKey: b.eventKey, sourceId: b.sourceId, payload: p } };
}

router.post("/resend/supporter-event", async (req, res) => {
  const v = validate(req.body);
  if (!v.ok) {
    res.status(400).json(errorResponse("Invalid supporter-event payload"));
    return;
  }
  // Gate lives in the worker env — short-circuit (no job) when off.
  if (!isResendSyncEnabled()) {
    res.status(200).json(successResponse({ skipped: true }));
    return;
  }
  try {
    const out = await resendSupporterEventJob.submit(
      { eventKey: v.value.eventKey, sourceId: v.value.sourceId, payload: v.value.payload },
      v.value.sourceId
    );
    res.status(out.deduped ? 200 : 202).json(successResponse(out));
  } catch (err) {
    res.status(500).json(errorResponse(err instanceof Error ? err.message : String(err)));
  }
});

export default router;
```

- [ ] **Step 4: Register the route in `server.ts`**

In `ops-runner/src/http/server.ts`, add the import after `adminWriteRoutes`:

```ts
import resendRoutes from "./routes/resend";
```

and mount it after `app.use(adminWriteRoutes);`:

```ts
  app.use(resendRoutes);
```

- [ ] **Step 5: Run the tests + typecheck**

Run: `cd ops-runner && npx jest resendRoute && npm run typecheck`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/http/routes/resend.ts ops-runner/src/http/server.ts ops-runner/src/__tests__/resendRoute.test.ts
git commit -m "feat(resend): POST /resend/supporter-event route (gate short-circuit + submit)"
```

---

## Task 9: Next-side client — `submitSupporterEvent` + move `runInBackground`

**Files:**
- Create: `services/opsRunner/runInBackground.ts`
- Modify: `services/opsRunner/client.ts`
- Modify: `services/opsRunner/index.ts`
- Test: `services/opsRunner/__tests__/submitSupporterEvent.test.ts`

**Interfaces:**
- Produces: `submitSupporterEvent(body: { eventKey: string; payload: SupporterPayload; sourceId: string }): Promise<SubmitResult>` → `POST /resend/supporter-event`; `runInBackground(promise): void` (moved from the deleted Next `services/resend`).
- Consumes: the existing private `request` helper in `client.ts`, `SupporterPayload` from `@/constants/resend`.

- [ ] **Step 1: Create `runInBackground.ts` (moved verbatim from Next `services/resend/client.ts`)**

`services/opsRunner/runInBackground.ts`:

```ts
/**
 * Run best-effort work off the response path. On Vercel, `waitUntil` keeps the
 * function alive until the promise settles; elsewhere we let it float. Rejections
 * are always swallowed (logged) so they can never surface.
 */
export function runInBackground(promise: Promise<unknown>): void {
  const safe = promise.catch((err) => {
    // eslint-disable-next-line no-console
    console.error("[opsRunner] background task failed", err);
  });
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { waitUntil } = require("@vercel/functions");
    waitUntil(safe);
  } catch {
    void safe;
  }
}
```

- [ ] **Step 2: Write the failing test**

`services/opsRunner/__tests__/submitSupporterEvent.test.ts`:

```ts
import { submitSupporterEvent } from "../client";

const body = { eventKey: "campaign.voted", sourceId: "sig-1", payload: { email: "a@b.com", occurredAt: "t", guest: { slug: "g", name: "G" }, podcast: { slug: "p", name: "P" } } } as any;

beforeEach(() => {
  process.env.OPS_RUNNER_URL = "http://ops.test";
  process.env.WORKER_API_KEY = "k";
});

it("POSTs to /resend/supporter-event and returns the data envelope", async () => {
  const fetchMock = jest.fn(async () => ({
    ok: true,
    status: 202,
    json: async () => ({ success: true, error: null, data: { jobId: "j1", deduped: false } }),
  }));
  (global as any).fetch = fetchMock;
  const out = await submitSupporterEvent(body);
  expect(out).toEqual({ jobId: "j1", deduped: false });
  expect(fetchMock).toHaveBeenCalledWith("http://ops.test/resend/supporter-event", expect.objectContaining({ method: "POST" }));
});
```

- [ ] **Step 3: Run to verify failure**

Run: `npx jest services/opsRunner/__tests__/submitSupporterEvent`
Expected: FAIL — `submitSupporterEvent` is not exported.

- [ ] **Step 4: Implement `submitSupporterEvent` in `client.ts`**

Add near the other `submit*` functions in `services/opsRunner/client.ts`:

```ts
import type { SupporterPayload } from "@/constants/resend";

export function submitSupporterEvent(body: {
  eventKey: string;
  payload: SupporterPayload;
  sourceId: string;
}): Promise<SubmitResult> {
  return request<SubmitResult>("/resend/supporter-event", { method: "POST", body });
}
```

- [ ] **Step 5: Re-export both from `index.ts`**

`services/opsRunner/index.ts`:

```ts
export * from "./client";
export * from "./runInBackground";
```

- [ ] **Step 6: Run the test + typecheck**

Run: `npx jest services/opsRunner/__tests__/submitSupporterEvent && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add services/opsRunner/runInBackground.ts services/opsRunner/client.ts services/opsRunner/index.ts services/opsRunner/__tests__/submitSupporterEvent.test.ts
git commit -m "feat(resend): Next opsRunner client submitSupporterEvent + move runInBackground"
```

---

## Task 10: Switch the signature API to fire-and-forget; delete Next `services/resend`

**Files:**
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts:14-21,546-584`
- Delete: `services/resend/` (entire directory)

**Interfaces:**
- Consumes: `submitSupporterEvent`, `runInBackground` from `@/services/opsRunner`; `RESEND_EVENTS` from `@/constants/resend`.

- [ ] **Step 1: Update the imports**

In the signature route, replace the `@/services/resend` import block (lines ~14-21):

```ts
import {
  recordSupporterEvent,
  getResendClient,
  isResendSyncEnabled,
  runInBackground,
} from "@/services/resend";
```

with:

```ts
import { submitSupporterEvent, runInBackground } from "@/services/opsRunner";
```

(Keep the existing `RESEND_EVENTS` import from `@/constants/resend`. If `RESEND_EVENTS` was imported from `@/services/resend`, move it to the `@/constants/resend` import.)

- [ ] **Step 2: Replace the sync block (lines ~546-584)**

Replace the whole `if (signature.is_new && isResendSyncEnabled()) { ... runInBackground(syncResend()); }` block with — fire-and-forget to ops-runner; the worker owns the gate and the Resend work:

```ts
      // Best-effort: mirror the vote into Resend via ops-runner (durable job, throttled,
      // retried) off the response path. The worker owns the DEBUG_RESEND_SYNC gate, so we
      // always fire on a genuinely new vote; a disabled worker short-circuits (no job).
      if (signature.is_new) {
        const guestName =
          [nomineeProfileForPost.first_name, nomineeProfileForPost.last_name]
            .filter(Boolean)
            .join(" ")
            .trim() ||
          nomineeProfileForPost.x_handle ||
          nomineeProfileForPost.slug;
        const occurredAt = new Date().toISOString();

        const fireResend = async () => {
          const serviceClient = createBackendServiceRoleClient();
          const { data: pod } = await serviceClient
            .from("podcasts")
            .select("name, slug")
            .eq("id", podcastId)
            .maybeSingle();
          if (!pod?.slug || !pod?.name) return;

          await submitSupporterEvent({
            eventKey: RESEND_EVENTS.CAMPAIGN_VOTED,
            sourceId: String(signature.id),
            payload: {
              email: email.toLowerCase(),
              firstName: first_name,
              lastName: last_name || undefined,
              displayName: is_public ? finalDisplayName : undefined,
              userId: signerId,
              occurredAt,
              guest: { slug: nomineeProfileForPost.slug, name: guestName },
              podcast: { slug: pod.slug, name: pod.name },
            },
          });
        };

        runInBackground(fireResend());
      }
```

> **Verify during implementation:** confirm the `signature` object exposes `.id` (the new `nomination_signatures` row id). If it does not, use `` `${email.toLowerCase()}:${nomineeProfileForPost.slug}:${podcastId}` `` as `sourceId` (still per-action-unique for a vote). Adjust the one line; do not leave it unresolved.

- [ ] **Step 3: Delete the Next Resend service**

Run:

```bash
git rm -r services/resend
```

- [ ] **Step 4: Typecheck + grep for stragglers**

Run: `npx tsc --noEmit`
Expected: PASS. Then `grep -rn "@/services/resend" --include="*.ts" --include="*.tsx" . | grep -v node_modules` → expect **no matches** (if any remain, fix them — likely the newsletter route is NOT one of them since it talks to Resend directly; that's separate tech debt).

- [ ] **Step 5: Run the signature route's tests if present + build**

Run: `npx jest pages/api/v2/podcasts 2>/dev/null; npm run build`
Expected: build PASS.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(resend): fire vote sync to ops-runner; delete Next services/resend"
```

---

## Task 11: Move the provisioning script → `ops-runner/src/scripts/bootstrap-resend.ts`

**Files:**
- Create: `ops-runner/src/scripts/bootstrap-resend.ts`
- Delete: `scripts/resend/provision-resend.ts` (and `scripts/resend/__tests__/` if it only tests the old script)
- Modify: `docs/runbooks/resend-phase1.5-e2e.md` (the run command)

**Interfaces:**
- Consumes worker modules: `getResendClient`, `getSupabase`, `ensureSegment`, and `CONTACT_PROPERTIES`, `GLOBAL_SEGMENTS`, `RESEND_EVENTS` from `../shared`.

- [ ] **Step 1: Read the existing script**

Read `scripts/resend/provision-resend.ts` in full to carry over its exact provisioning steps (properties loop, global-segments loop via `ensureSegment`, event-definition create, summary output).

- [ ] **Step 2: Create the worker-side script with re-pointed imports**

Create `ops-runner/src/scripts/bootstrap-resend.ts` — same logic, but:
- import the registry from `../shared` (not `@/constants/resend`),
- import `ensureSegment` from `../services/resend/segments`,
- build `deps` = `{ resend: getResendClient(), supabase: getSupabase(), enabled: true }` using the worker's `../services/resend/client` and `../services/supabase`,
- wrap each `resend.contactProperties.create` / event-definition `resend.post` in `callResend` (from `../services/resend/callResend`) so the script also respects the rate limit.

Keep the created-vs-existed summary and non-zero exit on hard failure.

- [ ] **Step 3: Delete the old script**

```bash
git rm scripts/resend/provision-resend.ts
# remove scripts/resend/__tests__ too if it only covered the moved script:
git rm -r scripts/resend/__tests__ 2>/dev/null || true
```

- [ ] **Step 4: Update the runbook command**

In `docs/runbooks/resend-phase1.5-e2e.md`, replace the provisioning command with:

```
RESEND_API_KEY=<testnet> SUPABASE_URL=<staging-url> \
  SUPABASE_SERVICE_ROLE_KEY=<staging-service-role> \
  bash -c 'cd ops-runner && npx tsx src/scripts/bootstrap-resend.ts'
```

(Note the worker reads `SUPABASE_URL`, not `NEXT_PUBLIC_SUPABASE_URL`.)

- [ ] **Step 5: Typecheck the worker + dry compile the script**

Run: `cd ops-runner && npm run typecheck`
Expected: PASS. (Do not run the script — it writes to the shared Resend workspace; that's the manual E2E step.)

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "refactor(resend): move provisioning into ops-runner as bootstrap-resend"
```

---

## Task 12: Docs — CLAUDE.md, architecture, tech-debt

**Files:**
- Modify: `CLAUDE.md` (Resend section)
- Modify: `docs/archive/resend/architecture.md`
- Modify: `docs/tech-debt.md` (Resend section)

- [ ] **Step 1: CLAUDE.md Resend section**

Update the "One helper does the work" bullet to note the helper now runs in **ops-runner**, called fire-and-forget from the API via `services/opsRunner/submitSupporterEvent`; the gate (`DEBUG_RESEND_SYNC`) is read by the **worker**. Add a one-line note that the runtime property-ensure is gone (definitions owned by `bootstrap-resend`).

- [ ] **Step 2: Architecture doc**

In `docs/archive/resend/architecture.md`: update the "core components" table (sync now in `ops-runner/src/services/resend/`; route `POST /resend/supporter-event`; throttle+retry; one-call contact write), update the Mermaid flow (API → ops-runner job → throttle → registry-driven sync), and update the Phasing section to the new map (Phase 2 = ops-runner move; Phase 3 = provisioning workflow → E2E; Phase 4+ = per-event; final = backfill + `WORKER_API_KEY`→`OPS_RUNNER_API_KEY` rename).

- [ ] **Step 3: tech-debt.md**

In the Resend section: tick "move the whole sync into ops-runner" as **done (Phase 2)**; add a one-line note that the runtime property-ensure was dropped; leave the Phase-3 provisioning-workflow, per-event, supporter_type/total_*, backfill, and `WORKER_API_KEY` rename items as open.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md docs/archive/resend/architecture.md docs/tech-debt.md
git commit -m "docs(resend): record ops-runner move (Phase 2) across CLAUDE/architecture/tech-debt"
```

---

## Task 13: Full verification

**Files:** none (verification only).

- [ ] **Step 1: Worker tests + typecheck**

Run: `cd ops-runner && npm test && npm run typecheck`
Expected: all PASS (new resend tests + existing suite green).

- [ ] **Step 2: Next typecheck + build + targeted tests**

Run: `npx tsc --noEmit && npm run build && npx jest services/opsRunner`
Expected: PASS.

- [ ] **Step 3: No stale references**

Run:

```bash
grep -rn "@/services/resend" --include="*.ts" --include="*.tsx" . | grep -v node_modules
grep -rn "ensurePhase1Properties\|recordSupporterEvent" services pages | grep -v node_modules
```
Expected: first command → no matches; second → no matches in the Next app (the helper now lives only in `ops-runner/src/services/resend/`).

- [ ] **Step 4: Confirm the deploy/env note**

Verify `deploy.md` mentions the new droplet env vars `RESEND_API_KEY` + `DEBUG_RESEND_SYNC` for ops-runner (add a line if missing). Commit any doc edit.

- [ ] **Step 5: Final commit (if Step 4 edited docs)**

```bash
git add deploy.md
git commit -m "docs(resend): note ops-runner droplet env (RESEND_API_KEY, DEBUG_RESEND_SYNC)"
```

---

## Out of scope (later phases — do NOT do here)
- Phase 3: provisioning **GitHub Actions workflow** + growing `bootstrap-resend` into reconcile-by-name + create-if-missing automations/templates (idempotent + prod-guarded). Then the testnet **E2E test**.
- Phase 4+: per-event wiring (commenting, boosting, sharing, question, topic, newsletter, milestone) + `supporter_type`/`total_*`.
- Final phase: one-off prod backfill (no events) + rename `WORKER_API_KEY` → `OPS_RUNNER_API_KEY`.
- Newsletter route reconciliation, dead edge-function deletion, ops-runner email-stub removal — tracked tech debt.

## Notes on the stashed WIP
The pre-existing Next-side band-aid (`git stash` entry "wip-resend-next-bandaid") is superseded by this phase (Next `services/resend` is deleted). Drop it after this phase merges: `git stash drop`.
