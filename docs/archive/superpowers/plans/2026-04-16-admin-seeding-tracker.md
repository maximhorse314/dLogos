# Admin Seeding Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a new **Seeding** tab to the admin dashboard that shows a compact, searchable, recency-sorted table of pages admins have touched (podcasts, nominations, speakers) with a dot-grid checklist of which sections have content.

**Architecture:** One Postgres RPC (`get_admin_seeding_overview`) aggregates section-seeded flags + last-seeded timestamps across three page types from existing tables — no new tables. One admin-only API route calls the RPC. One admin component renders the table with SWR, a debounced search input, type filter tabs, and dot-grid rows. Section metadata lives in a single TS constant that must be updated (alongside the RPC) whenever a new seedable section ships; a CLAUDE.md rule enforces this.

**Tech Stack:** Next.js Pages Router, TypeScript, Supabase (Postgres + service-role client), SWR, TailwindCSS, Radix UI/ShadCN, Storybook (`@storybook/nextjs`), Playwright (for smoke verification against `localhost:3100`).

**Spec:** `docs/superpowers/specs/2026-04-15-admin-seeding-tracker-design.md`

---

## File Structure

**Create:**
- `components/admin/seedingTracker/sections.ts` — TS constant mapping page type → section metadata (source of truth for the checklist)
- `components/admin/seedingTracker/types.ts` — shared TS types (`SeedingOverviewRow`, `PageType`, `SectionKey`)
- `components/admin/seedingTracker/SectionDots.tsx` — renders the row of colored dots + fraction
- `components/admin/seedingTracker/SeedingTrackerRow.tsx` — one table row (image, name, type badge, dots, last seeded)
- `components/admin/SeedingTrackerSection.tsx` — top-level section (search, type tabs, SWR wiring, list rendering)
- `components/admin/SeedingTrackerSection.stories.tsx` — Storybook story with mocked states
- `hooks/useAdminSeedingOverview.ts` — SWR hook
- `pages/api/v2/admin/seeding-overview.ts` — admin-gated API route
- `supabase/migrations/20260416000000_admin_seeding_overview_rpc.sql` — migration creating the RPC

**Modify:**
- `pages/admin/index.tsx` — register the new tab in mobile + desktop tab markup
- `CLAUDE.md` — add a maintenance rule under **Key Patterns**

---

## Task 1: Define section metadata and TS types

**Files:**
- Create: `components/admin/seedingTracker/types.ts`
- Create: `components/admin/seedingTracker/sections.ts`

- [ ] **Step 1: Create the shared types file**

```ts
// components/admin/seedingTracker/types.ts
export type PageType = "podcast" | "nomination" | "speaker";

export interface SeedingOverviewRow {
  page_id: string;
  page_type: PageType;
  name: string;
  subtitle: string;
  image_url: string | null;
  href: string;
  section_flags: Record<string, boolean>;
  sections_seeded: number;
  sections_total: number;
  last_seeded_at: string | null;
}

export interface SeedingOverviewResponse {
  rows: SeedingOverviewRow[];
  total: number;
}

export interface SectionMeta {
  key: string;
  label: string;
}
```

- [ ] **Step 2: Create the sections constant**

```ts
// components/admin/seedingTracker/sections.ts
import type { PageType, SectionMeta } from "./types";

/**
 * Source of truth for which sections appear in the admin Seeding Tracker
 * per page type. When adding a new seedable section, update this file AND
 * add a matching flag computation to the get_admin_seeding_overview RPC
 * (see CLAUDE.md → Admin Seeding Tracker).
 */
export const SEEDING_SECTIONS: Record<PageType, readonly SectionMeta[]> = {
  podcast: [
    { key: "categories",   label: "Categories" },
    { key: "social_links", label: "Social Links" },
    { key: "similar_pods", label: "Similar Podcasts" },
    { key: "clips",        label: "Clips" },
    { key: "deep_dives",   label: "Deep Dives" },
  ],
  nomination: [
    { key: "why_this_matters", label: "Why This Matters" },
    { key: "topics",           label: "Topics & Questions" },
    { key: "comments",         label: "Comments" },
    { key: "updates",          label: "Updates" },
    { key: "catalysts",        label: "Key Catalysts" },
  ],
  speaker: [
    { key: "bio",            label: "Bio" },
    { key: "embedded_media", label: "Embedded Media" },
  ],
} as const;

export function getSectionsFor(pageType: PageType): readonly SectionMeta[] {
  return SEEDING_SECTIONS[pageType];
}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 4: Commit**

```bash
git add components/admin/seedingTracker/types.ts components/admin/seedingTracker/sections.ts
git commit -m "feat(admin): seeding tracker section metadata + types"
```

---

## Task 2: Write the Postgres RPC migration

**Files:**
- Create: `supabase/migrations/20260416000000_admin_seeding_overview_rpc.sql`

**Context:** Data lives in the following tables. Confirm the column names by reading each migration before writing the SQL:
- `podcasts` — `id`, `name`, `slug`, `image_url`, `categories TEXT[]`, `social_links JSONB`, `page_config JSONB` (contains `similar_pods`), `updated_at`
- `podcast_embedded_media` — `podcast_id`, `x_handle`, `asset_type` (`'media' | 'link'`), `show_on_podcast`, `show_on_speaker`, `show_on_nomination`, `created_at`
- `podcast_nomination_metadata` — `podcast_id`, `x_handle`, `why_this_matters TEXT`, `updated_at`
- `topics` — `nomination_id`, `podcast_id`, `speaker_x_handle`, `created_at`, `seeded_at` (nullable)
- `topic_comments` — `topic_id`, `author_id`, `created_at`, `seeded_at`
- `nomination_updates` — `podcast_id`, `x_handle`, `created_at`, `seeded_at`
- `nomination_catalysts` — `podcast_id`, `x_handle`, `created_at`, `seeded_at`
- `profiles` — `id`, `first_name`, `last_name`, `username`, `x_handle`, `image_url`, `bio`, `updated_at`

- [ ] **Step 1: Create the migration file**

```sql
-- supabase/migrations/20260416000000_admin_seeding_overview_rpc.sql
-- Admin Seeding Tracker: single RPC aggregating section-seeded status across
-- podcast pages, nomination/guest pages, and speaker profiles. No new table.

BEGIN;

DROP FUNCTION IF EXISTS public.get_admin_seeding_overview(TEXT, TEXT, INT, INT);

CREATE OR REPLACE FUNCTION public.get_admin_seeding_overview(
  p_type   TEXT DEFAULT 'all',
  p_search TEXT DEFAULT NULL,
  p_limit  INT  DEFAULT 50,
  p_offset INT  DEFAULT 0
)
RETURNS TABLE (
  page_id          UUID,
  page_type        TEXT,
  name             TEXT,
  subtitle         TEXT,
  image_url        TEXT,
  href             TEXT,
  section_flags    JSONB,
  sections_seeded  INT,
  sections_total   INT,
  last_seeded_at   TIMESTAMPTZ,
  total_count      BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_search TEXT := CASE
    WHEN p_search IS NULL OR LENGTH(TRIM(p_search)) = 0 THEN NULL
    ELSE '%' || LOWER(TRIM(p_search)) || '%'
  END;
  v_type TEXT := LOWER(COALESCE(p_type, 'all'));
BEGIN
  RETURN QUERY
  WITH
  -- ========== PODCAST PAGES ==========
  podcast_clip_ts AS (
    SELECT m.podcast_id, MAX(m.created_at) AS max_created_at
    FROM public.podcast_embedded_media m
    WHERE m.show_on_podcast = TRUE AND m.asset_type = 'media'
    GROUP BY m.podcast_id
  ),
  podcast_link_ts AS (
    SELECT m.podcast_id, MAX(m.created_at) AS max_created_at
    FROM public.podcast_embedded_media m
    WHERE m.show_on_podcast = TRUE AND m.asset_type = 'link'
    GROUP BY m.podcast_id
  ),
  podcast_rows AS (
    SELECT
      p.id AS page_id,
      'podcast'::TEXT AS page_type,
      p.name AS name,
      COALESCE(p.slug, '')::TEXT AS subtitle,
      p.image_url AS image_url,
      ('/podcasts/' || p.slug)::TEXT AS href,
      -- Flags
      (COALESCE(array_length(p.categories, 1), 0) > 0) AS f_categories,
      (COALESCE(jsonb_array_length(p.social_links), 0) > 0) AS f_social_links,
      (COALESCE(jsonb_array_length(p.page_config->'similar_pods'), 0) > 0) AS f_similar_pods,
      (pct.max_created_at IS NOT NULL) AS f_clips,
      (plt.max_created_at IS NOT NULL) AS f_deep_dives,
      -- Recency sources
      p.updated_at AS parent_updated_at,
      pct.max_created_at AS clips_ts,
      plt.max_created_at AS links_ts
    FROM public.podcasts p
    LEFT JOIN podcast_clip_ts pct ON pct.podcast_id = p.id
    LEFT JOIN podcast_link_ts plt ON plt.podcast_id = p.id
  ),
  podcast_shaped AS (
    SELECT
      pr.page_id,
      pr.page_type,
      pr.name,
      pr.subtitle,
      pr.image_url,
      pr.href,
      jsonb_build_object(
        'categories',   pr.f_categories,
        'social_links', pr.f_social_links,
        'similar_pods', pr.f_similar_pods,
        'clips',        pr.f_clips,
        'deep_dives',   pr.f_deep_dives
      ) AS section_flags,
      (
        (pr.f_categories)::INT +
        (pr.f_social_links)::INT +
        (pr.f_similar_pods)::INT +
        (pr.f_clips)::INT +
        (pr.f_deep_dives)::INT
      ) AS sections_seeded,
      5 AS sections_total,
      GREATEST(
        CASE
          WHEN pr.f_categories OR pr.f_social_links OR pr.f_similar_pods
            THEN pr.parent_updated_at
        END,
        pr.clips_ts,
        pr.links_ts
      ) AS last_seeded_at
    FROM podcast_rows pr
  ),

  -- ========== NOMINATION / GUEST PAGES ==========
  -- A nomination is keyed by (podcast_id, x_handle). Presence of any seeded
  -- section on that pair means the nomination page has been touched.
  nomination_keys AS (
    SELECT podcast_id, x_handle FROM public.podcast_nomination_metadata
    UNION
    SELECT podcast_id, speaker_x_handle AS x_handle FROM public.topics
      WHERE podcast_id IS NOT NULL AND speaker_x_handle IS NOT NULL
    UNION
    SELECT podcast_id, x_handle FROM public.nomination_updates
    UNION
    SELECT podcast_id, x_handle FROM public.nomination_catalysts
    UNION
    SELECT m.podcast_id, m.x_handle
      FROM public.podcast_embedded_media m
      WHERE m.show_on_nomination = TRUE
  ),
  nomination_wtm AS (
    SELECT
      nm.podcast_id, nm.x_handle,
      (nm.why_this_matters IS NOT NULL AND LENGTH(TRIM(nm.why_this_matters)) > 0) AS has_wtm,
      nm.updated_at AS ts
    FROM public.podcast_nomination_metadata nm
  ),
  nomination_topics_ts AS (
    SELECT t.podcast_id, t.speaker_x_handle AS x_handle,
           MAX(COALESCE(t.seeded_at, t.created_at)) AS ts
    FROM public.topics t
    WHERE t.podcast_id IS NOT NULL AND t.speaker_x_handle IS NOT NULL
    GROUP BY t.podcast_id, t.speaker_x_handle
  ),
  nomination_comments_ts AS (
    SELECT t.podcast_id, t.speaker_x_handle AS x_handle,
           MAX(COALESCE(tc.seeded_at, tc.created_at)) AS ts
    FROM public.topic_comments tc
    JOIN public.topics t ON t.id = tc.topic_id
    WHERE t.podcast_id IS NOT NULL AND t.speaker_x_handle IS NOT NULL
    GROUP BY t.podcast_id, t.speaker_x_handle
  ),
  nomination_updates_ts AS (
    SELECT u.podcast_id, u.x_handle,
           MAX(COALESCE(u.seeded_at, u.created_at)) AS ts
    FROM public.nomination_updates u
    GROUP BY u.podcast_id, u.x_handle
  ),
  nomination_catalysts_ts AS (
    SELECT c.podcast_id, c.x_handle,
           MAX(COALESCE(c.seeded_at, c.created_at)) AS ts
    FROM public.nomination_catalysts c
    GROUP BY c.podcast_id, c.x_handle
  ),
  nomination_rows AS (
    SELECT
      nk.podcast_id,
      nk.x_handle,
      -- Denormalize identity from reserved_profiles / profiles for display
      COALESCE(rp.display_name, rp.x_handle, nk.x_handle)::TEXT AS display_name,
      COALESCE(rp.image_url, pr.image_url) AS image_url,
      p.name AS podcast_name,
      p.slug AS podcast_slug,
      (COALESCE(nw.has_wtm, FALSE)) AS f_wtm,
      (nt.ts IS NOT NULL) AS f_topics,
      (nc.ts IS NOT NULL) AS f_comments,
      (nu.ts IS NOT NULL) AS f_updates,
      (ncat.ts IS NOT NULL) AS f_catalysts,
      GREATEST(
        CASE WHEN COALESCE(nw.has_wtm, FALSE) THEN nw.ts END,
        nt.ts, nc.ts, nu.ts, ncat.ts
      ) AS last_seeded_at
    FROM nomination_keys nk
    JOIN public.podcasts p ON p.id = nk.podcast_id
    LEFT JOIN public.reserved_profiles rp ON rp.x_handle = nk.x_handle
    LEFT JOIN public.profiles pr ON pr.x_handle = nk.x_handle
    LEFT JOIN nomination_wtm           nw   ON nw.podcast_id   = nk.podcast_id AND nw.x_handle   = nk.x_handle
    LEFT JOIN nomination_topics_ts     nt   ON nt.podcast_id   = nk.podcast_id AND nt.x_handle   = nk.x_handle
    LEFT JOIN nomination_comments_ts   nc   ON nc.podcast_id   = nk.podcast_id AND nc.x_handle   = nk.x_handle
    LEFT JOIN nomination_updates_ts    nu   ON nu.podcast_id   = nk.podcast_id AND nu.x_handle   = nk.x_handle
    LEFT JOIN nomination_catalysts_ts  ncat ON ncat.podcast_id = nk.podcast_id AND ncat.x_handle = nk.x_handle
  ),
  nomination_shaped AS (
    SELECT
      -- Synthetic deterministic page_id so the FE can key rows
      md5(nr.podcast_id::text || '::' || nr.x_handle)::uuid AS page_id,
      'nomination'::TEXT AS page_type,
      (nr.podcast_name || ' × ' || nr.display_name)::TEXT AS name,
      ('@' || REGEXP_REPLACE(nr.x_handle, '^@', ''))::TEXT AS subtitle,
      nr.image_url AS image_url,
      ('/podcasts/' || nr.podcast_slug || '/guests/' || REGEXP_REPLACE(nr.x_handle, '^@', ''))::TEXT AS href,
      jsonb_build_object(
        'why_this_matters', nr.f_wtm,
        'topics',           nr.f_topics,
        'comments',         nr.f_comments,
        'updates',          nr.f_updates,
        'catalysts',        nr.f_catalysts
      ) AS section_flags,
      (
        (nr.f_wtm)::INT + (nr.f_topics)::INT + (nr.f_comments)::INT +
        (nr.f_updates)::INT + (nr.f_catalysts)::INT
      ) AS sections_seeded,
      5 AS sections_total,
      nr.last_seeded_at
    FROM nomination_rows nr
  ),

  -- ========== SPEAKER PROFILES ==========
  speaker_media_ts AS (
    SELECT m.x_handle, MAX(m.created_at) AS ts
    FROM public.podcast_embedded_media m
    WHERE m.show_on_speaker = TRUE AND m.x_handle IS NOT NULL
    GROUP BY m.x_handle
  ),
  speaker_rows AS (
    SELECT
      pr.id AS page_id,
      'speaker'::TEXT AS page_type,
      (COALESCE(NULLIF(TRIM(CONCAT_WS(' ', pr.first_name, pr.last_name)), ''), pr.username, pr.x_handle))::TEXT AS name,
      ('@' || REGEXP_REPLACE(COALESCE(pr.x_handle, pr.username, ''), '^@', ''))::TEXT AS subtitle,
      pr.image_url AS image_url,
      ('/' || COALESCE(pr.username, REGEXP_REPLACE(pr.x_handle, '^@', '')))::TEXT AS href,
      (pr.bio IS NOT NULL AND LENGTH(TRIM(pr.bio)) > 0) AS f_bio,
      (sm.ts IS NOT NULL) AS f_media,
      pr.updated_at AS parent_updated_at,
      sm.ts AS media_ts
    FROM public.profiles pr
    LEFT JOIN speaker_media_ts sm ON sm.x_handle = pr.x_handle
    WHERE (pr.bio IS NOT NULL AND LENGTH(TRIM(pr.bio)) > 0)
       OR sm.ts IS NOT NULL
  ),
  speaker_shaped AS (
    SELECT
      sr.page_id,
      sr.page_type,
      sr.name,
      sr.subtitle,
      sr.image_url,
      sr.href,
      jsonb_build_object(
        'bio',            sr.f_bio,
        'embedded_media', sr.f_media
      ) AS section_flags,
      ((sr.f_bio)::INT + (sr.f_media)::INT) AS sections_seeded,
      2 AS sections_total,
      GREATEST(
        CASE WHEN sr.f_bio THEN sr.parent_updated_at END,
        sr.media_ts
      ) AS last_seeded_at
    FROM speaker_rows sr
  ),

  -- ========== UNION & FILTER ==========
  all_rows AS (
    SELECT * FROM podcast_shaped    WHERE v_type IN ('all', 'podcast')
    UNION ALL
    SELECT * FROM nomination_shaped WHERE v_type IN ('all', 'nomination')
    UNION ALL
    SELECT * FROM speaker_shaped    WHERE v_type IN ('all', 'speaker')
  ),
  filtered AS (
    SELECT *
    FROM all_rows
    WHERE sections_seeded > 0
      AND last_seeded_at IS NOT NULL
      AND (
        v_search IS NULL
        OR LOWER(name) LIKE v_search
        OR LOWER(subtitle) LIKE v_search
      )
  )
  SELECT
    f.page_id,
    f.page_type,
    f.name,
    f.subtitle,
    f.image_url,
    f.href,
    f.section_flags,
    f.sections_seeded,
    f.sections_total,
    f.last_seeded_at,
    COUNT(*) OVER () AS total_count
  FROM filtered f
  ORDER BY f.last_seeded_at DESC NULLS LAST, f.page_type, f.name
  LIMIT GREATEST(1, LEAST(p_limit, 100))
  OFFSET GREATEST(0, p_offset);
END;
$$;

COMMENT ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT) IS
  'Admin Seeding Tracker: returns per-page section-seeded flags + last-seeded timestamp for podcasts, nominations, and speakers with at least one seeded section.';

REVOKE ALL ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT) TO service_role;

COMMIT;
```

- [ ] **Step 2: Verify column references before applying**

Run (for each referenced table): `psql` / Supabase SQL editor — or grep migrations locally to confirm:

```
Grep pattern: "ALTER TABLE.*podcasts" or "CREATE TABLE.*podcasts"
```

Confirm these columns exist with matching types:
- `podcasts.categories TEXT[]`, `podcasts.social_links JSONB`, `podcasts.page_config JSONB`
- `podcast_embedded_media.asset_type`, `show_on_podcast`, `show_on_speaker`, `show_on_nomination`
- `podcast_nomination_metadata.why_this_matters TEXT`, `updated_at TIMESTAMPTZ`
- `topics.podcast_id UUID`, `topics.speaker_x_handle TEXT`, `topics.seeded_at`, `topics.created_at`
- `topic_comments.topic_id UUID`, `seeded_at`, `created_at`
- `nomination_updates.podcast_id`, `x_handle`, `seeded_at`, `created_at`
- `nomination_catalysts.podcast_id`, `x_handle`, `seeded_at`, `created_at`
- `profiles.x_handle`, `username`, `first_name`, `last_name`, `bio`, `image_url`, `updated_at`
- `reserved_profiles.x_handle`, `display_name`, `image_url` — if this table does not exist in your schema, remove the JOIN and simplify the `display_name` fallback to use only `profiles`.

If any column name differs, update the SQL before proceeding.

- [ ] **Step 3: Apply locally**

Run: `supabase db reset` (applies all migrations including the new one) OR `supabase migration up` if the repo uses that flow.

Expected: migration completes without error.

- [ ] **Step 4: Smoke-test the RPC with real-ish data**

Run (Supabase SQL editor or `psql`):

```sql
SELECT page_type, name, sections_seeded, sections_total, last_seeded_at
FROM public.get_admin_seeding_overview('all', NULL, 10, 0);
```

Expected: returns rows (if dev DB has any seeded content). `sections_seeded >= 1`. `last_seeded_at` is non-null and orders descending.

Also run a search and a type filter:

```sql
SELECT page_type, name FROM public.get_admin_seeding_overview('nomination', NULL, 5, 0);
SELECT page_type, name FROM public.get_admin_seeding_overview('all', 'lex', 5, 0);
```

Expected: nomination-only query returns only nomination rows; search matches ILIKE against name/subtitle.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260416000000_admin_seeding_overview_rpc.sql
git commit -m "feat(admin): get_admin_seeding_overview RPC for seeding tracker"
```

Reminder (per project memory): **do NOT apply prod DDL manually** — migrations ship to prod via CI/CD when pushed to main.

---

## Task 3: Build the admin API route

**Files:**
- Create: `pages/api/v2/admin/seeding-overview.ts`

- [ ] **Step 1: Write the API route**

```ts
// pages/api/v2/admin/seeding-overview.ts
import type { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { getDeepAuthUserIds } from "@/utils/auth";
import { isDLogosEmail } from "@/utils/utils";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { ApiResponse } from "@/types/api";
import type {
  SeedingOverviewResponse,
  SeedingOverviewRow,
  PageType,
} from "@/components/admin/seedingTracker/types";

const ALLOWED_TYPES: ReadonlySet<string> = new Set(["all", "podcast", "nomination", "speaker"]);

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<SeedingOverviewResponse>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const supabase = createBackendSupabaseClient(req);

  // Admin gate — matches the pattern in pages/api/v2/admin/seed-page/*.ts
  let adminEmail: string | undefined;
  try {
    const { supabaseUserId, email } = await getDeepAuthUserIds(req);
    if (email) {
      adminEmail = email;
    } else if (supabaseUserId) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("email")
        .eq("supabase_user_id", supabaseUserId)
        .single();
      adminEmail = profile?.email;
    }
  } catch {
    return res.status(401).json(errorResponse("Authentication required"));
  }
  if (!adminEmail || !isDLogosEmail(adminEmail)) {
    return res.status(403).json(errorResponse("Admin access required"));
  }

  // Parse query params
  const rawType = typeof req.query.type === "string" ? req.query.type : "all";
  const type = ALLOWED_TYPES.has(rawType) ? rawType : "all";
  const search = typeof req.query.search === "string" && req.query.search.trim().length > 0
    ? req.query.search.trim()
    : null;
  const limit = Math.max(1, Math.min(100, Number(req.query.limit ?? 50) || 50));
  const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);

  const { data, error } = await supabase.rpc("get_admin_seeding_overview", {
    p_type: type,
    p_search: search,
    p_limit: limit,
    p_offset: offset,
  });

  if (error) {
    console.error("[seeding-overview] RPC error:", error);
    return res.status(500).json(errorResponse("Failed to load seeding overview"));
  }

  const rows: SeedingOverviewRow[] = (data ?? []).map((r: any) => ({
    page_id: r.page_id,
    page_type: r.page_type as PageType,
    name: r.name,
    subtitle: r.subtitle ?? "",
    image_url: r.image_url ?? null,
    href: r.href,
    section_flags: (r.section_flags ?? {}) as Record<string, boolean>,
    sections_seeded: Number(r.sections_seeded ?? 0),
    sections_total: Number(r.sections_total ?? 0),
    last_seeded_at: r.last_seeded_at ?? null,
  }));

  const total = data && data.length > 0 ? Number(data[0].total_count ?? 0) : 0;

  return res.status(200).json(successResponse({ rows, total }));
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Manually hit the endpoint**

Start dev server: `npm run dev`

With an admin-authenticated session cookie (log in as a `@dlogos.xyz` user), visit in a browser:
```
http://localhost:3100/api/v2/admin/seeding-overview?limit=5
```
Expected JSON: `{ success: true, error: null, data: { rows: [...], total: N } }`

Test negative cases:
- Hit as a non-admin user → `403` with `"Admin access required"`
- Hit unauthenticated → `401`
- `?type=invalid` → behaves like `all` (coerced)

- [ ] **Step 4: Commit**

```bash
git add pages/api/v2/admin/seeding-overview.ts
git commit -m "feat(admin): GET /api/v2/admin/seeding-overview"
```

---

## Task 4: SWR hook

**Files:**
- Create: `hooks/useAdminSeedingOverview.ts`

- [ ] **Step 1: Write the hook**

```ts
// hooks/useAdminSeedingOverview.ts
import useSWR from "swr";
import type { SeedingOverviewResponse, PageType } from "@/components/admin/seedingTracker/types";

export interface UseAdminSeedingOverviewParams {
  type: "all" | PageType;
  search: string;
  limit: number;
  offset: number;
}

async function fetcher(url: string): Promise<SeedingOverviewResponse> {
  const resp = await fetch(url, { headers: { "cache-control": "no-cache" } });
  const json = await resp.json();
  if (!resp.ok || !json?.success) {
    throw new Error(json?.error || `Request failed (${resp.status})`);
  }
  return json.data as SeedingOverviewResponse;
}

export function useAdminSeedingOverview(params: UseAdminSeedingOverviewParams) {
  const qs = new URLSearchParams();
  qs.set("type", params.type);
  if (params.search.trim().length > 0) qs.set("search", params.search.trim());
  qs.set("limit", String(params.limit));
  qs.set("offset", String(params.offset));

  const key = `/api/v2/admin/seeding-overview?${qs.toString()}`;

  const { data, error, isLoading, mutate } = useSWR<SeedingOverviewResponse>(
    key,
    fetcher,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    }
  );

  return {
    rows: data?.rows ?? [],
    total: data?.total ?? 0,
    isLoading,
    error,
    mutate,
  };
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add hooks/useAdminSeedingOverview.ts
git commit -m "feat(admin): useAdminSeedingOverview SWR hook"
```

---

## Task 5: `SectionDots` component

**Files:**
- Create: `components/admin/seedingTracker/SectionDots.tsx`

- [ ] **Step 1: Write the component**

```tsx
// components/admin/seedingTracker/SectionDots.tsx
"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getSectionsFor } from "./sections";
import type { PageType } from "./types";

interface SectionDotsProps {
  pageType: PageType;
  flags: Record<string, boolean>;
}

export function SectionDots({ pageType, flags }: SectionDotsProps) {
  const sections = getSectionsFor(pageType);
  const seededCount = sections.filter((s) => flags[s.key]).length;
  const total = sections.length;
  const fractionColor = seededCount === total
    ? "text-green-600 dark:text-green-400"
    : "text-amber-600 dark:text-amber-400";

  return (
    <div className="flex items-center gap-1.5">
      {sections.map((s) => {
        const seeded = Boolean(flags[s.key]);
        return (
          <Tooltip key={s.key}>
            <TooltipTrigger asChild>
              <span
                className={
                  seeded
                    ? "inline-flex h-5 w-5 items-center justify-center rounded-full bg-green-500 text-[10px] font-semibold text-white"
                    : "inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-700 text-[10px] text-slate-400 dark:text-slate-500"
                }
                aria-label={`${s.label}: ${seeded ? "seeded" : "empty"}`}
              >
                {seeded ? "✓" : "—"}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {s.label}: {seeded ? "seeded" : "empty"}
            </TooltipContent>
          </Tooltip>
        );
      })}
      <span className={`ml-1 text-xs font-medium ${fractionColor}`}>
        {seededCount}/{total}
      </span>
    </div>
  );
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add components/admin/seedingTracker/SectionDots.tsx
git commit -m "feat(admin): SectionDots component"
```

---

## Task 6: `SeedingTrackerRow` component

**Files:**
- Create: `components/admin/seedingTracker/SeedingTrackerRow.tsx`

- [ ] **Step 1: Write the helper for relative time**

Inline the formatter at the top of the file — no shared utility needed for a one-off.

- [ ] **Step 2: Write the row component**

```tsx
// components/admin/seedingTracker/SeedingTrackerRow.tsx
"use client";

import Link from "next/link";
import { Podcast, Users, User } from "lucide-react";
import { SectionDots } from "./SectionDots";
import type { SeedingOverviewRow } from "./types";

function formatRelative(iso: string | null): string {
  if (!iso) return "—";
  const then = new Date(iso).getTime();
  const now = Date.now();
  const diffSec = Math.floor((now - then) / 1000);
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}h ago`;
  const diffD = Math.floor(diffH / 24);
  if (diffD < 30) return `${diffD}d ago`;
  const diffMo = Math.floor(diffD / 30);
  if (diffMo < 12) return `${diffMo}mo ago`;
  return `${Math.floor(diffMo / 12)}y ago`;
}

const TYPE_META: Record<SeedingOverviewRow["page_type"], { label: string; color: string; Icon: typeof Podcast }> = {
  podcast:    { label: "Podcast",    color: "text-blue-500 dark:text-blue-400",   Icon: Podcast },
  nomination: { label: "Nomination", color: "text-purple-500 dark:text-purple-400", Icon: Users },
  speaker:    { label: "Speaker",    color: "text-teal-500 dark:text-teal-400",   Icon: User },
};

export function SeedingTrackerRow({ row }: { row: SeedingOverviewRow }) {
  const meta = TYPE_META[row.page_type];
  const Icon = meta.Icon;

  return (
    <Link
      href={row.href}
      className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.5fr)_90px] items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors border-b border-border last:border-b-0"
    >
      <div className="flex items-center gap-3 min-w-0">
        {row.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={row.image_url}
            alt=""
            className={
              row.page_type === "speaker"
                ? "h-9 w-9 rounded-full object-cover flex-shrink-0"
                : "h-9 w-9 rounded-md object-cover flex-shrink-0"
            }
          />
        ) : (
          <div className="h-9 w-9 rounded-md bg-muted flex items-center justify-center flex-shrink-0">
            <Icon className="h-4 w-4 text-muted-foreground" />
          </div>
        )}
        <div className="min-w-0">
          <div className="text-sm font-medium truncate">{row.name}</div>
          {row.subtitle && (
            <div className="text-xs text-muted-foreground truncate">{row.subtitle}</div>
          )}
        </div>
      </div>

      <div className={`flex items-center gap-1.5 text-xs font-medium ${meta.color}`}>
        <Icon className="h-3.5 w-3.5" />
        {meta.label}
      </div>

      <SectionDots pageType={row.page_type} flags={row.section_flags} />

      <div className="text-right text-xs text-muted-foreground">
        {formatRelative(row.last_seeded_at)}
      </div>
    </Link>
  );
}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add components/admin/seedingTracker/SeedingTrackerRow.tsx
git commit -m "feat(admin): SeedingTrackerRow component"
```

---

## Task 7: `SeedingTrackerSection` main component

**Files:**
- Create: `components/admin/SeedingTrackerSection.tsx`

- [ ] **Step 1: Write the component**

```tsx
// components/admin/SeedingTrackerSection.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, ClipboardCheck } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useAdminSeedingOverview } from "@/hooks/useAdminSeedingOverview";
import { SeedingTrackerRow } from "./seedingTracker/SeedingTrackerRow";
import type { PageType } from "./seedingTracker/types";

type FilterType = "all" | PageType;

const FILTERS: ReadonlyArray<{ value: FilterType; label: string }> = [
  { value: "all",        label: "All" },
  { value: "podcast",    label: "Podcasts" },
  { value: "nomination", label: "Nominations" },
  { value: "speaker",    label: "Speakers" },
];

const PAGE_SIZE = 50;

export function SeedingTrackerSection() {
  const [filter, setFilter] = useState<FilterType>("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [offset, setOffset] = useState(0);

  // Debounce search input by 300ms (matches SearchOverlay pattern)
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setOffset(0);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Reset offset when filter changes
  useEffect(() => {
    setOffset(0);
  }, [filter]);

  const params = useMemo(
    () => ({ type: filter, search: debouncedSearch, limit: PAGE_SIZE, offset }),
    [filter, debouncedSearch, offset]
  );

  const { rows, total, isLoading, error } = useAdminSeedingOverview(params);

  const canLoadMore = rows.length > 0 && offset + rows.length < total;

  return (
    <TooltipProvider delayDuration={100}>
      <Card className="border-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <ClipboardCheck className="h-6 w-6 text-primary" />
            Seeding Tracker
          </CardTitle>
          <CardDescription>
            Pages admins have seeded — newest first. Search by name or handle.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search pages..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full h-10 pl-9 pr-3 border rounded-md text-sm bg-background focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          {/* Type tabs */}
          <div className="flex items-center gap-2 border-b border-border pb-3">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                onClick={() => setFilter(f.value)}
                className={
                  filter === f.value
                    ? "px-3 py-1.5 rounded-md text-sm font-medium bg-purple-600 text-white"
                    : "px-3 py-1.5 rounded-md text-sm font-medium bg-muted text-muted-foreground hover:bg-muted/80"
                }
              >
                {f.label}
              </button>
            ))}
            {!isLoading && !error && (
              <span className="ml-auto text-xs text-muted-foreground">
                {total.toLocaleString()} pages
              </span>
            )}
          </div>

          {/* Table */}
          <div className="rounded-md border border-border overflow-hidden">
            {/* Column headers */}
            <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.5fr)_90px] items-center gap-3 px-4 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wide bg-muted/50 border-b border-border">
              <span>Page</span>
              <span>Type</span>
              <span>Seeded Sections</span>
              <span className="text-right">Last Seeded</span>
            </div>

            {isLoading && rows.length === 0 ? (
              <div className="divide-y divide-border">
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.5fr)_90px] items-center gap-3 px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-9 w-9 rounded-md" />
                      <div className="space-y-1.5">
                        <Skeleton className="h-4 w-40" />
                        <Skeleton className="h-3 w-24" />
                      </div>
                    </div>
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-5 w-32" />
                    <Skeleton className="h-3 w-12 ml-auto" />
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="p-8 text-center">
                <p className="text-red-500 mb-3">Failed to load seeding overview.</p>
                <Button variant="outline" size="sm" onClick={() => location.reload()}>
                  Retry
                </Button>
              </div>
            ) : rows.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                {debouncedSearch.length > 0
                  ? `No pages match "${debouncedSearch}".`
                  : "No seeded pages yet."}
              </div>
            ) : (
              <div>
                {rows.map((row) => (
                  <SeedingTrackerRow key={`${row.page_type}:${row.page_id}`} row={row} />
                ))}
              </div>
            )}
          </div>

          {/* Load more */}
          {canLoadMore && (
            <div className="flex justify-center">
              <Button
                variant="outline"
                onClick={() => setOffset(offset + PAGE_SIZE)}
                disabled={isLoading}
              >
                {isLoading ? "Loading..." : "Load more"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </TooltipProvider>
  );
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add components/admin/SeedingTrackerSection.tsx
git commit -m "feat(admin): SeedingTrackerSection top-level component"
```

---

## Task 8: Register the Seeding tab in the admin dashboard

**Files:**
- Modify: `pages/admin/index.tsx`

- [ ] **Step 1: Add the import**

At the top of `pages/admin/index.tsx` (next to the other admin-section imports around lines 25-38), add:

```ts
import { SeedingTrackerSection } from "@/components/admin/SeedingTrackerSection";
```

Also extend the existing lucide-react import at the top of the file to include `ClipboardCheck`:

```ts
// Original import line ~6 currently includes:
//   Podcast, Plus, Users, FileText, BarChart3, Info, ...
// Add ClipboardCheck to this list.
```

- [ ] **Step 2: Add the mobile tab button**

In `pages/admin/index.tsx`, inside the mobile-tabs block (the `div.sm:hidden` container starting around line 64), add a new button RIGHT BEFORE the existing "AI" tab button (which is around line 133). The button goes between the "Tweets" block and the "AI" block. Use the same markup shape as neighboring buttons:

```tsx
<button
  onClick={() => setActiveTab("seeding")}
  className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
    activeTab === "seeding"
      ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
  }`}
>
  <ClipboardCheck className="h-4 w-4" />
  Seeding
</button>
```

- [ ] **Step 3: Add the desktop tab button**

In the desktop-tabs block (`div.hidden.sm:flex` around line 180), add the matching desktop variant RIGHT BEFORE the "AI" desktop button (around line 247):

```tsx
<button
  onClick={() => setActiveTab("seeding")}
  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
    activeTab === "seeding"
      ? "text-slate-900 dark:text-white opacity-100"
      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
  }`}
>
  <ClipboardCheck className="h-6 w-6 lg:h-7 lg:w-7" />
  Seeding
</button>
```

- [ ] **Step 4: Render the section when the tab is active**

Around line 560 (between the `petitions` / `pledges` blocks and the `ai` block), add:

```tsx
{activeTab === "seeding" && <SeedingTrackerSection />}
```

Place it before the `{activeTab === "ai" && ...}` block to match the visual order of the tab buttons.

- [ ] **Step 5: Verify in the browser**

Run: `npm run dev`

Navigate to `http://localhost:3100/admin`, click the **Seeding** tab.
Expected:
- Tab appears in both mobile and desktop tab strips with the `ClipboardCheck` icon
- Clicking it renders `SeedingTrackerSection`
- Search, type filter, table all render
- Clicking a row navigates to the corresponding page

Test a row click for each page type.

- [ ] **Step 6: Commit**

```bash
git add pages/admin/index.tsx
git commit -m "feat(admin): wire up Seeding tab in admin dashboard"
```

---

## Task 9: Storybook story

**Files:**
- Create: `components/admin/SeedingTrackerSection.stories.tsx`

- [ ] **Step 1: Write the story**

```tsx
// components/admin/SeedingTrackerSection.stories.tsx
import type { Meta, StoryObj } from "@storybook/nextjs";
import { SWRConfig } from "swr";
import { SeedingTrackerSection } from "./SeedingTrackerSection";
import type { SeedingOverviewResponse } from "./seedingTracker/types";

const MOCK_POPULATED: SeedingOverviewResponse = {
  total: 3,
  rows: [
    {
      page_id: "00000000-0000-0000-0000-000000000001",
      page_type: "nomination",
      name: "Lex Fridman Podcast × Elon Musk",
      subtitle: "@elonmusk",
      image_url: "https://images.unsplash.com/photo-1511367461989-f85a21fda167?w=160",
      href: "/podcasts/lex-fridman/guests/elonmusk",
      section_flags: {
        why_this_matters: true,
        topics: true,
        comments: true,
        updates: false,
        catalysts: false,
      },
      sections_seeded: 3,
      sections_total: 5,
      last_seeded_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    },
    {
      page_id: "00000000-0000-0000-0000-000000000002",
      page_type: "podcast",
      name: "Lex Fridman Podcast",
      subtitle: "lex-fridman",
      image_url: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=160",
      href: "/podcasts/lex-fridman",
      section_flags: {
        categories: true,
        social_links: true,
        similar_pods: true,
        clips: true,
        deep_dives: true,
      },
      sections_seeded: 5,
      sections_total: 5,
      last_seeded_at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      page_id: "00000000-0000-0000-0000-000000000003",
      page_type: "speaker",
      name: "Elon Musk",
      subtitle: "@elonmusk",
      image_url: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=160",
      href: "/elonmusk",
      section_flags: { bio: true, embedded_media: false },
      sections_seeded: 1,
      sections_total: 2,
      last_seeded_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    },
  ],
};

const MOCK_EMPTY: SeedingOverviewResponse = { total: 0, rows: [] };

const makeFetcher = (response: SeedingOverviewResponse | Error) => async () => {
  if (response instanceof Error) throw response;
  return response;
};

const meta: Meta<typeof SeedingTrackerSection> = {
  title: "Admin/SeedingTrackerSection",
  component: SeedingTrackerSection,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
};

export default meta;

type Story = StoryObj<typeof SeedingTrackerSection>;

export const Populated: Story = {
  decorators: [
    (Story) => (
      <SWRConfig value={{ fetcher: makeFetcher(MOCK_POPULATED), provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
  ],
};

export const Empty: Story = {
  decorators: [
    (Story) => (
      <SWRConfig value={{ fetcher: makeFetcher(MOCK_EMPTY), provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
  ],
};

export const ErrorState: Story = {
  decorators: [
    (Story) => (
      <SWRConfig value={{ fetcher: makeFetcher(new Error("Request failed")), provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
  ],
};
```

> Note: the `SeedingTrackerSection` fetcher wraps responses as `{success, data}`. The Storybook mock intentionally bypasses this layer by matching the hook's expected shape directly. If the mock doesn't render, the simplest fallback is to mock at the `fetch` level instead — add `vi.stubGlobal('fetch', ...)` equivalent using Storybook's `parameters.mockData` or MSW.

- [ ] **Step 2: Run Storybook**

Run: `npm run storybook`

Open the `Admin/SeedingTrackerSection` entry. Verify **Populated**, **Empty**, **Error State** variants render as expected.

- [ ] **Step 3: Commit**

```bash
git add components/admin/SeedingTrackerSection.stories.tsx
git commit -m "docs(admin): Storybook story for SeedingTrackerSection"
```

---

## Task 10: Update CLAUDE.md with the maintenance rule

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Add the new subsection under "Key Patterns"**

In `/Users/ankit/code/dLogos/CLAUDE.md`, find the **Key Patterns** heading. Append this new subsection at the end of that section (right before the next top-level heading, or as a new bullet/subsection — match the existing style):

```markdown
### Admin Seeding Tracker

The admin dashboard has a **Seeding** tab (`components/admin/SeedingTrackerSection.tsx`) that shows which pages have which sections seeded. When adding a new seedable field/section to a podcast, nomination, or speaker page, you MUST also:

1. Add the section to `components/admin/seedingTracker/sections.ts` under the appropriate page type (`podcast` | `nomination` | `speaker`).
2. Add a matching flag computation to the `get_admin_seeding_overview` RPC in a new migration (drop-and-recreate pattern).
3. Include the section's `created_at` / `seeded_at` in the `GREATEST(...)` aggregate for `last_seeded_at`.

This keeps the admin tracker in sync with what's actually seedable.
```

- [ ] **Step 2: Verify**

Run: `git diff CLAUDE.md`
Expected: the new subsection added cleanly, no unintended line changes.

- [ ] **Step 3: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: CLAUDE.md rule for admin seeding tracker maintenance"
```

---

## Task 11: Playwright smoke verification

> Matches the project memory: "Visual-test the app myself via Playwright against localhost:3100."

**Files:**
- (no new files; interactive verification)

- [ ] **Step 1: Start the dev server**

Run: `npm run dev`
Wait for ready on port 3100.

- [ ] **Step 2: Log in as an admin user**

Open `http://localhost:3100` in Playwright. Log in using an admin `@dlogos.xyz` account.

- [ ] **Step 3: Navigate to the admin dashboard**

Go to `http://localhost:3100/admin`. Click the **Seeding** tab.

Expected:
- Table renders with at least one row (assuming dev DB has any seeded content)
- Column headers show: Page, Type, Seeded Sections, Last Seeded
- Row image, name, subtitle, type badge, dot grid, fraction, relative time all render

- [ ] **Step 4: Search**

Type into the search box (e.g. "lex"). Wait for debounce.

Expected:
- Rows narrow to matches; total count updates
- Clearing the search restores the full list

- [ ] **Step 5: Filter by type**

Click **Podcasts**, then **Nominations**, then **Speakers**.

Expected: rows update to show only that type; the type badge on each row matches the filter.

- [ ] **Step 6: Click a row of each type**

Click a podcast row → lands on `/podcasts/{slug}`.
Click a nomination row → lands on `/podcasts/{slug}/guests/{handle}`.
Click a speaker row → lands on `/{username}` (or `/{handle}` fallback).

- [ ] **Step 7: Verify the dot tooltips**

Hover a dot → tooltip shows the section label and state ("Topics: seeded" / "Updates: empty").

- [ ] **Step 8: Verify unauthenticated access is blocked**

Open a private browser window (not logged in), visit `http://localhost:3100/api/v2/admin/seeding-overview?limit=1`.
Expected: `401` with `"Authentication required"`.

Repeat as a non-admin account (sign in with any `@gmail.com`).
Expected: `403` with `"Admin access required"`.

- [ ] **Step 9: No commit for this task**

No code changes — verification only.

---

## Self-Review (completed before handoff)

**Spec coverage:**
- ✅ New Seeding tab (Task 8)
- ✅ Derive from existing data, no new table (Task 2 — one RPC)
- ✅ Rows for podcasts + nominations + speakers with ≥1 seeded section (Task 2 — `WHERE sections_seeded > 0`)
- ✅ Per-page checklist (5/5/2) (Task 1 — TS constant, Task 5 — `SectionDots`)
- ✅ Search by name / handle / parent podcast name (Task 2 — `v_search` ILIKE on `name` and `subtitle`; note: parent podcast name for nominations is included via `name = podcast_name × display_name` concat)
- ✅ Type filter tabs (Task 7)
- ✅ Sort by recency (Task 2 — `ORDER BY last_seeded_at DESC`)
- ✅ Click-through to page (Task 6)
- ✅ Compact dot grid layout (Task 5 + 6)
- ✅ CLAUDE.md maintenance rule (Task 10)
- ✅ Storybook story (Task 9)
- ✅ Playwright smoke (Task 11)
- ✅ Admin-gated API (Task 3 — `withApiSecurity` + `isDLogosEmail`)
- ✅ SWR with standard options (Task 4)

**Placeholder scan:** No TBDs, no "fill in later", all code blocks complete.

**Type consistency:** `SeedingOverviewRow`, `PageType`, `SectionMeta` used identically across files. `useAdminSeedingOverview` params object matches the query string builder. Section keys in `sections.ts` match JSON keys returned by the RPC (`categories`, `social_links`, `similar_pods`, `clips`, `deep_dives`, `why_this_matters`, `topics`, `comments`, `updates`, `catalysts`, `bio`, `embedded_media`).

**Scope:** one PR, one migration, one API route, focused component set. No speculative abstractions.
