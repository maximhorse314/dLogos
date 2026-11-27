# Admin Hub Phase 3a (backend data layer + live source) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the phase-1 hub a real backend for everything except posting: append-only notes, generalized custom uploads (all three page kinds), persisted share-image overrides with ONE effective-image resolver used by every generation path, a profile-keyed single-page seeding status RPC, live overview counts, and a `data/live.ts` `HubDataSource` + `liveSearch.ts` (Elasticsearch-backed) that drop into the existing sections without touching them.

**Architecture:** Same seam as phase 1: sections never change; only the source does. Storage follows the repo's typed-FK subject pattern (`entity_type` + `podcast_id` + `profile_id` + a CHECK, the polls shape). Admin writes go through new `requireAdmin` routes under `pages/api/v2/admin/hub/*` (standard envelope, `message` on every path); public reads (`share-overrides`, the hero carousel) stay public GETs. Overrides live in the entity's existing `page_config` column and are decided in exactly one place, `resolveEffectiveShareImages`, which `ensureDefaultShareImages` calls so every existing vote/share caller inherits them. Milestones and posting stay MOCK-shaped in this phase (the live source answers "unknown" and refuses to post with a message) and land in phase 3b.

**Tech Stack:** Next.js pages router API routes, Supabase (migrations + pgTAP), zod, TanStack Query, jest + node-mocks-http.

**Spec:** `docs/superpowers/specs/2026-08-17-admin-hub-design.md` §3.1, §3.2, §4, §5 (live half), §8, §11 (tables `admin_entity_notes`, `custom_share_templates`, `page_config.share_overrides`), §16 carry-overs. Architecture doc: `docs/features/admin-hub/architecture.md`.

## Global Constraints

- ONE branch for the whole Admin Hub: work continues on `feature/admin-hub` in the existing worktree `.claude/worktrees/admin-hub` (Ankit 2026-08-18: no branch stacking, one final PR into develop). `cd` into it in EVERY Bash call; node v22 on PATH; `.env.local` points at STAGING.
- **Never apply a migration to any shared DB** (staging/prod/dev): new migrations run only on the PR's Supabase preview branch; `@arnob` reviews them first (n13). Every new table is service-role only (`REVOKE ALL … FROM PUBLIC, anon, authenticated; GRANT ALL … TO service_role`). Run `npm run migrations:check-order` AFTER committing (g103).
- API envelope: `successResponse(data, message?)` / `errorResponse(error, message?)` from `utils/apiHelpers`; every failure sets a user-facing `message`; `error` never leaks driver text (log it, return a code). Admin routes use `requireAdmin` from `pages/api/v2/admin/_shared/adminGate.ts` (`allowedMethods`, `rateLimit`).
- Every new `.from("table")` / `.rpc("fn")` needs a demo-mode decision: fixture or `OUT_OF_DEMO_SCOPE` entry (`mocks/demo/__tests__/coverage.test.ts` fails otherwise).
- Route tests live under `__tests__/pages/api/v2/admin/hub/*` — NEVER under `pages/` (g148). Test with `node-mocks-http`, mocking `@/services/backendAuthService` + `@/utils/apiSecurity` the way `__tests__/pages/api/v2/nomination-boosts/mine.test.ts` does.
- Copy register (d7) for any user-facing `message`: no em dashes, no exclamation marks.
- No git commit/push unless Ankit says so at execution time (the phase-1 run committed per task on the local branch by explicit ruling; re-confirm before this run).
- Gates at the end: tsc 0, eslint 0, jest green on the new suites + hub suites, `next build` exit 0, `npm run migrations:check-order`, pgTAP on the preview branch (`scripts/run-pgtap.sh` refuses staging/prod refs by design), demo coverage test green.

---

## File structure (locked)

| Path | Responsibility |
|---|---|
| `supabase/migrations/2026081910000{1,2,3,4}_admin_hub_*.sql` | (1) `admin_entity_notes` append-only; (2) `custom_share_templates` + backfill from `nomination_custom_share_templates`; (3) `get_admin_seeding_status(kind, podcast_id, profile_id)`; (4) `hub_overview_counts(kind, podcast_id, profile_id)` |
| `supabase/tests/database/admin-hub/*.test.sql` | pgTAP for each |
| `schemas/admin-ops/{podcastPageConfig,profilePageConfig,podcastNominationMetadata}.ts` | `share_overrides` strict object added |
| `schemas/adminHub.ts` | zod for the hub's request bodies (entity refs, note body, overrides, carousel) |
| `lib/share-templates/effectiveImages.ts` | `ShareOverrides`, `resolveEffectiveShareImages`, `fetchShareOverrides` (browser, cached) |
| `lib/canvas-share/generate.ts` | `ensureDefaultShareImages` gains `entity` refs and calls the resolver |
| `lib/share-templates/storage.ts` | `getCustomShareImagePath/Url(kind, key, slot)` |
| `pages/api/v2/share-overrides.ts` | public GET, 5-min s-maxage |
| `pages/api/v2/admin/hub/{overview,seeding,cards,notes,share-overrides,carousel}.ts`, `pages/api/v2/admin/hub/uploads/[slot].ts` | admin routes |
| `pages/api/v2/podcasts/[id]/guests/[xHandle]/share-templates.ts`, `pages/api/v2/admin/podcasts/[id]/guests/[xHandle]/share-templates/{[slot],carousel}.ts` | repointed at `custom_share_templates` (compat) |
| `components/admin/hub/data/live.ts`, `data/liveSearch.ts`, `data/hubFetch.ts` | live `HubDataSource`, live `HubSearchSource`, the one admin-fetch helper |
| `mocks/demo/fixtures/adminHub.ts` or `mocks/demo/OUT_OF_DEMO_SCOPE.ts` | demo coverage decisions |
| `docs/features/admin-hub/architecture.md`, `docs/tech-debt.md` | updated |

---

### Task 0: Baseline on the shared branch

- [ ] **Step 1**
```bash
git status --short && git log --oneline -1
export PATH=/Users/ankit/.nvm/versions/node/v22.19.0/bin:$PATH && npx tsc --noEmit 2>&1 | tail -2
```
Expected: clean tree (only the untracked verify script), tsc 0 errors.

---

### Task 1: `admin_entity_notes` (append-only) + pgTAP

**Files:** Create `supabase/migrations/20260819100001_admin_hub_notes.sql`, `supabase/tests/database/admin-hub/admin_entity_notes.test.sql`; Modify `mocks/demo/OUT_OF_DEMO_SCOPE.ts` (table entry).

**Interfaces:** Produces the table below (consumed by Task 5's notes route).

- [ ] **Step 1: Write the failing pgTAP test**

```sql
-- supabase/tests/database/admin-hub/admin_entity_notes.test.sql
BEGIN;
SELECT plan(9);

SELECT has_table('public', 'admin_entity_notes', 'table exists');
SELECT has_column('public', 'admin_entity_notes', 'entity_type', 'entity_type');
SELECT has_column('public', 'admin_entity_notes', 'author_email', 'author_email');
SELECT col_not_null('public', 'admin_entity_notes', 'body', 'body not null');

-- Fixture rows the seed carries.
SELECT id AS podcast_id FROM public.podcasts ORDER BY created_at LIMIT 1 \gset
SELECT id AS profile_id FROM public.profiles WHERE profile_type = 'reserved' ORDER BY created_at LIMIT 1 \gset

-- typed refs: a podcast note carries podcast_id only
SELECT lives_ok(
  format($$INSERT INTO public.admin_entity_notes (entity_type, podcast_id, body, author_email) VALUES ('podcast', %L, 'ok', 'a@dlogos.xyz')$$, :'podcast_id'),
  'podcast note inserts');
SELECT throws_ok(
  format($$INSERT INTO public.admin_entity_notes (entity_type, podcast_id, profile_id, body, author_email) VALUES ('podcast', %L, %L, 'x', 'a@dlogos.xyz')$$, :'podcast_id', :'profile_id'),
  '23514', NULL, 'podcast note with a profile_id is rejected by the CHECK');
SELECT throws_ok(
  format($$INSERT INTO public.admin_entity_notes (entity_type, profile_id, body, author_email) VALUES ('nomination', %L, 'x', 'a@dlogos.xyz')$$, :'profile_id'),
  '23514', NULL, 'nomination note needs both refs');

-- append-only: UPDATE and DELETE raise even for the owner role
SELECT throws_ok(
  $$UPDATE public.admin_entity_notes SET body = 'edited'$$,
  'P0001', NULL, 'update raises');
SELECT throws_ok(
  $$DELETE FROM public.admin_entity_notes$$,
  'P0001', NULL, 'delete raises');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: Run to verify it fails** — `scripts/run-pgtap.sh supabase/tests/database/admin-hub/admin_entity_notes.test.sql` against a preview/branch DB (never staging/prod). Expected: `has_table` fails.

- [ ] **Step 3: Write the migration**

```sql
-- supabase/migrations/20260819100001_admin_hub_notes.sql
-- Admin Hub notes (spec §8, D5): append-only, author + time on every row.
-- Typed refs + CHECK (the polls subject pattern) so a note can never point at
-- the wrong kind of thing; append-only at the TABLE (revoke + raise), not the UI.

CREATE TABLE IF NOT EXISTS public.admin_entity_notes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type       text NOT NULL CHECK (entity_type IN ('podcast','speaker','nomination')),
  podcast_id        uuid REFERENCES public.podcasts(id) ON DELETE CASCADE,
  profile_id        uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  body              text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 4000),
  author_email      text NOT NULL,
  author_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_entity_notes_refs_match_type CHECK (
    (entity_type = 'podcast'    AND podcast_id IS NOT NULL AND profile_id IS NULL) OR
    (entity_type = 'speaker'    AND podcast_id IS NULL     AND profile_id IS NOT NULL) OR
    (entity_type = 'nomination' AND podcast_id IS NOT NULL AND profile_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS admin_entity_notes_entity_idx
  ON public.admin_entity_notes (entity_type, podcast_id, profile_id, created_at DESC);

-- Append-only in fact.
CREATE OR REPLACE FUNCTION public.admin_entity_notes_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'admin_entity_notes is append-only' USING ERRCODE = 'P0001';
END $$;

DROP TRIGGER IF EXISTS admin_entity_notes_no_update ON public.admin_entity_notes;
CREATE TRIGGER admin_entity_notes_no_update
  BEFORE UPDATE OR DELETE ON public.admin_entity_notes
  FOR EACH ROW EXECUTE FUNCTION public.admin_entity_notes_immutable();

REVOKE ALL ON public.admin_entity_notes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.admin_entity_notes TO service_role;

COMMENT ON TABLE public.admin_entity_notes IS
  'Admin Hub notes. Append-only (trigger raises on UPDATE/DELETE). entity_type + typed refs, CHECK-enforced.';
```

- [ ] **Step 4: Demo-mode decision** — append to `OUT_OF_DEMO_SCOPE.tables` in `mocks/demo/OUT_OF_DEMO_SCOPE.ts`: `admin_entity_notes: "Admin Hub notes are admin-only writes; demo mode has no admin session."` (follow the file's existing shape).

- [ ] **Step 5: Run pgTAP → 9/9. Run `npx jest mocks/demo/__tests__/coverage.test.ts`** (green for THIS table once the route in Task 5 exists; the scanner only complains for tables referenced by app code).

- [ ] **Step 6: Checkpoint** (commit only if authorised): `git add supabase/migrations/20260819100001_admin_hub_notes.sql supabase/tests/database/admin-hub mocks/demo/OUT_OF_DEMO_SCOPE.ts`

---

### Task 2: `custom_share_templates` (generalized uploads) + backfill + pgTAP

**Files:** Create `supabase/migrations/20260819100002_admin_hub_custom_share_templates.sql`, `supabase/tests/database/admin-hub/custom_share_templates.test.sql`; Modify `mocks/demo/OUT_OF_DEMO_SCOPE.ts` or fixtures.

- [ ] **Step 1: Failing pgTAP**

```sql
-- supabase/tests/database/admin-hub/custom_share_templates.test.sql
BEGIN;
SELECT plan(7);
SELECT has_table('public', 'custom_share_templates', 'table exists');
SELECT has_column('public', 'custom_share_templates', 'carousel_position', 'carousel_position');

SELECT id AS podcast_id FROM public.podcasts ORDER BY created_at LIMIT 1 \gset
SELECT id AS profile_id FROM public.profiles WHERE profile_type = 'reserved' ORDER BY created_at LIMIT 1 \gset

SELECT lives_ok(format($$INSERT INTO public.custom_share_templates (entity_type, podcast_id, slot, image_url) VALUES ('podcast', %L, 1, 'https://x/1.jpg')$$, :'podcast_id'), 'podcast slot inserts');
SELECT throws_ok(format($$INSERT INTO public.custom_share_templates (entity_type, podcast_id, slot, image_url) VALUES ('podcast', %L, 1, 'https://x/dup.jpg')$$, :'podcast_id'), '23505', NULL, 'one row per (entity, slot)');
SELECT throws_ok(format($$INSERT INTO public.custom_share_templates (entity_type, podcast_id, slot, image_url) VALUES ('podcast', %L, 10, 'https://x/10.jpg')$$, :'podcast_id'), '23514', NULL, 'slot 1..9');
SELECT throws_ok(format($$INSERT INTO public.custom_share_templates (entity_type, podcast_id, profile_id, slot, image_url) VALUES ('speaker', %L, %L, 2, 'https://x/2.jpg')$$, :'podcast_id', :'profile_id'), '23514', NULL, 'speaker row must not carry podcast_id');

-- backfill parity: every legacy nomination row with a resolvable handle has a twin
SELECT is(
  (SELECT count(*) FROM public.nomination_custom_share_templates l
     JOIN public.profiles p ON lower(p.x_handle) = '@' || lower(l.x_handle)
     LEFT JOIN public.custom_share_templates c
       ON c.entity_type = 'nomination' AND c.podcast_id = l.podcast_id AND c.profile_id = p.id AND c.slot = l.slot
    WHERE c.id IS NULL),
  0::bigint,
  'every legacy nomination slot with a resolvable nominee was backfilled');
SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: Run → fails (no table).**

- [ ] **Step 3: Migration**

```sql
-- supabase/migrations/20260819100002_admin_hub_custom_share_templates.sql
-- Custom share uploads for ALL three page kinds (spec D6, §11). One table, typed
-- refs + CHECK; nomination rows migrated in from nomination_custom_share_templates
-- (x_handle -> nominee profile). The old table stays until phase 4 deletes the
-- old admin dialog; until then BOTH write paths target THIS table (Task 6).

CREATE TABLE IF NOT EXISTS public.custom_share_templates (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type       text NOT NULL CHECK (entity_type IN ('podcast','speaker','nomination')),
  podcast_id        uuid REFERENCES public.podcasts(id) ON DELETE CASCADE,
  profile_id        uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  slot              smallint NOT NULL CHECK (slot BETWEEN 1 AND 9),
  image_url         text NOT NULL,
  width             int,
  height            int,
  bytes             int,
  carousel_position smallint CHECK (carousel_position IS NULL OR carousel_position BETWEEN 1 AND 9),
  created_by        uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT custom_share_templates_refs_match_type CHECK (
    (entity_type = 'podcast'    AND podcast_id IS NOT NULL AND profile_id IS NULL) OR
    (entity_type = 'speaker'    AND podcast_id IS NULL     AND profile_id IS NOT NULL) OR
    (entity_type = 'nomination' AND podcast_id IS NOT NULL AND profile_id IS NOT NULL)
  )
);

-- One row per (entity, slot). NULL refs are distinct in a plain UNIQUE, so key on
-- COALESCEd uuids (the same trick nomination_beneficiaries uses).
CREATE UNIQUE INDEX IF NOT EXISTS custom_share_templates_entity_slot_uidx
  ON public.custom_share_templates (
    entity_type,
    COALESCE(podcast_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(profile_id, '00000000-0000-0000-0000-000000000000'::uuid),
    slot);

CREATE UNIQUE INDEX IF NOT EXISTS custom_share_templates_carousel_uidx
  ON public.custom_share_templates (
    entity_type,
    COALESCE(podcast_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(profile_id, '00000000-0000-0000-0000-000000000000'::uuid),
    carousel_position)
  WHERE carousel_position IS NOT NULL;

DROP TRIGGER IF EXISTS custom_share_templates_updated_at ON public.custom_share_templates;
CREATE TRIGGER custom_share_templates_updated_at
  BEFORE UPDATE ON public.custom_share_templates
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

REVOKE ALL ON public.custom_share_templates FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.custom_share_templates TO service_role;
-- The hero carousel is a PUBLIC read; it goes through the API route with the
-- service-role client (Task 6), so no anon grant is needed here.

-- Backfill nomination rows. Handle -> profile via the canonical @lowercase handle.
INSERT INTO public.custom_share_templates
  (entity_type, podcast_id, profile_id, slot, image_url, width, height, bytes, carousel_position, created_by, created_at, updated_at)
SELECT 'nomination', l.podcast_id, p.id, l.slot, l.image_url, l.width, l.height, l.bytes, l.hero_order, l.created_by, l.created_at, l.updated_at
  FROM public.nomination_custom_share_templates l
  JOIN public.profiles p ON lower(p.x_handle) = '@' || lower(l.x_handle)
ON CONFLICT DO NOTHING;

COMMENT ON TABLE public.custom_share_templates IS
  'Admin-uploaded share images per page (podcast / speaker / nomination), 9 slots, optional carousel order. Supersedes nomination_custom_share_templates.';
```

- [ ] **Step 4: Demo-mode** — add `custom_share_templates` alongside `nomination_custom_share_templates` in `mocks/demo/fixtures/index.ts` (empty array, same shape) so the public carousel read stays coverable.

- [ ] **Step 5: pgTAP → 7/7. Checkpoint.**

---

### Task 3: `get_admin_seeding_status` (profile-keyed, single page) + `hub_overview_counts`

**Files:** Create `supabase/migrations/20260819100003_admin_hub_seeding_status.sql`, `supabase/migrations/20260819100004_admin_hub_overview_counts.sql`, pgTAP for both; Modify `mocks/demo/OUT_OF_DEMO_SCOPE.ts` (rpcs).

**Interfaces:** `get_admin_seeding_status(p_kind text, p_podcast_id uuid, p_profile_id uuid) RETURNS TABLE(section_id text, seeded boolean, last_seeded_at timestamptz)`; `hub_overview_counts(p_kind text, p_podcast_id uuid, p_profile_id uuid) RETURNS jsonb` with keys per kind (nomination: `votes, votes_7d, comments, shares`; podcast: `votes, votes_7d, nominations, top_guest_name, top_guest_votes`; speaker: `votes, votes_7d, shows, top_show_name, top_show_votes`). A key the read cannot answer is `null`, never 0.

- [ ] **Step 1: Failing pgTAP** (`admin-hub/get_admin_seeding_status.test.sql`, `admin-hub/hub_overview_counts.test.sql`): `has_function` for both; for seeding: calling with kind `nomination` on a seeded fixture returns the section ids the tracker lists for nominations (`components/admin/seedingTracker/sections.ts` — read it and pin the ids: at least `why_this_matters, catalysts, updates, topics_questions, embedded_media, custom_share_templates`); an X-less nominee (a `profiles` row with `x_handle IS NULL` inserted in the test) with a `podcast_nomination_metadata` row returns a row (the whole point of the RPC, spec §3.2). For counts: nomination `votes` equals `count(*)` of `nomination_signatures` for the pair; `votes_7d` counts rows with `created_at > now() - interval '7 days'`; `shares` = `count(*)` from `nomination_shares` for the pair (join by podcast_id + nominee_profile_id if present else lower(handle)); podcast `nominations` = distinct nominee_profile_id; speaker `shows` = distinct podcast_id.

- [ ] **Step 2: Migrations.** `get_admin_seeding_status`: generate its per-section flag expressions FROM the body of the current `get_admin_seeding_overview` (latest migration `20260804120000_seeding_overview_episode_taxonomy.sql`) with a script (g104: copy, assert-exactly-1 replacements, diff), keying nominations on `nominee_profile_id` instead of `x_handle`, restricted to ONE page by the args; the podcast and speaker branches reuse the same expressions verbatim. `SECURITY DEFINER`, `REVOKE EXECUTE FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role`. `hub_overview_counts`: plain SQL over `nomination_signatures` / `nomination_shares` / `podcast_nomination_metadata`, same grants.
  Add both rpc names to `OUT_OF_DEMO_SCOPE.rpcs` ("admin-only, service-role") or a handler under `mocks/demo/supabase/rpcs/` returning fixture-shaped rows (prefer the ledger entry; the hub's demo story is the mock source).

- [ ] **Step 3: pgTAP green; `npm run migrations:check-order` after commit; checkpoint.**

---

### Task 4: `share_overrides` in the strict schemas + the effective-image resolver + public read + admin PATCH

**Files:** Modify `schemas/admin-ops/podcastPageConfig.ts`, `profilePageConfig.ts`, `podcastNominationMetadata.ts`; Create `schemas/adminHub.ts`, `lib/share-templates/effectiveImages.ts`, `pages/api/v2/share-overrides.ts`, `pages/api/v2/admin/hub/share-overrides.ts`; Modify `lib/canvas-share/generate.ts` (`ensureDefaultShareImages`), callers that can pass entity refs (`lib/nomination/postNominationSignature.ts`, `utils/postPendingNominationSignature.ts`, `components/podcast/v3/universal-share/UniversalShare.tsx`, `components/profile/KOLProfileView.tsx`, `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`, `lib/canvas-share/useEnsureShareImages.ts`); Tests: `lib/share-templates/__tests__/effectiveImages.test.ts`, `__tests__/pages/api/v2/admin/hub/share-overrides.test.ts`, `schemas/__tests__/adminHubShareOverrides.test.ts`.

- [ ] **Step 1: Failing tests**

```ts
// lib/share-templates/__tests__/effectiveImages.test.ts
import { resolveEffectiveShareImages, SHARE_OVERRIDE_KEYS } from "@/lib/share-templates/effectiveImages";
describe("resolveEffectiveShareImages", () => {
  const raw = { guestImageUrl: "g.jpg", podcastImageUrl: "p.jpg" };
  it("override wins, blank ignored, raw kept otherwise", () => {
    expect(resolveEffectiveShareImages(raw, { speakerImageUrl: "o.jpg" })).toEqual({ guestImageUrl: "o.jpg", podcastImageUrl: "p.jpg" });
    expect(resolveEffectiveShareImages(raw, { speakerImageUrl: " " })).toEqual(raw);
    expect(resolveEffectiveShareImages(raw, null)).toEqual(raw);
    expect(resolveEffectiveShareImages(raw, { podcastImageUrl: "q.jpg" }).podcastImageUrl).toBe("q.jpg");
  });
  it("names exactly the persisted keys", () => {
    expect(SHARE_OVERRIDE_KEYS).toEqual(["speakerImageUrl", "podcastImageUrl", "backgroundUrl", "sponsorLogoUrl"]);
  });
});
```

```ts
// schemas/__tests__/adminHubShareOverrides.test.ts
import { PodcastPageConfigSchema } from "@/schemas/admin-ops/podcastPageConfig";
import { ProfilePageConfigSchema } from "@/schemas/admin-ops/profilePageConfig";
import { PageConfigSchema } from "@/schemas/admin-ops/podcastNominationMetadata";
describe("share_overrides on the three strict page configs", () => {
  const ov = { share_overrides: { speakerImageUrl: "https://a/b.jpg" } };
  it("is accepted by all three (a strict schema would otherwise reject the whole config)", () => {
    expect(PodcastPageConfigSchema.safeParse(ov).success).toBe(true);
    expect(ProfilePageConfigSchema.safeParse(ov).success).toBe(true);
    expect(PageConfigSchema.safeParse(ov).success).toBe(true);
  });
  it("rejects unknown override keys and non-URLs", () => {
    expect(PodcastPageConfigSchema.safeParse({ share_overrides: { nope: "x" } }).success).toBe(false);
    expect(PodcastPageConfigSchema.safeParse({ share_overrides: { speakerImageUrl: "javascript:alert(1)" } }).success).toBe(false);
  });
});
```

Route test (`__tests__/pages/api/v2/admin/hub/share-overrides.test.ts`, node-mocks-http): PATCH with `{ kind: "podcast", podcastId, overrides: {...} }` → the service client's `from("podcasts").update({ page_config: {...merged} }).eq("id", …)` is called with the merged config (existing keys preserved, `share_overrides` replaced, blanks stripped) and the response is `{ success: true, message: "Share images saved for this page." }`; a non-admin gets 403; unknown kind 400.

- [ ] **Step 2: Implement**

```ts
// lib/share-templates/effectiveImages.ts
/**
 * THE one place `override ?? raw` is decided for share-image generation (spec §5).
 * `ensureDefaultShareImages` calls this, so every voter/share caller inherits a
 * persisted page_config.share_overrides without knowing it exists.
 */
export const SHARE_OVERRIDE_KEYS = ["speakerImageUrl", "podcastImageUrl", "backgroundUrl", "sponsorLogoUrl"] as const;
export type ShareOverrideKey = (typeof SHARE_OVERRIDE_KEYS)[number];
export type ShareOverrides = Partial<Record<ShareOverrideKey, string>>;

export interface RawShareImages { guestImageUrl?: string; podcastImageUrl?: string; backgroundUrl?: string; sponsorLogoUrl?: string }

const clean = (v?: string) => { const t = v?.trim(); return t ? t : undefined; };

export function resolveEffectiveShareImages<T extends RawShareImages>(raw: T, overrides: ShareOverrides | null | undefined): T {
  if (!overrides) return raw;
  const s = clean(overrides.speakerImageUrl), p = clean(overrides.podcastImageUrl), b = clean(overrides.backgroundUrl), l = clean(overrides.sponsorLogoUrl);
  if (!s && !p && !b && !l) return raw;
  return { ...raw, guestImageUrl: s ?? raw.guestImageUrl, podcastImageUrl: p ?? raw.podcastImageUrl, backgroundUrl: b ?? raw.backgroundUrl, sponsorLogoUrl: l ?? raw.sponsorLogoUrl };
}

export interface ShareEntityRef { kind: "podcast" | "speaker" | "nomination"; podcastId?: string | null; profileId?: string | null }

const cache = new Map<string, { at: number; value: ShareOverrides | null }>();
const TTL = 5 * 60_000;

/** Browser-side read through the public route; cached 5 min per entity. Failure = no overrides (never blocks generation). */
export async function fetchShareOverrides(ref: ShareEntityRef): Promise<ShareOverrides | null> {
  const key = `${ref.kind}:${ref.podcastId ?? ""}:${ref.profileId ?? ""}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  try {
    const q = new URLSearchParams({ kind: ref.kind });
    if (ref.podcastId) q.set("podcast", ref.podcastId);
    if (ref.profileId) q.set("profile", ref.profileId);
    const res = await fetch(`/api/v2/share-overrides?${q}`);
    const json = await res.json().catch(() => null);
    const value = json?.success ? (json.data as ShareOverrides | null) : null;
    cache.set(key, { at: Date.now(), value });
    return value;
  } catch { return null; }
}
export function invalidateShareOverridesCache() { cache.clear(); }
```

Schema addition (all three files):
```ts
export const ShareOverridesSchema = z.object({
  speakerImageUrl: z.string().url().max(2000).optional(),
  podcastImageUrl: z.string().url().max(2000).optional(),
  backgroundUrl: z.string().url().max(2000).optional(),
  sponsorLogoUrl: z.string().url().max(2000).optional(),
}).strict();
// …inside each config object: share_overrides: ShareOverridesSchema.optional(),
```
Define `ShareOverridesSchema` ONCE in `schemas/admin-ops/shareOverrides.ts` (zod-only; export from `schemas/admin-ops/index.ts`) and import it in the three files.

`schemas/adminHub.ts`:
```ts
import { z } from "zod";
export const HubEntityRefSchema = z.object({
  kind: z.enum(["podcast", "speaker", "nomination"]),
  podcastId: z.string().uuid().optional(),
  profileId: z.string().uuid().optional(),
}).superRefine((v, ctx) => {
  const ok = (v.kind === "podcast" && v.podcastId && !v.profileId) || (v.kind === "speaker" && v.profileId && !v.podcastId) || (v.kind === "nomination" && v.podcastId && v.profileId);
  if (!ok) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "refs do not match kind" });
});
export type HubEntityRef = z.infer<typeof HubEntityRefSchema>;
export const HubNoteBodySchema = z.object({ body: z.string().trim().min(1).max(4000) });
export const HubCarouselSchema = z.object({ slots: z.array(z.number().int().min(1).max(9)).max(9) });
```

Public read `pages/api/v2/share-overrides.ts`: `withPublicReadApi`; parse `kind/podcast/profile` through `HubEntityRefSchema`; service-role client selects the right column (`podcasts.page_config` by id / `profiles.page_config` by id / `podcast_nomination_metadata.page_config` by (podcast_id, nominee_profile_id)); returns `successResponse(config?.share_overrides ?? null)`; `res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600")`.

Admin PATCH `pages/api/v2/admin/hub/share-overrides.ts`: `requireAdmin(["PATCH"])`; body `HubEntityRefSchema.and(z.object({ overrides: ShareOverridesSchema }))`; read current config, strip blank values, write `{ ...config, share_overrides }` (or delete the key when empty) with the entity's existing write shape (`podcasts.update`, `profiles.update`, `podcast_nomination_metadata.upsert` on `podcast_id,nominee_profile_id`); then invalidate cached share images for the page: reuse the existing invalidation helpers (grep `storage.from("seo-images").remove` in the podcasts PATCH route and the admin speaker-photo route; extract into `lib/share-templates/invalidate.ts::invalidateShareImagesFor(ref)` if not already a function) — best-effort, logged; respond `successResponse({ share_overrides }, "Share images saved for this page.")`.

`ensureDefaultShareImages`: add optional `entity?: ShareEntityRef` to `DefaultShareImagesOpts`; when present, `const ov = await fetchShareOverrides(entity)` then `resolveEffectiveShareImages({ guestImageUrl, podcastImageUrl }, ov)` before the three ensure calls. Thread `entity` from the callers that know the ids (postNominationSignature has podcast id + nominee profile id; the guest page; UniversalShare; KOLProfileView). Callers that cannot supply refs are unchanged (no override applied — document in the JSDoc).

- [ ] **Step 3: Tests green; tsc; checkpoint.**

---

### Task 5: Admin hub routes (overview, seeding, cards, notes, uploads, carousel)

**Files:** Create `pages/api/v2/admin/hub/overview.ts`, `seeding.ts`, `cards.ts`, `notes.ts`, `carousel.ts`, `uploads/[slot].ts`; `lib/share-templates/storage.ts` gains `getCustomShareImagePath(kind, key, slot)` / `getCustomShareImageUrl(...)` (`share/hub/<kind>/<key>/c<slot>.jpg`, where key = podcast slug / profile slug / `<podcastSlug>/<profileSlug>`); Tests under `__tests__/pages/api/v2/admin/hub/*.test.ts` (one per route, node-mocks-http, mocking `requireAdmin` to return `{ adminEmail: "a@dlogos.xyz", serviceClient }` and a chainable supabase mock like `__tests__/pages/api/v2/nomination-boosts/mine.test.ts` does).

Contracts (all `requireAdmin`, all envelope):
- `GET /overview?kind&podcast&profile` → `HubOverview`-shaped `data` computed from `hub_overview_counts` rpc + a `nextMilestone: null, lastPost: null` (phase 3b fills them). Stats ids/labels EXACTLY the phase-1 fixture ids so the section needs no change: nomination `votes, votes7d, comments, shares, next, lastPost`; podcast `votes, votes7d, nominations, top, next, lastPost`; speaker `votes, votes7d, shows, top, next, lastPost`; unanswered → `null`.
- `GET /seeding?…` → `{ sections: [{id,label,seeded}], lastSeededAt }` from `get_admin_seeding_status`; labels from `components/admin/seedingTracker/sections.ts` (import; it is app code, fine here).
- `GET /cards?…` → `{ uploads: HubUploadSlot[9], campaign: HubCampaignCard[], overrides: ShareOverrides|{} }`; uploads from `custom_share_templates`; campaign from `share_card_templates` (active, `kind` filter arrives with phase 2's sweep — until then: nomination → all active, podcast/speaker → `[]`, matching the honest mock); overrides via the same select as the public route.
- `POST /notes` `{kind,…,body}` → inserts with `author_email = gate.adminEmail` (never from the client), returns the row; `GET /notes` → newest first, limit 200.
- `PUT /uploads/[slot]` multipart (formidable, 5MB, png/jpeg/webp) → storage `seo-images` at the new path, upsert row; `DELETE` → remove + delete row; `PUT /carousel` `{slots}` → set `carousel_position` = index+1 for listed slots, null for others (one transaction via two updates; acceptable).
- Every response carries a `message` ("Note added.", "Slot uploaded.", "Slot cleared.", "Carousel order saved.", failures "That did not go through. Try again." + a stable `error` code).

- [ ] Steps: failing route tests → implement → green → checkpoint.

---

### Task 6: Repoint the existing nomination routes/hook at `custom_share_templates` (compat)

**Files:** Modify `pages/api/v2/podcasts/[id]/guests/[xHandle]/share-templates.ts` (public GET: resolve nominee profile by handle → select from `custom_share_templates` where `entity_type='nomination'`, map `carousel_position` → `hero_order` so `hooks/useNominationCustomShareTemplates.ts` + `lib/share-templates/heroCarousel.ts` keep working unchanged), `pages/api/v2/admin/podcasts/[id]/guests/[xHandle]/share-templates/[slot].ts` and `carousel.ts` (write the NEW table with the same storage path as before, so an image uploaded through the old dialog and one uploaded through the hub are the same row). Add a route test asserting the old GET returns the same JSON shape (`slot, image_url, width, height, hero_order`).

---

### Task 7: `data/live.ts`, `data/liveSearch.ts`, `data/hubFetch.ts` + prototype `?source=live`

**Files:** Create `components/admin/hub/data/hubFetch.ts` (`hubFetch<T>(path, init)` adding `Authorization: Bearer ${await getFEAccessToken()}` and unwrapping the envelope, throwing `new Error(json.message ?? "That did not go through.")` on failure), `data/live.ts` (`createLiveHubDataSource(): HubDataSource` — overview/seeding/cards/uploads/carousel/overrides/notes over the Task 5 routes; `milestones()` returns `{ config: { enabled: false, testMode: true }, rules: rulesFor(kind) mapped with current: null (unknown), history: [] }`; `saveMilestoneOverride`/`post` reject with "Milestone posting arrives with the next release." so the sections toast honestly; `tools()` opens the REAL modals in phase 4 — for now the same announce shape as the mock; `sourceLabel: null`), `data/liveSearch.ts` (`createLiveHubSearchSource()`: podcasts `/api/v2/podcasts?search=&limit=10` (ES), speakers `/api/v2/profiles/search?name=|x_handle=&skipAutoCreate=true&limit=10`, nominations `/api/v2/search/nominations?q=` mapped to `HubEntity` — image URLs: podcasts already proxied, profiles RAW so run `getAvatarImageUrl` first (g66)); Tests: `components/admin/hub/__tests__/live.test.ts` with mocked `fetch` (envelope success + failure), `liveSearch.test.ts` (mapping + skipAutoCreate asserted on the URL); Modify `pages/prototypes/admin-hub.preview.tsx`: `?source=live` picks the live sources (dev reads staging), the header chip then says "Live (staging)".

---

### Task 8: Demo coverage, docs, gates

- `npx jest mocks/demo/__tests__/coverage.test.ts` green (every new `.from`/`.rpc` decided).
- `docs/features/admin-hub/architecture.md`: status → "Planned; phase 1 UI + phase 3a data layer built (behind the guarded route); posting pipeline (3b) and page wiring (4) not started"; components table rows for the new files.
- `docs/tech-debt.md`: `nomination_custom_share_templates` drop is owed after phase 4 deletes `CustomShareTemplatesAdminDialog`; `share_card_templates.kind` arrives with the phase-2 sweep (the cards route filters by it once present).
- Gates: tsc, eslint, jest (hub + new suites + lib), `next build`, `npm run migrations:check-order` (after commit), pgTAP on the preview branch once the PR opens (arnob's review first, n13).
