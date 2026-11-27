# Resend Phase 1.5 — Provisioning Script + E2E Runbook (PR A)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a reusable, idempotent script that provisions the full Resend registry (properties + global segments + the `campaign.voted` event definition) into a Resend workspace, plus a runbook for the manual dashboard setup + testnet E2E.

**Architecture:** A pure `provisionResend(deps)` function (testable, deps-injected) iterates the `constants/resend` registry: creates all contact properties (create-if-missing), ensures all global segments by reusing `ensureSegment` from `services/resend/segments` (so they're recorded in `resend_segments`, drift-free), and creates the `campaign.voted` event definition. A thin `main()` builds the clients from env and runs it. A runbook doc covers the manual steps.

**Tech Stack:** TypeScript run via `npx tsx`, `resend@6.5.2` SDK, `@supabase/supabase-js` (service-role), Jest. Reuses Phase-1 code already on `develop`.

## Global Constraints

- **Spec:** `docs/superpowers/specs/2026-06-25-resend-phase1.5-e2e-design.md`. **Architecture:** `docs/archive/resend/architecture.md`.
- **Branch:** `feature/resend-phase-1.5` (off `develop`; Phase 1 merged). Feature PRs target `develop`.
- **Idempotent, create-if-missing:** every Resend create ignores "already exists" errors (match `/already exists/i`); never overwrites.
- **No inline literals:** the script reads names/keys from `constants/resend` — never hardcodes a property key, segment name, or event name.
- **resend@6.5.2 has no typed `events`** — create the event definition via the generic `resend.post("/events", { name })` (Create Event API: `POST /events`, body `{ name, schema? }`, returns `{ data, error }`).
- **Reuse `ensureSegment`** for global segments so they land in `resend_segments` (no duplicate-segment drift); do NOT call `resend.segments.create` directly in the script.
- Run from the Next app root. Test: `npx jest <path>`. `@/` maps to repo root.

---

### Task 1: Provisioning script + unit test

**Files:**
- Create: `scripts/resend/provision-resend.ts`
- Test: `scripts/resend/__tests__/provision-resend.test.ts`

**Interfaces:**
- Consumes (all already on `develop`): `CONTACT_PROPERTIES`, `GLOBAL_SEGMENTS`, `RESEND_EVENTS` from `@/constants/resend`; `ensureSegment` from `@/services/resend/segments`; `getResendClient` from `@/services/resend`; `ResendDeps` from `@/services/resend`.
- Produces: `provisionResend(deps: ResendDeps): Promise<{ properties: number; segments: number; events: number }>` (counts of definitions processed) — importable by the test without running `main()`.

- [ ] **Step 1: Write the failing test**

```typescript
// scripts/resend/__tests__/provision-resend.test.ts
import { provisionResend } from "@/scripts/resend/provision-resend";
import { CONTACT_PROPERTIES, GLOBAL_SEGMENTS } from "@/constants/resend";

// In-memory fake of the resend_segments table (same shape ensureSegment expects).
function fakeSupabase() {
  const state = new Map<string, string>();
  return {
    state,
    from() {
      return {
        select() {
          return {
            eq(_c: string, key: string) {
              return {
                async maybeSingle() {
                  return state.has(key)
                    ? { data: { resend_segment_id: state.get(key) }, error: null }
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
    contactProperties: { create: jest.fn(async () => ({ data: { id: "p" }, error: null })) },
    segments: {
      create: jest.fn(async ({ name }: any) => ({ data: { id: `seg_${name}` }, error: null })),
      remove: jest.fn(async () => ({ data: {}, error: null })),
    },
    contacts: { segments: { add: jest.fn() } },
    post: jest.fn(async () => ({ data: { object: "event" }, error: null })),
  } as any;
}

it("provisions every property, global segment (recorded), and the event", async () => {
  const resend = fakeResend();
  const supabase = fakeSupabase();
  const result = await provisionResend({ resend, supabase, enabled: true });

  // All 14 properties created.
  expect(resend.contactProperties.create).toHaveBeenCalledTimes(CONTACT_PROPERTIES.length);
  // All 8 global segments created in Resend AND recorded in resend_segments.
  const globalCount = Object.keys(GLOBAL_SEGMENTS).length;
  expect(resend.segments.create).toHaveBeenCalledTimes(globalCount);
  expect(supabase.state.size).toBe(globalCount);
  // The campaign.voted event definition created via the generic POST /events.
  expect(resend.post).toHaveBeenCalledWith("/events", { name: "campaign.voted" });
  expect(result).toEqual({ properties: CONTACT_PROPERTIES.length, segments: globalCount, events: 1 });
});

it("ignores 'already exists' errors and still resolves", async () => {
  const resend = fakeResend();
  resend.contactProperties.create = jest.fn(async () => ({ data: null, error: { message: "Property already exists" } }));
  resend.post = jest.fn(async () => ({ data: null, error: { message: "Event already exists" } }));
  await expect(provisionResend({ resend, supabase: fakeSupabase(), enabled: true })).resolves.toEqual(
    expect.objectContaining({ properties: CONTACT_PROPERTIES.length, events: 1 })
  );
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest scripts/resend/__tests__/provision-resend.test.ts`
Expected: FAIL — cannot resolve `@/scripts/resend/provision-resend`.

- [ ] **Step 3: Implement `scripts/resend/provision-resend.ts`**

```typescript
/**
 * One-off, idempotent provisioning of the Resend registry into a Resend workspace.
 * Creates every contact property, every global segment (recorded in resend_segments),
 * and the campaign.voted event definition — create-if-missing, never overwriting.
 * Reusable: this is the manual seed of the Phase-2 sync-registry deploy step.
 *
 * Run (testnet first, then prod):
 *   RESEND_API_KEY=… NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
 *     npx tsx scripts/resend/provision-resend.ts
 */
import { createClient } from "@supabase/supabase-js";
import { CONTACT_PROPERTIES, GLOBAL_SEGMENTS, RESEND_EVENTS } from "@/constants/resend";
import { ensureSegment } from "@/services/resend/segments";
import { getResendClient } from "@/services/resend";
import type { ResendDeps } from "@/services/resend";

const isAlreadyExists = (msg?: string | null) => /already exists/i.test(msg ?? "");

export async function provisionResend(
  deps: ResendDeps
): Promise<{ properties: number; segments: number; events: number }> {
  // 1. Properties — create-if-missing.
  for (const def of CONTACT_PROPERTIES) {
    const { error } = await deps.resend.contactProperties.create({
      key: def.key,
      type: def.type as "string",
      ...(def.fallbackValue != null ? { fallbackValue: def.fallbackValue } : {}),
    } as any);
    if (error && !isAlreadyExists(error.message)) {
      console.error(`[provision] property ${def.key} failed`, error);
    }
  }

  // 2. Global segments — reuse ensureSegment so each is created AND recorded in resend_segments.
  const globals = Object.values(GLOBAL_SEGMENTS);
  for (const seg of globals) {
    await ensureSegment(seg, deps);
  }

  // 3. Event definition — generic POST (6.5.2 has no typed events surface).
  const { error: evErr } = await deps.resend.post("/events", { name: RESEND_EVENTS.CAMPAIGN_VOTED });
  if (evErr && !isAlreadyExists(evErr.message)) {
    console.error(`[provision] event ${RESEND_EVENTS.CAMPAIGN_VOTED} failed`, evErr);
  }

  return { properties: CONTACT_PROPERTIES.length, segments: globals.length, events: 1 };
}

async function main(): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!apiKey || !supabaseUrl || !serviceKey) {
    console.error(
      "[provision] missing env: need RESEND_API_KEY, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY"
    );
    process.exit(1);
  }
  console.warn(
    "[provision] provisioning the Resend workspace for the supplied RESEND_API_KEY — ensure it's the intended (testnet first) workspace."
  );
  const deps: ResendDeps = {
    resend: getResendClient(),
    supabase: createClient(supabaseUrl, serviceKey),
    enabled: true,
  };
  const result = await provisionResend(deps);
  console.log(
    `[provision] done — properties: ${result.properties}, global segments: ${result.segments}, events: ${result.events}`
  );
}

// Only run when invoked directly (not when imported by the test).
if (require.main === module) {
  main().catch((err) => {
    console.error("[provision] fatal", err);
    process.exit(1);
  });
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest scripts/resend/__tests__/provision-resend.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: no new errors. (If `@/scripts/...` doesn't resolve in the test, confirm `jest.config.js` `moduleNameMapper` maps `^@/(.*)$` to root — it does; `scripts/` is under root so `@/scripts/resend/provision-resend` resolves.)

- [ ] **Step 6: Commit**

```bash
git add scripts/resend/provision-resend.ts scripts/resend/__tests__/provision-resend.test.ts
git commit -m "feat(resend): idempotent registry provisioning script (properties + global segments + event)"
```

---

### Task 2: E2E runbook + architecture doc link

**Files:**
- Create: `docs/runbooks/resend-phase1.5-e2e.md`
- Modify: `docs/archive/resend/architecture.md` (link the runbook from the Phase 1.5 line)

**Interfaces:** none (docs only).

- [ ] **Step 1: Create the runbook**

```markdown
# Resend Phase 1.5 — E2E proof runbook

Goal: prove vote → contact → segments → automation → email end-to-end on **testnet**,
then (separate PR) retire the legacy vote email. Run the numbered steps in order.

## 1. Provision the testnet Resend workspace
With the **testnet** Resend key and the **staging** Supabase service-role creds:

    RESEND_API_KEY=<testnet> NEXT_PUBLIC_SUPABASE_URL=<staging-url> \
      SUPABASE_SERVICE_ROLE_KEY=<staging-service-role> \
      npx tsx scripts/resend/provision-resend.ts

Confirm the summary line reports 14 properties, 8 global segments, 1 event. Re-running is
safe (create-if-missing).

## 2. Build the test automation + email (Resend dashboard)
- Create ONE **automation** triggered on the custom event **`campaign.voted`** (the event
  the provisioning script defined).
- It sends ONE **email template** that is **deliberately distinct** from the existing
  edge-function vote email — e.g. subject prefixed `🧪 [Resend] …` and a body line "sent
  via Resend automation" — so the two are unmistakable during testing.
- Enable the automation.

## 3. Enable sync on testnet
Set `RESEND_SYNC_ENABLED=true` in the testnet app environment and redeploy/restart.

## 4. Cast a vote and verify
Vote on a nomination on testnet, then check in Resend + DB:
- [ ] A **contact** exists for the voter's email — created **without an audience** (global).
- [ ] The contact's properties are set (`last_campaign_supported`, `last_guest_supported`,
      `last_podcast_supported`, `last_activity_at`, plus `display_name`/`first_name`/
      `last_name`/`user_id` where applicable).
- [ ] The contact is in 4 segments: `All Voters`, `{Guest} {Podcast} Voters`,
      `{Podcast} Supporters`, `{Guest} Supporters`.
- [ ] `campaign.voted` appears in the Resend **Events** log.
- [ ] `resend_segments` (staging DB) has rows for the global + 3 dynamic segments.
- [ ] The **distinct** Resend automation email arrives (alongside the legacy edge-function
      email — both fire on testnet until PR B).

## 5. Audience-less create — decision point
If step 4 shows `contacts.create` failing because an audience is required, add a fallback
`audienceId` (`ART_OF_DIALOGOS_AUDIENCE_ID = "b2562ab7-670e-46cf-aa67-7a12f4a155fb"`) to the
`create` and `update` calls in `services/resend/contacts.ts`, redeploy, and re-run step 4.

## 6. On success → PR B
Only once the above is green, open the follow-up PR that disables the legacy email path
(recreate `call_nomination_signature_notifications()` minus the
`nomination-signatures-email-sender` `net.http_post`; keep Slack + in-app). See the Phase 1
spec component 5 for the exact surgical change.
```

- [ ] **Step 2: Link the runbook from the architecture doc**

In `docs/archive/resend/architecture.md`, in the **Phasing** section's "Phase 1.5" bullet, append: `See the runbook: docs/runbooks/resend-phase1.5-e2e.md.`

- [ ] **Step 3: Commit**

```bash
git add docs/runbooks/resend-phase1.5-e2e.md docs/archive/resend/architecture.md
git commit -m "docs(resend): Phase 1.5 E2E runbook + architecture link"
```

---

## Self-Review

**Spec coverage:**
- Full-registry provisioning script (properties + global segments via `ensureSegment` + event def) → Task 1. ✓
- Reusable / idempotent / create-if-missing / no inline literals → Task 1 (Global Constraints + code). ✓
- Event definition via generic `POST /events` (no typed `events` in 6.5.2) → Task 1. ✓
- Checklist-only setup + E2E (automation + distinct template, testnet, `RESEND_SYNC_ENABLED`, audience-less fallback) → Task 2 runbook. ✓
- Email-disable migration → **deferred to PR B** per spec (explicitly NOT in this plan). ✓
- Sequencing (branch off develop, PR A then E2E then PR B) → spec + runbook step 6. ✓

**Placeholder scan:** none — full script + test code given; runbook steps concrete; the Create-Event endpoint is pinned (`POST /events`, `{ name }`).

**Type consistency:** `provisionResend(deps: ResendDeps)` and the returned `{ properties, segments, events }` are used identically in Task 1's code and test. `ensureSegment(desc, deps)`, `getResendClient()`, `CONTACT_PROPERTIES`, `GLOBAL_SEGMENTS`, `RESEND_EVENTS` match their Phase-1 definitions on `develop`.
