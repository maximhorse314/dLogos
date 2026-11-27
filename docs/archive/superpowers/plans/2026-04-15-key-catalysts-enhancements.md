# Key Catalysts Enhancements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the three-phase Key Catalysts enhancements approved in [docs/superpowers/specs/2026-04-15-key-catalysts-enhancements-design.md](../specs/2026-04-15-key-catalysts-enhancements-design.md): unblock KC creation, add per-catalyst comment / multiple socials / supported flag / proof URL, and add fan rally CTA with soft count + supported-only "Led by" header.

**Architecture:** Extend the existing `nomination_catalysts` table with four columns + add a small `nomination_catalyst_rallies` dedupe table. The single API endpoint at `pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts.ts` gains new Zod fields and a sibling `[catalystId]/rally.ts` endpoint. Frontend updates the admin manager modal to capture new fields, and the public KC section to sort/badge/expand/rally. The "Led by" header in `NominationSignedCard` filters its catalyst prop to `supported=true`.

**Tech Stack:** Next.js (Pages Router), TypeScript, Supabase (PostgreSQL + RLS), Zod, SWR, TailwindCSS, Jest + React Testing Library.

---

## File Map

**Phase 1 — Bug fixes**
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts.ts` (broaden duplicate detection in POST + PUT handlers)

**Phase 2 — Schema + admin manager**
- Create: `supabase/migrations/20260415190000_extend_nomination_catalysts.sql` (DDL: 4 new columns + rallies table + RLS)
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts.ts` (Zod schemas, GET normalization, persistence)
- Create: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/[catalystId]/rally.ts` (new POST endpoint + GET count)
- Modify: `hooks/useNominationCatalysts.ts` (extend types + create/update payloads)
- Create: `hooks/useCatalystRally.ts` (rally hook + browser-id helper)
- Modify: `components/nomination/NominationCatalystManager.tsx` (add comment, social_links list, supported, proof URL)
- Test: `hooks/__tests__/useCatalystRally.test.ts`

**Phase 3 — Display behaviors**
- Modify: `components/nomination/NominationCatalystsSection.tsx` (sort, badge, multi-icon row, expander, rally button, fans-rallied count, view-support link)
- Modify: `components/nomination/NominationSignedCard.tsx` (filter `catalysts` to `supported=true`)

---

## Phase 1 — Bug fixes

### Task 1: Harden duplicate-name detection in catalysts API

**Files:**
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts.ts:215-222` (POST), `:280-287` (PUT)

- [ ] **Step 1: Read the current file to confirm line ranges**

```bash
grep -n "23505\|Catalyst already exists\|duplicate" pages/api/v2/podcasts/\[id\]/nominations/\[xHandle\]/catalysts.ts
```

Expected: lines around 218 (POST) and one similar block in the PUT handler.

- [ ] **Step 2: Replace the POST conflict block**

Find this block (around line 215-222):

```ts
      if (error) {
        console.error("Error creating catalyst:", error);
        if (error.code === "23505") {
          return res.status(409).json(errorResponse("Catalyst already exists"));
        }
        return res
          .status(500)
          .json(errorResponse(`Error creating catalyst: ${error.message}`));
      }
```

Replace with:

```ts
      if (error) {
        console.error("Error creating catalyst:", error);
        const msg = (error.message || "").toLowerCase();
        const isDuplicate =
          error.code === "23505" ||
          error.code === "PGRST409" ||
          msg.includes("duplicate key") ||
          msg.includes("nomination_catalysts_podcast_handle_name_unique");
        if (isDuplicate) {
          return res.status(409).json(errorResponse(
            `A catalyst named "${name}" already exists for this nomination.`
          ));
        }
        return res
          .status(500)
          .json(errorResponse(`Error creating catalyst: ${error.message}`));
      }
```

- [ ] **Step 3: Replace the PUT conflict block**

Find the PUT handler's error block (after the `update().eq()...select()` call, around line 280-287):

```ts
      if (error) {
        console.error("Error updating catalyst:", error);
        if (error.code === "PGRST116") {
          return res.status(404).json(errorResponse("Catalyst not found"));
        }
        return res
          .status(500)
          .json(errorResponse(`Error updating catalyst: ${error.message}`));
      }
```

Replace with:

```ts
      if (error) {
        console.error("Error updating catalyst:", error);
        const msg = (error.message || "").toLowerCase();
        if (error.code === "PGRST116") {
          return res.status(404).json(errorResponse("Catalyst not found"));
        }
        const isDuplicate =
          error.code === "23505" ||
          error.code === "PGRST409" ||
          msg.includes("duplicate key") ||
          msg.includes("nomination_catalysts_podcast_handle_name_unique");
        if (isDuplicate) {
          return res.status(409).json(errorResponse(
            `Another catalyst with this name already exists for this nomination.`
          ));
        }
        return res
          .status(500)
          .json(errorResponse(`Error updating catalyst: ${error.message}`));
      }
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit 2>&1 | grep "catalysts.ts" | head -10`
Expected: no output (no errors).

- [ ] **Step 5: Lint**

Run: `npx eslint pages/api/v2/podcasts/\[id\]/nominations/\[xHandle\]/catalysts.ts`
Expected: clean exit.

- [ ] **Step 6: Commit Phase 1**

```bash
git add pages/api/v2/podcasts/\[id\]/nominations/\[xHandle\]/catalysts.ts
git commit -m "$(cat <<'EOF'
fix(catalysts): clearer error on duplicate KC name

Broadens the POST/PUT conflict detection in the nomination catalysts
API to also match wrapped Postgres errors (PGRST409, error.message
containing "duplicate key") and surfaces the catalyst name in the
user-facing message so admins know which row collided.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Phase 2 — Schema + admin manager

### Task 2: DB migration — extend nomination_catalysts + rallies table

**Files:**
- Create: `supabase/migrations/20260415190000_extend_nomination_catalysts.sql`

- [ ] **Step 1: Create the migration file**

Write the file with this content:

```sql
-- Extend nomination_catalysts with comment, multi-socials, supported flag, proof URL
-- + create nomination_catalyst_rallies dedupe table for fan rally counts.

ALTER TABLE public.nomination_catalysts
  ADD COLUMN IF NOT EXISTS comment TEXT,
  ADD COLUMN IF NOT EXISTS social_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS supported BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS support_proof_url TEXT;

CREATE INDEX IF NOT EXISTS idx_nomination_catalysts_supported
  ON public.nomination_catalysts(podcast_id, x_handle, supported, display_order);

-- Rallies dedupe table
CREATE TABLE IF NOT EXISTS public.nomination_catalyst_rallies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  catalyst_id UUID NOT NULL REFERENCES public.nomination_catalysts(id) ON DELETE CASCADE,
  dedupe_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT nomination_catalyst_rallies_unique UNIQUE (catalyst_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_nomination_catalyst_rallies_catalyst_id
  ON public.nomination_catalyst_rallies(catalyst_id);

ALTER TABLE public.nomination_catalyst_rallies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read rally counts" ON public.nomination_catalyst_rallies;
CREATE POLICY "Public can read rally counts"
  ON public.nomination_catalyst_rallies FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public can insert rallies" ON public.nomination_catalyst_rallies;
CREATE POLICY "Public can insert rallies"
  ON public.nomination_catalyst_rallies FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

COMMENT ON COLUMN public.nomination_catalysts.comment IS
  'Long-form admin context: why this catalyst would be a great fit.';
COMMENT ON COLUMN public.nomination_catalysts.social_links IS
  'JSONB array of {platform, url} objects (max 6, validated server-side).';
COMMENT ON COLUMN public.nomination_catalysts.supported IS
  'True when admin has confirmed this catalyst actively supported the nomination.';
COMMENT ON COLUMN public.nomination_catalysts.support_proof_url IS
  'Optional URL (tweet, post, article) showing the catalyst''s support.';
COMMENT ON TABLE public.nomination_catalyst_rallies IS
  'One row per browser-id rally click. UNIQUE on (catalyst_id, dedupe_key) for soft dedupe.';
```

- [ ] **Step 2: Apply the migration to the local Supabase database**

Run: `npx supabase db push --include-all` (or whichever local-apply command this repo's README uses; `supabase migration up` is the alternative).
Expected: migration listed as applied; no errors.

If unsure, run: `npx supabase migration list` and verify `20260415190000_extend_nomination_catalysts` appears as Applied.

- [ ] **Step 3: Verify columns exist**

Run via the Supabase MCP `execute_sql`:

```sql
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_name = 'nomination_catalysts'
  AND column_name IN ('comment', 'social_links', 'supported', 'support_proof_url')
ORDER BY column_name;
```

Expected: 4 rows — `comment` text nullable; `social_links` jsonb NOT NULL default `'[]'`; `supported` boolean NOT NULL default `false`; `support_proof_url` text nullable.

- [ ] **Step 4: Verify rallies table exists**

```sql
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public' AND table_name = 'nomination_catalyst_rallies';
```

Expected: 1 row.

- [ ] **Step 5: Commit (held until Phase 2 complete — see Task 11)**

Do not commit yet. Continue to Task 3.

---

### Task 3: API — extend Zod schemas with new fields

**Files:**
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts.ts:24-39`

- [ ] **Step 1: Add the SocialLinkSchema and replace Create/Update schemas**

Find this block:

```ts
const CreateCatalystSchema = z.object({
  name: z.string().min(1).max(200),
  image_url: z.string().url().optional().nullable(),
  social_url: z.string().url().optional().nullable(),
  descriptor: z.string().max(500).optional().nullable(),
  display_order: z.number().int().min(0).optional(),
});

const UpdateCatalystSchema = z.object({
  catalyst_id: z.string().uuid(),
  name: z.string().min(1).max(200).optional(),
  image_url: z.string().url().optional().nullable(),
  social_url: z.string().url().optional().nullable(),
  descriptor: z.string().max(500).optional().nullable(),
  display_order: z.number().int().min(0).optional(),
});
```

Replace with:

```ts
const SOCIAL_PLATFORMS = [
  "x",
  "linkedin",
  "instagram",
  "youtube",
  "threads",
  "facebook",
  "tiktok",
  "github",
  "website",
  "other",
] as const;

const SocialLinkSchema = z.object({
  platform: z.enum(SOCIAL_PLATFORMS),
  url: z.string().url(),
});

const CreateCatalystSchema = z.object({
  name: z.string().min(1).max(200),
  image_url: z.string().url().optional().nullable(),
  social_url: z.string().url().optional().nullable(),
  social_links: z.array(SocialLinkSchema).max(6).optional(),
  descriptor: z.string().max(500).optional().nullable(),
  comment: z.string().max(2000).optional().nullable(),
  supported: z.boolean().optional(),
  support_proof_url: z.string().url().optional().nullable(),
  display_order: z.number().int().min(0).optional(),
});

const UpdateCatalystSchema = z.object({
  catalyst_id: z.string().uuid(),
  name: z.string().min(1).max(200).optional(),
  image_url: z.string().url().optional().nullable(),
  social_url: z.string().url().optional().nullable(),
  social_links: z.array(SocialLinkSchema).max(6).optional(),
  descriptor: z.string().max(500).optional().nullable(),
  comment: z.string().max(2000).optional().nullable(),
  supported: z.boolean().optional(),
  support_proof_url: z.string().url().optional().nullable(),
  display_order: z.number().int().min(0).optional(),
});
```

- [ ] **Step 2: Update the NominationCatalyst interface in this file**

Find (around line 52-62):

```ts
interface NominationCatalyst {
  id: string;
  podcast_id: string;
  x_handle: string;
  name: string;
  image_url: string | null;
  social_url: string | null;
  descriptor: string | null;
  display_order: number;
  created_at: string;
}
```

Replace with:

```ts
interface SocialLink {
  platform: typeof SOCIAL_PLATFORMS[number];
  url: string;
}

interface NominationCatalyst {
  id: string;
  podcast_id: string;
  x_handle: string;
  name: string;
  image_url: string | null;
  social_url: string | null;
  social_links: SocialLink[];
  descriptor: string | null;
  comment: string | null;
  supported: boolean;
  support_proof_url: string | null;
  rally_count: number;
  display_order: number;
  created_at: string;
}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit 2>&1 | grep "catalysts.ts" | head -20`
Expected: errors on the existing `.map(...)` blocks where new fields are not yet returned. These will be fixed in Task 4.

---

### Task 4: API — GET normalizes social_url, returns rally_count, persistence writes new fields

**Files:**
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts.ts` (GET handler ~line 129-162, POST insert ~line 201-235, PUT update ~line 257-300)

- [ ] **Step 1: Update GET to fetch rally counts and normalize**

Find the GET block (around line 130-156):

```ts
      const { data: catalysts, error } = await supabase
        .from("nomination_catalysts")
        .select("*")
        .eq("podcast_id", podcastId)
        .ilike("x_handle", normalizedHandle)
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true });

      if (error) {
        console.error("Error fetching catalysts:", error);
        return res
          .status(500)
          .json(errorResponse(`Error fetching catalysts: ${error.message}`));
      }

      const response: NominationCatalyst[] = (catalysts || []).map((c) => ({
        id: c.id,
        podcast_id: c.podcast_id,
        x_handle: c.x_handle,
        name: c.name,
        image_url: c.image_url,
        social_url: c.social_url,
        descriptor: c.descriptor,
        display_order: c.display_order,
        created_at: c.created_at,
      }));
```

Replace with:

```ts
      const { data: catalysts, error } = await supabase
        .from("nomination_catalysts")
        .select("*")
        .eq("podcast_id", podcastId)
        .ilike("x_handle", normalizedHandle)
        .order("supported", { ascending: false })
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true });

      if (error) {
        console.error("Error fetching catalysts:", error);
        return res
          .status(500)
          .json(errorResponse(`Error fetching catalysts: ${error.message}`));
      }

      const ids = (catalysts || []).map((c) => c.id);
      const rallyCounts = new Map<string, number>();
      if (ids.length > 0) {
        const { data: rallyRows } = await supabase
          .from("nomination_catalyst_rallies")
          .select("catalyst_id")
          .in("catalyst_id", ids);
        for (const row of rallyRows || []) {
          rallyCounts.set(row.catalyst_id, (rallyCounts.get(row.catalyst_id) ?? 0) + 1);
        }
      }

      function inferPlatform(url: string): typeof SOCIAL_PLATFORMS[number] {
        const u = url.toLowerCase();
        if (u.includes("twitter.com") || u.includes("x.com")) return "x";
        if (u.includes("linkedin.com")) return "linkedin";
        if (u.includes("instagram.com")) return "instagram";
        if (u.includes("youtube.com") || u.includes("youtu.be")) return "youtube";
        if (u.includes("threads.net")) return "threads";
        if (u.includes("facebook.com") || u.includes("fb.com")) return "facebook";
        if (u.includes("tiktok.com")) return "tiktok";
        if (u.includes("github.com")) return "github";
        return "website";
      }

      const response: NominationCatalyst[] = (catalysts || []).map((c) => {
        const rawLinks = Array.isArray(c.social_links) ? (c.social_links as SocialLink[]) : [];
        const socialLinks: SocialLink[] =
          rawLinks.length === 0 && c.social_url
            ? [{ platform: inferPlatform(c.social_url), url: c.social_url }]
            : rawLinks;
        return {
          id: c.id,
          podcast_id: c.podcast_id,
          x_handle: c.x_handle,
          name: c.name,
          image_url: c.image_url,
          social_url: c.social_url,
          social_links: socialLinks,
          descriptor: c.descriptor,
          comment: c.comment ?? null,
          supported: !!c.supported,
          support_proof_url: c.support_proof_url ?? null,
          rally_count: rallyCounts.get(c.id) ?? 0,
          display_order: c.display_order,
          created_at: c.created_at,
        };
      });
```

- [ ] **Step 2: Update POST insert to persist new fields**

Find the POST insert block (around line 184-235):

```ts
      const { name, image_url, social_url, descriptor, display_order } = bodyResult.data;
```

Replace with:

```ts
      const {
        name,
        image_url,
        social_url,
        social_links,
        descriptor,
        comment,
        supported,
        support_proof_url,
        display_order,
      } = bodyResult.data;
```

Then find the `.insert({ ... })` call inside the POST handler:

```ts
        .insert({
          podcast_id: podcastId,
          x_handle: normalizedHandle,
          name,
          image_url: image_url || null,
          social_url: social_url || null,
          descriptor: descriptor || null,
          display_order: finalDisplayOrder,
        })
```

Replace with:

```ts
        .insert({
          podcast_id: podcastId,
          x_handle: normalizedHandle,
          name,
          image_url: image_url || null,
          social_url: social_url || null,
          social_links: social_links ?? [],
          descriptor: descriptor || null,
          comment: comment || null,
          supported: supported ?? false,
          support_proof_url: support_proof_url || null,
          display_order: finalDisplayOrder,
        })
```

Then update the response builder near the end of POST (around line 225-235) to include the new fields, mirroring the GET shape:

```ts
      const response: NominationCatalyst = {
        id: data.id,
        podcast_id: data.podcast_id,
        x_handle: data.x_handle,
        name: data.name,
        image_url: data.image_url,
        social_url: data.social_url,
        social_links: Array.isArray(data.social_links) ? (data.social_links as SocialLink[]) : [],
        descriptor: data.descriptor,
        comment: data.comment ?? null,
        supported: !!data.supported,
        support_proof_url: data.support_proof_url ?? null,
        rally_count: 0,
        display_order: data.display_order,
        created_at: data.created_at,
      };

      return res.status(201).json(successResponse({ catalyst: response }));
```

Note the wrapping in `{ catalyst: response }` — this matches what the hook already expects (`result.data.catalyst`).

- [ ] **Step 3: Update PUT update to persist new fields**

Find the PUT update field-mapping block (around line 257-269):

```ts
      if (updateFields.name !== undefined) updateData.name = updateFields.name;
      if (updateFields.image_url !== undefined)
        updateData.image_url = updateFields.image_url;
      if (updateFields.social_url !== undefined)
        updateData.social_url = updateFields.social_url;
      if (updateFields.descriptor !== undefined)
        updateData.descriptor = updateFields.descriptor;
      if (updateFields.display_order !== undefined)
        updateData.display_order = updateFields.display_order;
```

Replace with:

```ts
      if (updateFields.name !== undefined) updateData.name = updateFields.name;
      if (updateFields.image_url !== undefined)
        updateData.image_url = updateFields.image_url;
      if (updateFields.social_url !== undefined)
        updateData.social_url = updateFields.social_url;
      if (updateFields.social_links !== undefined)
        updateData.social_links = updateFields.social_links;
      if (updateFields.descriptor !== undefined)
        updateData.descriptor = updateFields.descriptor;
      if (updateFields.comment !== undefined)
        updateData.comment = updateFields.comment;
      if (updateFields.supported !== undefined)
        updateData.supported = updateFields.supported;
      if (updateFields.support_proof_url !== undefined)
        updateData.support_proof_url = updateFields.support_proof_url;
      if (updateFields.display_order !== undefined)
        updateData.display_order = updateFields.display_order;
```

Then update the PUT response builder (around line 290-300):

```ts
      const response: NominationCatalyst = {
        id: data.id,
        podcast_id: data.podcast_id,
        x_handle: data.x_handle,
        name: data.name,
        image_url: data.image_url,
        social_url: data.social_url,
        social_links: Array.isArray(data.social_links) ? (data.social_links as SocialLink[]) : [],
        descriptor: data.descriptor,
        comment: data.comment ?? null,
        supported: !!data.supported,
        support_proof_url: data.support_proof_url ?? null,
        rally_count: 0,
        display_order: data.display_order,
        created_at: data.created_at,
      };

      return res.status(200).json(successResponse({ catalyst: response }));
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit 2>&1 | grep "catalysts.ts" | head -10`
Expected: clean (no errors).

- [ ] **Step 5: Lint**

Run: `npx eslint pages/api/v2/podcasts/\[id\]/nominations/\[xHandle\]/catalysts.ts`
Expected: clean exit.

---

### Task 5: API — new rally endpoint

**Files:**
- Create: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/[catalystId]/rally.ts`

- [ ] **Step 1: Create the rally endpoint file**

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity, withPublicReadApi } from "@/utils/apiSecurity";

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
  catalystId: z.string().uuid("Invalid catalyst ID"),
});

const BodySchema = z.object({
  dedupe_key: z.string().min(8).max(128),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  if (method === "GET") {
    const security = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
    });
    if (!security || !("success" in security) || !security.success) return;
  } else if (method === "POST") {
    // Public POST — no auth required; rally is intentionally low-friction.
    const security = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      requireAuth: false,
      rateLimit: { maxRequests: 30, windowMs: 60000 },
    });
    if (!security || !("success" in security) || !security.success) return;
  } else {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res.status(400).json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }
  const { id: podcastId, xHandle, catalystId } = queryResult.data;
  const normalizedHandle = xHandle.toLowerCase().replace(/^@/, "");

  const adminSupabase = createBackendServiceRoleClient();

  // Confirm the catalyst belongs to this podcast/handle pair (defense in depth).
  const { data: catalyst, error: lookupError } = await adminSupabase
    .from("nomination_catalysts")
    .select("id")
    .eq("id", catalystId)
    .eq("podcast_id", podcastId)
    .ilike("x_handle", normalizedHandle)
    .maybeSingle();

  if (lookupError) {
    console.error("Rally lookup error:", lookupError);
    return res.status(500).json(errorResponse("Internal server error"));
  }
  if (!catalyst) {
    return res.status(404).json(errorResponse("Catalyst not found"));
  }

  if (method === "POST") {
    const bodyResult = BodySchema.safeParse(req.body);
    if (!bodyResult.success) {
      return res.status(400).json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
    }
    const { dedupe_key } = bodyResult.data;

    const { error: insertError } = await adminSupabase
      .from("nomination_catalyst_rallies")
      .insert({ catalyst_id: catalystId, dedupe_key });

    // Swallow UNIQUE conflicts — duplicate rally is a no-op.
    if (insertError && insertError.code !== "23505") {
      console.error("Rally insert error:", insertError);
      return res.status(500).json(errorResponse("Failed to record rally"));
    }
  }

  // Return the current count (for both GET and POST).
  const { count, error: countError } = await adminSupabase
    .from("nomination_catalyst_rallies")
    .select("*", { count: "exact", head: true })
    .eq("catalyst_id", catalystId);

  if (countError) {
    console.error("Rally count error:", countError);
    return res.status(500).json(errorResponse("Failed to read rally count"));
  }

  return res.status(200).json(successResponse({ rally_count: count ?? 0 }));
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit 2>&1 | grep "rally.ts" | head -10`
Expected: clean.

- [ ] **Step 3: Lint**

Run: `npx eslint pages/api/v2/podcasts/\[id\]/nominations/\[xHandle\]/catalysts/\[catalystId\]/rally.ts`
Expected: clean exit.

- [ ] **Step 4: Smoke-test the endpoint locally**

Start dev server: `npm run dev` (background).

In a separate terminal, replace the IDs and run:

```bash
PODCAST_ID="<a real podcast uuid>"
HANDLE="<x handle>"
CATALYST_ID="<a real catalyst uuid>"

curl -sX POST "http://localhost:3000/api/v2/podcasts/$PODCAST_ID/nominations/$HANDLE/catalysts/$CATALYST_ID/rally" \
  -H "Content-Type: application/json" \
  -d '{"dedupe_key":"test-browser-uuid-aaaa-bbbb"}'
```

Expected: `{"success":true,"data":{"rally_count":1},"error":null}`. Repeat the same call — count stays at 1 (UNIQUE swallow). Different `dedupe_key` → 2.

---

### Task 6: useNominationCatalysts — extend types and payloads

**Files:**
- Modify: `hooks/useNominationCatalysts.ts`

- [ ] **Step 1: Replace the NominationCatalyst type and SocialLink export**

Find lines 1-14 (the imports + interface):

```ts
import useSWR from "swr";
import { getFEAccessToken } from "@/utils/auth";

export interface NominationCatalyst {
  id: string;
  podcast_id: string;
  x_handle: string;
  name: string;
  image_url: string | null;
  social_url: string | null;
  descriptor: string | null;
  display_order: number;
  created_at: string;
}
```

Replace with:

```ts
import useSWR from "swr";
import { getFEAccessToken } from "@/utils/auth";

export const SOCIAL_PLATFORMS = [
  "x",
  "linkedin",
  "instagram",
  "youtube",
  "threads",
  "facebook",
  "tiktok",
  "github",
  "website",
  "other",
] as const;

export type SocialPlatform = typeof SOCIAL_PLATFORMS[number];

export interface SocialLink {
  platform: SocialPlatform;
  url: string;
}

export interface NominationCatalyst {
  id: string;
  podcast_id: string;
  x_handle: string;
  name: string;
  image_url: string | null;
  social_url: string | null;
  social_links: SocialLink[];
  descriptor: string | null;
  comment: string | null;
  supported: boolean;
  support_proof_url: string | null;
  rally_count: number;
  display_order: number;
  created_at: string;
}
```

- [ ] **Step 2: Extend create/update payloads**

Find the `createCatalyst` arg type (around line 45-51):

```ts
  const createCatalyst = async (catalystData: {
    name: string;
    image_url?: string;
    social_url?: string;
    descriptor?: string;
    display_order?: number;
  }): Promise<NominationCatalyst> => {
```

Replace with:

```ts
  const createCatalyst = async (catalystData: {
    name: string;
    image_url?: string;
    social_url?: string;
    social_links?: SocialLink[];
    descriptor?: string;
    comment?: string;
    supported?: boolean;
    support_proof_url?: string;
    display_order?: number;
  }): Promise<NominationCatalyst> => {
```

Find the `updateCatalyst` arg type (around line 77-84):

```ts
  const updateCatalyst = async (catalystData: {
    id: string;
    name?: string;
    image_url?: string | null;
    social_url?: string | null;
    descriptor?: string | null;
    display_order?: number;
  }): Promise<NominationCatalyst> => {
```

Replace with:

```ts
  const updateCatalyst = async (catalystData: {
    id: string;
    name?: string;
    image_url?: string | null;
    social_url?: string | null;
    social_links?: SocialLink[];
    descriptor?: string | null;
    comment?: string | null;
    supported?: boolean;
    support_proof_url?: string | null;
    display_order?: number;
  }): Promise<NominationCatalyst> => {
```

The PUT body sent by the hook references `id`, but the API expects `catalyst_id`. Inspect the existing fetch body in `updateCatalyst` (around line 91-98). If it sends `{ id, ...rest }`, change to remap:

```ts
      body: JSON.stringify({ catalyst_id: catalystData.id, ...rest }),
```

where `rest` is built like:

```ts
    const { id, ...rest } = catalystData;
```

If the existing code already remaps correctly (or the API also accepts `id`), leave as-is. Verify by reading the file.

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit 2>&1 | grep "useNominationCatalysts" | head -10`
Expected: clean.

---

### Task 7: useCatalystRally hook + browser-id helper

**Files:**
- Create: `hooks/useCatalystRally.ts`
- Test: `hooks/__tests__/useCatalystRally.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { renderHook, act, waitFor } from "@testing-library/react";
import { useCatalystRally } from "../useCatalystRally";

const mockFetch = jest.fn();
global.fetch = mockFetch as any;

describe("useCatalystRally", () => {
  beforeEach(() => {
    mockFetch.mockReset();
    window.localStorage.clear();
  });

  it("posts a rally with a stable browser id and returns updated count", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { rally_count: 4 }, error: null }),
    });

    const { result } = renderHook(() =>
      useCatalystRally({
        podcastId: "pod-1",
        xHandle: "guest",
        catalystId: "cat-1",
      })
    );

    await act(async () => {
      await result.current.rally();
    });

    await waitFor(() => expect(result.current.rallyCount).toBe(4));

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/v2/podcasts/pod-1/nominations/guest/catalysts/cat-1/rally");
    const body = JSON.parse((init as RequestInit).body as string);
    expect(typeof body.dedupe_key).toBe("string");
    expect(body.dedupe_key.length).toBeGreaterThanOrEqual(8);

    // Subsequent rally reuses the same browser id (stable across calls).
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { rally_count: 4 }, error: null }),
    });
    await act(async () => {
      await result.current.rally();
    });
    const secondBody = JSON.parse((mockFetch.mock.calls[1][1] as RequestInit).body as string);
    expect(secondBody.dedupe_key).toBe(body.dedupe_key);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest hooks/__tests__/useCatalystRally.test.ts -v`
Expected: FAIL — "Cannot find module '../useCatalystRally'".

- [ ] **Step 3: Implement the hook**

```ts
import { useCallback, useState } from "react";

const BROWSER_ID_KEY = "dlogos_browser_id";

function getOrCreateBrowserId(): string {
  if (typeof window === "undefined") return "ssr-no-id";
  let id = window.localStorage.getItem(BROWSER_ID_KEY);
  if (!id) {
    id = (typeof crypto !== "undefined" && "randomUUID" in crypto)
      ? crypto.randomUUID()
      : `b-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(BROWSER_ID_KEY, id);
  }
  return id;
}

interface UseCatalystRallyArgs {
  podcastId: string;
  xHandle: string;
  catalystId: string;
  initialCount?: number;
}

export function useCatalystRally({
  podcastId,
  xHandle,
  catalystId,
  initialCount = 0,
}: UseCatalystRallyArgs) {
  const [rallyCount, setRallyCount] = useState<number>(initialCount);
  const [isRallying, setIsRallying] = useState(false);
  const [hasRallied, setHasRallied] = useState(false);

  const rally = useCallback(async () => {
    if (isRallying) return;
    setIsRallying(true);
    try {
      const dedupe_key = getOrCreateBrowserId();
      const handle = xHandle.replace(/^@/, "");
      const res = await fetch(
        `/api/v2/podcasts/${podcastId}/nominations/${handle}/catalysts/${catalystId}/rally`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dedupe_key }),
        }
      );
      if (!res.ok) {
        throw new Error("Failed to rally");
      }
      const json = await res.json();
      const next = json?.data?.rally_count;
      if (typeof next === "number") setRallyCount(next);
      setHasRallied(true);
    } finally {
      setIsRallying(false);
    }
  }, [podcastId, xHandle, catalystId, isRallying]);

  return { rallyCount, rally, isRallying, hasRallied };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest hooks/__tests__/useCatalystRally.test.ts -v`
Expected: PASS.

- [ ] **Step 5: Type-check + lint**

```bash
npx tsc --noEmit 2>&1 | grep "useCatalystRally" | head -5
npx eslint hooks/useCatalystRally.ts hooks/__tests__/useCatalystRally.test.ts
```

Expected: both clean.

---

### Task 8: NominationCatalystManager — add Comment + Supported + Proof URL fields

**Files:**
- Modify: `components/nomination/NominationCatalystManager.tsx`

- [ ] **Step 1: Add new state and effect mappings**

Find the state declarations (around line 45-54):

```ts
  const [name, setName] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [socialUrl, setSocialUrl] = useState("");
  const [descriptor, setDescriptor] = useState("");
```

Replace with:

```ts
  const [name, setName] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [socialUrl, setSocialUrl] = useState("");
  const [descriptor, setDescriptor] = useState("");
  const [comment, setComment] = useState("");
  const [supported, setSupported] = useState(false);
  const [supportProofUrl, setSupportProofUrl] = useState("");
  const [socialLinks, setSocialLinks] = useState<{ platform: string; url: string }[]>([]);
```

Find the `useEffect` syncing from `editingCatalyst` (around line 56-67):

```ts
  useEffect(() => {
    if (editingCatalyst) {
      setName(editingCatalyst.name);
      setImageUrl(editingCatalyst.image_url || "");
      setSocialUrl(editingCatalyst.social_url || "");
      setDescriptor(editingCatalyst.descriptor || "");
      setMode("form");
    } else {
      resetForm();
      setMode("list");
    }
  }, [editingCatalyst, isOpen]);
```

Replace with:

```ts
  useEffect(() => {
    if (editingCatalyst) {
      setName(editingCatalyst.name);
      setImageUrl(editingCatalyst.image_url || "");
      setSocialUrl(editingCatalyst.social_url || "");
      setDescriptor(editingCatalyst.descriptor || "");
      setComment(editingCatalyst.comment || "");
      setSupported(!!editingCatalyst.supported);
      setSupportProofUrl(editingCatalyst.support_proof_url || "");
      setSocialLinks(
        editingCatalyst.social_links && editingCatalyst.social_links.length > 0
          ? editingCatalyst.social_links.map((l) => ({ platform: l.platform, url: l.url }))
          : []
      );
      setMode("form");
    } else {
      resetForm();
      setMode("list");
    }
  }, [editingCatalyst, isOpen]);
```

Find `resetForm` (around line 69-74):

```ts
  const resetForm = () => {
    setName("");
    setImageUrl("");
    setSocialUrl("");
    setDescriptor("");
  };
```

Replace with:

```ts
  const resetForm = () => {
    setName("");
    setImageUrl("");
    setSocialUrl("");
    setDescriptor("");
    setComment("");
    setSupported(false);
    setSupportProofUrl("");
    setSocialLinks([]);
  };
```

- [ ] **Step 2: Update onCreate / onUpdate prop types and handleSubmit body**

The current props (lines 16-30) constrain `onCreate` and `onUpdate` to a narrow shape — these are already typed via the hook in Task 6, so they'll accept the new fields automatically. Update the `onCreate` and `onUpdate` interfaces in this component file to mirror the hook:

Find:

```ts
  onCreate: (data: {
    name: string;
    image_url?: string;
    social_url?: string;
    descriptor?: string;
    display_order?: number;
  }) => Promise<NominationCatalyst>;
  onUpdate: (data: {
    id: string;
    name?: string;
    image_url?: string | null;
    social_url?: string | null;
    descriptor?: string | null;
    display_order?: number;
  }) => Promise<NominationCatalyst>;
```

Replace with:

```ts
  onCreate: (data: {
    name: string;
    image_url?: string;
    social_url?: string;
    social_links?: { platform: string; url: string }[];
    descriptor?: string;
    comment?: string;
    supported?: boolean;
    support_proof_url?: string;
    display_order?: number;
  }) => Promise<NominationCatalyst>;
  onUpdate: (data: {
    id: string;
    name?: string;
    image_url?: string | null;
    social_url?: string | null;
    social_links?: { platform: string; url: string }[];
    descriptor?: string | null;
    comment?: string | null;
    supported?: boolean;
    support_proof_url?: string | null;
    display_order?: number;
  }) => Promise<NominationCatalyst>;
```

Find the create call inside `handleSubmit` (around line 110-116):

```ts
        await onCreate({
          name: name.trim(),
          image_url: imageUrl.trim() || undefined,
          social_url: socialUrl.trim() || undefined,
          descriptor: descriptor.trim() || undefined,
          display_order: nextOrder,
        });
```

Replace with:

```ts
        await onCreate({
          name: name.trim(),
          image_url: imageUrl.trim() || undefined,
          social_url: socialUrl.trim() || undefined,
          social_links: socialLinks
            .map((l) => ({ platform: l.platform, url: l.url.trim() }))
            .filter((l) => l.url.length > 0),
          descriptor: descriptor.trim() || undefined,
          comment: comment.trim() || undefined,
          supported,
          support_proof_url: supported ? supportProofUrl.trim() || undefined : undefined,
          display_order: nextOrder,
        });
```

Find the update call (around line 94-100):

```ts
        await onUpdate({
          id: editingCatalyst.id,
          name: name.trim(),
          image_url: imageUrl.trim() || null,
          social_url: socialUrl.trim() || null,
          descriptor: descriptor.trim() || null,
        });
```

Replace with:

```ts
        await onUpdate({
          id: editingCatalyst.id,
          name: name.trim(),
          image_url: imageUrl.trim() || null,
          social_url: socialUrl.trim() || null,
          social_links: socialLinks
            .map((l) => ({ platform: l.platform, url: l.url.trim() }))
            .filter((l) => l.url.length > 0),
          descriptor: descriptor.trim() || null,
          comment: comment.trim() || null,
          supported,
          support_proof_url: supported ? supportProofUrl.trim() || null : null,
        });
```

- [ ] **Step 3: Add the new form fields in JSX (Comment, Social Links list, Supported, Proof URL)**

Find the existing Descriptor block in the form (around line 266-282):

```tsx
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="catalyst-descriptor">Descriptor (optional)</Label>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {descriptor.length}/500
                  </span>
                </div>
                <Textarea
                  id="catalyst-descriptor"
                  placeholder="e.g., Journalist, Immigration attorney — or a longer note on why they matter"
                  value={descriptor}
                  onChange={(e) => setDescriptor(e.target.value)}
                  disabled={isSubmitting}
                  maxLength={500}
                  rows={3}
                />
              </div>
```

Immediately AFTER this block, insert:

```tsx
              {/* Why this catalyst (long-form admin context) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="catalyst-comment">Why this catalyst (optional)</Label>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {comment.length}/2000
                  </span>
                </div>
                <Textarea
                  id="catalyst-comment"
                  placeholder={`Why ${name.trim() || "this person"} would be a great catalyst...`}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  disabled={isSubmitting}
                  maxLength={2000}
                  rows={4}
                />
              </div>

              {/* Social links (multi) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Social links (optional)</Label>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {socialLinks.length}/6
                  </span>
                </div>
                <div className="space-y-2">
                  {socialLinks.map((link, idx) => (
                    <div key={idx} className="flex gap-2 items-center">
                      <select
                        value={link.platform}
                        onChange={(e) => {
                          const next = [...socialLinks];
                          next[idx] = { ...next[idx], platform: e.target.value };
                          setSocialLinks(next);
                        }}
                        disabled={isSubmitting}
                        className="rounded-md border border-input bg-transparent px-2 py-2 text-sm"
                      >
                        <option value="x">X (Twitter)</option>
                        <option value="linkedin">LinkedIn</option>
                        <option value="instagram">Instagram</option>
                        <option value="youtube">YouTube</option>
                        <option value="threads">Threads</option>
                        <option value="facebook">Facebook</option>
                        <option value="tiktok">TikTok</option>
                        <option value="github">GitHub</option>
                        <option value="website">Website</option>
                        <option value="other">Other</option>
                      </select>
                      <Input
                        type="url"
                        placeholder="https://..."
                        value={link.url}
                        onChange={(e) => {
                          const next = [...socialLinks];
                          next[idx] = { ...next[idx], url: e.target.value };
                          setSocialLinks(next);
                        }}
                        disabled={isSubmitting}
                        className="flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => setSocialLinks(socialLinks.filter((_, i) => i !== idx))}
                        disabled={isSubmitting}
                        className="p-2 text-gray-400 hover:text-red-500"
                        aria-label="Remove social link"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSocialLinks([...socialLinks, { platform: "x", url: "" }])}
                    disabled={isSubmitting || socialLinks.length >= 6}
                    className="gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    Add another
                  </Button>
                </div>
              </div>

              {/* Supported flag + proof URL */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={supported}
                    onChange={(e) => setSupported(e.target.checked)}
                    disabled={isSubmitting}
                    className="rounded border-gray-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span className="text-sm text-gray-900 dark:text-white">
                    This catalyst has helped support the nomination
                  </span>
                </label>
                {supported && (
                  <div className="space-y-2 pl-6">
                    <Label htmlFor="catalyst-proof-url">
                      Link to tweet, post, or article (optional)
                    </Label>
                    <Input
                      id="catalyst-proof-url"
                      type="url"
                      placeholder="https://x.com/.../status/..."
                      value={supportProofUrl}
                      onChange={(e) => setSupportProofUrl(e.target.value)}
                      disabled={isSubmitting}
                    />
                  </div>
                )}
              </div>
```

- [ ] **Step 4: Type-check + lint**

```bash
npx tsc --noEmit 2>&1 | grep "NominationCatalystManager" | head -10
npx eslint components/nomination/NominationCatalystManager.tsx
```

Expected: both clean.

- [ ] **Step 5: Manual smoke-test the manager modal**

Start dev server: `npm run dev`. Visit a guest page as admin. Open Add Catalyst.

Verify:
1. New "Why this catalyst" textarea is visible with placeholder mentioning the typed name.
2. "Add another" button adds a social link row up to 6, then disables.
3. Selecting a platform and entering a URL persists when toggling between create/edit.
4. The "Mark as supported" checkbox reveals the proof URL field below it.
5. Submitting saves and the modal closes.
6. Re-opening edit mode prefills all new fields.

---

### Task 9: Run all hook + component tests + commit Phase 2

- [ ] **Step 1: Run the test suite for the touched areas**

```bash
npx jest hooks/__tests__/useCatalystRally.test.ts hooks/__tests__/useExploreFeaturedNominations.test.ts -v
```

Expected: all green.

- [ ] **Step 2: Full type-check + lint + build**

```bash
npx tsc --noEmit
npx eslint . --quiet
npm run build
```

Expected: tsc clean, eslint clean, build succeeds.

- [ ] **Step 3: Commit Phase 2**

```bash
git add \
  supabase/migrations/20260415190000_extend_nomination_catalysts.sql \
  pages/api/v2/podcasts/\[id\]/nominations/\[xHandle\]/catalysts.ts \
  pages/api/v2/podcasts/\[id\]/nominations/\[xHandle\]/catalysts/\[catalystId\]/rally.ts \
  hooks/useNominationCatalysts.ts \
  hooks/useCatalystRally.ts \
  hooks/__tests__/useCatalystRally.test.ts \
  components/nomination/NominationCatalystManager.tsx
git commit -m "$(cat <<'EOF'
feat(catalysts): comment, multi-socials, supported flag, rally endpoint

Adds nomination_catalysts columns (comment, social_links JSONB,
supported, support_proof_url) plus a nomination_catalyst_rallies
dedupe table. The catalysts API persists/returns the new fields with
backward-compatible normalization of legacy social_url, sorts by
supported-first, and exposes a rally_count per catalyst. A new
public POST .../catalysts/[catalystId]/rally endpoint records one
rally per browser id (UNIQUE conflict swallowed). The admin manager
modal grows fields for "Why this catalyst", multi-platform social
links (max 6), supported toggle, and proof URL.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Phase 3 — Display behaviors

### Task 10: NominationCatalystsSection — Supported badge, multi-icon row, expander, rally button, view-support link

**Files:**
- Modify: `components/nomination/NominationCatalystsSection.tsx`

- [ ] **Step 1: Add helper for platform → icon and rally message**

Replace the `getSocialPlatform` and `SocialIcon` block (lines 25-48) with this expanded version:

```tsx
import { CheckCircle2, ChevronDown, ChevronUp, Megaphone, Globe } from "lucide-react";
import { useCatalystRally } from "@/hooks/useCatalystRally";
import type { SocialPlatform, SocialLink } from "@/hooks/useNominationCatalysts";

function platformIcon(platform: SocialPlatform): React.ReactNode {
  // X (Twitter)
  if (platform === "x") return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
  if (platform === "linkedin") return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </svg>
  );
  if (platform === "instagram") return <span className="text-base">📸</span>;
  if (platform === "youtube") return <span className="text-base">▶️</span>;
  if (platform === "threads") return <span className="text-base">@</span>;
  if (platform === "facebook") return <span className="text-base">f</span>;
  if (platform === "tiktok") return <span className="text-base">🎵</span>;
  if (platform === "github") return <span className="text-base">⌥</span>;
  return <Globe className="w-4 h-4" />;
}

function buildRallyMessage(args: {
  catalystName: string;
  catalystXHandle: string | null;
  guestXHandle?: string | null;
  nominationUrl: string;
}): string {
  const guest = args.guestXHandle ? `@${args.guestXHandle.replace(/^@/, "")}` : "this guest";
  const at = args.catalystXHandle ? `Hey @${args.catalystXHandle.replace(/^@/, "")},` : `Hey ${args.catalystName},`;
  return `${at} would love to hear ${guest} on the dLogos podcast. Help amplify? ${args.nominationUrl}`;
}

function pickRallyTarget(socialLinks: SocialLink[]): { platform: SocialPlatform; url: string; xHandle: string | null } | null {
  if (socialLinks.length === 0) return null;
  const x = socialLinks.find((l) => l.platform === "x");
  if (x) {
    const handle = x.url.replace(/\/+$/, "").split("/").pop() || null;
    return { platform: "x", url: x.url, xHandle: handle };
  }
  const li = socialLinks.find((l) => l.platform === "linkedin");
  if (li) return { platform: "linkedin", url: li.url, xHandle: null };
  return { platform: socialLinks[0].platform, url: socialLinks[0].url, xHandle: null };
}
```

Place these helpers **above** `CatalystCard`. Remove the old `getSocialPlatform` + `SocialIcon` definitions if they conflict.

- [ ] **Step 2: Extend CatalystCard props**

Find the existing `CatalystCardProps` interface and `CatalystCard` (around lines 51-129) and replace the entire block with:

```tsx
interface CatalystCardProps {
  catalyst: NominationCatalyst;
  isAdmin?: boolean;
  onEdit?: () => void;
  podcastId: string;
  xHandle: string;
  guestXHandle?: string | null;
}

function CatalystCard({ catalyst, isAdmin, onEdit, podcastId, xHandle, guestXHandle }: CatalystCardProps) {
  const initial = catalyst.name.charAt(0).toUpperCase();
  const [expanded, setExpanded] = useState(false);
  const { rallyCount, rally, isRallying, hasRallied } = useCatalystRally({
    podcastId,
    xHandle,
    catalystId: catalyst.id,
    initialCount: catalyst.rally_count ?? 0,
  });

  const firstName = catalyst.name.split(" ")[0];
  const target = pickRallyTarget(catalyst.social_links);
  const nominationUrl = typeof window !== "undefined" ? window.location.href.split("?")[0] : "";

  const handleRally = async () => {
    if (target) {
      const message = buildRallyMessage({
        catalystName: catalyst.name,
        catalystXHandle: target.xHandle,
        guestXHandle,
        nominationUrl,
      });
      if (target.platform === "x") {
        const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(message)}`;
        window.open(url, "_blank", "noopener,noreferrer");
      } else {
        try {
          await navigator.clipboard.writeText(message);
        } catch {
          // ignore clipboard errors
        }
        window.open(target.url, "_blank", "noopener,noreferrer");
      }
    }
    void rally();
  };

  return (
    <div className="flex flex-col items-center text-center p-4 group relative rounded-xl hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-colors">
      {isAdmin && onEdit && (
        <button
          onClick={onEdit}
          className="absolute top-2 right-2 p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 opacity-0 group-hover:opacity-100 transition-opacity"
          title="Edit catalyst"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
      )}

      {catalyst.supported && (
        <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300 text-[10px] font-medium">
          <CheckCircle2 className="w-3 h-3" />
          Supported
        </span>
      )}

      {/* Avatar with teal gradient ring */}
      <div className="relative mb-3">
        <div className="rounded-full p-[3px]" style={{ background: "linear-gradient(135deg, #2DD4BF, #22D3EE, #34D399)" }}>
          <div className="rounded-full p-[4px] bg-white dark:bg-[#090909]">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gray-100 dark:bg-dld-white/10 flex items-center justify-center overflow-hidden">
              {catalyst.image_url ? (
                <img src={catalyst.image_url} alt={catalyst.name} className="w-full h-full object-cover" />
              ) : (
                <span className="text-xl sm:text-2xl font-bold text-teal-600 dark:text-teal-400">{initial}</span>
              )}
            </div>
          </div>
        </div>
      </div>

      <h3 className="font-author font-semibold text-gray-900 dark:text-white text-sm sm:text-base">
        {catalyst.name}
      </h3>

      {catalyst.descriptor && (
        <p className="font-dm-sans text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-0.5">
          {catalyst.descriptor}
        </p>
      )}

      {catalyst.comment && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-2 inline-flex items-center gap-1 text-xs text-teal-600 dark:text-teal-400 hover:underline"
        >
          {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          Why {firstName} would be a great catalyst
        </button>
      )}
      {catalyst.comment && expanded && (
        <p className="mt-2 text-xs text-gray-600 dark:text-gray-300 whitespace-pre-wrap text-left">
          {catalyst.comment}
        </p>
      )}

      {catalyst.social_links.length > 0 && (
        <div className="mt-3 flex items-center gap-2">
          {catalyst.social_links.map((link, idx) => (
            <a
              key={idx}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1.5 text-gray-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors"
              title={`${link.platform}`}
            >
              {platformIcon(link.platform)}
            </a>
          ))}
        </div>
      )}

      {target && (
        <div className="mt-3 w-full">
          <Button
            size="sm"
            onClick={handleRally}
            disabled={isRallying}
            className="w-full gap-1 bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-600 hover:to-cyan-600 text-white border-0"
          >
            <Megaphone className="w-3.5 h-3.5" />
            {hasRallied ? `Rallied ${firstName}` : `Rally ${firstName}`}
          </Button>
          {rallyCount >= 3 && (
            <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
              {rallyCount} fans rallied
            </p>
          )}
        </div>
      )}

      {catalyst.supported && catalyst.support_proof_url && (
        <a
          href={catalyst.support_proof_url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 text-xs text-teal-600 dark:text-teal-400 hover:underline"
        >
          View support →
        </a>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Pass podcastId / xHandle / guestXHandle to each CatalystCard**

Find the grid (around line 252-264):

```tsx
      {catalysts.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 sm:gap-4">
          {catalysts.map((catalyst) => (
            <CatalystCard
              key={catalyst.id}
              catalyst={catalyst}
              isAdmin={isAdmin}
              onEdit={() => handleEditCatalyst(catalyst)}
            />
          ))}
        </div>
      )}
```

Replace with:

```tsx
      {catalysts.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 sm:gap-4">
          {catalysts.map((catalyst) => (
            <CatalystCard
              key={catalyst.id}
              catalyst={catalyst}
              isAdmin={isAdmin}
              onEdit={() => handleEditCatalyst(catalyst)}
              podcastId={podcastId}
              xHandle={xHandle}
              guestXHandle={xHandle}
            />
          ))}
        </div>
      )}
```

(Note: `xHandle` is the guest's X handle here — they're the same value, hence reused as `guestXHandle`.)

- [ ] **Step 4: Type-check + lint**

```bash
npx tsc --noEmit 2>&1 | grep "NominationCatalystsSection" | head -10
npx eslint components/nomination/NominationCatalystsSection.tsx
```

Expected: both clean.

- [ ] **Step 5: Manual smoke-test the public guest page**

Start `npm run dev` if not already running. Visit a guest page with at least one catalyst.

Verify:
1. Supported KCs appear before unsupported ones in the grid.
2. Supported KCs show the teal "Supported ✓" pill.
3. Each social link platform icon is rendered as a separate clickable link.
4. The "Why X would be a great catalyst" expander is hidden when comment is empty, expands inline when present.
5. Rally button opens X intent with the expected pre-filled message (no em dash, includes the nomination URL) when KC has an X handle.
6. After rallying, the fans-rallied count appears once it crosses 3.
7. "View support →" link appears only when both supported and proof URL are set.

---

### Task 11: NominationSignedCard — filter "Led by" to supported catalysts only

**Files:**
- Modify: `components/nomination/NominationSignedCard.tsx`

- [ ] **Step 1: Locate the catalysts prop usage**

Run: `grep -n "catalysts" components/nomination/NominationSignedCard.tsx | head -20`
Expected: the prop destructure near the top, plus the "Led by" block around lines 95-136.

- [ ] **Step 2: Filter the catalysts list before render**

Find the "Led by" block (line 96):

```tsx
          {/* Led by catalysts with avatars */}
          {catalysts.length > 0 && (
            <button
              onClick={onCatalystsClick}
              className="flex items-center gap-2 group mb-2"
            >
              {/* Avatars */}
              <div className="flex -space-x-1.5">
                {catalysts.map((catalyst, index) => (
```

Just **above** this block, add:

```tsx
          {/* Show "Led by" only for catalysts the admin has marked as supported. */}
          {(() => {
            const supportedCatalysts = catalysts.filter((c) => c.supported);
            if (supportedCatalysts.length === 0) return null;
            return (
```

…and replace `catalysts.length > 0 && (` with the same opening parenthesis chain (the IIFE returning JSX). Specifically, the resulting structure should be:

```tsx
          {(() => {
            const supportedCatalysts = catalysts.filter((c) => c.supported);
            if (supportedCatalysts.length === 0) return null;
            return (
              <button
                onClick={onCatalystsClick}
                className="flex items-center gap-2 group mb-2"
              >
                <div className="flex -space-x-1.5">
                  {supportedCatalysts.map((catalyst, index) => (
                    <div
                      key={catalyst.id}
                      className="w-6 h-6 rounded-full border-2 border-white dark:border-[#090909] overflow-hidden bg-gradient-to-br from-teal-50 to-cyan-50 dark:from-teal-900/50 dark:to-cyan-900/50 flex items-center justify-center"
                      style={{ zIndex: supportedCatalysts.length - index }}
                    >
                      {catalyst.image_url ? (
                        <img
                          src={catalyst.image_url}
                          alt={catalyst.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-[10px] font-bold text-teal-600 dark:text-teal-400">
                          {catalyst.name.charAt(0)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                <span className="text-xs text-gray-500 dark:text-gray-400 group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors">
                  Led by{" "}
                  <span className="text-gray-700 dark:text-gray-300">
                    {(() => {
                      const names = supportedCatalysts.map((c) => c.name.split(" ")[0]);
                      if (names.length === 1) return names[0];
                      if (names.length === 2) return `${names[0]} and ${names[1]}`;
                      return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
                    })()}
                  </span>
                </span>
              </button>
            );
          })()}
```

Replace the entire original "Led by" block with this version.

- [ ] **Step 3: Update the conditional padding logic**

The CardContent conditional `${catalysts.length > 0 ? "pt-4" : "pt-6"}` (line 94) must also use the supported filter. Replace it with:

```tsx
        <CardContent className={`px-4 pb-5 ${catalysts.some((c) => c.supported) ? "pt-4" : "pt-6"}`}>
```

- [ ] **Step 4: Type-check + lint**

```bash
npx tsc --noEmit 2>&1 | grep "NominationSignedCard" | head -10
npx eslint components/nomination/NominationSignedCard.tsx
```

Expected: both clean.

- [ ] **Step 5: Manual verify**

On a guest page:
1. With no supported catalysts → "Led by" line is hidden entirely; card padding falls back to `pt-6`.
2. Mark a catalyst as supported via admin manager → "Led by" appears with only that name.
3. Mark all as supported → all show in "Led by".

---

### Task 12: Run full validation + commit Phase 3

- [ ] **Step 1: Full validation gate**

```bash
npx tsc --noEmit
npx eslint . --quiet
npx jest hooks/__tests__/useCatalystRally.test.ts -v
npm run build
```

Expected: all clean / passing.

- [ ] **Step 2: Commit Phase 3**

```bash
git add \
  components/nomination/NominationCatalystsSection.tsx \
  components/nomination/NominationSignedCard.tsx
git commit -m "$(cat <<'EOF'
feat(catalysts): supported-first sort, rally CTA, supported-only "Led by"

Public KC cards now show a Supported pill, an inline "Why X would be
a great catalyst" expander, a row of platform icons for each entry in
social_links, and a Rally button that opens an X intent (or the first
social URL with copied message) and posts to the rally endpoint. The
fan-rallied count appears once it reaches 3. The "Led by" line in the
signed card now filters to supported catalysts only and hides if none.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Self-Review Notes

- **Spec coverage:** Every spec section maps to a task — Phase 1 bugs to Task 1, schema to Task 2, API extensions to Tasks 3-5, hooks to Tasks 6-7, admin manager to Task 8, sort/badge/expand/rally/proof to Task 10, "Led by" filter to Task 11.
- **Type consistency:** `SocialLink`/`SocialPlatform` defined once in `useNominationCatalysts.ts` and re-exported; the API duplicates the platform list (a small pragma — kept narrow to avoid backend imports of frontend types).
- **No placeholders:** All code blocks are concrete; the only deliberate hand-wave is the "find the existing block" wording, paired with explicit excerpts the engineer can grep for.
- **Backward compat:** Legacy `social_url` rows produce a one-item `social_links` list at read time; no data migration required.
- **Commit boundaries:** Three commits — one per phase — matching the user's "commit at logical phase boundaries" preference.
