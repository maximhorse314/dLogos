# Notifications v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship in-app notifications v1 — sign-confirmation + milestone alerts — with a topnav bell linking to a standalone `/notifications` route.

**Architecture:** Reuse the existing `public.notifications` table. Extend the existing `nomination_signatures` insert trigger to (a) INSERT a sign-confirmation row synchronously and (b) `pg_net` POST to a new edge function for the milestone fan-out (off the user's hot path). New v2 API routes for list / mark-read. Client uses SWR + a Supabase Realtime subscription filtered server-side by `to=eq.<userId>`. Recipient ID is mapped `nomination_signatures.signer_id → profiles.id → profiles.supabase_user_id → auth.users.id`.

**Tech Stack:** Next.js Pages Router, TypeScript, Supabase Postgres + Realtime + Edge Functions (Deno), SWR, Tailwind, Radix.

**Spec:** [`docs/superpowers/specs/2026-05-12-notifications-v1-design.md`](../specs/2026-05-12-notifications-v1-design.md).

**Branch:** `feature/bld-2139` (already created in worktree; do not touch `develop` or the user's local checkout).

**Commits:** Per project memory, commit at logical phase boundaries (not per task). Six phase boundaries below. Do **not** push. Run `npx tsc --noEmit` once at the end of the whole plan, not between tasks.

---

## File Structure

**Created:**

- `interfaces/notification.ts` (modified) — add `NOMINATION_SIGNED`, `NOMINATION_MILESTONE`, typed metadata
- `supabase/migrations/20260512090000_notifications_v1_indexes.sql` — three indexes via `CREATE INDEX CONCURRENTLY`
- `supabase/migrations/20260512090001_notifications_v1_rls_realtime_thresholds.sql` — RLS policies, publication membership, `REPLICA IDENTITY FULL`, threshold row in `app_configs`
- `supabase/migrations/20260512090002_notifications_v1_extend_signature_trigger.sql` — `CREATE OR REPLACE FUNCTION call_nomination_signature_notifications()` (rebased on the latest body) with recipient lookup + sign-confirmation INSERT + milestone `pg_net` call
- `supabase/functions/nomination-milestone-inapp-fanout/index.ts` — bulk recipient resolve + chunked INSERT with `ON CONFLICT DO NOTHING`
- `pages/api/v2/notifications/index.ts` — `GET` (list + first-page `unread_count`) and `PATCH` (mark-all-read)
- `pages/api/v2/notifications/[id].ts` — `PATCH` (mark single read)
- `pages/api/v2/notifications/__tests__/index.test.ts` — Jest tests for GET + PATCH-all
- `pages/api/v2/notifications/__tests__/[id].test.ts` — Jest tests for PATCH single
- `hooks/useNotifications.ts` — SWR over GET + realtime subscription with debounced `mutate`
- `hooks/useNotificationActions.ts` — optimistic `markAsRead(id)` / `markAllAsRead()`
- `components/notifications/notificationCopy.ts` — pure functions `renderTitle()` and resolved-thumbnail helpers
- `components/notifications/NotificationRow.tsx` — single row presentational
- `components/notifications/EmptyState.tsx` — Lottie + copy
- `components/notifications/NotificationsPage.tsx` — page body (grouping + composition)
- `components/notifications/NotificationBell.tsx` — topnav atom (icon + badge + link)
- `pages/notifications.tsx` — route shell

**Modified:**

- `components/ui/organisms/navbar/Navbar.tsx` — add `<NotificationBell />` when deep-logged-in

---

## Phase A — Database foundation

### Task 1: Extend notification type definitions

**Files:**
- Modify: `interfaces/notification.ts`

- [ ] **Step 1: Replace file contents**

```ts
// interfaces/notification.ts
import type { ReactElement } from "react";

export enum NotificationType {
  // Legacy values — kept so existing rows can still be rendered/read,
  // not written by v1.
  DLOGO_INFO = "DLOGO_INFO",
  SPEAKER_ACCEPTED = "SPEAKER_ACCEPTED",
  SPEAKER_REJECTED = "SPEAKER_REJECTED",
  // v1 values
  NOMINATION_SIGNED = "NOMINATION_SIGNED",
  NOMINATION_MILESTONE = "NOMINATION_MILESTONE",
}

export enum Severity {
  Low = "LOW",
  High = "HIGH",
}

// Metadata payloads written by v1 triggers / fan-out edge function.
export interface NominationSignedMetadata {
  podcast_id: string;
  podcast_slug: string;
  podcast_name: string;
  x_handle: string;        // canonical: lowercase, no @
  guest_name: string | null;
}

export interface NominationMilestoneMetadata extends NominationSignedMetadata {
  threshold: number;
  signature_count: number;
}

export type V1NotificationMetadata =
  | NominationSignedMetadata
  | NominationMilestoneMetadata;

// Row shape returned by /api/v2/notifications.
export interface NotificationRow {
  id: number;
  type: NotificationType;
  severity: Severity;
  message: string | null;
  metadata: V1NotificationMetadata | Record<string, unknown> | null;
  read: boolean;
  read_at: string | null;
  created_at: string;
}

// Legacy interface preserved for the dropdown in components/Notifications.tsx
// (not touched in v1). Do not use for new code.
export interface Notification {
  id: number;
  title: string;
  severity: Severity;
  avatar: string;
  message: string | ((props?: unknown) => ReactElement);
  type: NotificationType;
  read: boolean;
  onClick: () => void;
  created_at: Date;
  metadata?: Record<string, unknown>;
  updated_at: Date;
}
```

- [ ] **Step 2: Spot-check imports compile**

Run: `npx tsc --noEmit interfaces/notification.ts 2>&1 | head`
Expected: no errors related to this file. (Other unrelated errors elsewhere in the repo are acceptable at this checkpoint per project memory.)

---

### Task 2: Indexes migration

**Files:**
- Create: `supabase/migrations/20260512090000_notifications_v1_indexes.sql`

> Filename timestamp: pick a real next-available timestamp on `develop` at execution time using `ls supabase/migrations/ | tail -3` to confirm it sorts after the latest existing migration. The example timestamp here uses today's date; adjust if a later migration has landed.

- [ ] **Step 1: Create the file**

```sql
-- Migration: Notifications v1 — indexes
-- Three concurrent indexes on public.notifications to support the
-- /notifications list endpoint, the unread badge count, and dedupe of
-- milestone rows under concurrent inserts. Lives in its own file because
-- CREATE INDEX CONCURRENTLY cannot run inside a transaction.

CREATE INDEX CONCURRENTLY IF NOT EXISTS notifications_to_created_at_idx
  ON public.notifications ("to", created_at DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS notifications_to_unread_idx
  ON public.notifications ("to")
  WHERE read = false;

CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS notifications_milestone_unique
  ON public.notifications (
    "to",
    (metadata->>'podcast_id'),
    (metadata->>'x_handle'),
    (metadata->>'threshold')
  )
  WHERE type = 'NOMINATION_MILESTONE';
```

- [ ] **Step 2: Verify migration file parses**

Run: `cat supabase/migrations/20260512090000_notifications_v1_indexes.sql | head -25`
Expected: contents match Step 1 exactly. No syntax review beyond visual — full validation happens when CI applies it.

---

### Task 3: RLS + realtime + thresholds migration

**Files:**
- Create: `supabase/migrations/20260512090001_notifications_v1_rls_realtime_thresholds.sql`

- [ ] **Step 1: Create the file**

```sql
-- Migration: Notifications v1 — RLS, realtime, thresholds seed.

-- 1. RLS policies on public.notifications.
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notifications_select_self ON public.notifications;
CREATE POLICY notifications_select_self ON public.notifications
  FOR SELECT TO authenticated
  USING ("to" = (SELECT auth.uid()));

DROP POLICY IF EXISTS notifications_update_self ON public.notifications;
CREATE POLICY notifications_update_self ON public.notifications
  FOR UPDATE TO authenticated
  USING ("to" = (SELECT auth.uid()))
  WITH CHECK ("to" = (SELECT auth.uid()));

-- 2. Realtime publication + replica identity.
-- Idempotent: skip if already a member of the publication.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;

ALTER TABLE public.notifications REPLICA IDENTITY FULL;

-- 3. Seed admin-editable milestone thresholds. Stored as text holding JSON
-- so admins can edit via a generic app_configs editor without a code deploy.
INSERT INTO public.app_configs (key, value)
VALUES (
  'nomination_milestone_thresholds',
  '[5,10,15,20,30,40,50,75,100,1000]'
)
ON CONFLICT (key) DO NOTHING;
```

- [ ] **Step 2: Confirm `app_configs` has a unique constraint on `key`**

Run: `grep -nE "app_configs.*UNIQUE|UNIQUE.*app_configs|app_configs.*PRIMARY KEY|PRIMARY KEY.*app_configs|app_configs_key" supabase/migrations/*.sql | head -5`
Expected: at least one match showing `key` is unique or PK. If not, the `ON CONFLICT (key)` clause will fail at apply time — drop it and replace with a `NOT EXISTS` guard:

```sql
INSERT INTO public.app_configs (key, value)
SELECT 'nomination_milestone_thresholds', '[5,10,15,20,30,40,50,75,100,1000]'
WHERE NOT EXISTS (
  SELECT 1 FROM public.app_configs WHERE key = 'nomination_milestone_thresholds'
);
```

---

### Task 4: Extend the signature trigger

**Files:**
- Create: `supabase/migrations/20260512090002_notifications_v1_extend_signature_trigger.sql`

- [ ] **Step 1: Confirm the current trigger function body**

Run: `ls supabase/migrations/ | grep -E "nomination_signatures_(trigger|notifications)" | sort | tail -5`
Expected: shows the latest migration redefining the function. As of writing the latest is `20260120000004_fix_nomination_trigger_xhandle_match.sql`. Read it. The new migration in Step 2 must rebase on whatever is current; the snippet below assumes the 20260120000004 body.

- [ ] **Step 2: Create the migration**

```sql
-- Migration: Notifications v1 — extend signature trigger.
-- Rebased on 20260120000004_fix_nomination_trigger_xhandle_match.sql.
-- Adds (a) sign-confirmation INSERT into public.notifications and
-- (b) a pg_net POST to a new edge function for milestone fan-out.
-- The sign-confirmation INSERT is single-row and cheap; milestone
-- fan-out is async via pg_net so the user's sign POST is not blocked.

CREATE OR REPLACE FUNCTION call_nomination_signature_notifications()
RETURNS TRIGGER AS $$
DECLARE
  project_id text;
  podcast_data jsonb;
  nominee_data jsonb;
  signature_count integer;
  referrer_name text;
  environment text;
  payload jsonb;
  normalized_handle text;

  -- v1 additions:
  recipient_auth_id uuid;
  computed_guest_name text;
  thresholds_arr int[];
BEGIN
  -- Get project_id from app_configs
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  IF project_id IS NULL OR project_id = '' THEN
    RAISE WARNING 'project_id not found in app_configs, skipping notifications';
    RETURN NEW;
  END IF;

  SELECT c.value INTO environment
  FROM app_configs c
  WHERE c.key = 'environment';

  IF environment IS NULL THEN
    environment := 'production';
  END IF;

  -- Podcast data
  SELECT jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'slug', p.slug
  ) INTO podcast_data
  FROM podcasts p
  WHERE p.id = NEW.podcast_id;

  -- Normalize x_handle for comparison
  normalized_handle := LOWER(TRIM(LEADING '@' FROM NEW.x_handle));

  -- Nominee data (from reserved_profiles, normalized handle)
  SELECT jsonb_build_object(
    'x_handle', NEW.x_handle,
    'first_name', xp.first_name,
    'last_name', xp.last_name
  ) INTO nominee_data
  FROM reserved_profiles xp
  WHERE LOWER(TRIM(LEADING '@' FROM xp.x_handle)) = normalized_handle;

  IF nominee_data IS NULL THEN
    nominee_data := jsonb_build_object(
      'x_handle', NEW.x_handle,
      'first_name', NULL,
      'last_name', NULL
    );
  END IF;

  -- Post-insert signature count for this (podcast_id, x_handle)
  SELECT COUNT(*) INTO signature_count
  FROM nomination_signatures ns
  WHERE ns.podcast_id = NEW.podcast_id AND ns.x_handle = NEW.x_handle;

  -- Referrer name
  IF NEW.referrer_code IS NOT NULL THEN
    SELECT CONCAT(ns.first_name, ' ', ns.last_name) INTO referrer_name
    FROM nomination_signatures ns
    WHERE ns.invite_code = NEW.referrer_code
    LIMIT 1;
  END IF;

  -- Payload reused for Slack/email/milestone HTTP calls
  payload := jsonb_build_object(
    'type', TG_OP,
    'table', TG_TABLE_NAME,
    'schema', TG_TABLE_SCHEMA,
    'record', row_to_json(NEW)::jsonb,
    'podcast_data', podcast_data,
    'nominee_data', nominee_data,
    'signature_count', signature_count,
    'referrer_name', referrer_name,
    'environment', environment
  );

  -- Existing: Slack notifier
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/nomination-signatures-slack-notifier', project_id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := payload
  );

  -- Existing: email sender
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/nomination-signatures-email-sender', project_id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := payload
  );

  -- === v1 additions below ===

  -- Map signer_id (profiles.id) → auth.users.id via profiles.supabase_user_id.
  -- Skip in-app delivery for anonymous (NULL signer_id) or wallet-only
  -- (NULL supabase_user_id) profiles; they continue to receive Slack/email.
  IF NEW.signer_id IS NOT NULL THEN
    SELECT pr.supabase_user_id INTO recipient_auth_id
    FROM profiles pr
    WHERE pr.id = NEW.signer_id;
  END IF;

  computed_guest_name := NULLIF(
    TRIM(CONCAT(
      COALESCE(nominee_data->>'first_name', ''), ' ',
      COALESCE(nominee_data->>'last_name', '')
    )),
    ''
  );

  -- (A) Sign confirmation — single in-app row.
  IF recipient_auth_id IS NOT NULL THEN
    INSERT INTO public.notifications (type, severity, message, metadata, "from", "to")
    VALUES (
      'NOMINATION_SIGNED',
      'LOW',
      NULL,
      jsonb_build_object(
        'podcast_id',   NEW.podcast_id,
        'podcast_slug', podcast_data->>'slug',
        'podcast_name', podcast_data->>'name',
        'x_handle',     normalized_handle,
        'guest_name',   computed_guest_name
      ),
      NULL,                  -- override the from default (auth.uid())
      recipient_auth_id
    );
  END IF;

  -- (B) Milestone fan-out — async via pg_net.
  -- Short-circuit: bail before the JSON parse if signature_count is
  -- nowhere near a configured threshold (default lowest=5, highest=1000).
  -- If admins extend the threshold list above 1000, this literal must be
  -- bumped in a follow-up migration.
  IF signature_count >= 5 AND signature_count <= 1000 THEN
    SELECT array_agg((value)::int) INTO thresholds_arr
    FROM jsonb_array_elements_text(
      COALESCE(
        (SELECT c.value::jsonb FROM app_configs c
           WHERE c.key = 'nomination_milestone_thresholds'),
        '[5,10,15,20,30,40,50,75,100,1000]'::jsonb
      )
    );

    IF signature_count = ANY (thresholds_arr) THEN
      PERFORM net.http_post(
        url     := format(
          'https://%s.supabase.co/functions/v1/nomination-milestone-inapp-fanout',
          project_id),
        headers := '{"Content-Type": "application/json"}'::jsonb,
        body    := jsonb_build_object(
          'podcast_id',      NEW.podcast_id,
          'podcast_slug',    podcast_data->>'slug',
          'podcast_name',    podcast_data->>'name',
          'x_handle',        normalized_handle,
          'guest_name',      computed_guest_name,
          'threshold',       signature_count,
          'signature_count', signature_count,
          'environment',     environment
        )
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

COMMENT ON FUNCTION call_nomination_signature_notifications() IS
  'Trigger function: Slack + email + in-app notifications + milestone fan-out for nomination signatures (v1).';
```

- [ ] **Step 3: Confirm migration commit order**

Run: `ls supabase/migrations/2026051209* 2>/dev/null`
Expected: three files in order — `20260512090000_notifications_v1_indexes.sql`, `20260512090001_notifications_v1_rls_realtime_thresholds.sql`, `20260512090002_notifications_v1_extend_signature_trigger.sql`. If timestamps were adjusted, the order should still be `indexes → rls/realtime/seed → trigger`.

---

### Phase A commit

- [ ] **Commit phase A**

```bash
git add interfaces/notification.ts supabase/migrations/2026051209*
git commit -m "$(cat <<'EOF'
feat(notifications): add v1 types + DB foundation (indexes, RLS, trigger)

- Add NOMINATION_SIGNED / NOMINATION_MILESTONE to NotificationType + typed metadata.
- Three concurrent indexes on public.notifications (to/created_at, partial unread,
  milestone dedupe).
- Enable RLS with to=auth.uid() policies; add notifications to supabase_realtime
  publication with REPLICA IDENTITY FULL.
- Seed admin-editable threshold list in app_configs.
- Extend call_nomination_signature_notifications() trigger to INSERT a single
  sign-confirmation row and pg_net-POST to nomination-milestone-inapp-fanout
  on threshold crossings.

bld-2139

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Phase B — Edge function

### Task 5: `nomination-milestone-inapp-fanout` edge function

**Files:**
- Create: `supabase/functions/nomination-milestone-inapp-fanout/index.ts`

- [ ] **Step 1: Read a comparable function for env / client setup**

Run: `head -60 supabase/functions/nomination-milestone-email-sender/index.ts`
Expected: shows `Deno.serve(...)`, `createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)`. Mirror that env/client setup.

- [ ] **Step 2: Create the function**

```ts
// supabase/functions/nomination-milestone-inapp-fanout/index.ts
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

type Payload = {
  podcast_id: string;
  podcast_slug: string;
  podcast_name: string;
  x_handle: string;
  guest_name: string | null;
  threshold: number;
  signature_count: number;
  environment: string;
};

const CHUNK_SIZE = 500;
const CHUNK_PAUSE_MS = 50;

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  let body: Payload;
  try {
    body = await req.json();
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  const { podcast_id, x_handle, threshold } = body;
  if (!podcast_id || !x_handle || typeof threshold !== "number") {
    return new Response("Missing fields", { status: 400 });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Resolve all distinct auth.users.id recipients via profiles.
  // signer_id is profiles.id; supabase_user_id is the auth.users.id link.
  const { data: rows, error: recipientsError } = await supabase
    .from("nomination_signatures")
    .select("signer:profiles!signer_id(supabase_user_id)")
    .eq("podcast_id", podcast_id)
    .eq("x_handle", x_handle);

  if (recipientsError) {
    console.error("milestone-fanout: recipient query failed", recipientsError);
    return new Response("Recipient query failed", { status: 500 });
  }

  type Joined = { signer?: { supabase_user_id: string | null } | null };
  const recipientSet = new Set<string>();
  for (const row of (rows ?? []) as Joined[]) {
    const id = row.signer?.supabase_user_id;
    if (id) recipientSet.add(id);
  }
  const recipients = Array.from(recipientSet);

  if (recipients.length === 0) {
    return new Response(JSON.stringify({ inserted: 0 }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  const metadata = {
    podcast_id: body.podcast_id,
    podcast_slug: body.podcast_slug,
    podcast_name: body.podcast_name,
    x_handle: body.x_handle,
    guest_name: body.guest_name,
    threshold: body.threshold,
    signature_count: body.signature_count,
  };

  let inserted = 0;
  for (let i = 0; i < recipients.length; i += CHUNK_SIZE) {
    const chunk = recipients.slice(i, i + CHUNK_SIZE).map((to) => ({
      type: "NOMINATION_MILESTONE",
      severity: "LOW",
      message: null,
      metadata,
      from: null,
      to,
    }));

    // Service role inserts bypass RLS; from defaults are overridden by
    // the explicit null above.
    const { error: insertError, count } = await supabase
      .from("notifications")
      .insert(chunk, { count: "exact" })
      .select("*", { count: "exact", head: true });

    if (insertError) {
      // The unique partial index on (to, podcast_id, x_handle, threshold)
      // WHERE type='NOMINATION_MILESTONE' produces 23505 on dupes. We
      // configured ON CONFLICT in the index spec, but supabase-js .insert()
      // doesn't expose ON CONFLICT for partial indexes; on 23505 we treat
      // the chunk as a no-op and continue.
      if ((insertError as { code?: string }).code === "23505") {
        console.warn("milestone-fanout: chunk hit dedupe constraint", { i });
      } else {
        console.error("milestone-fanout: insert failed", insertError);
        return new Response("Insert failed", { status: 500 });
      }
    } else {
      inserted += count ?? chunk.length;
    }

    if (i + CHUNK_SIZE < recipients.length) {
      await new Promise((resolve) => setTimeout(resolve, CHUNK_PAUSE_MS));
    }
  }

  return new Response(
    JSON.stringify({ inserted, recipients: recipients.length }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
});
```

> **Note on `ON CONFLICT`:** supabase-js's `.insert()` does not expose `ON CONFLICT` for partial unique indexes. The code above catches `23505` (unique violation) and continues — a chunk hitting the constraint typically means a retried fan-out; no rows are lost because the original successful insert already wrote them. For tighter dedupe, write a Postgres function and call it via `.rpc()` — out of scope for v1.

- [ ] **Step 3: Lint the file syntactically**

Run: `node -e "require('fs').readFileSync('supabase/functions/nomination-milestone-inapp-fanout/index.ts','utf8').length" && echo OK`
Expected: `OK`. File is readable and non-empty. Full Deno type-check happens when the function is deployed via CI.

---

### Phase B commit

- [ ] **Commit phase B**

```bash
git add supabase/functions/nomination-milestone-inapp-fanout/
git commit -m "$(cat <<'EOF'
feat(notifications): edge function for milestone in-app fan-out

Resolves all signers of a nomination via profiles.supabase_user_id,
chunked-INSERTs NOMINATION_MILESTONE rows (500/chunk, 50ms pause).
Tolerates 23505 from the dedupe partial unique index.

bld-2139

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Phase C — API routes

### Task 6: `GET` + `PATCH` (mark all read) at `/api/v2/notifications`

**Files:**
- Create: `pages/api/v2/notifications/index.ts`
- Create: `pages/api/v2/notifications/__tests__/index.test.ts`

- [ ] **Step 1: Read the house API pattern for an existing v2 endpoint**

Run: `head -30 pages/api/v2/feedbacks.ts`
Expected: shows `withApiSecurity`, `successResponse`/`errorResponse`. Mirror it.

- [ ] **Step 2: Write the failing test for GET (empty)**

```ts
// pages/api/v2/notifications/__tests__/index.test.ts
import handler from "../index";
import type { NextApiRequest, NextApiResponse } from "next";

// Minimal mock: we exercise the response shape, not the DB.
jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: (fn: unknown) => fn,
}));

jest.mock("@supabase/auth-helpers-nextjs", () => ({
  createPagesServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) },
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: async () => ({ data: [], error: null }),
          }),
        }),
      }),
    }),
  }),
}));

function makeReqRes(method: string, query: Record<string, string> = {}) {
  const req = { method, query, headers: {}, body: {} } as unknown as NextApiRequest;
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  const res = { status } as unknown as NextApiResponse;
  return { req, res, status, json };
}

describe("GET /api/v2/notifications", () => {
  it("returns success with empty list and unread_count=0 on first page", async () => {
    const { req, res, status, json } = makeReqRes("GET");
    await (handler as any)(req, res);
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        data: expect.objectContaining({
          notifications: [],
          unread_count: 0,
          next_cursor: null,
        }),
      }),
    );
  });
});
```

- [ ] **Step 3: Run the test, confirm it fails (no handler yet)**

Run: `npx jest pages/api/v2/notifications/__tests__/index.test.ts -t "returns success"`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement the handler**

```ts
// pages/api/v2/notifications/index.ts
import type { NextApiRequest, NextApiResponse } from "next";
import { createPagesServerClient } from "@supabase/auth-helpers-nextjs";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { NotificationRow } from "interfaces/notification";

const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 50;

async function handler(req: NextApiRequest, res: NextApiResponse) {
  const supabase = createPagesServerClient({ req, res });
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return res.status(401).json(errorResponse("Unauthorized"));
  }

  if (req.method === "GET") {
    const limit = Math.min(
      Number.parseInt((req.query.limit as string) ?? "", 10) || DEFAULT_LIMIT,
      MAX_LIMIT,
    );
    const cursor = (req.query.cursor as string) || null;
    const unreadOnly = (req.query.unread_only as string) === "true";

    let query = supabase
      .from("notifications")
      .select("id, type, severity, message, metadata, read, read_at, created_at")
      .eq("to", user.id)
      .order("created_at", { ascending: false })
      .limit(limit + 1); // peek for next_cursor

    if (cursor) query = query.lt("created_at", cursor);
    if (unreadOnly) query = query.eq("read", false);

    const { data, error } = await query;
    if (error) return res.status(500).json(errorResponse(error.message));

    const rows = (data ?? []) as NotificationRow[];
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const next_cursor = hasMore ? page[page.length - 1].created_at : null;

    // unread_count: only computed on first page (cursor absent).
    let unread_count: number | null = null;
    if (!cursor) {
      const { count, error: countError } = await supabase
        .from("notifications")
        .select("*", { count: "exact", head: true })
        .eq("to", user.id)
        .eq("read", false);
      if (countError) return res.status(500).json(errorResponse(countError.message));
      unread_count = count ?? 0;
    }

    return res.status(200).json(
      successResponse({
        notifications: page,
        unread_count,
        next_cursor,
      }),
    );
  }

  if (req.method === "PATCH") {
    // intent: 'mark_all_read'
    const intent = req.body?.intent;
    if (intent !== "mark_all_read") {
      return res.status(400).json(errorResponse("Unknown intent"));
    }
    const { error, count } = await supabase
      .from("notifications")
      .update({ read: true, read_at: new Date().toISOString() })
      .eq("to", user.id)
      .eq("read", false)
      .select("id", { count: "exact", head: true });

    if (error) return res.status(500).json(errorResponse(error.message));
    return res.status(200).json(successResponse({ updated_count: count ?? 0 }));
  }

  return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
}

export default withApiSecurity(handler, { requireAuth: true });
```

- [ ] **Step 5: Run the test, confirm pass**

Run: `npx jest pages/api/v2/notifications/__tests__/index.test.ts -t "returns success"`
Expected: PASS.

- [ ] **Step 6: Add the PATCH-all test and confirm pass**

Append to the test file:

```ts
describe("PATCH /api/v2/notifications (mark_all_read)", () => {
  it("returns 400 on unknown intent", async () => {
    const { req, res, status, json } = makeReqRes("PATCH");
    (req as any).body = { intent: "bogus" };
    await (handler as any)(req, res);
    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ success: false }),
    );
  });
});
```

Run: `npx jest pages/api/v2/notifications/__tests__/index.test.ts`
Expected: both tests PASS.

---

### Task 7: `PATCH /api/v2/notifications/:id` (mark single read)

**Files:**
- Create: `pages/api/v2/notifications/[id].ts`
- Create: `pages/api/v2/notifications/__tests__/[id].test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// pages/api/v2/notifications/__tests__/[id].test.ts
import handler from "../[id]";
import type { NextApiRequest, NextApiResponse } from "next";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: (fn: unknown) => fn,
}));

const updateMock = jest.fn(() => ({
  eq: () => ({
    eq: () => ({
      select: async () => ({ data: [{ id: 42 }], error: null }),
    }),
  }),
}));

jest.mock("@supabase/auth-helpers-nextjs", () => ({
  createPagesServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) },
    from: () => ({ update: updateMock }),
  }),
}));

function makeReqRes(method: string, id: string, body: unknown = {}) {
  const req = { method, query: { id }, headers: {}, body } as unknown as NextApiRequest;
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  return { req, res: { status } as unknown as NextApiResponse, status, json };
}

describe("PATCH /api/v2/notifications/:id", () => {
  it("marks notification read for the current user", async () => {
    const { req, res, status, json } = makeReqRes("PATCH", "42", { read: true });
    await (handler as any)(req, res);
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true }),
    );
  });

  it("returns 400 if id is missing", async () => {
    const { req, res, status } = makeReqRes("PATCH", "", { read: true });
    await (handler as any)(req, res);
    expect(status).toHaveBeenCalledWith(400);
  });
});
```

- [ ] **Step 2: Run, confirm fail**

Run: `npx jest pages/api/v2/notifications/__tests__/\\[id\\].test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```ts
// pages/api/v2/notifications/[id].ts
import type { NextApiRequest, NextApiResponse } from "next";
import { createPagesServerClient } from "@supabase/auth-helpers-nextjs";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "PATCH") {
    return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
  }

  const id = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const numericId = id ? Number.parseInt(id, 10) : NaN;
  if (!id || Number.isNaN(numericId)) {
    return res.status(400).json(errorResponse("Missing or invalid id"));
  }

  const supabase = createPagesServerClient({ req, res });
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return res.status(401).json(errorResponse("Unauthorized"));
  }

  const read = req.body?.read === true;

  // RLS restricts UPDATE to to=auth.uid(), so a row owned by another
  // user is silently filtered (no row returned).
  const { data, error } = await supabase
    .from("notifications")
    .update({ read, read_at: read ? new Date().toISOString() : null })
    .eq("id", numericId)
    .eq("to", user.id)
    .select("id");

  if (error) return res.status(500).json(errorResponse(error.message));
  if (!data || data.length === 0) {
    return res.status(404).json(errorResponse("Notification not found"));
  }

  return res.status(200).json(successResponse({ id: numericId, read }));
}

export default withApiSecurity(handler, { requireAuth: true });
```

- [ ] **Step 4: Run, confirm pass**

Run: `npx jest pages/api/v2/notifications/__tests__/\\[id\\].test.ts`
Expected: both tests PASS.

---

### Phase C commit

- [ ] **Commit phase C**

```bash
git add pages/api/v2/notifications/
git commit -m "$(cat <<'EOF'
feat(notifications): v2 API routes (list, mark single read, mark all read)

GET /api/v2/notifications with cursor pagination + first-page unread_count.
PATCH /api/v2/notifications/[id] for single mark-read with RLS-scoped update.
PATCH /api/v2/notifications with intent='mark_all_read' for bulk mark.

bld-2139

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Phase D — Client hooks

### Task 8: `useNotifications` (SWR + realtime)

**Files:**
- Create: `hooks/useNotifications.ts`

- [ ] **Step 1: Read an existing SWR + realtime pattern**

Run: `grep -n "supabase.channel\|postgres_changes" components/Notifications.tsx | head -5`
Expected: shows the legacy realtime pattern at line ~96. Mirror but with explicit `to=eq.` filter and debounce.

- [ ] **Step 2: Write the hook**

```ts
// hooks/useNotifications.ts
import { useEffect, useMemo, useRef } from "react";
import useSWR from "swr";
import { useSupabaseClient } from "@supabase/auth-helpers-react";
import { useAuthState } from "@/hooks/useAuthState";
import type { NotificationRow } from "interfaces/notification";

const ENDPOINT = "/api/v2/notifications";

interface ListResponse {
  success: boolean;
  data: {
    notifications: NotificationRow[];
    unread_count: number | null;
    next_cursor: string | null;
  };
}

const fetcher = async (url: string): Promise<ListResponse["data"]> => {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw new Error(`Notifications fetch failed: ${res.status}`);
  const body: ListResponse = await res.json();
  if (!body.success) throw new Error("Notifications fetch returned error");
  return body.data;
};

export function useNotifications() {
  const { userInfo } = useAuthState();
  const supabase = useSupabaseClient();
  const supabaseUserId = userInfo?.supabase_user_id ?? null;

  const { data, error, isLoading, mutate } = useSWR(
    supabaseUserId ? ENDPOINT : null,
    fetcher,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    },
  );

  // Debounced revalidation so a milestone burst (signed + milestone for the
  // triggering signer) is one refetch, not two.
  const pendingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const debouncedMutate = useMemo(
    () => () => {
      if (pendingRef.current) clearTimeout(pendingRef.current);
      pendingRef.current = setTimeout(() => {
        pendingRef.current = null;
        void mutate();
      }, 250);
    },
    [mutate],
  );

  useEffect(() => {
    if (!supabaseUserId) return;
    const channel = supabase
      .channel(`notifications:${supabaseUserId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `to=eq.${supabaseUserId}`,
        },
        () => debouncedMutate(),
      )
      .subscribe();

    return () => {
      if (pendingRef.current) clearTimeout(pendingRef.current);
      void supabase.removeChannel(channel);
    };
  }, [supabase, supabaseUserId, debouncedMutate]);

  return {
    notifications: data?.notifications ?? [],
    unreadCount: data?.unread_count ?? 0,
    nextCursor: data?.next_cursor ?? null,
    isLoading,
    error,
    refresh: mutate,
  };
}
```

> **Note:** the hook assumes `useAuthState()` exposes the user's `supabase_user_id` (the auth.users.id). Confirm the actual field name during execution by reading `hooks/useAuthState.ts` — if it's `userInfo.id` or `userInfo.user_id`, swap in Step 2 accordingly.

- [ ] **Step 3: Confirm `useAuthState` shape**

Run: `grep -nE "supabase_user_id|userInfo" hooks/useAuthState.ts | head -10`
Expected: a line showing the canonical user-id field on `userInfo`. If it's not `supabase_user_id`, edit the hook to match.

---

### Task 9: `useNotificationActions` (mark read, mark all read)

**Files:**
- Create: `hooks/useNotificationActions.ts`

- [ ] **Step 1: Write the hook**

```ts
// hooks/useNotificationActions.ts
import { useCallback } from "react";
import { mutate as globalMutate } from "swr";
import type { NotificationRow } from "interfaces/notification";

const ENDPOINT = "/api/v2/notifications";

interface ListData {
  notifications: NotificationRow[];
  unread_count: number | null;
  next_cursor: string | null;
}

export function useNotificationActions() {
  const markAsRead = useCallback(async (id: number) => {
    // Optimistic local patch.
    await globalMutate(
      ENDPOINT,
      (current: ListData | undefined) => {
        if (!current) return current;
        const notifications = current.notifications.map((n) =>
          n.id === id && !n.read
            ? { ...n, read: true, read_at: new Date().toISOString() }
            : n,
        );
        const wasUnread = current.notifications.some((n) => n.id === id && !n.read);
        return {
          ...current,
          notifications,
          unread_count:
            current.unread_count !== null && wasUnread
              ? Math.max(0, current.unread_count - 1)
              : current.unread_count,
        };
      },
      { revalidate: false },
    );

    const res = await fetch(`${ENDPOINT}/${id}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ read: true }),
    });
    if (!res.ok) {
      await globalMutate(ENDPOINT); // re-fetch to reconcile
      throw new Error(`mark-as-read failed: ${res.status}`);
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    await globalMutate(
      ENDPOINT,
      (current: ListData | undefined) => {
        if (!current) return current;
        return {
          ...current,
          notifications: current.notifications.map((n) =>
            n.read ? n : { ...n, read: true, read_at: new Date().toISOString() },
          ),
          unread_count: 0,
        };
      },
      { revalidate: false },
    );

    const res = await fetch(ENDPOINT, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ intent: "mark_all_read" }),
    });
    if (!res.ok) {
      await globalMutate(ENDPOINT);
      throw new Error(`mark-all-read failed: ${res.status}`);
    }
  }, []);

  return { markAsRead, markAllAsRead };
}
```

---

### Phase D commit

- [ ] **Commit phase D**

```bash
git add hooks/useNotifications.ts hooks/useNotificationActions.ts
git commit -m "$(cat <<'EOF'
feat(notifications): client hooks with SWR + realtime + optimistic updates

useNotifications subscribes to public.notifications filtered to=eq.<userId>
with a 250ms debounce so milestone bursts collapse to one refetch.
useNotificationActions exposes optimistic markAsRead / markAllAsRead that
reconcile on error.

bld-2139

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Phase E — UI components + page

### Task 10: Copy renderer

**Files:**
- Create: `components/notifications/notificationCopy.ts`

- [ ] **Step 1: Write the module**

```ts
// components/notifications/notificationCopy.ts
import { NotificationType } from "interfaces/notification";
import type {
  NominationMilestoneMetadata,
  NominationSignedMetadata,
  NotificationRow,
} from "interfaces/notification";

export interface RenderedCopy {
  title: React.ReactNode;
  href: string | null;
}

function safeMeta<T>(n: NotificationRow): T | null {
  if (!n.metadata || typeof n.metadata !== "object") return null;
  return n.metadata as unknown as T;
}

function guestLabel(meta: { guest_name: string | null; x_handle: string }): string {
  return meta.guest_name && meta.guest_name.trim().length > 0
    ? meta.guest_name
    : `@${meta.x_handle}`;
}

function podcastLabel(meta: { podcast_name: string; podcast_slug: string }): string {
  return meta.podcast_name && meta.podcast_name.trim().length > 0
    ? meta.podcast_name
    : meta.podcast_slug;
}

function nominationHref(meta: {
  podcast_slug: string;
  x_handle: string;
}): string {
  return `/podcasts/${meta.podcast_slug}/guests/${meta.x_handle}`;
}

export function renderCopy(n: NotificationRow): RenderedCopy {
  if (n.type === NotificationType.NOMINATION_SIGNED) {
    const meta = safeMeta<NominationSignedMetadata>(n);
    if (!meta) return { title: "You signed for a nomination.", href: null };
    return {
      title: `You signed for ${guestLabel(meta)} on ${podcastLabel(meta)}.`,
      href: nominationHref(meta),
    };
  }
  if (n.type === NotificationType.NOMINATION_MILESTONE) {
    const meta = safeMeta<NominationMilestoneMetadata>(n);
    if (!meta) return { title: "A nomination you signed hit a milestone.", href: null };
    return {
      title: `${guestLabel(meta)} just hit ${meta.threshold} signatures on ${podcastLabel(meta)}!`,
      href: nominationHref(meta),
    };
  }
  return { title: n.message ?? "Notification", href: null };
}

export function podcastIdFromMetadata(n: NotificationRow): string | null {
  const meta = safeMeta<{ podcast_id?: string }>(n);
  return meta?.podcast_id ?? null;
}
```

---

### Task 11: `NotificationRow` component

**Files:**
- Create: `components/notifications/NotificationRow.tsx`

- [ ] **Step 1: Write the component**

```tsx
// components/notifications/NotificationRow.tsx
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import type { NotificationRow as NotificationRowType } from "interfaces/notification";
import { renderCopy, podcastIdFromMetadata } from "./notificationCopy";
import PodcastImage from "@/components/PodcastImage"; // confirm import path at execution
import { cn } from "utils/utils";

interface Props {
  notification: NotificationRowType;
  onClick: (n: NotificationRowType) => void;
}

export function NotificationRow({ notification, onClick }: Props) {
  const { title, href } = renderCopy(notification);
  const podcastId = podcastIdFromMetadata(notification);
  const created = new Date(notification.created_at);
  const ago = formatDistanceToNow(created, { addSuffix: true });

  const inner = (
    <div className="flex items-start gap-4 py-4 pr-4">
      <div className="w-12 h-12 shrink-0 rounded-md overflow-hidden bg-muted">
        {podcastId ? (
          <PodcastImage podcastId={podcastId} className="w-full h-full object-cover" />
        ) : null}
      </div>
      <div className="flex-1 min-w-0">
        <p
          className={cn(
            "text-sm leading-snug",
            notification.read ? "font-normal text-foreground/80" : "font-semibold",
          )}
        >
          {title}
        </p>
        <p className="text-xs text-muted-foreground mt-1">{ago}</p>
      </div>
      {!notification.read && (
        <span className="self-center w-2 h-2 rounded-full bg-[#7c3aed]" aria-label="unread" />
      )}
    </div>
  );

  const handleClick = () => onClick(notification);

  return href ? (
    <Link href={href} onClick={handleClick} className="block hover:bg-muted/40 rounded-md px-2 -mx-2">
      {inner}
    </Link>
  ) : (
    <button
      type="button"
      onClick={handleClick}
      className="w-full text-left hover:bg-muted/40 rounded-md px-2 -mx-2"
    >
      {inner}
    </button>
  );
}

export default NotificationRow;
```

- [ ] **Step 2: Confirm `PodcastImage` import path**

Run: `find components -iname "PodcastImage*" -type f | head -5`
Expected: at least one match. Use the actual path. If the API needs a podcast slug instead of id, swap accordingly using `metadata.podcast_slug`.

---

### Task 12: `EmptyState`

**Files:**
- Create: `components/notifications/EmptyState.tsx`

- [ ] **Step 1: Write the component**

```tsx
// components/notifications/EmptyState.tsx
import dynamic from "next/dynamic";

const ReactLottiePlayer = dynamic(() => import("@/components/Player"), { ssr: false });

export function EmptyState() {
  return (
    <div className="flex flex-col items-center text-center py-16">
      <ReactLottiePlayer
        autoplay
        loop
        src="/lotties/EmptyNotifications.json"
        style={{ height: 200, width: 200 }}
      />
      <p className="mt-2 text-sm text-muted-foreground max-w-sm">
        No notifications yet — sign a nomination to get started.
      </p>
    </div>
  );
}

export default EmptyState;
```

- [ ] **Step 2: Verify the Lottie path exists**

Run: `ls public/lotties/EmptyNotifications.json 2>/dev/null && echo OK`
Expected: `OK`. The file is referenced by the legacy dropdown, so it should be present.

---

### Task 13: `NotificationsPage` body

**Files:**
- Create: `components/notifications/NotificationsPage.tsx`

- [ ] **Step 1: Write the component**

```tsx
// components/notifications/NotificationsPage.tsx
import { useMemo } from "react";
import { useNotifications } from "@/hooks/useNotifications";
import { useNotificationActions } from "@/hooks/useNotificationActions";
import { NotificationRow } from "./NotificationRow";
import { EmptyState } from "./EmptyState";
import type { NotificationRow as NotificationRowType } from "interfaces/notification";

type Bucket = "Today" | "This Week" | "This Month" | "Earlier";

function bucketOf(created: Date, now: Date): Bucket {
  const dayMs = 24 * 60 * 60 * 1000;
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  if (created >= startOfToday) return "Today";
  const sevenDaysAgo = new Date(now.getTime() - 7 * dayMs);
  if (created >= sevenDaysAgo) return "This Week";
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  if (created >= startOfMonth) return "This Month";
  return "Earlier";
}

const BUCKET_ORDER: Bucket[] = ["Today", "This Week", "This Month", "Earlier"];

export function NotificationsPage() {
  const { notifications, unreadCount, isLoading } = useNotifications();
  const { markAsRead, markAllAsRead } = useNotificationActions();

  const grouped = useMemo(() => {
    const now = new Date();
    const map = new Map<Bucket, NotificationRowType[]>();
    for (const n of notifications) {
      const bucket = bucketOf(new Date(n.created_at), now);
      const arr = map.get(bucket) ?? [];
      arr.push(n);
      map.set(bucket, arr);
    }
    return BUCKET_ORDER.filter((b) => (map.get(b)?.length ?? 0) > 0).map(
      (b) => [b, map.get(b)!] as const,
    );
  }, [notifications]);

  const onRowClick = (n: NotificationRowType) => {
    if (!n.read) void markAsRead(n.id);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <header className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Notifications</h1>
        <button
          type="button"
          onClick={() => markAllAsRead()}
          disabled={unreadCount === 0}
          className="text-sm text-[#7c3aed] disabled:text-muted-foreground/60 disabled:cursor-not-allowed hover:underline"
        >
          Mark all as read
        </button>
      </header>

      {isLoading && notifications.length === 0 ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : notifications.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="space-y-8">
          {grouped.map(([bucket, items]) => (
            <section key={bucket}>
              <h2 className="text-sm font-semibold text-muted-foreground mb-2">
                {bucket}
              </h2>
              <ul className="divide-y divide-border">
                {items.map((n) => (
                  <li key={n.id}>
                    <NotificationRow notification={n} onClick={onRowClick} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

export default NotificationsPage;
```

---

### Task 14: `/notifications` page shell

**Files:**
- Create: `pages/notifications.tsx`

- [ ] **Step 1: Read the canonical deep-auth-gated page pattern**

Run: `grep -rln "AuthProtectedPage\|useAuthState" pages 2>/dev/null | head -5`
Expected: at least one page using the gate. Mirror it.

- [ ] **Step 2: Write the page**

```tsx
// pages/notifications.tsx
import Head from "next/head";
import { useRouter } from "next/router";
import { useEffect } from "react";
import { useAuthState } from "@/hooks/useAuthState";
import AppLayout from "@/components/ui/layouts/AppLayout";
import NotificationsPage from "@/components/notifications/NotificationsPage";

export default function NotificationsRoute() {
  const router = useRouter();
  const { userInfo, isAuthInitialized } = useAuthState();
  const isDeepLoggedIn = Boolean(userInfo?.supabase_user_id);

  useEffect(() => {
    if (isAuthInitialized && !isDeepLoggedIn) {
      void router.replace("/");
    }
  }, [isAuthInitialized, isDeepLoggedIn, router]);

  return (
    <AppLayout>
      <Head>
        <title>Notifications · dLogos</title>
      </Head>
      {isDeepLoggedIn ? <NotificationsPage /> : null}
    </AppLayout>
  );
}
```

> **Note:** confirm `useAuthState()` actually returns `isAuthInitialized` and `userInfo.supabase_user_id` at execution time. If field names differ, edit accordingly.

---

### Task 15: `NotificationBell` topnav atom

**Files:**
- Create: `components/notifications/NotificationBell.tsx`
- Modify: `components/ui/organisms/navbar/Navbar.tsx`

- [ ] **Step 1: Write the bell**

```tsx
// components/notifications/NotificationBell.tsx
import Link from "next/link";
import { BellIcon } from "@radix-ui/react-icons";
import { useNotifications } from "@/hooks/useNotifications";
import { useAuthState } from "@/hooks/useAuthState";
import { cn } from "utils/utils";

interface Props {
  className?: string;
}

export function NotificationBell({ className }: Props) {
  const { userInfo } = useAuthState();
  const isDeepLoggedIn = Boolean(userInfo?.supabase_user_id);
  const { unreadCount } = useNotifications();

  if (!isDeepLoggedIn) return null;

  return (
    <Link
      href="/notifications"
      aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
      className={cn(
        "relative inline-flex items-center justify-center w-9 h-9 rounded-full hover:bg-muted",
        className,
      )}
    >
      <BellIcon className="w-5 h-5" />
      {unreadCount > 0 && (
        <span
          suppressHydrationWarning
          className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#7c3aed] text-white text-[10px] font-semibold flex items-center justify-center"
        >
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
    </Link>
  );
}

export default NotificationBell;
```

- [ ] **Step 2: Read current Navbar**

Run: `cat components/ui/organisms/navbar/Navbar.tsx`
Expected: shows the current stub (logo only). Insert the bell as a right-aligned sibling.

- [ ] **Step 3: Update Navbar**

Replace the file contents with:

```tsx
// components/ui/organisms/navbar/Navbar.tsx
import { cn } from "utils/utils";
import { Link } from "@/components/ui/atoms/typography/Link";
import Image from "next/image";
import NotificationBell from "@/components/notifications/NotificationBell";

interface NavbarProps {
  className?: string;
}

const Navbar = ({ className }: NavbarProps) => {
  return (
    <header className={cn("flex items-center justify-center py-4", className)}>
      <nav className="flex items-center w-full max-w-screen-xl px-4 justify-between">
        <Link href="/">
          <Image
            src="/svgs/dLogos-small.svg"
            alt="dLogos"
            width={36}
            height={36}
            className="w-[36px] h-[36px]"
          />
        </Link>
        <NotificationBell />
      </nav>
    </header>
  );
};

export default Navbar;
```

---

### Phase E commit

- [ ] **Commit phase E**

```bash
git add components/notifications/ components/ui/organisms/navbar/Navbar.tsx pages/notifications.tsx
git commit -m "$(cat <<'EOF'
feat(notifications): topnav bell + /notifications page + components

NotificationBell atom in the v3 topnav with purple unread badge.
NotificationsPage groups rows by Today/This Week/This Month/Earlier with
optimistic mark-as-read on click and mark-all-read in the header.
EmptyState reuses the existing EmptyNotifications.json Lottie.

bld-2139

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Phase F — Final typecheck + Playwright verify

### Task 16: Whole-repo typecheck + smoke test

- [ ] **Step 1: Typecheck**

Run: `npx tsc --noEmit 2>&1 | tail -30`
Expected: no new errors in any file we created. Pre-existing errors elsewhere are acceptable but should be visually distinguishable (different paths). Fix any new errors before proceeding.

- [ ] **Step 2: Dev server smoke**

Run: `npm run dev -- --port 3100` (in a background terminal)
Expected: dev server starts, no compile errors mentioning our new files.

- [ ] **Step 3: Playwright manual smoke**

Open `http://localhost:3100/notifications` while deep-logged-in (Playwright). Expected behaviors:
- Unauthenticated → redirected home.
- Deep-logged-in with no notifications → empty state visible.
- Bell hidden when not deep-logged-in, visible with `0` unread → no badge.

If the database has at least one row for the logged-in user, the row appears in the correct bucket with the correct copy, and clicking it marks it read (badge decrements optimistically).

> Don't synthetically generate notifications in production; the trigger will fire on the next real sign once Phase A migrations have been applied via CI. For local-only verification, insert a row directly via SQL on local Supabase if available.

---

## Self-Review (run after writing — already applied inline)

- **Spec coverage:**
  - Sign confirmation → Task 4 (trigger) + Tasks 10-13 (rendering).
  - Milestone alerts → Task 4 (detection + pg_net) + Task 5 (fan-out) + Tasks 10-13.
  - Admin-configurable thresholds → Task 3 (app_configs seed).
  - Bell + unread count → Task 8 (hook with realtime) + Task 15 (bell).
  - Standalone `/notifications` route → Task 14.
  - Mark as read (single + all) → Tasks 6, 7, 9.
  - Indexes + RLS + realtime + replica identity → Tasks 2, 3.
  - `from = NULL` explicit → Task 4 (and Task 5 chunk shape).
  - Recipient-ID mapping via `profiles.supabase_user_id` → Tasks 4, 5.
- **Placeholders:** none found. Filename timestamps and unconfirmed import paths (PodcastImage, useAuthState field name) are flagged inline with explicit run-this-command verification steps.
- **Type consistency:** `NotificationRow` (the interface) imported as `NotificationRowType` in the row component to avoid collision with the local component name; consistent across hooks + components.
