# Resend Contact Sync — Phase 1 (Voting) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When someone votes (a `nomination_signatures` row is created via the signature API), upsert a global Resend contact with properties, add it to the relevant segments, and emit `campaign.voted` — all off the request path, best-effort, driven by one registry and one helper.

**Architecture:** A canonical registry (`constants/resend/`) defines events → properties + segments. One helper `recordSupporterEvent(eventKey, payload, deps)` (`services/resend/`) reads the registry, ensures segments via a `resend_segments` cache table, upserts the contact, adds memberships, and emits the event. The signature API route fires it via Vercel `waitUntil` after responding. Gated by `RESEND_SYNC_ENABLED`.

**Tech Stack:** Next.js 14 (Pages Router) + TypeScript, `resend@6.5.2` SDK, Supabase (service-role), Jest (via `next/jest`), `@vercel/functions` (new) for `waitUntil`.

## Global Constraints

- **Spec:** `docs/superpowers/specs/2026-06-24-resend-contact-sync-phase1-design.md`. **Architecture:** `docs/archive/resend/architecture.md`. Keep both in sync if behavior changes.
- **No inline literals:** every event name / property key / segment name comes from `constants/resend/` — never a raw string at a call site.
- **Global contacts:** `contacts.create` is called **without** `audienceId` (the SDK makes it optional). Verify the account accepts this in Task 11's manual check; if it errors, the only change is passing a fallback `audienceId` inside `upsertContact`.
- **Best-effort, never throws:** `recordSupporterEvent` catches and logs all errors; a Resend failure must never affect the vote.
- **`supporter_type` and numeric `total_*` are NOT written in Phase 1** (deferred).
- **Installed `resend@6.5.2` has NO `events` member** — emit events via the SDK's generic `resend.post('/events/send', …)`.
- **Migrations:** new files must be timestamped later than the current head (`20260623120000_…`) and pass `MIGRATION_BASE=dLogos npm run migrations:check-order`. New worker/service tables are service-role only.
- **Run from the Next app root** (NOT `ops-runner/`). Test runner: `npx jest <path>`.

---

### Task 1: Registry constants (`constants/resend/`)

**Files:**
- Create: `constants/resend/properties.ts`
- Create: `constants/resend/segments.ts`
- Create: `constants/resend/events.ts`
- Create: `constants/resend/index.ts`
- Create: `constants/resend/types.ts`
- Test: `constants/resend/__tests__/registry.test.ts`

**Interfaces:**
- Produces:
  - `types.ts`: `SupporterPayload` = `{ email: string; firstName?: string; lastName?: string; displayName?: string; userId?: string | null; occurredAt: string; guest: { slug: string; name: string }; podcast: { slug: string; name: string } }`
  - `properties.ts`: `PropertyType = 'string' | 'number'`; `PropertyDef = { key: string; type: PropertyType; fallbackValue?: string | number | null }`; `PROP` (key constants); `CONTACT_PROPERTIES: PropertyDef[]` (full catalog); `PHASE1_PROPERTY_DEFS: PropertyDef[]`.
  - `segments.ts`: `SegmentDescriptor = { key: string; name: string }`; `GLOBAL_SEGMENTS` (record of `SegmentDescriptor`); `DYNAMIC_SEGMENTS` (record of `(p: SupporterPayload) => SegmentDescriptor`); `DynamicSegmentKind = keyof typeof DYNAMIC_SEGMENTS`.
  - `events.ts`: `RESEND_EVENTS` (event-name constants); `EventEffect = { resendEvent: string; globalSegments: SegmentDescriptor[]; dynamicSegments: DynamicSegmentKind[]; properties: (p: SupporterPayload) => Record<string, string> }`; `EVENT_REGISTRY: Record<string, EventEffect>`.
  - `index.ts`: re-exports everything above.

- [ ] **Step 1: Write the failing test**

```typescript
// constants/resend/__tests__/registry.test.ts
import {
  CONTACT_PROPERTIES,
  PHASE1_PROPERTY_DEFS,
  GLOBAL_SEGMENTS,
  DYNAMIC_SEGMENTS,
  EVENT_REGISTRY,
  RESEND_EVENTS,
  SupporterPayload,
} from "@/constants/resend";

const SAMPLE: SupporterPayload = {
  email: "a@b.com",
  firstName: "Mike",
  lastName: "Saylor",
  displayName: "Mike S.",
  userId: "u1",
  occurredAt: "2026-06-24T00:00:00.000Z",
  guest: { slug: "michael-saylor-ab12cd", name: "Michael Saylor" },
  podcast: { slug: "joe-rogan-experience", name: "Joe Rogan Experience" },
};

describe("resend registry", () => {
  it("has unique, valid property defs", () => {
    const keys = CONTACT_PROPERTIES.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const p of CONTACT_PROPERTIES) {
      expect(["string", "number"]).toContain(p.type);
      expect(p.key).toMatch(/^[a-z0-9_]{1,50}$/);
    }
  });

  it("PHASE1_PROPERTY_DEFS is a subset of the catalog", () => {
    const catalog = new Set(CONTACT_PROPERTIES.map((p) => p.key));
    for (const p of PHASE1_PROPERTY_DEFS) expect(catalog.has(p.key)).toBe(true);
  });

  it("has unique global segment keys", () => {
    const keys = Object.values(GLOBAL_SEGMENTS).map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("dynamic segment descriptors are deterministic", () => {
    for (const make of Object.values(DYNAMIC_SEGMENTS)) {
      expect(make(SAMPLE)).toEqual(make(SAMPLE));
    }
  });

  it("campaign.voted is wired with valid segments + property keys", () => {
    const entry = EVENT_REGISTRY[RESEND_EVENTS.CAMPAIGN_VOTED];
    expect(entry).toBeDefined();
    for (const k of entry.dynamicSegments) expect(DYNAMIC_SEGMENTS[k]).toBeDefined();
    const catalog = new Set(CONTACT_PROPERTIES.map((p) => p.key));
    for (const key of Object.keys(entry.properties(SAMPLE))) expect(catalog.has(key)).toBe(true);
    expect(entry.resendEvent).toBe("campaign.voted");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest constants/resend/__tests__/registry.test.ts`
Expected: FAIL — cannot resolve `@/constants/resend`.

- [ ] **Step 3: Create `constants/resend/types.ts`**

```typescript
// constants/resend/types.ts
export interface SupporterPayload {
  email: string;
  firstName?: string;
  lastName?: string;
  displayName?: string;
  userId?: string | null;
  /** ISO timestamp of when the action happened */
  occurredAt: string;
  guest: { slug: string; name: string };
  podcast: { slug: string; name: string };
}
```

- [ ] **Step 4: Create `constants/resend/properties.ts`**

```typescript
// constants/resend/properties.ts
export type PropertyType = "string" | "number";

export interface PropertyDef {
  key: string;
  type: PropertyType;
  fallbackValue?: string | number | null;
}

/** Canonical property keys — import these, never inline the string. */
export const PROP = {
  DISPLAY_NAME: "display_name",
  USER_ID: "user_id",
  SUPPORTER_TYPE: "supporter_type",
  FIRST_CAMPAIGN_SUPPORTED: "first_campaign_supported",
  LAST_CAMPAIGN_SUPPORTED: "last_campaign_supported",
  LAST_GUEST_SUPPORTED: "last_guest_supported",
  LAST_PODCAST_SUPPORTED: "last_podcast_supported",
  LAST_ACTIVITY_AT: "last_activity_at",
  TOTAL_VOTES: "total_votes",
  TOTAL_BOOSTS: "total_boosts",
  TOTAL_SHARES: "total_shares",
  TOTAL_COMMENTS: "total_comments",
  TOTAL_QUESTIONS: "total_questions",
  TOTAL_TOPICS_SUGGESTED: "total_topics_suggested",
} as const;

/** Full catalog (Phase 2 provisions all of these). `email`/`first_name`/`last_name`
 *  are built-in Resend contact fields, NOT custom properties, so they are not here. */
export const CONTACT_PROPERTIES: PropertyDef[] = [
  { key: PROP.DISPLAY_NAME, type: "string", fallbackValue: "" },
  { key: PROP.USER_ID, type: "string", fallbackValue: "" },
  { key: PROP.SUPPORTER_TYPE, type: "string", fallbackValue: "" },
  { key: PROP.FIRST_CAMPAIGN_SUPPORTED, type: "string", fallbackValue: "" },
  { key: PROP.LAST_CAMPAIGN_SUPPORTED, type: "string", fallbackValue: "" },
  { key: PROP.LAST_GUEST_SUPPORTED, type: "string", fallbackValue: "" },
  { key: PROP.LAST_PODCAST_SUPPORTED, type: "string", fallbackValue: "" },
  { key: PROP.LAST_ACTIVITY_AT, type: "string", fallbackValue: "" },
  { key: PROP.TOTAL_VOTES, type: "number", fallbackValue: 0 },
  { key: PROP.TOTAL_BOOSTS, type: "number", fallbackValue: 0 },
  { key: PROP.TOTAL_SHARES, type: "number", fallbackValue: 0 },
  { key: PROP.TOTAL_COMMENTS, type: "number", fallbackValue: 0 },
  { key: PROP.TOTAL_QUESTIONS, type: "number", fallbackValue: 0 },
  { key: PROP.TOTAL_TOPICS_SUGGESTED, type: "number", fallbackValue: 0 },
];

/** What the voting path actually writes — lazily ensured at runtime in Phase 1. */
export const PHASE1_PROPERTY_DEFS: PropertyDef[] = CONTACT_PROPERTIES.filter((p) =>
  [
    PROP.DISPLAY_NAME,
    PROP.USER_ID,
    PROP.FIRST_CAMPAIGN_SUPPORTED,
    PROP.LAST_CAMPAIGN_SUPPORTED,
    PROP.LAST_GUEST_SUPPORTED,
    PROP.LAST_PODCAST_SUPPORTED,
    PROP.LAST_ACTIVITY_AT,
  ].includes(p.key)
);
```

- [ ] **Step 5: Create `constants/resend/segments.ts`**

```typescript
// constants/resend/segments.ts
import type { SupporterPayload } from "./types";

export interface SegmentDescriptor {
  key: string;
  name: string;
}

/** Static global segments (full MVP set; Phase 1 only uses ALL_VOTERS). */
export const GLOBAL_SEGMENTS = {
  ALL_VOTERS: { key: "global:all_voters", name: "All Voters" },
  ALL_BOOSTERS: { key: "global:all_boosters", name: "All Boosters" },
  ALL_SHARERS: { key: "global:all_sharers", name: "All Sharers" },
  ALL_COMMENTERS: { key: "global:all_commenters", name: "All Commenters" },
  ALL_QUESTION_ASKERS: { key: "global:all_question_askers", name: "All Question Askers" },
  ALL_TOPIC_SUGGESTERS: { key: "global:all_topic_suggesters", name: "All Topic Suggesters" },
  NEWSLETTER_SUBSCRIBERS: { key: "global:newsletter_subscribers", name: "Newsletter Subscribers" },
  HIGH_INTENT_SUPPORTERS: { key: "global:high_intent_supporters", name: "High Intent Supporters" },
} as const satisfies Record<string, SegmentDescriptor>;

/** Dynamic segments derived from the payload. Stable slug-based KEY (for the
 *  resend_segments cache) + readable NAME (shown in the Resend dashboard). */
export const DYNAMIC_SEGMENTS = {
  podcast: (p: SupporterPayload): SegmentDescriptor => ({
    key: `podcast:${p.podcast.slug}`,
    name: `${p.podcast.name} Supporters`,
  }),
  guest: (p: SupporterPayload): SegmentDescriptor => ({
    key: `guest:${p.guest.slug}`,
    name: `${p.guest.name} Supporters`,
  }),
  campaignVoters: (p: SupporterPayload): SegmentDescriptor => ({
    key: `campaign:${p.guest.slug}_${p.podcast.slug}:voters`,
    name: `${p.guest.name} × ${p.podcast.name} — Voters`,
  }),
} as const;

export type DynamicSegmentKind = keyof typeof DYNAMIC_SEGMENTS;
```

- [ ] **Step 6: Create `constants/resend/events.ts`**

```typescript
// constants/resend/events.ts
import { PROP } from "./properties";
import { GLOBAL_SEGMENTS, DYNAMIC_SEGMENTS, type SegmentDescriptor, type DynamicSegmentKind } from "./segments";
import type { SupporterPayload } from "./types";

/** Canonical event names — import these, never inline. */
export const RESEND_EVENTS = {
  CAMPAIGN_VOTED: "campaign.voted",
  CAMPAIGN_BOOSTED: "campaign.boosted",
  CAMPAIGN_SHARED: "campaign.shared",
  COMMENT_ADDED: "comment.added",
  QUESTION_ASKED: "question.asked",
  TOPIC_SUGGESTED: "topic.suggested",
  NEWSLETTER_SUBSCRIBED: "newsletter.subscribed",
  MILESTONE_REACHED: "milestone.reached",
} as const;

export interface EventEffect {
  resendEvent: string;
  globalSegments: SegmentDescriptor[];
  dynamicSegments: DynamicSegmentKind[];
  /** Custom-property map written on the contact (string values only in Phase 1). */
  properties: (p: SupporterPayload) => Record<string, string>;
}

/** Phase 1 WIRES only campaign.voted. Other events are declared in Phase 2. */
export const EVENT_REGISTRY: Record<string, EventEffect> = {
  [RESEND_EVENTS.CAMPAIGN_VOTED]: {
    resendEvent: RESEND_EVENTS.CAMPAIGN_VOTED,
    globalSegments: [GLOBAL_SEGMENTS.ALL_VOTERS],
    dynamicSegments: ["campaignVoters", "podcast", "guest"],
    properties: (p) => ({
      [PROP.LAST_CAMPAIGN_SUPPORTED]: `${p.guest.name} on ${p.podcast.name}`,
      [PROP.LAST_GUEST_SUPPORTED]: p.guest.name,
      [PROP.LAST_PODCAST_SUPPORTED]: p.podcast.name,
      [PROP.LAST_ACTIVITY_AT]: p.occurredAt,
      ...(p.displayName ? { [PROP.DISPLAY_NAME]: p.displayName } : {}),
      ...(p.userId ? { [PROP.USER_ID]: p.userId } : {}),
    }),
  },
};
```

(`DYNAMIC_SEGMENTS` is imported so the file fails to compile if a referenced kind is removed; the registry test asserts membership at runtime.)

- [ ] **Step 7: Create `constants/resend/index.ts`**

```typescript
// constants/resend/index.ts
export * from "./types";
export * from "./properties";
export * from "./segments";
export * from "./events";
```

- [ ] **Step 8: Run the test to verify it passes**

Run: `npx jest constants/resend/__tests__/registry.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 9: Commit**

```bash
git add constants/resend
git commit -m "feat(resend): add contact/segment/event registry constants"
```

---

### Task 2: Dependency + env (`@vercel/functions`, `RESEND_SYNC_ENABLED`)

**Files:**
- Modify: `package.json` (add dependency)
- Modify: `.env.local.example` (document the flag)

**Interfaces:**
- Produces: `@vercel/functions` available for `import { waitUntil }`; `RESEND_SYNC_ENABLED` documented.

- [ ] **Step 1: Install the dependency**

Run: `npm install @vercel/functions`
Expected: `@vercel/functions` added to `package.json` dependencies; `package-lock.json` updated.

- [ ] **Step 2: Document the env flag**

In `.env.local.example`, find the block beginning with `RESEND_API_KEY=` (under the `EMAIL (Resend)` header) and add directly below it:

```bash
# Gates Resend contact/segment/event sync (default off). "true" in prod;
# "true" on testnet only when debugging.
RESEND_SYNC_ENABLED=
```

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json .env.local.example
git commit -m "chore(resend): add @vercel/functions dep + RESEND_SYNC_ENABLED env"
```

---

### Task 3: Service client + background runner (`services/resend/client.ts`)

**Files:**
- Create: `services/resend/client.ts`
- Test: `services/__tests__/resendClient.test.ts`

**Interfaces:**
- Consumes: `resend` SDK, `@vercel/functions`.
- Produces:
  - `getResendClient(): Resend`
  - `isResendSyncEnabled(): boolean`
  - `runInBackground(promise: Promise<unknown>): void`

- [ ] **Step 1: Write the failing test**

```typescript
// services/__tests__/resendClient.test.ts
import { isResendSyncEnabled, runInBackground } from "@/services/resend/client";

describe("isResendSyncEnabled", () => {
  const orig = process.env.RESEND_SYNC_ENABLED;
  afterEach(() => { process.env.RESEND_SYNC_ENABLED = orig; });

  it("is true only when the flag is exactly 'true'", () => {
    process.env.RESEND_SYNC_ENABLED = "true";
    expect(isResendSyncEnabled()).toBe(true);
    process.env.RESEND_SYNC_ENABLED = "false";
    expect(isResendSyncEnabled()).toBe(false);
    delete process.env.RESEND_SYNC_ENABLED;
    expect(isResendSyncEnabled()).toBe(false);
  });
});

describe("runInBackground", () => {
  it("runs the promise and swallows rejections without throwing", async () => {
    const ran: string[] = [];
    expect(() =>
      runInBackground(Promise.reject(new Error("boom")).catch(() => { ran.push("caught"); }))
    ).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
    expect(ran).toEqual(["caught"]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest services/__tests__/resendClient.test.ts`
Expected: FAIL — cannot resolve `@/services/resend/client`.

- [ ] **Step 3: Implement `services/resend/client.ts`**

```typescript
// services/resend/client.ts
import { Resend } from "resend";

export function getResendClient(): Resend {
  return new Resend(process.env.RESEND_API_KEY);
}

export function isResendSyncEnabled(): boolean {
  return process.env.RESEND_SYNC_ENABLED === "true";
}

/**
 * Run best-effort work off the response path. On Vercel, `waitUntil` keeps the
 * function alive until the promise settles; elsewhere we just let it float.
 * Rejections are always swallowed (logged) so they can never surface.
 */
export function runInBackground(promise: Promise<unknown>): void {
  const safe = promise.catch((err) => {
    // eslint-disable-next-line no-console
    console.error("[resend] background task failed", err);
  });
  try {
    // Lazy require: avoids a hard failure if the platform lacks a request context.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { waitUntil } = require("@vercel/functions");
    waitUntil(safe);
  } catch {
    void safe; // already running; nothing else to do
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest services/__tests__/resendClient.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add services/resend/client.ts services/__tests__/resendClient.test.ts
git commit -m "feat(resend): add client + runInBackground helper"
```

---

### Task 4: Service deps type + shared test fakes (`services/resend/types.ts`)

**Files:**
- Create: `services/resend/types.ts`

**Interfaces:**
- Consumes: `resend` `Resend`, `@supabase/supabase-js` `SupabaseClient`, `SupporterPayload` from `@/constants/resend`.
- Produces: `ResendDeps = { resend: Resend; supabase: SupabaseClient; enabled: boolean }`; re-exports `SupporterPayload`.

- [ ] **Step 1: Create the file** (no test — pure types; exercised by Tasks 5–8)

```typescript
// services/resend/types.ts
import type { Resend } from "resend";
import type { SupabaseClient } from "@supabase/supabase-js";
export type { SupporterPayload } from "@/constants/resend";

export interface ResendDeps {
  resend: Resend;
  supabase: SupabaseClient;
  enabled: boolean;
}
```

- [ ] **Step 2: Verify it compiles**

Run: `npx tsc --noEmit`
Expected: no new errors from this file.

- [ ] **Step 3: Commit**

```bash
git add services/resend/types.ts
git commit -m "feat(resend): add ResendDeps type"
```

---

### Task 5: Property ensure (`services/resend/properties.ts`)

**Files:**
- Create: `services/resend/properties.ts`
- Test: `services/__tests__/resendProperties.test.ts`

**Interfaces:**
- Consumes: `PHASE1_PROPERTY_DEFS` from `@/constants/resend`; `ResendDeps`.
- Produces: `ensurePhase1Properties(deps: ResendDeps): Promise<void>`; `resetResendEnsureCache(): void` (test-only reset of the in-memory guard).

- [ ] **Step 1: Write the failing test**

```typescript
// services/__tests__/resendProperties.test.ts
import { ensurePhase1Properties, resetResendEnsureCache } from "@/services/resend/properties";
import { PHASE1_PROPERTY_DEFS } from "@/constants/resend";

function fakeResend(createImpl?: jest.Mock) {
  return {
    contactProperties: { create: createImpl ?? jest.fn(async () => ({ data: { id: "p" }, error: null })) },
  } as any;
}
const deps = (resend: any) => ({ resend, supabase: {} as any, enabled: true });

beforeEach(() => resetResendEnsureCache());

it("creates every Phase-1 property once, then caches", async () => {
  const create = jest.fn(async () => ({ data: { id: "p" }, error: null }));
  const r = fakeResend(create);
  await ensurePhase1Properties(deps(r));
  expect(create).toHaveBeenCalledTimes(PHASE1_PROPERTY_DEFS.length);
  await ensurePhase1Properties(deps(r)); // second call is a no-op (guarded)
  expect(create).toHaveBeenCalledTimes(PHASE1_PROPERTY_DEFS.length);
});

it("ignores 'already exists' errors", async () => {
  const create = jest.fn(async () => ({ data: null, error: { message: "Property already exists" } }));
  await expect(ensurePhase1Properties(deps(fakeResend(create)))).resolves.toBeUndefined();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest services/__tests__/resendProperties.test.ts`
Expected: FAIL — cannot resolve `@/services/resend/properties`.

- [ ] **Step 3: Implement `services/resend/properties.ts`**

```typescript
// services/resend/properties.ts
import { PHASE1_PROPERTY_DEFS } from "@/constants/resend";
import type { ResendDeps } from "./types";

// Module-level guard: attempt creation ~once per warm instance.
let propertiesEnsured = false;

export function resetResendEnsureCache(): void {
  propertiesEnsured = false;
}

export async function ensurePhase1Properties(deps: ResendDeps): Promise<void> {
  if (propertiesEnsured) return;
  for (const def of PHASE1_PROPERTY_DEFS) {
    const { error } = await deps.resend.contactProperties.create({
      key: def.key,
      type: def.type as "string", // narrowed; number defs validated by registry test
      fallbackValue: def.fallbackValue ?? undefined,
    } as any);
    if (error && !/already exists/i.test(error.message ?? "")) {
      // eslint-disable-next-line no-console
      console.error(`[resend] ensure property ${def.key} failed`, error);
    }
  }
  propertiesEnsured = true;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest services/__tests__/resendProperties.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add services/resend/properties.ts services/__tests__/resendProperties.test.ts
git commit -m "feat(resend): lazy property ensure"
```

---

### Task 6: Segment ensure + membership (`services/resend/segments.ts`)

**Files:**
- Create: `services/resend/segments.ts`
- Test: `services/__tests__/resendSegments.test.ts`

**Interfaces:**
- Consumes: `SegmentDescriptor` from `@/constants/resend`; `ResendDeps`.
- Produces:
  - `ensureSegment(desc: SegmentDescriptor, deps: ResendDeps): Promise<string | null>`
  - `ensureSegments(descs: SegmentDescriptor[], deps: ResendDeps): Promise<string[]>`
  - `addToSegments(email: string, segmentIds: string[], deps: ResendDeps): Promise<void>`

- [ ] **Step 1: Write the failing test**

```typescript
// services/__tests__/resendSegments.test.ts
import { ensureSegment, addToSegments } from "@/services/resend/segments";

// In-memory fake of the resend_segments table.
function fakeSupabase(initial: Record<string, string> = {}) {
  const state = new Map(Object.entries(initial));
  return {
    state,
    from() {
      return {
        select() {
          return {
            eq(_col: string, key: string) {
              return {
                async maybeSingle() {
                  return state.has(key)
                    ? { data: { resend_segment_id: state.get(key), key, name: "n" }, error: null }
                    : { data: null, error: null };
                },
              };
            },
          };
        },
        async upsert(row: any) {
          if (!state.has(row.key)) state.set(row.key, row.resend_segment_id);
          return { error: null };
        },
      };
    },
  } as any;
}

function fakeResend() {
  return {
    segments: {
      create: jest.fn(async ({ name }: any) => ({ data: { id: `seg_${name}`, name }, error: null })),
      remove: jest.fn(async () => ({ data: {}, error: null })),
    },
    contacts: { segments: { add: jest.fn(async () => ({ data: {}, error: null })) } },
  } as any;
}

it("returns the cached id without creating", async () => {
  const resend = fakeResend();
  const supabase = fakeSupabase({ "podcast:jre": "seg_existing" });
  const id = await ensureSegment({ key: "podcast:jre", name: "JRE Supporters" }, { resend, supabase, enabled: true });
  expect(id).toBe("seg_existing");
  expect(resend.segments.create).not.toHaveBeenCalled();
});

it("creates + records when missing", async () => {
  const resend = fakeResend();
  const supabase = fakeSupabase();
  const id = await ensureSegment({ key: "podcast:jre", name: "JRE Supporters" }, { resend, supabase, enabled: true });
  expect(resend.segments.create).toHaveBeenCalledWith({ name: "JRE Supporters" });
  expect(id).toBe("seg_JRE Supporters");
  expect(supabase.state.get("podcast:jre")).toBe("seg_JRE Supporters");
});

it("deletes its orphan if it lost the create race", async () => {
  const resend = fakeResend();
  const supabase = fakeSupabase();
  // Simulate a winner already in the table after our create but before our upsert read.
  const realUpsert = supabase.from().upsert;
  supabase.from = () => ({
    select: () => ({ eq: (_c: string, k: string) => ({ maybeSingle: async () =>
      supabase.state.has(k) ? { data: { resend_segment_id: supabase.state.get(k) }, error: null } : { data: null, error: null } }) }),
    upsert: async (_row: any) => { supabase.state.set("podcast:jre", "seg_winner"); return { error: null }; },
  });
  const id = await ensureSegment({ key: "podcast:jre", name: "JRE Supporters" }, { resend, supabase, enabled: true });
  expect(id).toBe("seg_winner");
  expect(resend.segments.remove).toHaveBeenCalledWith("seg_JRE Supporters");
});

it("addToSegments adds each id and tolerates one failure", async () => {
  const resend = fakeResend();
  resend.contacts.segments.add
    .mockResolvedValueOnce({ data: {}, error: null })
    .mockRejectedValueOnce(new Error("429"))
    .mockResolvedValueOnce({ data: {}, error: null });
  await addToSegments("a@b.com", ["s1", "s2", "s3"], { resend, supabase: {} as any, enabled: true });
  expect(resend.contacts.segments.add).toHaveBeenCalledTimes(3);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest services/__tests__/resendSegments.test.ts`
Expected: FAIL — cannot resolve `@/services/resend/segments`.

- [ ] **Step 3: Implement `services/resend/segments.ts`**

```typescript
// services/resend/segments.ts
import type { SegmentDescriptor } from "@/constants/resend";
import type { ResendDeps } from "./types";

const TABLE = "resend_segments";

async function readId(deps: ResendDeps, key: string): Promise<string | null> {
  const { data } = await deps.supabase.from(TABLE).select("resend_segment_id").eq("key", key).maybeSingle();
  return (data as { resend_segment_id?: string } | null)?.resend_segment_id ?? null;
}

/** Cache → create-if-missing → race-safe claim. Returns the canonical id (or null). */
export async function ensureSegment(desc: SegmentDescriptor, deps: ResendDeps): Promise<string | null> {
  const cached = await readId(deps, desc.key);
  if (cached) return cached;

  const created = await deps.resend.segments.create({ name: desc.name });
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
    try { await deps.resend.segments.remove(newId); } catch { /* best-effort orphan cleanup */ }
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

export async function addToSegments(email: string, segmentIds: string[], deps: ResendDeps): Promise<void> {
  for (const segmentId of segmentIds) {
    try {
      await deps.resend.contacts.segments.add({ email, segmentId });
    } catch (err) {
      console.error(`[resend] add ${email} to segment ${segmentId} failed`, err);
    }
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest services/__tests__/resendSegments.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add services/resend/segments.ts services/__tests__/resendSegments.test.ts
git commit -m "feat(resend): segment ensure + membership with resend_segments cache"
```

---

### Task 7: Contact upsert + event emit (`services/resend/contacts.ts`, `services/resend/events.ts`)

**Files:**
- Create: `services/resend/contacts.ts`
- Create: `services/resend/events.ts`
- Test: `services/__tests__/resendContacts.test.ts`

**Interfaces:**
- Consumes: `ResendDeps`.
- Produces:
  - `upsertContact(deps, input: { email: string; firstName?: string; lastName?: string; createProperties: Record<string, string>; updateProperties: Record<string, string> }): Promise<void>`
  - `emitEvent(deps, event: string, email: string, payload: Record<string, unknown>): Promise<void>`

- [ ] **Step 1: Write the failing test**

```typescript
// services/__tests__/resendContacts.test.ts
import { upsertContact } from "@/services/resend/contacts";
import { emitEvent } from "@/services/resend/events";

function deps(resend: any) { return { resend, supabase: {} as any, enabled: true }; }

it("creates a contact with create-only properties", async () => {
  const resend = {
    contacts: {
      create: jest.fn(async () => ({ data: { id: "c1" }, error: null })),
      update: jest.fn(),
    },
  };
  await upsertContact(deps(resend) as any, {
    email: "a@b.com", firstName: "A", lastName: "B",
    createProperties: { last_campaign_supported: "X", first_campaign_supported: "X" },
    updateProperties: { last_campaign_supported: "X" },
  });
  expect(resend.contacts.create).toHaveBeenCalledWith(expect.objectContaining({
    email: "a@b.com", firstName: "A", lastName: "B", unsubscribed: false,
    properties: { last_campaign_supported: "X", first_campaign_supported: "X" },
  }));
  expect(resend.contacts.update).not.toHaveBeenCalled();
});

it("updates by email when the contact already exists (no first_campaign_supported)", async () => {
  const resend = {
    contacts: {
      create: jest.fn(async () => ({ data: null, error: { message: "Contact already exists" } })),
      update: jest.fn(async () => ({ data: { id: "c1" }, error: null })),
    },
  };
  await upsertContact(deps(resend) as any, {
    email: "a@b.com",
    createProperties: { last_campaign_supported: "X", first_campaign_supported: "X" },
    updateProperties: { last_campaign_supported: "X" },
  });
  expect(resend.contacts.update).toHaveBeenCalledWith(expect.objectContaining({
    email: "a@b.com", properties: { last_campaign_supported: "X" },
  }));
});

it("emitEvent posts to /events/send", async () => {
  const resend = { post: jest.fn(async () => ({ data: { object: "event" }, error: null })) };
  await emitEvent(deps(resend) as any, "campaign.voted", "a@b.com", { guest: "g" });
  expect(resend.post).toHaveBeenCalledWith("/events/send", { event: "campaign.voted", email: "a@b.com", payload: { guest: "g" } });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest services/__tests__/resendContacts.test.ts`
Expected: FAIL — cannot resolve `@/services/resend/contacts`.

- [ ] **Step 3: Implement `services/resend/contacts.ts`**

```typescript
// services/resend/contacts.ts
import type { ResendDeps } from "./types";

export interface UpsertContactInput {
  email: string;
  firstName?: string;
  lastName?: string;
  /** Written when the contact is first created (includes first_campaign_supported). */
  createProperties: Record<string, string>;
  /** Written on a repeat action (excludes first_campaign_supported). */
  updateProperties: Record<string, string>;
}

/** Create the global contact (no audienceId); on "already exists", update by email. */
export async function upsertContact(deps: ResendDeps, input: UpsertContactInput): Promise<void> {
  const { resend } = deps;
  const { error } = await resend.contacts.create({
    email: input.email,
    firstName: input.firstName,
    lastName: input.lastName,
    unsubscribed: false,
    properties: input.createProperties,
  });
  if (!error) return;

  if (/already exists/i.test(error.message ?? "")) {
    await resend.contacts.update({
      email: input.email,
      firstName: input.firstName,
      lastName: input.lastName,
      properties: input.updateProperties,
    });
    return;
  }
  throw new Error(`[resend] contact create failed: ${error.message}`);
}
```

- [ ] **Step 4: Implement `services/resend/events.ts`**

```typescript
// services/resend/events.ts
import type { ResendDeps } from "./types";

/** Emit a custom event. resend@6.5.2 has no typed `events` member, so use the
 *  SDK's generic POST (carries auth/headers). Returns 202 even if no automation
 *  is wired yet — that's fine, it future-proofs Phase 3 automations. */
export async function emitEvent(
  deps: ResendDeps,
  event: string,
  email: string,
  payload: Record<string, unknown>
): Promise<void> {
  await deps.resend.post("/events/send", { event, email, payload });
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx jest services/__tests__/resendContacts.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add services/resend/contacts.ts services/resend/events.ts services/__tests__/resendContacts.test.ts
git commit -m "feat(resend): contact upsert + event emit"
```

---

### Task 8: The one helper (`services/resend/index.ts`)

**Files:**
- Create: `services/resend/index.ts`
- Test: `services/__tests__/recordSupporterEvent.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 3–7 + `EVENT_REGISTRY`, `DYNAMIC_SEGMENTS`, `PROP`, `RESEND_EVENTS` from `@/constants/resend`.
- Produces: `recordSupporterEvent(eventKey: string, payload: SupporterPayload, deps: ResendDeps): Promise<void>`; re-exports `getResendClient`, `isResendSyncEnabled`, `runInBackground`, and `ResendDeps`/`SupporterPayload`.

- [ ] **Step 1: Write the failing test**

```typescript
// services/__tests__/recordSupporterEvent.test.ts
import { recordSupporterEvent } from "@/services/resend";
import { resetResendEnsureCache } from "@/services/resend/properties";
import { RESEND_EVENTS, SupporterPayload } from "@/constants/resend";

const PAYLOAD: SupporterPayload = {
  email: "a@b.com", firstName: "Mike", lastName: "Saylor", displayName: "Mike S.", userId: "u1",
  occurredAt: "2026-06-24T00:00:00.000Z",
  guest: { slug: "michael-saylor-ab12", name: "Michael Saylor" },
  podcast: { slug: "jre", name: "Joe Rogan Experience" },
};

function fakeSupabase() {
  const state = new Map<string, string>();
  return {
    from() {
      return {
        select() { return { eq(_c: string, k: string) { return { async maybeSingle() {
          return state.has(k) ? { data: { resend_segment_id: state.get(k) }, error: null } : { data: null, error: null };
        } }; } }; },
        async upsert(row: any) { if (!state.has(row.key)) state.set(row.key, row.resend_segment_id); return { error: null }; },
      };
    },
  } as any;
}

function fakeResend() {
  return {
    contactProperties: { create: jest.fn(async () => ({ data: { id: "p" }, error: null })) },
    segments: { create: jest.fn(async ({ name }: any) => ({ data: { id: `seg_${name}` }, error: null })), remove: jest.fn() },
    contacts: {
      create: jest.fn(async () => ({ data: { id: "c1" }, error: null })),
      update: jest.fn(),
      segments: { add: jest.fn(async () => ({ data: {}, error: null })) },
    },
    post: jest.fn(async () => ({ data: { object: "event" }, error: null })),
  } as any;
}

beforeEach(() => resetResendEnsureCache());

it("does nothing when disabled", async () => {
  const resend = fakeResend();
  await recordSupporterEvent(RESEND_EVENTS.CAMPAIGN_VOTED, PAYLOAD, { resend, supabase: fakeSupabase(), enabled: false });
  expect(resend.contacts.create).not.toHaveBeenCalled();
  expect(resend.segments.create).not.toHaveBeenCalled();
});

it("on a fresh vote: ensures 3 dynamic segments, upserts contact, adds to 4 segments, emits", async () => {
  const resend = fakeResend();
  await recordSupporterEvent(RESEND_EVENTS.CAMPAIGN_VOTED, PAYLOAD, { resend, supabase: fakeSupabase(), enabled: true });
  // 3 dynamic segments created (global All Voters is also created on first run = 4 creates total)
  expect(resend.segments.create).toHaveBeenCalledTimes(4);
  expect(resend.contacts.create).toHaveBeenCalledTimes(1);
  const createArg = resend.contacts.create.mock.calls[0][0];
  expect(createArg.properties.first_campaign_supported).toBe("Michael Saylor on Joe Rogan Experience");
  expect(createArg.properties.last_podcast_supported).toBe("Joe Rogan Experience");
  expect(resend.contacts.segments.add).toHaveBeenCalledTimes(4); // All Voters + 3 dynamic
  expect(resend.post).toHaveBeenCalledWith("/events/send", expect.objectContaining({ event: "campaign.voted", email: "a@b.com" }));
});

it("never throws even if Resend fails", async () => {
  const resend = fakeResend();
  resend.contacts.create = jest.fn(async () => { throw new Error("network down"); });
  await expect(
    recordSupporterEvent(RESEND_EVENTS.CAMPAIGN_VOTED, PAYLOAD, { resend, supabase: fakeSupabase(), enabled: true })
  ).resolves.toBeUndefined();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest services/__tests__/recordSupporterEvent.test.ts`
Expected: FAIL — cannot resolve `@/services/resend`.

- [ ] **Step 3: Implement `services/resend/index.ts`**

```typescript
// services/resend/index.ts
import { EVENT_REGISTRY, DYNAMIC_SEGMENTS, PROP } from "@/constants/resend";
import type { SupporterPayload } from "@/constants/resend";
import type { ResendDeps } from "./types";
import { ensurePhase1Properties } from "./properties";
import { ensureSegments, addToSegments } from "./segments";
import { upsertContact } from "./contacts";
import { emitEvent } from "./events";

export { getResendClient, isResendSyncEnabled, runInBackground } from "./client";
export type { ResendDeps } from "./types";
export type { SupporterPayload } from "@/constants/resend";

/**
 * The single public surface. Reads the registry entry for `eventKey`, ensures the
 * needed segments/properties, upserts the global contact, adds memberships, and
 * emits the event. Best-effort: returns early when disabled, never throws.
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

    await ensurePhase1Properties(deps);

    const descriptors = [
      ...entry.globalSegments,
      ...entry.dynamicSegments.map((kind) => DYNAMIC_SEGMENTS[kind](payload)),
    ];
    const segmentIds = await ensureSegments(descriptors, deps);

    const props = entry.properties(payload);
    await upsertContact(deps, {
      email: payload.email,
      firstName: payload.firstName,
      lastName: payload.lastName,
      createProperties: { ...props, [PROP.FIRST_CAMPAIGN_SUPPORTED]: props[PROP.LAST_CAMPAIGN_SUPPORTED] ?? "" },
      updateProperties: props,
    });

    await addToSegments(payload.email, segmentIds, deps);

    await emitEvent(deps, entry.resendEvent, payload.email, {
      guest: payload.guest.slug,
      podcast: payload.podcast.slug,
    });
  } catch (err) {
    console.error("[resend] recordSupporterEvent failed", err);
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest services/__tests__/recordSupporterEvent.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Run the whole resend suite + typecheck**

Run: `npx jest constants/resend services/__tests__/resend services/__tests__/recordSupporterEvent.test.ts && npx tsc --noEmit`
Expected: all PASS; no new type errors.

- [ ] **Step 6: Commit**

```bash
git add services/resend/index.ts services/__tests__/recordSupporterEvent.test.ts
git commit -m "feat(resend): recordSupporterEvent registry-driven helper"
```

---

### Task 9: Migration — `resend_segments` table

**Files:**
- Create: `supabase/migrations/20260624010000_create_resend_segments.sql`

**Interfaces:**
- Produces: `public.resend_segments(key text PK, name text, resend_segment_id text, created_at timestamptz)`, service-role only.

- [ ] **Step 1: Create the migration**

```sql
-- supabase/migrations/20260624010000_create_resend_segments.sql
-- Local cache mapping a stable dLogos segment key -> the Resend segment UUID.
-- Service-role only (written by the server-side Resend sync; never client-reachable).

CREATE TABLE IF NOT EXISTS public.resend_segments (
  key               text PRIMARY KEY,
  name              text NOT NULL,
  resend_segment_id text NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.resend_segments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.resend_segments FROM public, anon, authenticated;
GRANT ALL ON public.resend_segments TO service_role;

COMMENT ON TABLE public.resend_segments IS
  'Cache of dLogos segment key -> Resend segment id (rebuildable; our DB/registry is the source of truth).';
```

- [ ] **Step 2: Verify migration ordering**

Run: `MIGRATION_BASE=dLogos npm run migrations:check-order`
Expected: passes (the new file is later than the current head `20260623120000`). If it reports the timestamp is not the latest, bump the filename prefix above the reported head and re-run.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260624010000_create_resend_segments.sql
git commit -m "feat(resend): resend_segments cache table (service-role only)"
```

---

### Task 10: Wire the helper into the signature API route

**Files:**
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts`

**Interfaces:**
- Consumes: `recordSupporterEvent`, `getResendClient`, `isResendSyncEnabled`, `runInBackground` from `@/services/resend`; `RESEND_EVENTS` from `@/constants/resend`; existing `createBackendServiceRoleClient`.

- [ ] **Step 1: Add imports**

At the top of the file, after the existing `import { resolveNomineeIdentifier, createNominationSignature } from "@/services/nomineeProfileService";` line, add:

```typescript
import {
  recordSupporterEvent,
  getResendClient,
  isResendSyncEnabled,
  runInBackground,
} from "@/services/resend";
import { RESEND_EVENTS } from "@/constants/resend";
```

- [ ] **Step 2: Fire the sync after responding (new-vote path only)**

In the `if (method === "POST")` block, locate the success response near the end:

```typescript
      res.status(201).json(
        successResponse({
          signature: {
            id: signature.id,
            ...
            is_new: signature.is_new,
          },
        })
      );

      // Share image generation is handled client-side via canvas

      return;
```

Insert, **between** that `res.status(201).json(...)` call and the `// Share image generation` comment:

```typescript
      // Best-effort: mirror the vote into Resend (contact + segments + event) off the
      // response path. Gated by RESEND_SYNC_ENABLED so disabled envs do zero extra work.
      if (isResendSyncEnabled()) {
        const guestName =
          [nomineeProfileForPost.first_name, nomineeProfileForPost.last_name]
            .filter(Boolean)
            .join(" ")
            .trim() ||
          nomineeProfileForPost.x_handle ||
          nomineeProfileForPost.slug;

        const syncResend = async () => {
          const serviceClient = createBackendServiceRoleClient();
          const { data: pod } = await serviceClient
            .from("podcasts")
            .select("name, slug")
            .eq("id", podcastId)
            .maybeSingle();
          if (!pod?.slug || !pod?.name) return;

          await recordSupporterEvent(
            RESEND_EVENTS.CAMPAIGN_VOTED,
            {
              email: email.toLowerCase(),
              firstName: first_name,
              lastName: last_name || undefined,
              displayName: finalDisplayName,
              userId: signerId,
              occurredAt: new Date().toISOString(),
              guest: { slug: nomineeProfileForPost.slug, name: guestName },
              podcast: { slug: pod.slug, name: pod.name },
            },
            { resend: getResendClient(), supabase: serviceClient, enabled: true }
          );
        };

        runInBackground(syncResend());
      }
```

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: no new errors. (`nomineeProfileForPost`, `email`, `first_name`, `last_name`, `finalDisplayName`, `signerId`, `podcastId` are all already in scope in this block.)

- [ ] **Step 4: Run the full resend test suite to confirm nothing regressed**

Run: `npx jest constants/resend services/__tests__`
Expected: all PASS.

- [ ] **Step 5: Manual verification (audience-less create check)**

In a testnet/preview env with `RESEND_API_KEY` set and `RESEND_SYNC_ENABLED=true`, cast a test vote and confirm in the Resend dashboard: (a) a contact was created (no audience required) with the `last_*` properties; (b) the `All Voters`, `{Podcast} Supporters`, `{Guest} Supporters`, and `… — Voters` segments exist and contain the contact; (c) a `campaign.voted` event shows in the Events log; (d) `resend_segments` has 4 rows. **If `contacts.create` errors that an audience is required**, add a fallback `audienceId` (the existing `ART_OF_DIALOGOS_AUDIENCE_ID = "b2562ab7-670e-46cf-aa67-7a12f4a155fb"`) to the `create`/`update` calls in `services/resend/contacts.ts` and re-test. Record the outcome.

- [ ] **Step 6: Commit**

```bash
git add "pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts"
git commit -m "feat(resend): sync voter contact + segments + event on new vote"
```

---

### Task 11: Update architecture doc status

**Files:**
- Modify: `docs/archive/resend/architecture.md`
- Modify: `docs/README.md`

- [ ] **Step 1: Flip the status to Active**

In `docs/README.md`, change the `resend-contact-sync.md` row's `Status` from `Planned (Phase 1)` to `Active (Phase 1)`. In `docs/archive/resend/architecture.md`, if a `Status:` line exists, set it to `Active (Phase 1 shipped)`; otherwise no change.

- [ ] **Step 2: Commit**

```bash
git add docs/archive/resend/architecture.md docs/README.md
git commit -m "docs(resend): mark Phase 1 architecture doc Active"
```

---

## Self-Review

**Spec coverage:**
- Registry (events/properties/segments) → Task 1. ✓
- One helper `recordSupporterEvent` → Task 8. ✓
- Global contact upsert (no audience, verify+fallback) → Task 7 + Task 10 Step 5. ✓
- `resend_segments` cache + ensure/add → Tasks 6, 9. ✓
- Action-scoped campaign segment + readable name/slug key → Task 1 (`DYNAMIC_SEGMENTS`). ✓
- Non-blocking via `waitUntil` → Tasks 3, 10. ✓
- `RESEND_SYNC_ENABLED` gate → Tasks 2, 3, 8, 10. ✓
- Lazy property/segment ensure (no Phase-1 script) → Tasks 5, 6. ✓
- Event emit via generic `post` (no `events` member in 6.5.2) → Task 7. ✓
- `supporter_type` / `total_*` NOT written → Task 1/6/8 (only `last_*`, `display_name`, `user_id`, `first_campaign_supported`). ✓
- Registry-validation test (the CI "check") → Task 1. ✓
- Architecture/index status → Task 11. ✓
- **Deliberately NOT in Phase 1** (moved to Phase 1.5, see spec): disabling the legacy
  email-on-vote edge function — kept live until the Resend automation+template path is
  E2E-validated, to avoid an email gap.
- Out of scope (later per-event phases / Phase 2, per spec): the temporary provision
  script + automation + template + E2E (Phase 1.5); the deploy script + reconcile; the
  other events (each its own phase); non-API vote paths; supporter_type precedence;
  total_* rollups; ops-runner move.

**Placeholder scan:** none — every code step contains complete code.

**Type consistency:** `SupporterPayload`, `ResendDeps`, `SegmentDescriptor`, `EventEffect`, `PROP.*`, `RESEND_EVENTS.*`, `ensureSegment/ensureSegments/addToSegments`, `upsertContact`, `emitEvent`, `recordSupporterEvent` names/signatures are consistent across Tasks 1–11. `ensurePhase1Properties`/`resetResendEnsureCache` match between Tasks 5 and 8.
