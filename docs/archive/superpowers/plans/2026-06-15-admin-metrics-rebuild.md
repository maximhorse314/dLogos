# Admin Metrics Rebuild + Reliable Share Tracking — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the broken admin Metrics tab and make share numbers reliable — correct the PostHog event vocabulary + host scope, add a DB-sourced "Nominations Taking Off" panel, a conversion funnel, an acquisition panel, and overhaul share tracking so every share (including anonymous) is captured in PostHog **and** the DB, keyed by campaign.

**Architecture:** Two data domains, each its own endpoint. PostHog powers behavioral metrics (core cards, funnel, acquisition) via HogQL through `/api/v2/metrics`. The DB (`nomination_signatures`, `nomination_shares`) is the canonical source for vote momentum and share counts via new RPCs behind `/api/v2/metrics/nominations` and `/api/v2/nomination-shares/*`. A single `recordShare()` client helper unifies share instrumentation across the engage, campaign, and legacy flows. Spec: `docs/superpowers/specs/2026-06-15-admin-metrics-rebuild-design.md`.

**Tech Stack:** Next.js (Pages Router) + TypeScript, Supabase (Postgres RLS + RPC migrations applied via CI/CD), PostHog HogQL query API, Zod, SWR, Jest + React Testing Library, TailwindCSS.

**Conventions for the executor:**
- Run jest/tsc/eslint from inside the working checkout (absolute `cd`); CWD drift causes phantom "duplicate React" failures.
- eslint in a nested worktree: `npx eslint --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to . <files>`.
- Migrations: commit under `supabase/migrations/`, never apply prod DDL manually. Use a unique timestamp later than `20260612*`.
- API envelope: always `successResponse()` / `errorResponse()` from `utils/apiHelpers`.
- x_handle canonical form: `@`-prefixed lowercase; normalize cross-table joins with `LOWER(REPLACE(x_handle,'@',''))`.
- Do NOT commit unless the user asks (repo standing rule). Run the verification commands; leave commits to the user.

---

# PHASE 1 — Reliable Share Tracking (foundation)

Delivers value on its own: every share lands in `nomination_shares` (authed + anonymous) and fires one canonical PostHog event. The dashboard (Phase 2) then reads trustworthy share data.

---

### Task 1: Migration — anonymous shares + platform expansion + sharers RPC

**Files:**
- Create: `supabase/migrations/20260615120000_nomination_shares_anonymous.sql`

- [ ] **Step 1: Write the migration**

```sql
-- Migration: allow anonymous nomination shares + expand platforms + sharers RPC
-- Makes nomination_shares.sharer_id nullable, adds anonymous identity columns,
-- swaps the unique constraint for an identity-coalescing expression index,
-- expands the platform CHECK, and adds get_campaign_sharers().

-- 1. Expand platform CHECK to include instagram + threads
ALTER TABLE public.nomination_shares
  DROP CONSTRAINT IF EXISTS nomination_shares_platform_check;
ALTER TABLE public.nomination_shares
  ADD CONSTRAINT nomination_shares_platform_check
  CHECK (platform IN ('x','facebook','whatsapp','telegram','text','native','copy_link','instagram','threads'));

-- 2. Allow anonymous sharers
ALTER TABLE public.nomination_shares
  ALTER COLUMN sharer_id DROP NOT NULL;
ALTER TABLE public.nomination_shares
  ADD COLUMN IF NOT EXISTS sharer_email TEXT,
  ADD COLUMN IF NOT EXISTS anon_id TEXT;

COMMENT ON COLUMN public.nomination_shares.sharer_email IS 'Email for anonymous/shallow-login sharers (nullable)';
COMMENT ON COLUMN public.nomination_shares.anon_id IS 'Stable client/PostHog distinct_id for fully anonymous sharers (nullable)';

-- 3. Swap unique constraint for an identity-coalescing expression index.
--    One row per (nomination, identity, platform) whether authed or anonymous.
ALTER TABLE public.nomination_shares
  DROP CONSTRAINT IF EXISTS nomination_shares_podcast_id_x_handle_sharer_id_platform_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_nomination_shares_identity
  ON public.nomination_shares (
    podcast_id,
    lower(replace(x_handle, '@', '')),
    coalesce(sharer_id::text, lower(sharer_email), anon_id),
    platform
  );

-- 4. Service-role inserts: add an RLS policy permitting inserts that carry at
--    least one identity component. (Backend uses service role and bypasses RLS,
--    but this keeps the table coherent if ever hit with anon key.)
DROP POLICY IF EXISTS "Authenticated users can create nomination shares" ON public.nomination_shares;
CREATE POLICY "Anyone can create identified nomination shares"
  ON public.nomination_shares FOR INSERT
  WITH CHECK (
    sharer_id IS NOT NULL OR sharer_email IS NOT NULL OR anon_id IS NOT NULL
  );

-- 5. get_campaign_sharers: the distinct people who shared a campaign.
CREATE OR REPLACE FUNCTION get_campaign_sharers(
  p_podcast_id UUID,
  p_x_handle TEXT
)
RETURNS TABLE (
  sharer_id UUID,
  sharer_email TEXT,
  anon_id TEXT,
  display_name TEXT,
  platforms TEXT[],
  share_count BIGINT,
  first_shared_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    ns.sharer_id,
    ns.sharer_email,
    ns.anon_id,
    p.username AS display_name,
    array_agg(DISTINCT ns.platform) AS platforms,
    COUNT(*) AS share_count,
    MIN(ns.created_at) AS first_shared_at
  FROM public.nomination_shares ns
  LEFT JOIN public.profiles p ON p.id = ns.sharer_id
  WHERE ns.podcast_id = p_podcast_id
    AND lower(replace(ns.x_handle,'@','')) = lower(replace(p_x_handle,'@',''))
  GROUP BY ns.sharer_id, ns.sharer_email, ns.anon_id, p.username
  ORDER BY first_shared_at ASC;
$$;

COMMENT ON FUNCTION get_campaign_sharers IS 'Distinct people (authed or anonymous) who shared a given nomination campaign, with platforms used';
```

- [ ] **Step 2: Validate SQL against staging**

Run (uses staging creds in `.env.local`):
```bash
cd /Users/ankit/code/dLogos && npx supabase db lint --schema public 2>/dev/null || echo "lint unavailable — review SQL manually"
```
Expected: no syntax errors. (Full apply happens via CI/CD on merge; do not push manually.)

- [ ] **Step 3: Commit-ready check** — confirm the file uses a timestamp later than existing migrations:
```bash
ls supabase/migrations/ | sort | tail -3
```
Expected: `20260615120000_nomination_shares_anonymous.sql` sorts last.

---

### Task 2: Extend the share Zod schema for anonymous identity + new platforms

**Files:**
- Modify: `schemas/nominationShare.ts`
- Test: `schemas/__tests__/nominationShare.test.ts` (create)

- [ ] **Step 1: Write the failing test**

```typescript
import { CreateNominationShareSchema } from "@/schemas/nominationShare";

describe("CreateNominationShareSchema (anonymous + platforms)", () => {
  const base = { podcast_id: "11111111-1111-1111-1111-111111111111", x_handle: "@richardheart" };

  it("accepts instagram platform", () => {
    const r = CreateNominationShareSchema.safeParse({ ...base, platform: "instagram" });
    expect(r.success).toBe(true);
  });

  it("accepts an anonymous share with sharer_email", () => {
    const r = CreateNominationShareSchema.safeParse({ ...base, platform: "x", sharer_email: "a@b.com" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.sharer_email).toBe("a@b.com");
  });

  it("accepts an anonymous share with anon_id", () => {
    const r = CreateNominationShareSchema.safeParse({ ...base, platform: "x", anon_id: "0199-abc" });
    expect(r.success).toBe(true);
  });
});
```

- [ ] **Step 2: Run it — expect FAIL** (`instagram` not in enum, `sharer_email`/`anon_id` stripped/undefined)

Run: `cd /Users/ankit/code/dLogos && npx jest schemas/__tests__/nominationShare.test.ts`
Expected: FAIL.

- [ ] **Step 3: Update the schema**

In `schemas/nominationShare.ts`, extend the platform enum and add optional identity fields:
```typescript
const sharePlatformSchema = z.enum(
  ["x", "facebook", "whatsapp", "telegram", "text", "native", "copy_link", "instagram", "threads"],
  {
    errorMap: () => ({
      message: "Platform must be one of: x, facebook, whatsapp, telegram, text, native, copy_link, instagram, threads",
    }),
  }
);

export const CreateNominationShareSchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID format"),
  x_handle: z
    .string()
    .min(1, "X handle is required")
    .refine((val) => isValidTwitterHandle(val), {
      message: "X handle must start with @ and can only contain letters, numbers, and underscores",
    })
    .transform((val) => formatTwitterHandle(val)),
  platform: sharePlatformSchema,
  sharer_email: z.string().email().optional(),
  anon_id: z.string().min(1).max(128).optional(),
});
```

- [ ] **Step 4: Run the test — expect PASS**

Run: `cd /Users/ankit/code/dLogos && npx jest schemas/__tests__/nominationShare.test.ts`
Expected: PASS.

---

### Task 3: Modify `/api/v2/nomination-shares` POST to accept anonymous sharers

**Files:**
- Modify: `pages/api/v2/nomination-shares/index.ts`
- Reference (read first): `utils/auth.ts` (`getAllAuthUserProfileId`), `services/backendAuthService.ts` (`createBackendSupabaseClient`)

- [ ] **Step 1: Read the current handler + auth helper** to mirror existing imports/patterns.

Run: `cd /Users/ankit/code/dLogos && sed -n '1,40p' pages/api/v2/nomination-shares/index.ts`

- [ ] **Step 2: Rewrite the handler so auth is optional**

Replace the body of the `try` block. Key changes: resolve profile id via a non-throwing wrapper; require ≥1 identity; insert with the service-role client so RLS/auth never blocks anonymous writes.

```typescript
// Resolve the authed profile id, but DO NOT throw for anonymous users.
let userProfileId: string | null = null;
try {
  userProfileId = await getAllAuthUserProfileId(req, supabase);
} catch {
  userProfileId = null; // anonymous / no profile yet — that's allowed now
}

const bodyValidation = CreateNominationShareSchema.safeParse(req.body);
if (!bodyValidation.success) {
  return res.status(400).json(
    errorResponse(`Invalid request body: ${bodyValidation.error.issues.map((i) => i.message).join(", ")}`)
  );
}
const { podcast_id, x_handle, platform, sharer_email, anon_id } = bodyValidation.data;

// Require at least one identity component.
if (!userProfileId && !sharer_email && !anon_id) {
  return res.status(400).json(errorResponse("A share must carry an identity: authenticated user, sharer_email, or anon_id"));
}

// Podcast existence check (unchanged) ...

const { data: share, error: shareError } = await supabase
  .from("nomination_shares")
  .upsert(
    {
      podcast_id,
      x_handle,
      sharer_id: userProfileId,
      sharer_email: userProfileId ? null : (sharer_email ?? null),
      anon_id: userProfileId ? null : (anon_id ?? null),
      platform,
    },
    { onConflict: "podcast_id,x_handle,sharer_id,platform", ignoreDuplicates: true }
  )
  .select("id, podcast_id, x_handle, sharer_id, platform, created_at, updated_at")
  .single();
```

> NOTE: `createBackendSupabaseClient(req)` already uses the service-role key on the server, so the insert bypasses RLS. The `.upsert` `onConflict` string lists the columns; Postgres resolves it against the new expression index by column set. If Supabase rejects the column-list onConflict for an expression index, fall back to a plain `.insert()` wrapped in try/catch that swallows unique-violation (code `23505`).

- [ ] **Step 3: Add a Jest test** `pages/api/v2/nomination-shares/__tests__/index.test.ts`

```typescript
import handler from "@/pages/api/v2/nomination-shares/index";
import { createMocks } from "node-mocks-http";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn().mockResolvedValue({ success: true }),
}));
jest.mock("@/utils/auth", () => ({
  getAllAuthUserProfileId: jest.fn().mockRejectedValue(new Error("Auth error: no profile")),
}));
const upsert = jest.fn().mockReturnValue({ select: () => ({ single: () => ({ data: { id: "s1" }, error: null }) }) });
jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: () => ({
    from: (t: string) =>
      t === "podcasts"
        ? { select: () => ({ eq: () => ({ single: () => ({ data: { id: "p1" }, error: null }) }) }) }
        : { upsert },
  }),
}));

it("records an anonymous share via anon_id", async () => {
  const { req, res } = createMocks({
    method: "POST",
    body: { podcast_id: "11111111-1111-1111-1111-111111111111", x_handle: "@richardheart", platform: "x", anon_id: "anon-123" },
  });
  await handler(req as any, res as any);
  expect(res._getStatusCode()).toBe(201);
  expect(upsert).toHaveBeenCalledWith(
    expect.objectContaining({ anon_id: "anon-123", sharer_id: null, platform: "x" }),
    expect.anything()
  );
});
```

- [ ] **Step 4: Run** `cd /Users/ankit/code/dLogos && npx jest pages/api/v2/nomination-shares` — expect PASS.

---

### Task 4: New `/api/v2/nomination-shares/sharers` drill-down endpoint

**Files:**
- Create: `pages/api/v2/nomination-shares/sharers.ts`
- Reference: `pages/api/v2/nomination-shares/count.ts` (mirror its `withPublicReadApi` + RPC-call shape)

- [ ] **Step 1: Read `count.ts`** to copy the public-read security + supabase client pattern.

Run: `cd /Users/ankit/code/dLogos && cat pages/api/v2/nomination-shares/count.ts`

- [ ] **Step 2: Implement the handler**

```typescript
import type { NextApiRequest, NextApiResponse } from "next";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const sec = await withPublicReadApi(req, res, { allowedMethods: ["GET", "OPTIONS"], rateLimit: { maxRequests: 30, windowMs: 60000 } });
  if (!sec || !("success" in sec) || !sec.success) return;
  if (req.method !== "GET") return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));

  const podcastId = String(req.query.podcast_id ?? "");
  const xHandle = String(req.query.x_handle ?? "");
  if (!podcastId || !xHandle) return res.status(400).json(errorResponse("podcast_id and x_handle are required"));

  const supabase = createBackendSupabaseClient(req);
  const { data, error } = await supabase.rpc("get_campaign_sharers", { p_podcast_id: podcastId, p_x_handle: xHandle });
  if (error) return res.status(500).json(errorResponse(`Failed to load sharers: ${error.message}`));

  return res.status(200).json(successResponse({ sharers: data ?? [] }));
}
```

- [ ] **Step 3: Smoke test** the route compiles: `cd /Users/ankit/code/dLogos && npx tsc --noEmit -p tsconfig.json 2>&1 | grep nomination-shares/sharers || echo "no type errors in sharers.ts"`

---

### Task 5: Canonical `recordShare()` client helper

**Files:**
- Create: `utils/recordShare.ts`
- Test: `utils/__tests__/recordShare.test.ts`
- Reference: `utils/analytics.ts` (`captureEvent`), `utils/userStorage.ts` (`getUserInfo`)

- [ ] **Step 1: Read `getUserInfo`** to confirm its shape (id/email/x_handle/username).

Run: `cd /Users/ankit/code/dLogos && grep -n "getUserInfo\|export" utils/userStorage.ts | head`

- [ ] **Step 2: Write the failing test**

```typescript
import { recordShare } from "@/utils/recordShare";

jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
jest.mock("@/utils/userStorage", () => ({ getUserInfo: () => ({ email: "voter@x.com" }) }));
import { captureEvent } from "@/utils/analytics";

describe("recordShare", () => {
  beforeEach(() => {
    (global as any).fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    (captureEvent as jest.Mock).mockClear();
  });

  it("fires the canonical PostHog event and POSTs the DB share", async () => {
    await recordShare({ podcastId: "p1", xHandle: "@richardheart", platform: "x", surface: "engage" });
    expect(captureEvent).toHaveBeenCalledWith("share_v1:content_share",
      expect.objectContaining({ podcast_id: "p1", x_handle: "@richardheart", platform: "x", surface: "engage" }));
    expect(global.fetch).toHaveBeenCalledWith("/api/v2/nomination-shares",
      expect.objectContaining({ method: "POST" }));
    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
    expect(body).toMatchObject({ podcast_id: "p1", platform: "x", sharer_email: "voter@x.com" });
  });

  it("never throws when the DB write fails", async () => {
    (global as any).fetch = jest.fn().mockRejectedValue(new Error("network"));
    await expect(recordShare({ podcastId: "p1", xHandle: "@x", platform: "x", surface: "engage" })).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 3: Run — expect FAIL** (module missing). `cd /Users/ankit/code/dLogos && npx jest utils/__tests__/recordShare.test.ts`

- [ ] **Step 4: Implement**

```typescript
import posthog from "posthog-js";
import { captureEvent } from "@/utils/analytics";
import { getUserInfo } from "@/utils/userStorage";

export type SharePlatform =
  | "x" | "facebook" | "whatsapp" | "telegram" | "text" | "native" | "copy_link" | "instagram" | "threads";

export interface RecordShareInput {
  podcastId: string;
  xHandle: string;
  platform: SharePlatform;
  surface: "engage" | "campaign" | "legacy" | "page";
}

/**
 * Single source of truth for share instrumentation. Fires one canonical
 * PostHog event AND persists the share to the DB (authed or anonymous).
 * Fire-and-forget: a failed DB write must never block the share intent.
 */
export async function recordShare({ podcastId, xHandle, platform, surface }: RecordShareInput): Promise<void> {
  // 1. Canonical analytics event (identity enrichment happens inside captureEvent)
  captureEvent("share_v1:content_share", { podcast_id: podcastId, x_handle: xHandle, platform, surface });

  // 2. Durable DB record (works for anonymous sharers)
  try {
    const info = (() => { try { return getUserInfo(); } catch { return null; } })();
    let anonId: string | undefined;
    try { anonId = posthog?.get_distinct_id?.(); } catch { /* posthog blocked */ }

    await fetch("/api/v2/nomination-shares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        podcast_id: podcastId,
        x_handle: xHandle,
        platform,
        sharer_email: info?.email ?? undefined,
        anon_id: anonId,
      }),
    });
  } catch {
    // never block sharing on a tracking failure
  }
}
```

- [ ] **Step 5: Run — expect PASS.** `cd /Users/ankit/code/dLogos && npx jest utils/__tests__/recordShare.test.ts`

---

### Task 6: `ShareSocialButtons` reports the platform

**Files:**
- Modify: `components/engage/ShareSocialButtons.tsx`
- Test: `components/engage/__tests__/ShareSocialButtons.test.tsx` (create)

- [ ] **Step 1: Write the failing test** — clicking X reports `"x"`.

```typescript
import { render, screen, fireEvent } from "@testing-library/react";
import { ShareSocialButtons } from "@/components/engage/ShareSocialButtons";

it("reports the platform when a share button is clicked", () => {
  const onShare = jest.fn();
  // jsdom has no navigator.share; X + Copy always render
  render(<ShareSocialButtons shareUrl="https://d.xyz/x" shareText="vote!" onShare={onShare} />);
  fireEvent.click(screen.getByLabelText("Share on X"));
  expect(onShare).toHaveBeenCalledWith("x");
});
```

- [ ] **Step 2: Run — expect FAIL** (prop is `onShared`, platform-less).

- [ ] **Step 3: Change the prop contract.** In `ShareSocialButtons.tsx`:
  - Replace `onShared?: () => void;` with `onShare?: (platform: import("@/utils/recordShare").SharePlatform) => void;`
  - Replace `markShared` with a platform-aware callback:
    ```typescript
    const report = useCallback((platform: SharePlatform) => { onShare?.(platform); }, [onShare]);
    ```
  - Update each handler to call `report("<platform>")`: `handleCopyLink → "copy_link"`, `handleNativeShare → "native"`, `handleInstagram → "instagram"`, `handleWhatsApp → "whatsapp"`, `handleFacebook → "facebook"`, `handleX → "x"`. Add `import type { SharePlatform } from "@/utils/recordShare";`.

- [ ] **Step 4: Run — expect PASS.** `cd /Users/ankit/code/dLogos && npx jest components/engage/__tests__/ShareSocialButtons.test.tsx`

---

### Task 7: Wire `recordShare` into the engage RallyStep (dominant flow)

**Files:**
- Modify: `components/engage/RallyStep.tsx`
- Reference: read full file first (235 lines) for the speaker/podcast context already in scope.

- [ ] **Step 1: Read RallyStep** to find the `speaker`/`podcast` (or context) it renders, and the `ShareSocialButtons` usage at line ~199.

Run: `cd /Users/ankit/code/dLogos && sed -n '150,235p' components/engage/RallyStep.tsx`

- [ ] **Step 2: Replace the `onShared` wiring** (line ~202):

```tsx
<ShareSocialButtons
  shareUrl={shareUrl}
  shareText={fullShareText}
  onShare={(platform) => {
    setHasShared(true);
    recordShare({
      podcastId: podcast?.id ?? "unknown",
      xHandle: speaker?.x_handle ?? "unknown",
      platform,
      surface: "engage",
    });
  }}
/>
```
Add `import { recordShare } from "@/utils/recordShare";`. Use the same `podcast`/`speaker` identifiers RallyStep already has in scope (confirm exact names from Step 1).

- [ ] **Step 3: Typecheck** `cd /Users/ankit/code/dLogos && npx tsc --noEmit 2>&1 | grep RallyStep || echo "RallyStep clean"`

---

### Task 8: Wire `recordShare` into `CampaignSpreadModal`

**Files:**
- Modify: `components/campaign/CampaignSpreadModal.tsx` (`handleShare`, ~line 1203; copy handler ~line 1189)

- [ ] **Step 1: Map campaign platform strings → canonical platforms** and call `recordShare` inside `handleShare` and the copy handler. Keep the existing `campaign_v1:spread_share` event (back-compat).

```typescript
const toCanonicalPlatform = (p: string): import("@/utils/recordShare").SharePlatform => {
  switch (p) {
    case "copy": return "copy_link";
    case "sms": return "text";
    case "threads": return "threads";
    case "instagram": return "instagram";
    case "whatsapp": case "facebook": case "telegram": case "native": case "x": return p as any;
    default: return "x";
  }
};
```
At the top of `handleShare(platform)` (after the existing `captureEvent`), add:
```typescript
recordShare({ podcastId: podcastId ?? "unknown", xHandle: speakerXHandle ?? "unknown", platform: toCanonicalPlatform(platform), surface: "campaign" });
```
> The modal must have `podcast_id` and the nominee `x_handle` in scope. If they are not currently props, read the component's props (search `interface .*Props` near the top) and thread them from the parent. If the campaign modal genuinely has no nomination context (pure campaign, no guest), skip the DB call and pass `surface: "campaign"` with the canonical event only — guard with `if (podcastId && speakerXHandle)`.

- [ ] **Step 2: Typecheck** `cd /Users/ankit/code/dLogos && npx tsc --noEmit 2>&1 | grep CampaignSpreadModal || echo "clean"`

---

### Task 9: Route the legacy `ShareNomination` through `recordShare`

**Files:**
- Modify: `components/podcast/ShareNomination.tsx`
- Reference: `hooks/useNominationShare.ts` (the existing bespoke POST)

- [ ] **Step 1: Read** `components/podcast/ShareNomination.tsx` + `hooks/useNominationShare.ts` to find where it currently POSTs + fires `podcast_v1:guest_share_*`.

- [ ] **Step 2: Replace** the bespoke POST call sites with `recordShare({ podcastId, xHandle, platform, surface: "legacy" })`, mapping the platform to the canonical set. Keep existing `podcast_v1:guest_share_*` events if other dashboards rely on them; the canonical event is additive.

- [ ] **Step 3: Typecheck** `cd /Users/ankit/code/dLogos && npx tsc --noEmit 2>&1 | grep ShareNomination || echo "clean"`

---

### Task 10: Cross-cutting — set `$host` on server-side events

**Files:**
- Modify: `utils/analytics.ts` (`captureServerEvent`, ~line 160-206)

- [ ] **Step 1: Add `$host`** to the server capture properties so `x_bot`/`admin` events are attributable to `dlogos.xyz` and not stranded under `null`:

```typescript
properties: {
  ...properties,
  $host: properties?.$host ?? "dlogos.xyz",
  timestamp: new Date().toISOString(),
},
```

- [ ] **Step 2: Typecheck + run existing analytics tests** `cd /Users/ankit/code/dLogos && npx jest utils/ -t analytics 2>/dev/null || npx tsc --noEmit 2>&1 | grep analytics || echo "clean"`

---

### Phase 1 verification gate

- [ ] `cd /Users/ankit/code/dLogos && npx jest schemas/__tests__/nominationShare.test.ts utils/__tests__/recordShare.test.ts components/engage/__tests__/ShareSocialButtons.test.tsx pages/api/v2/nomination-shares` — all PASS.
- [ ] `cd /Users/ankit/code/dLogos && npx tsc --noEmit` — no new errors in touched files.
- [ ] eslint the touched files (worktree-safe form): `npx eslint --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to . utils/recordShare.ts components/engage/ShareSocialButtons.tsx`
- [ ] Manual (post-deploy): one share through the engage flow logged-out → a `nomination_shares` row with `anon_id` set + a `share_v1:content_share` event in PostHog.

---

# PHASE 2 — Metrics Dashboard Rebuild

---

### Task 11: `metricEvents.ts` — single source of truth for event names

**Files:**
- Create: `components/admin/metrics/metricEvents.ts`

- [ ] **Step 1: Create the constants** (validated against live PostHog):

```typescript
// Corrected PostHog event vocabulary for the admin metrics dashboard.
// Validated 2026-06-15 against project 136456 — engage_quick_vote:created is the
// dominant vote event (803/30d); the old podcast_v1:* list counted only 10.

export const METRICS_HOST_ALLOWLIST = ["dlogos.xyz"] as const;

export const VOTE_EVENTS = [
  "engage_quick_vote:created",
  "campaign_v1:speaker_upvoted",
  "campaign_v1:podcast_upvoted",
  "quick_vote:created",
  "podcast_v1:nomination_vote_toggle",
  "x_bot_v1:vote_add",
  "admin_v1:vote_add",
] as const;

export const NOMINATE_EVENTS = [
  "campaign_v1:speaker_nominated", "campaign_v1:podcast_nominated",
  "campaign_v1:nomination_created", "campaign_v1:signature_created",
  "podcast_v1:nomination_submit_success", "x_bot_v1:nomination_add", "admin_v1:nomination_add",
] as const;

export const SHARE_EVENTS = [
  "share_v1:content_share", // canonical (Phase 1)
  "campaign_v1:spread_share", "campaign_v1:spread_complete", "campaign_v1:share_modal_action",
  "campaign_v1:final_share_complete", "nomination:share_action", "media_v1:media_share",
  "podcast_v1:guest_share_success", "podcast_v1:guest_share_copy_link",
] as const;

export const SIGN_EVENTS = [
  "campaign_v1:sign_success", "campaign_v1:signature_created", "petition_v1:petition_sign",
] as const;

export const SIGNUP_EVENT = "auth_v1:signup_success";
export const VISIT_EVENT = "$pageview";

export const COMMENT_FAVORITE_EVENTS = [
  "podcast_v1:vote_comment_submit", "podcast_v1:favorite_toggle", "speakers_v1:favorite_toggle",
] as const;

export const SHAPING_EVENTS = [
  ...VOTE_EVENTS, ...NOMINATE_EVENTS, ...SHARE_EVENTS, ...SIGN_EVENTS, ...COMMENT_FAVORITE_EVENTS,
] as const;

// SQL helpers
export const sqlEventList = (events: readonly string[]) => events.map((e) => `'${e}'`).join(", ");
export const sqlHostFilter = () =>
  `properties.$host IN (${METRICS_HOST_ALLOWLIST.map((h) => `'${h}'`).join(", ")})`;
```

- [ ] **Step 2: Typecheck** `cd /Users/ankit/code/dLogos && npx tsc --noEmit 2>&1 | grep metricEvents || echo "clean"`

---

### Task 12: Refactor the PostHog metrics API — host allowlist, query host, corrected core

**Files:**
- Modify: `pages/api/v2/metrics/index.ts`
- Test: `pages/api/v2/metrics/__tests__/queries.test.ts` (create)

- [ ] **Step 1: Write a failing test** asserting the core vote query uses the corrected event + host allowlist.

```typescript
import { buildPostHogQueryForTotalVotes, buildPostHogBaseWhereClause } from "@/pages/api/v2/metrics/index";

it("counts the real vote event and scopes to the host allowlist", () => {
  const q = buildPostHogQueryForTotalVotes(7, false);
  expect(q).toContain("engage_quick_vote:created");
  expect(q).toContain("properties.$host IN ('dlogos.xyz')");
});
```
(If the builders are not exported, export them for testing.)

- [ ] **Step 2: Run — expect FAIL** (old query has `podcast_v1:nomination_vote_toggle` + `= 'dlogos.xyz'`).

- [ ] **Step 3: Refactor `index.ts`:**
  - Add `const POSTHOG_API_HOST = process.env.POSTHOG_API_HOST || process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.posthog.com";` and use it for `POSTHOG_API_URL`.
  - Import event lists + `sqlEventList` + `sqlHostFilter` from `@/components/admin/metrics/metricEvents`. Delete the local stale `ACTIVE_SHAPING_EVENTS` / `VOTE_EVENTS` / `SHARE_EVENTS`.
  - `buildPostHogBaseWhereClause(days)` → use `sqlHostFilter()` instead of `properties.$host = 'dlogos.xyz'`.
  - `buildPostHogQueryForActiveShapers` → `event IN (${sqlEventList(SHAPING_EVENTS)})`.
  - `buildPostHogQueryForTotalVotes` / unique voters → `sqlEventList(VOTE_EVENTS)`.
  - `buildPostHogQueryForVoterSharing` → voters = `VOTE_EVENTS`, sharers = `SHARE_EVENTS`.
  - Export the builder functions used by the test.

- [ ] **Step 4: Run — expect PASS.** `cd /Users/ankit/code/dLogos && npx jest pages/api/v2/metrics/__tests__/queries.test.ts`

---

### Task 13: Add the `funnel` metric (query builder + parser)

**Files:**
- Modify: `pages/api/v2/metrics/index.ts`
- Test: extend `pages/api/v2/metrics/__tests__/queries.test.ts`

- [ ] **Step 1: Failing test** for the funnel query (single query, `countIf` per step).

```typescript
import { buildPostHogQueryForFunnel } from "@/pages/api/v2/metrics/index";
it("builds a single funnel query with countIf per step", () => {
  const q = buildPostHogQueryForFunnel(7);
  expect(q).toContain("countIf");
  expect(q).toContain("$pageview");
  expect(q).toContain("engage_quick_vote:created");
  expect(q).toContain("auth_v1:signup_success");
  expect(q).toContain("share_v1:content_share");
});
```

- [ ] **Step 2: Implement** the builder + parser + wire into `ALLOWED_METRICS` and `buildPostHogQueryForMetric` / `processMetric`:

```typescript
function buildPostHogQueryForFunnel(days: number): string {
  const where = buildPostHogBaseWhereClause(days);
  return `SELECT
    count(DISTINCT if(event = '${VISIT_EVENT}', person_id, NULL)) AS visitors,
    count(DISTINCT if(event IN (${sqlEventList(VOTE_EVENTS)}), person_id, NULL)) AS voters,
    count(DISTINCT if(event = '${SIGNUP_EVENT}', person_id, NULL)) AS signups,
    count(DISTINCT if(event IN (${sqlEventList(SHARE_EVENTS)}), person_id, NULL)) AS sharers
  FROM events WHERE ${where}`;
}

interface FunnelStep { key: string; label: string; count: number; conversionFromPrev: number | null; }
function parseFunnelFromPostHogResult(result: any): { steps: FunnelStep[] } {
  const r = result?.results?.[0] ?? [0, 0, 0, 0];
  const [visitors, voters, signups, sharers] = r.map((n: any) => Number(n) || 0);
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
  return { steps: [
    { key: "visitors", label: "Visitors", count: visitors, conversionFromPrev: null },
    { key: "voters", label: "Voters", count: voters, conversionFromPrev: pct(voters, visitors) },
    { key: "signups", label: "Sign-ups", count: signups, conversionFromPrev: pct(signups, voters) },
    { key: "sharers", label: "Sharers", count: sharers, conversionFromPrev: pct(sharers, voters) },
  ] };
}
```
Add `"funnel"` to `ALLOWED_METRICS`; in `buildPostHogQueryForMetric` add `case "funnel": return buildPostHogQueryForFunnel(days);`; in `processMetric`, when `metric === "funnel"` use `parseFunnelFromPostHogResult`.

- [ ] **Step 3: Run — expect PASS.**

---

### Task 14: Add the `acquisition` metric

**Files:**
- Modify: `pages/api/v2/metrics/index.ts`
- Test: extend `queries.test.ts`

- [ ] **Step 1: Failing test** — acquisition issues sub-queries for sources/referrers/daily.

```typescript
import { buildAcquisitionQueries } from "@/pages/api/v2/metrics/index";
it("builds acquisition sub-queries scoped to host + window", () => {
  const qs = buildAcquisitionQueries(30);
  expect(qs.sources).toContain("utm_source");
  expect(qs.referrers).toContain("$referring_domain");
  expect(qs.daily).toContain("toDate(timestamp)");
  expect(qs.sources).toContain("properties.$host IN ('dlogos.xyz')");
});
```

- [ ] **Step 2: Implement** `buildAcquisitionQueries(days)` returning `{ sources, referrers, daily, topPodcasts }` HogQL strings, and an `processAcquisition(days)` that fires them in parallel and assembles `{ sources, referrers, dailyTraffic, topPodcasts }`. Wire `"acquisition"` into `ALLOWED_METRICS`; in `processMetric`, branch to `processAcquisition` (it runs its own `Promise.all`, ignoring the generic single-query path).

```typescript
function buildAcquisitionQueries(days: number) {
  const where = buildPostHogBaseWhereClause(days);
  const pv = `event = '${VISIT_EVENT}' AND ${buildPostHogBaseWhereClause(days)}`;
  return {
    sources: `SELECT properties.utm_source AS src, count(DISTINCT person_id) AS people FROM events WHERE ${where} AND properties.utm_source IS NOT NULL GROUP BY src ORDER BY people DESC LIMIT 12`,
    referrers: `SELECT properties.$referring_domain AS ref, count(DISTINCT person_id) AS people FROM events WHERE ${pv} GROUP BY ref ORDER BY people DESC LIMIT 12`,
    daily: `SELECT toDate(timestamp) AS d, count() AS pv, count(DISTINCT person_id) AS people FROM events WHERE ${pv} GROUP BY d ORDER BY d ASC`,
    topPodcasts: `SELECT properties.podcast_id AS podcast_id, count() AS votes FROM events WHERE ${where} AND event IN (${sqlEventList(VOTE_EVENTS)}) AND properties.podcast_id IS NOT NULL GROUP BY podcast_id ORDER BY votes DESC LIMIT 10`,
  };
}
```

- [ ] **Step 3: Run — expect PASS.**

---

### Task 15: Migration — `get_nominations_momentum` RPC

**Files:**
- Create: `supabase/migrations/20260615130000_nominations_momentum_rpc.sql`

- [ ] **Step 1: Write the RPC.** Groups `nomination_signatures` by `(podcast_id, x_handle)`; windows on `created_at`; resolves nominee display via `profiles` (normalized handle) with `nomination_catalysts` fallback; returns a 14-day sparkline + DB share count.

```sql
CREATE OR REPLACE FUNCTION get_nominations_momentum(
  p_mode TEXT DEFAULT 'velocity',     -- 'velocity' | 'risers' | 'leaders'
  p_window_days INT DEFAULT 7,
  p_limit INT DEFAULT 10
)
RETURNS TABLE (
  podcast_id UUID, podcast_title TEXT, podcast_slug TEXT,
  x_handle TEXT, nominee_name TEXT, nominee_image_url TEXT,
  votes_total BIGINT, votes_window BIGINT, votes_prev_window BIGINT,
  pct_change NUMERIC, first_vote_at TIMESTAMPTZ, shared_count BIGINT, sparkline JSONB
)
LANGUAGE plpgsql STABLE AS $$
DECLARE w INTERVAL := (p_window_days || ' days')::INTERVAL;
BEGIN
  RETURN QUERY
  WITH agg AS (
    SELECT ns.podcast_id, ns.x_handle,
      COUNT(*) AS votes_total,
      COUNT(*) FILTER (WHERE ns.created_at >= now() - w) AS votes_window,
      COUNT(*) FILTER (WHERE ns.created_at >= now() - 2*w AND ns.created_at < now() - w) AS votes_prev_window,
      MIN(ns.created_at) AS first_vote_at,
      COUNT(*) FILTER (WHERE COALESCE(ns.shared,false)) AS shared_count
    FROM public.nomination_signatures ns
    GROUP BY ns.podcast_id, ns.x_handle
  ),
  spark AS (
    SELECT ns.podcast_id, ns.x_handle,
      jsonb_agg(jsonb_build_object('date', d.day, 'value', COALESCE(c.cnt,0)) ORDER BY d.day) AS sparkline
    FROM (SELECT generate_series((now()::date - 13), now()::date, '1 day')::date AS day) d
    CROSS JOIN (SELECT DISTINCT podcast_id, x_handle FROM public.nomination_signatures) ns
    LEFT JOIN (
      SELECT podcast_id, x_handle, created_at::date AS day, COUNT(*) cnt
      FROM public.nomination_signatures WHERE created_at >= now() - INTERVAL '14 days'
      GROUP BY podcast_id, x_handle, created_at::date
    ) c ON c.podcast_id = ns.podcast_id AND c.x_handle = ns.x_handle AND c.day = d.day
    GROUP BY ns.podcast_id, ns.x_handle
  )
  SELECT a.podcast_id, p.title, p.slug, a.x_handle,
    COALESCE(pr.username, nc.name, a.x_handle) AS nominee_name,
    COALESCE(pr.profile_image_url, nc.image_url) AS nominee_image_url,
    a.votes_total, a.votes_window, a.votes_prev_window,
    ROUND(((a.votes_window - a.votes_prev_window)::numeric / NULLIF(a.votes_prev_window,0)) * 100, 1) AS pct_change,
    a.first_vote_at, a.shared_count, s.sparkline
  FROM agg a
  JOIN public.podcasts p ON p.id = a.podcast_id
  LEFT JOIN public.profiles pr ON LOWER(REPLACE(pr.x_handle,'@','')) = LOWER(REPLACE(a.x_handle,'@',''))
  LEFT JOIN public.nomination_catalysts nc ON nc.podcast_id = a.podcast_id
        AND LOWER(REPLACE(nc.x_handle,'@','')) = LOWER(REPLACE(a.x_handle,'@',''))
  LEFT JOIN spark s ON s.podcast_id = a.podcast_id AND s.x_handle = a.x_handle
  WHERE (p_mode <> 'risers' OR a.first_vote_at >= now() - INTERVAL '30 days')
  ORDER BY
    CASE WHEN p_mode = 'leaders'  THEN a.votes_total END DESC NULLS LAST,
    CASE WHEN p_mode IN ('velocity','risers') THEN a.votes_window END DESC NULLS LAST,
    a.votes_total DESC
  LIMIT p_limit;
END; $$;

COMMENT ON FUNCTION get_nominations_momentum IS 'Nomination vote momentum from nomination_signatures: velocity | risers | leaders, with 14-day sparkline and DB share count';
```

> NOTE: confirm `profiles` columns `username` / `profile_image_url` / `x_handle` and `podcasts.title` / `podcasts.slug` exist on staging — adjust names if the executor finds different ones. The `pr.x_handle` join may match multiple profiles; if so, wrap the profile lookup in a `DISTINCT ON (handle)` subquery.

- [ ] **Step 2: Validate** the multiple-row-per-profile risk: `cd /Users/ankit/code/dLogos && grep -rn "profile_image_url\|username\|x_handle" supabase/migrations/ | grep -i "ALTER TABLE public.profiles\|profiles (" | head` — adjust column names to match.

---

### Task 16: `/api/v2/metrics/nominations` endpoint

**Files:**
- Create: `pages/api/v2/metrics/nominations.ts`
- Test: `pages/api/v2/metrics/__tests__/nominations.test.ts`

- [ ] **Step 1: Failing test** — invalid mode rejected, valid mode calls the RPC and maps to camelCase items.

```typescript
import handler from "@/pages/api/v2/metrics/nominations";
import { createMocks } from "node-mocks-http";
jest.mock("@/utils/apiSecurity", () => ({ withPublicReadApi: jest.fn().mockResolvedValue({ success: true }) }));
const rpc = jest.fn().mockResolvedValue({ data: [{ podcast_id: "p1", podcast_title: "Show", podcast_slug: "show", x_handle: "@rh", nominee_name: "RH", nominee_image_url: null, votes_total: 50, votes_window: 12, votes_prev_window: 6, pct_change: 100, first_vote_at: "2026-06-01", shared_count: 3, sparkline: [] }], error: null });
jest.mock("@/services/backendAuthService", () => ({ createBackendSupabaseClient: () => ({ rpc }) }));

it("returns mapped items for a valid mode", async () => {
  const { req, res } = createMocks({ method: "GET", query: { mode: "velocity", days: "7", limit: "10" } });
  await handler(req as any, res as any);
  expect(res._getStatusCode()).toBe(200);
  const json = JSON.parse(res._getData());
  expect(json.data.items[0]).toMatchObject({ podcastId: "p1", xHandle: "@rh", votesTotal: 50, votesWindow: 12 });
});
it("rejects an invalid mode", async () => {
  const { req, res } = createMocks({ method: "GET", query: { mode: "nope" } });
  await handler(req as any, res as any);
  expect(res._getStatusCode()).toBe(400);
});
```

- [ ] **Step 2: Implement** the handler: zod-validate `mode ∈ {velocity,risers,leaders}`, `days` (1–90, default 7), `limit` (1–50, default 10); call `get_nominations_momentum`; map snake→camel; build `nominationUrl` as `/podcasts/${podcast_slug}/guests/${handle}` (strip `@`).

- [ ] **Step 3: Run — expect PASS.** `cd /Users/ankit/code/dLogos && npx jest pages/api/v2/metrics/__tests__/nominations.test.ts`

---

### Task 17: SWR hooks `useMetrics.ts`

**Files:**
- Create: `components/admin/metrics/useMetrics.ts`

- [ ] **Step 1: Implement** two hooks with the four mandated SWR options (`revalidateOnFocus/OnReconnect/IfStale: true`, `keepPreviousData: true`):
  - `usePostHogMetrics(duration)` → `GET /api/v2/metrics?metrics=core,funnel,acquisition&duration=${duration}` (one key per duration). Returns `{ core, funnel, acquisition, isLoading, error }`.
  - `useNominationsMomentum(mode, days)` → `GET /api/v2/metrics/nominations?mode=${mode}&days=${days}&limit=10` (key per mode+days). Returns `{ items, isLoading, error }`.

> NOTE: For `metrics=core`, decide server-side: add a `"core"` pseudo-metric that fans out to the four card values, OR request `metrics=activeShapers,totalVotes,uniqueVoters,signups`. Simplest: keep the existing per-metric names and request all four explicitly. Update the hook + Task 12/13/14 to expose `uniqueVoters` and `signups` as their own metrics. Pick this explicit-metrics approach to avoid a magic `core` key.

- [ ] **Step 2: Typecheck** `cd /Users/ankit/code/dLogos && npx tsc --noEmit 2>&1 | grep useMetrics || echo "clean"`

---

### Task 18: Extract `MetricsSection` + `CoreCards` out of `pages/admin/index.tsx`

**Files:**
- Create: `components/admin/metrics/MetricsSection.tsx`, `components/admin/metrics/CoreCards.tsx`
- Move: `MetricChartDialog` → `components/admin/metrics/MetricChartDialog.tsx`
- Modify: `pages/admin/index.tsx` (replace the inline `MetricsSection` + render `<MetricsSection />` from the new module)

- [ ] **Step 1: Read** `pages/admin/index.tsx:731-927` (current MetricsSection) and the `MetricChartDialog` definition to move them verbatim, then adapt to the new hooks.
- [ ] **Step 2: Create `CoreCards.tsx`** — four count cards (Active shapers, Total votes, Unique voters, New sign-ups) using `usePostHogMetrics(duration)`; keep the click-to-open `MetricChartDialog`; add the caption *"Tracked activity on dlogos.xyz — vote totals are canonical in the Nominations panel below."* Per-section skeleton + error card.
- [ ] **Step 3: Create `MetricsSection.tsx`** — duration selector (1/7/30) + the title map; renders `<CoreCards/> <NominationsTakingOff/> <ConversionFunnel/> <AcquisitionPanel/>` (stub the latter three as `null` until their tasks land).
- [ ] **Step 4: Update `pages/admin/index.tsx`** — delete the inline `function MetricsSection()` and `MetricChartDialog`, import from `@/components/admin/metrics/MetricsSection`, keep `{activeTab === "metrics" && <MetricsSection />}`.
- [ ] **Step 5: Typecheck + lint** the moved files. Expected: clean.

---

### Task 19: `NominationsTakingOff` (with share column + "who shared" drill-down)

**Files:**
- Create: `components/admin/metrics/NominationsTakingOff.tsx`
- Reference: `@/components/v3` (`GoldRingAvatar`), existing sparkline/Recharts usage in `MetricChartDialog`.

- [ ] **Step 1: Implement** the three-tab panel (Velocity / Risers / Leaders) using `useNominationsMomentum(mode, days)`. Each row: `GoldRingAvatar` + `nomineeName`, podcast title, `votesTotal`, a delta chip (`votesWindow` + arrow colored by `pctChange` sign), a 14-day sparkline (mini Recharts line), a `sharedCount` column, and a "Who shared" button.
- [ ] **Step 2:** "Who shared" opens a dialog fetching `GET /api/v2/nomination-shares/sharers?podcast_id=&x_handle=`, listing each sharer (`display_name` or `sharer_email` or `anon · {anon_id slice}`) with platform chips + `first_shared_at`. This is the Richard Heart answer.
- [ ] **Step 3: Render test** `components/admin/metrics/__tests__/NominationsTakingOff.test.tsx` — mock the hook, assert rows render with nominee name + delta. Run jest, expect PASS.

---

### Task 20: `ConversionFunnel`

**Files:**
- Create: `components/admin/metrics/ConversionFunnel.tsx`

- [ ] **Step 1: Implement** — read `funnel.steps` from `usePostHogMetrics(duration)`; render a stepped/horizontal funnel: each step shows label, count, and `conversionFromPrev%` between steps; the Sharers step carries a small tooltip *"cross-checked against DB share records"*. Per-section skeleton + error.
- [ ] **Step 2: Render test** with a mocked hook (4 steps) → asserts the conversion percentages render. Run jest, expect PASS.

---

### Task 21: `AcquisitionPanel`

**Files:**
- Create: `components/admin/metrics/AcquisitionPanel.tsx`

- [ ] **Step 1: Implement** — from `acquisition`: a daily-traffic sparkline (visitors), a "Top sources" list (utm_source) and "Top referrers" list (`$referring_domain`) with people counts, and a "Top podcasts by votes" list (resolve `podcast_id`→title lazily, or show id + count if unresolved). Per-section skeleton + error.
- [ ] **Step 2: Render test** with mocked data → asserts top source row renders. Run jest, expect PASS.

---

### Task 22: Wire all sections + final verification

**Files:**
- Modify: `components/admin/metrics/MetricsSection.tsx` (replace the three stubs with the real components)

- [ ] **Step 1:** Replace the stubbed `null`s with `<NominationsTakingOff days={duration}/> <ConversionFunnel duration={duration}/> <AcquisitionPanel duration={duration}/>`.
- [ ] **Step 2: Full typecheck** `cd /Users/ankit/code/dLogos && npx tsc --noEmit` — no new errors.
- [ ] **Step 3: Full jest** for the feature: `cd /Users/ankit/code/dLogos && npx jest schemas/__tests__/nominationShare components/engage/__tests__/ShareSocialButtons utils/__tests__/recordShare pages/api/v2/nomination-shares pages/api/v2/metrics components/admin/metrics` — all PASS.
- [ ] **Step 4: eslint** all created/modified files (worktree-safe form).
- [ ] **Step 5: Manual (post-deploy with prod env):** open `/admin` → Metrics. Confirm Total Votes jumps from ~10 to the corrected count, the Nominations panel lists movers, the funnel shows Visitors→Voters→Sign-ups→Sharers, and the acquisition panel shows the IG/FB sources. Verify a logged-out share creates a `nomination_shares` row and appears in the Richard Heart "Who shared" drill-down.

---

## Self-Review notes (for the executor)

- **Spec coverage:** §6 core cards → Task 12/18; §7 momentum → Task 15/16/19; §8 funnel → Task 13/20; §9 acquisition → Task 14/21; §10 share overhaul → Tasks 1–9; §11 cross-cutting (host allowlist, POSTHOG_API_HOST, server $host) → Tasks 12 + 10; §12 API contracts → Tasks 3,4,12,16; §13 components → Tasks 17–22; §15 testing → tests throughout.
- **Open verification points flagged inline:** exact `profiles` column names (Task 15), onConflict vs expression index (Task 3), campaign modal nomination context (Task 8), explicit-metrics vs `core` key (Task 17). The executor must resolve each against the real code, not assume.
- **Migrations** apply via CI/CD only. **No commits** unless the user asks.
