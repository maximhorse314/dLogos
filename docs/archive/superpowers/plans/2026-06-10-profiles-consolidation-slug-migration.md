# Profiles Consolidation + Slug Identity Migration — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PR 1 of a feature-set-phased migration: merge `reserved_profiles` into `profiles` (slug-keyed, `profile_type` flagged), set up the x_handle⇄profile sync triggers, and move the **Nomination feature set** (nominate, vote/unvote, comment) onto `nominee_profile_id` — so X-less people can be nominated. Ships to testnet (develop) alone; other feature sets follow in separate PRs.

**Architecture:** Three additive migrations (profiles slug/type/scraped-columns → reserved_profiles merge → signatures FK + trigger) + one in-place RPC update (`get_nomination_counts_v2`, justified below). No new RPCs — reads/writes go through typed helpers in `services/`. `reserved_profiles` is frozen (no sync-back) and dropped in the final cleanup PR.

**Tech Stack:** Supabase Postgres (migrations + pgTAP via `npm run test:db`), Next.js Pages Router API routes, Deno edge function, jest (`npm test`), TypeScript.

**Spec:** `docs/superpowers/specs/2026-06-10-profiles-consolidation-slug-migration-design.md`

**Branch / worktree:** `feature/profiles-consolidation-slugs` at
`/Users/ankit/code/dLogos/.claude/worktrees/profiles-consolidation-slugs` (off `origin/develop`).
PR targets `develop` (testnet). PR #1688 gets closed unmerged once this is up (confirm with Ankit first).

---

## PR roadmap — one feature set per PR

| PR | Feature set | Contents |
|----|-------------|----------|
| **1 (this plan)** | **Foundation + Nomination** | profiles merge, slugs, profile_type, writer cutover; signatures FK + trigger; nominate / vote / unvote / comment endpoints + helpers; counts RPC regrouped by profile. → test, merge to testnet. |
| 2 | Speaker pages & search | `profiles/[username]/*`, `product/nominations/[slug]/[handle]`, profile search reads, sitemap-speakers, llms-full, ES search-sync — all off `reserved_profiles`. |
| 3 | Topics & questions | `topics.speaker_x_handle` → `speaker_profile_id` (same trigger recipe), `what-people-are-saying`, topic CRUD/votes/comments reads. |
| 4 | Pledges & boosts | `podcast_pledges` + `nomination_boosts` profile FKs, pledge/boost checkout flows. |
| 5 | Nomination media & extras | `nomination_videos`, `nomination_catalysts`, `nomination_updates`, `nomination_shares`, `podcast_embedded_media`, `podcast_nomination_research`, metadata page-views — FK migration + their endpoints. |
| 6 | Explore, campaigns & admin | `explore_featured_nominations`, `campaign_speakers`, admin pending queues, seeding overview RPC, milestone tweets. |
| 7 | Slug routes | `/guests/[slug]` pages + 301s from `@xHandle` URLs, profile pages by slug (can be pulled earlier if product wants visible slugs sooner). |
| 8 | Cleanup | Drop `reserved_profiles`, legacy `(podcast_id, x_handle, email)` unique, retire x_handle columns where unused, retire v1 RPC params. |

Each follow-up PR uses the recipe this PR establishes: add `*_profile_id` FK + attach the
shared trigger pattern + backfill + verifier, switch that feature's endpoints to helpers,
pgTAP + jest per feature, characterization suite stays green throughout.

**Execution notes**
- Run ALL commands from inside the worktree (CWD drift to the main checkout causes phantom jest failures).
- `npm run test:db` needs local Supabase (`supabase start`, Docker). If unavailable mid-session, defer those steps and run before push.
- eslint here: `npx eslint --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to . <file>`
- Canonical x_handle storage is `@lowercase` (CHECK-enforced since `20260429000000`); `formatTwitterHandle()` produces it.

---

## File structure (PR 1)

```
supabase/migrations/
  20260610100000_enable_unaccent.sql                          (bootstrap — already in worktree)
  20260610100001_profiles_slug_and_type.sql                   (Task 2)
  20260610100002_merge_reserved_profiles_into_profiles.sql    (Task 4)
  20260610100003_nomination_signatures_nominee_profile.sql    (Task 8)
  20260610100004_nomination_counts_by_profile.sql             (Task 13)
supabase/tests/database/identity/
  profiles_slug.test.sql                                      (Task 3)
  merge_reserved_profiles.test.sql                            (Task 5)
  nomination_signatures_profile.test.sql                      (Task 9)
  nomination_counts_by_profile.test.sql                       (Task 13)
supabase/tests/helpers/run_reserved_profiles_merge.sql        (Task 5)
services/nomineeProfileService.ts                             (Tasks 10–12)
services/__tests__/nomineeProfileService.test.ts              (Tasks 10–12)
supabase/functions/x-profile-fetcher/index.ts                 (Task 6 — modify)
pages/api/v2/admin/speakers/[xHandle]/{photo,hosts-podcast}.ts (Task 7 — modify)
pages/api/v2/profiles/{search,add-fans,claim}.ts              (Task 7 — modify)
pages/api/v2/campaigns/[slug]/add-signatures.ts               (Task 7 — modify)
scripts/import-wikidata-speakers/run.mjs                      (Task 7 — modify)
pages/api/v2/podcasts/[id]/nominations/index.ts               (Task 14 — modify)
pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts            (Task 14)
pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/comment.ts (Task 14)
pages/api/v2/podcasts/[id]/nominations/[xHandle]/stats.ts     (Task 14 — modify)
docs/migrations/2026-06-profiles-consolidation-surface-map.md (Task 16)
```

Client hooks (`useNominationSignatures`, `useQuickVote`, …) and engage components are
intentionally untouched: endpoint contracts stay the same (slug fields are additive).

---

# PHASE F — Foundation: one profiles table

### Task 1: Commit the bootstrap files

The worktree already contains (copied from `feature/nominees-canonical-identity`, uncommitted):
`scripts/run-pgtap.sh`, `supabase/tests/fixtures/{_load.sql,nominee_migration_seed.sql}`,
`supabase/tests/database/characterization/*.test.sql` (4 files),
`supabase/tests/audits/{x_handle_state.sql,baseline_local.txt}`,
`supabase/migrations/20260610100000_enable_unaccent.sql`, `package.json` (test:db scripts),
spec + this plan.

- [ ] **Step 1: Verify keepers + clean tsc**

Run: `git status --short && npx tsc --noEmit`
Expected: only the files above as untracked/modified; tsc exits 0.

- [ ] **Step 2: (Docker) characterization baseline**

Run: `supabase start && npm run test:db:characterization`
Expected: `==> OK: all assertions passed across 4 file(s)`. This suite is the v1-behavior
lock that must stay green after every later task.

- [ ] **Step 3: Commit**

```bash
git add scripts/run-pgtap.sh supabase/tests supabase/migrations/20260610100000_enable_unaccent.sql package.json docs/superpowers
git commit -m "test(db): bootstrap pgTAP runner + v1 characterization suite (carried from #1688)"
```

### Task 2: Migration `20260610100001_profiles_slug_and_type.sql`

**Files:**
- Create: `supabase/migrations/20260610100001_profiles_slug_and_type.sql`

- [ ] **Step 1: Write the migration**

```sql
-- profiles becomes the single identity table:
--  * slug: durable URL-safe identifier for every profile (replaces x_handle as key)
--  * profile_type: 'user' (claimed) vs 'reserved' (scraped/imported public figure)
--  * scraped columns moved over from reserved_profiles
-- See docs/superpowers/specs/2026-06-10-profiles-consolidation-slug-migration-design.md

-- 1. Slug generator: "<kebab-name>-<6 hex chars>".
-- search_path includes extensions: unaccent + pgcrypto's gen_random_bytes live there on Supabase.
CREATE OR REPLACE FUNCTION public.generate_profile_slug(p_name TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_base    TEXT;
  v_suffix  TEXT;
  v_slug    TEXT;
  v_attempt INT := 0;
BEGIN
  v_base := lower(unaccent(coalesce(NULLIF(trim(p_name), ''), 'profile')));
  v_base := regexp_replace(v_base, '[^a-z0-9]+', '-', 'g');
  v_base := regexp_replace(v_base, '^-+|-+$', '', 'g');
  IF v_base = '' THEN
    v_base := 'profile';
  END IF;
  IF length(v_base) > 50 THEN
    v_base := substring(v_base FROM 1 FOR 50);
    v_base := regexp_replace(v_base, '-+$', '', 'g');
  END IF;
  LOOP
    v_suffix := substring(encode(gen_random_bytes(8), 'hex'), 1, 6);
    v_slug := v_base || '-' || v_suffix;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.profiles WHERE slug = v_slug);
    v_attempt := v_attempt + 1;
    IF v_attempt > 10 THEN
      RAISE EXCEPTION 'generate_profile_slug: no unique slug after 10 attempts for %', p_name;
    END IF;
  END LOOP;
  RETURN v_slug;
END;
$$;

-- 2. New columns (IF NOT EXISTS — x_follower_count may already exist on profiles).
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS profile_type TEXT NOT NULL DEFAULT 'user',
  ADD COLUMN IF NOT EXISTS x_follower_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS social_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS wikidata_metadata JSONB,
  ADD COLUMN IF NOT EXISTS ai_research JSONB,
  ADD COLUMN IF NOT EXISTS ai_updated_at TIMESTAMPTZ;

DO $$ BEGIN
  ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_profile_type_check CHECK (profile_type IN ('user', 'reserved'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Relax the contact CHECK: a reserved profile may have neither email nor
-- x_handle (e.g. wikidata-imported person with no X account) — slug + name identify it.
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_contact_not_null;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_contact_not_null
  CHECK (profile_type = 'reserved' OR NOT (email IS NULL AND x_handle IS NULL));

-- 4. Auto-slug on INSERT when the writer didn't provide one.
CREATE OR REPLACE FUNCTION public.tg_profiles_auto_slug()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, extensions, pg_catalog
AS $$
BEGIN
  IF NEW.slug IS NULL THEN
    NEW.slug := public.generate_profile_slug(
      coalesce(
        NULLIF(trim(coalesce(NEW.first_name, '') || ' ' || coalesce(NEW.last_name, '')), ''),
        NULLIF(NEW.username, ''),
        NULLIF(regexp_replace(coalesce(NEW.x_handle, ''), '^@', ''), ''),
        'profile'
      )
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_auto_slug ON public.profiles;
CREATE TRIGGER profiles_auto_slug
  BEFORE INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.tg_profiles_auto_slug();

-- 5. Backfill every existing row, then lock the column down.
UPDATE public.profiles
SET slug = public.generate_profile_slug(
  coalesce(
    NULLIF(trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), ''),
    NULLIF(username, ''),
    NULLIF(regexp_replace(coalesce(x_handle, ''), '^@', ''), ''),
    'profile'
  ))
WHERE slug IS NULL;

ALTER TABLE public.profiles ALTER COLUMN slug SET NOT NULL;

DO $$ BEGIN
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_slug_unique UNIQUE (slug);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_reserved
  ON public.profiles (profile_type) WHERE profile_type = 'reserved';

COMMENT ON COLUMN public.profiles.slug IS
  'Durable URL-safe identifier, e.g. "elon-musk-a7b2c9". Auto-generated; immutable by convention. Replaces x_handle as the public key for profiles.';
COMMENT ON COLUMN public.profiles.profile_type IS
  '''user'' = claimed account; ''reserved'' = scraped/imported public figure (no auth attached). Claim flow flips reserved -> user.';
```

- [ ] **Step 2: Apply + smoke-check (Docker)**

Run: `supabase db reset 2>&1 | tail -5`
Then: `psql "$(supabase status -o env | grep ^DB_URL | cut -d= -f2- | tr -d '"')" -c "SELECT count(*) FROM profiles WHERE slug IS NULL;"`
Expected: `0`

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260610100001_profiles_slug_and_type.sql
git commit -m "feat(db): profiles slug + profile_type + scraped columns (foundation)"
```

### Task 3: pgTAP tests for slug generation

**Files:**
- Create: `supabase/tests/database/identity/profiles_slug.test.sql`

- [ ] **Step 1: Write the test file**

```sql
-- profiles slug generator + auto-slug trigger + profile_type constraints.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(8);

SELECT matches(
  public.generate_profile_slug('Elon Musk'),
  '^elon-musk-[0-9a-f]{6}$',
  'kebab name + 6-hex suffix'
);

SELECT matches(
  public.generate_profile_slug('Łukasz Żółć'),
  '^lukasz-zolc-[0-9a-f]{6}$',
  'unaccent folds non-ASCII'
);

SELECT matches(
  public.generate_profile_slug('@@@'),
  '^profile-[0-9a-f]{6}$',
  'symbols-only input falls back to "profile"'
);

SELECT is(
  (SELECT count(*)::int FROM public.profiles WHERE slug IS NULL),
  0,
  'every inserted profile got a slug from the trigger'
);

SELECT matches(
  (SELECT slug FROM public.profiles WHERE email = 'alice@test.dlogos'),
  '^alice-signer-[0-9a-f]{6}$',
  'auto-slug uses first/last name'
);

SELECT is(
  (SELECT profile_type FROM public.profiles WHERE email = 'alice@test.dlogos'),
  'user',
  'profile_type defaults to user'
);

SELECT lives_ok(
  $$ INSERT INTO public.profiles (first_name, last_name, profile_type, node_type)
     VALUES ('No', 'Handle', 'reserved', 'kol') $$,
  'reserved profile without email or x_handle is allowed'
);

SELECT throws_ok(
  $$ INSERT INTO public.profiles (first_name, last_name, profile_type)
     VALUES ('Ghost', 'User', 'user') $$,
  '23514', NULL,
  'user profile without email or x_handle violates the contact CHECK'
);

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: Run it**

Run: `scripts/run-pgtap.sh supabase/tests/database/identity/profiles_slug.test.sql`
Expected: 8/8 ok.

- [ ] **Step 3: Regression gate**

Run: `npm run test:db:characterization` → all pass.

- [ ] **Step 4: Commit**

```bash
git add supabase/tests/database/identity/profiles_slug.test.sql
git commit -m "test(db): profiles slug generator + trigger coverage"
```

### Task 4: Migration `20260610100002_merge_reserved_profiles_into_profiles.sql`

**Files:**
- Create: `supabase/migrations/20260610100002_merge_reserved_profiles_into_profiles.sql`

- [ ] **Step 1: Write the migration**

```sql
-- One-time merge of reserved_profiles into profiles. reserved_profiles is FROZEN
-- after this (writers cut over in app code); readers migrate feature-set by
-- feature-set in follow-up PRs, then the table is dropped. NO sync-back by design.
--
-- Merge rules (per spec — NEVER overwrite profiles):
--  * match on canonical x_handle (both sides CHECK-locked to @lowercase since 20260429)
--  * matched row: fill scraped columns only where profiles' value is NULL/empty
--  * unmatched row (including NULL x_handle): new profiles row, profile_type='reserved'
--  * reserved_profiles.profile_id bridges every row; verifier hard-fails on gaps

ALTER TABLE public.reserved_profiles
  ADD COLUMN IF NOT EXISTS profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_reserved_profiles_profile_id
  ON public.reserved_profiles (profile_id) WHERE profile_id IS NOT NULL;

DO $$
DECLARE
  v_matched   INT;
  v_inserted  INT;
  v_unbridged INT;
BEGIN
  -- 1. Enrich matched profiles (fill-NULL-only; names only when BOTH are null).
  UPDATE public.profiles p
  SET
    first_name = CASE WHEN p.first_name IS NULL AND p.last_name IS NULL
                      THEN rp.first_name ELSE p.first_name END,
    last_name  = CASE WHEN p.first_name IS NULL AND p.last_name IS NULL
                      THEN rp.last_name ELSE p.last_name END,
    bio              = coalesce(p.bio, rp.bio),
    image_url        = coalesce(p.image_url, rp.image_url),
    seo_image_url    = coalesce(p.seo_image_url, rp.seo_image_url),
    host_podcast_id  = coalesce(p.host_podcast_id, rp.host_podcast_id),
    ai_research      = coalesce(p.ai_research, rp.ai_research),
    ai_updated_at    = coalesce(p.ai_updated_at, rp.ai_updated_at),
    x_follower_count = CASE WHEN coalesce(p.x_follower_count, 0) = 0
                            THEN coalesce(rp.x_follower_count, 0)
                            ELSE p.x_follower_count END,
    social_links     = CASE WHEN p.social_links = '[]'::jsonb
                            THEN coalesce(rp.social_links, '[]'::jsonb)
                            ELSE p.social_links END,
    wikidata_metadata = coalesce(p.wikidata_metadata, rp.wikidata_metadata),
    updated_at        = NOW()
  FROM public.reserved_profiles rp
  WHERE rp.x_handle IS NOT NULL
    AND rp.x_handle = p.x_handle;

  -- 2. Bridge matched rows.
  UPDATE public.reserved_profiles rp
  SET profile_id = p.id
  FROM public.profiles p
  WHERE rp.profile_id IS NULL
    AND rp.x_handle IS NOT NULL
    AND p.x_handle = rp.x_handle;
  GET DIAGNOSTICS v_matched = ROW_COUNT;

  -- 3. Insert unmatched rows (pre-generated ids so the bridge update is exact;
  -- includes rows with NULL x_handle, e.g. X-less wikidata people).
  CREATE TEMP TABLE _rp_to_insert ON COMMIT DROP AS
  SELECT rp.id AS reserved_id,
         gen_random_uuid() AS new_profile_id,
         rp.x_handle, rp.first_name, rp.last_name, rp.bio, rp.image_url,
         rp.seo_image_url, rp.host_podcast_id, rp.ai_research, rp.ai_updated_at,
         rp.x_follower_count, rp.social_links, rp.wikidata_metadata
  FROM public.reserved_profiles rp
  WHERE rp.profile_id IS NULL;

  INSERT INTO public.profiles (
    id, profile_type, node_type, x_handle, first_name, last_name, bio, image_url,
    seo_image_url, host_podcast_id, ai_research, ai_updated_at,
    x_follower_count, social_links, wikidata_metadata, slug
  )
  SELECT
    new_profile_id, 'reserved', 'kol', x_handle, first_name, last_name, bio, image_url,
    seo_image_url, host_podcast_id, ai_research, ai_updated_at,
    coalesce(x_follower_count, 0), coalesce(social_links, '[]'::jsonb), wikidata_metadata,
    public.generate_profile_slug(coalesce(
      NULLIF(trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), ''),
      NULLIF(regexp_replace(coalesce(x_handle, ''), '^@', ''), ''),
      'profile'))
  FROM _rp_to_insert;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  UPDATE public.reserved_profiles rp
  SET profile_id = t.new_profile_id
  FROM _rp_to_insert t
  WHERE rp.id = t.reserved_id;

  -- 4. Verifier: every reserved_profiles row must be bridged.
  SELECT COUNT(*) INTO v_unbridged
  FROM public.reserved_profiles WHERE profile_id IS NULL;
  IF v_unbridged > 0 THEN
    RAISE EXCEPTION 'reserved_profiles merge incomplete: % rows unbridged', v_unbridged;
  END IF;

  RAISE NOTICE 'reserved_profiles merge: % matched/enriched, % inserted as reserved profiles',
    v_matched, v_inserted;
END $$;

COMMENT ON TABLE public.reserved_profiles IS
  'DEPRECATED (2026-06): merged into profiles (see profiles.profile_type=''reserved''). Frozen — no new writes. Readers migrate per feature-set PR; table dropped in the cleanup PR.';
```

- [ ] **Step 2: Apply + smoke-check**

Run: `supabase db reset 2>&1 | tail -5`
psql: `SELECT count(*) FROM reserved_profiles WHERE profile_id IS NULL;` → `0`

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260610100002_merge_reserved_profiles_into_profiles.sql
git commit -m "feat(db): merge reserved_profiles into profiles, freeze reserved_profiles (foundation)"
```

### Task 5: pgTAP tests for the merge

**Files:**
- Create: `supabase/tests/database/identity/merge_reserved_profiles.test.sql`
- Create: `supabase/tests/helpers/run_reserved_profiles_merge.sql`

- [ ] **Step 1: Extract the merge DO-block into the shared helper**

`supabase/tests/helpers/run_reserved_profiles_merge.sql` = EXACTLY the `DO $$ ... END $$;`
block from Task 4 (steps 1–4 incl. verifier), copied verbatim so test and migration cannot drift.

- [ ] **Step 2: Write the test file**

```sql
-- Merge semantics: never-overwrite, fill-NULL-only, unmatched insert, bridge.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(7);

-- Case A: rp row matching an existing claimed profile — enrich only NULLs.
INSERT INTO public.profiles (id, first_name, last_name, email, x_handle, bio)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-000000000099', 'Keep', 'Me', 'keepme@test.dlogos', '@keepme', NULL);
INSERT INTO public.reserved_profiles (x_handle, first_name, last_name, bio, x_follower_count)
VALUES ('@keepme', 'Scraped', 'Name', 'Scraped bio', 12345);

-- Case B: rp row with no matching profile.
INSERT INTO public.reserved_profiles (x_handle, first_name, last_name, bio)
VALUES ('@brandnew', 'Brand', 'New', 'A new public figure');

-- Case C: rp row with NULL x_handle (X-less wikidata person).
INSERT INTO public.reserved_profiles (x_handle, first_name, last_name, bio)
VALUES (NULL, 'Xless', 'Person', 'No X account');

\i supabase/tests/helpers/run_reserved_profiles_merge.sql

SELECT is(
  (SELECT first_name || ' ' || last_name FROM public.profiles WHERE x_handle = '@keepme'),
  'Keep Me',
  'matched profile names not overwritten'
);
SELECT is(
  (SELECT bio FROM public.profiles WHERE x_handle = '@keepme'),
  'Scraped bio',
  'NULL bio filled from reserved_profiles'
);
SELECT is(
  (SELECT profile_type FROM public.profiles WHERE x_handle = '@keepme'),
  'user',
  'matched profile keeps profile_type=user'
);
SELECT is(
  (SELECT profile_type FROM public.profiles WHERE x_handle = '@brandnew'),
  'reserved',
  'unmatched rp row becomes a reserved profile'
);
SELECT matches(
  (SELECT slug FROM public.profiles WHERE x_handle = '@brandnew'),
  '^brand-new-[0-9a-f]{6}$',
  'inserted reserved profile got a name-based slug'
);
SELECT is(
  (SELECT count(*)::int FROM public.profiles
   WHERE first_name = 'Xless' AND profile_type = 'reserved' AND x_handle IS NULL),
  1,
  'X-less reserved_profiles row becomes an X-less reserved profile'
);
SELECT is(
  (SELECT count(*)::int FROM public.reserved_profiles WHERE profile_id IS NULL),
  0,
  'every reserved_profiles row is bridged'
);

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 3: Run**

Run: `scripts/run-pgtap.sh supabase/tests/database/identity/merge_reserved_profiles.test.sql`
Expected: 7/7 ok.

- [ ] **Step 4: Commit**

```bash
git add supabase/tests/database/identity/merge_reserved_profiles.test.sql supabase/tests/helpers/run_reserved_profiles_merge.sql
git commit -m "test(db): reserved_profiles merge semantics (never-overwrite, X-less, bridge)"
```

### Task 6: x-profile-fetcher edge function → profiles

**Files:**
- Modify: `supabase/functions/x-profile-fetcher/index.ts`

- [ ] **Step 1: Replace the reserved_profiles cache check (lines ~71–98)**

```typescript
    // Check if we already have scraped data for this handle on a profile
    const { data: existingScraped } = await supabaseClient
      .from("profiles")
      .select("id, x_follower_count")
      .eq("x_handle", x_handle)
      .gt("x_follower_count", 0)
      .maybeSingle();

    if (existingScraped) {
      await supabaseClient.rpc("update_profile_from_x_data", {
        p_profile_id: profile_id,
        p_x_handle: x_handle,
        p_follower_count: existingScraped.x_follower_count || 0,
      });

      return new Response(
        JSON.stringify({
          success: true,
          data: { message: "Profile updated from existing scraped profile data" },
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }
```

- [ ] **Step 2: Replace the reserved_profiles insert after the Apify scrape (lines ~132–146)**

```typescript
      // Persist scraped data onto the profile row (fill-empty-only for
      // user-editable fields; never clobber what a user typed).
      const { data: targetProfile } = await supabaseClient
        .from("profiles")
        .select("id, first_name, last_name, bio, image_url")
        .eq("id", profile_id)
        .single();

      const scrapedUpdate: Record<string, unknown> = {
        x_follower_count: profileData.sub_count || 0,
      };
      if (targetProfile && !targetProfile.first_name && !targetProfile.last_name) {
        scrapedUpdate.first_name = profileData.name?.split(" ")[0] || null;
        scrapedUpdate.last_name = profileData.name?.split(" ").slice(1).join(" ") || null;
      }
      if (targetProfile && !targetProfile.bio) scrapedUpdate.bio = profileData.desc || null;
      if (targetProfile && !targetProfile.image_url) {
        scrapedUpdate.image_url = getHighResTwitterAvatar(profileData.avatar || "");
      }

      const { error: updateError } = await supabaseClient
        .from("profiles")
        .update(scrapedUpdate)
        .eq("id", profile_id);
      if (updateError) {
        console.error("Error updating profile with scraped data:", updateError);
      }
```

(The existing `update_profile_from_x_data` RPC call below stays — it sets follower count + node_type.)

- [ ] **Step 3: Verify**

Run: `grep -n reserved_profiles supabase/functions/x-profile-fetcher/index.ts` → no output.

- [ ] **Step 4: Commit**

```bash
git add supabase/functions/x-profile-fetcher/index.ts
git commit -m "feat(scraper): x-profile-fetcher writes profiles, stops touching reserved_profiles"
```

### Task 7: Remaining writers + claim flow

**Files:**
- Modify: `pages/api/v2/admin/speakers/[xHandle]/photo.ts` (lines ~129–168)
- Modify: `pages/api/v2/admin/speakers/[xHandle]/hosts-podcast.ts` (lines ~73–91)
- Modify: `pages/api/v2/profiles/search.ts` (DB fallback ~100–125, self-heal insert ~168–185)
- Modify: `pages/api/v2/campaigns/[slug]/add-signatures.ts`
- Modify: `pages/api/v2/profiles/add-fans.ts`
- Modify: `pages/api/v2/profiles/claim.ts`
- Modify: `scripts/import-wikidata-speakers/run.mjs`

- [ ] **Step 1: photo.ts — drop both reserved_profiles blocks, keep/extend the profiles one**

```typescript
    // 2. Update profiles.image_url for that handle; create a reserved profile
    // if none exists so the image has a row to live on.
    const { data: updatedProfiles, error: pUpdateError } = await service
      .from("profiles")
      .update({ image_url: publicUrl })
      .filter("x_handle", "ilike", handleWithAt)
      .select("id");
    if (pUpdateError) {
      console.error("profiles update error:", pUpdateError);
    }
    if (!pUpdateError && (updatedProfiles?.length ?? 0) === 0) {
      const { error: pInsertError } = await service.from("profiles").insert({
        x_handle: handleWithAt.toLowerCase(),
        image_url: publicUrl,
        first_name: fallbackName,
        profile_type: "reserved",
        node_type: "kol",
      });
      if (pInsertError) {
        console.error("profiles insert error:", pInsertError);
      }
    }
```

- [ ] **Step 2: hosts-podcast.ts — same pattern**

Delete the `reserved_profiles` update block; change the profiles update to `.select("id")`
and insert `{ x_handle: handleWithAt.toLowerCase(), host_podcast_id: podcast_id, profile_type: "reserved", node_type: "kol" }`
when zero rows matched.

- [ ] **Step 3: search.ts — DB fallback + self-heal target profiles**

DB fallback: `.from("profiles")`, select
`"id, first_name, last_name, x_handle, bio, image_url, x_follower_count, slug, created_at, updated_at"`,
add `.or("profile_type.eq.reserved,node_type.eq.kol")` (keeps fan accounts out of speaker
search). Self-heal insert: `.from("profiles")` with `profile_type: "reserved"`,
`node_type: "kol"`, and `x_handle: formatTwitterHandle(cleanXHandle)` — profiles' CHECK
requires @lowercase; the old rp insert used a bare handle and would now violate it.

- [ ] **Step 4: add-signatures.ts + add-fans.ts**

add-signatures `getOrCreateSignerProfile`: delete step "2. Check reserved_profiles"
(profiles-miss goes straight to Apify). add-fans: delete its reserved_profiles write.

- [ ] **Step 5: claim.ts — flip profile_type on claim**

Where the claim attaches auth identity to the profile row (the `profiles` UPDATE setting
`supabase_user_id` / `dynamic_user_id` / email), add `profile_type: "user"` to the same
payload (both update and insert-merge paths if present).
Verify: `grep -n "profile_type" pages/api/v2/profiles/claim.ts` → ≥1 hit on the update path.

- [ ] **Step 6: wikidata importer**

`findExistingHandles` queries `.from("profiles")` (same two-format dedup); insert batches
target `.from("profiles")` with each row gaining `profile_type: "reserved", node_type: "kol"`.
Select-back column list unchanged.

- [ ] **Step 7: Verify + typecheck**

Run: `grep -rn "reserved_profiles" supabase/functions/x-profile-fetcher pages/api/v2/admin/speakers pages/api/v2/profiles/search.ts pages/api/v2/profiles/add-fans.ts pages/api/v2/profiles/claim.ts "pages/api/v2/campaigns/[slug]/add-signatures.ts" scripts/import-wikidata-speakers/`
Expected: no output. Then `npx tsc --noEmit` → 0.

- [ ] **Step 8: Commit**

```bash
git add pages/api/v2/admin/speakers pages/api/v2/profiles/search.ts pages/api/v2/profiles/add-fans.ts pages/api/v2/profiles/claim.ts "pages/api/v2/campaigns/[slug]/add-signatures.ts" scripts/import-wikidata-speakers/run.mjs
git commit -m "feat(writers): all scraper/admin write paths target profiles; reserved_profiles frozen"
```

---

# PHASE N — Nomination feature set (nominate, vote/unvote, comment)

### Task 8: Migration `20260610100003_nomination_signatures_nominee_profile.sql`

**Files:**
- Create: `supabase/migrations/20260610100003_nomination_signatures_nominee_profile.sql`

- [ ] **Step 1: Write the migration**

```sql
-- nomination_signatures gets nominee_profile_id as THE nominee identity.
-- x_handle becomes nullable (people without X accounts can be nominated).
-- A BEFORE trigger keeps the pair coherent and auto-creates reserved profiles
-- for brand-new handles. v1 RPCs (create_nomination_signature etc.) keep
-- working unchanged: they write x_handle, the trigger fills nominee_profile_id.

-- 1. Column (RESTRICT: deleting a profile that holds signatures must be explicit).
ALTER TABLE public.nomination_signatures
  ADD COLUMN IF NOT EXISTS nominee_profile_id UUID REFERENCES public.profiles(id) ON DELETE RESTRICT;

-- 2. x_handle optional + CHECK relaxed to allow NULL.
ALTER TABLE public.nomination_signatures ALTER COLUMN x_handle DROP NOT NULL;
ALTER TABLE public.nomination_signatures
  DROP CONSTRAINT IF EXISTS chk_nomination_signatures_x_handle_at_lower;
ALTER TABLE public.nomination_signatures
  ADD CONSTRAINT chk_nomination_signatures_x_handle_at_lower
  CHECK (x_handle IS NULL OR (x_handle = lower(x_handle) AND x_handle LIKE '@%'));

-- 3. Backfill (BEFORE attaching the trigger so the per-row consistency check
-- doesn't run for every backfilled row).
DO $$
DECLARE
  v_orphans INT;
BEGIN
  UPDATE public.nomination_signatures ns
  SET nominee_profile_id = p.id
  FROM public.profiles p
  WHERE ns.nominee_profile_id IS NULL
    AND ns.x_handle IS NOT NULL
    AND p.x_handle = ns.x_handle;

  -- handles that exist on NO profile (not even via the reserved_profiles merge)
  -- become fresh reserved profiles, then link.
  INSERT INTO public.profiles (x_handle, profile_type, node_type)
  SELECT DISTINCT ns.x_handle, 'reserved', 'kol'
  FROM public.nomination_signatures ns
  WHERE ns.nominee_profile_id IS NULL AND ns.x_handle IS NOT NULL
  ON CONFLICT (x_handle) DO NOTHING;

  UPDATE public.nomination_signatures ns
  SET nominee_profile_id = p.id
  FROM public.profiles p
  WHERE ns.nominee_profile_id IS NULL
    AND ns.x_handle IS NOT NULL
    AND p.x_handle = ns.x_handle;

  SELECT COUNT(*) INTO v_orphans
  FROM public.nomination_signatures
  WHERE x_handle IS NOT NULL AND nominee_profile_id IS NULL;
  IF v_orphans > 0 THEN
    RAISE EXCEPTION 'signature nominee backfill incomplete: % orphans', v_orphans;
  END IF;
END $$;

-- 4. Sync trigger.
CREATE OR REPLACE FUNCTION public.tg_sync_nominee_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_profile_id     UUID;
  v_profile_handle TEXT;
BEGIN
  IF NEW.x_handle IS NULL AND NEW.nominee_profile_id IS NULL THEN
    RAISE EXCEPTION 'nomination_signatures: either x_handle or nominee_profile_id is required';
  END IF;

  IF NEW.x_handle IS NOT NULL THEN
    NEW.x_handle := '@' || lower(regexp_replace(NEW.x_handle, '^[@/]+', ''));
  END IF;

  -- Both set: they must agree.
  IF NEW.x_handle IS NOT NULL AND NEW.nominee_profile_id IS NOT NULL THEN
    SELECT x_handle INTO v_profile_handle
    FROM public.profiles WHERE id = NEW.nominee_profile_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'nomination_signatures: nominee profile % does not exist', NEW.nominee_profile_id;
    END IF;
    IF v_profile_handle IS DISTINCT FROM NEW.x_handle THEN
      RAISE EXCEPTION 'nomination_signatures: x_handle % does not match nominee profile % (its handle: %)',
        NEW.x_handle, NEW.nominee_profile_id, v_profile_handle;
    END IF;
    RETURN NEW;
  END IF;

  -- Handle only: resolve or auto-create a reserved profile (race-safe).
  IF NEW.x_handle IS NOT NULL THEN
    SELECT id INTO v_profile_id FROM public.profiles WHERE x_handle = NEW.x_handle;
    IF v_profile_id IS NULL THEN
      INSERT INTO public.profiles (x_handle, profile_type, node_type)
      VALUES (NEW.x_handle, 'reserved', 'kol')
      ON CONFLICT (x_handle) DO NOTHING
      RETURNING id INTO v_profile_id;
      IF v_profile_id IS NULL THEN
        SELECT id INTO v_profile_id FROM public.profiles WHERE x_handle = NEW.x_handle;
      END IF;
      IF v_profile_id IS NULL THEN
        RAISE EXCEPTION 'nomination_signatures: could not resolve profile for %', NEW.x_handle;
      END IF;
    END IF;
    NEW.nominee_profile_id := v_profile_id;
    RETURN NEW;
  END IF;

  -- FK only: derive x_handle from the profile (stays NULL for X-less nominees — valid).
  SELECT x_handle INTO v_profile_handle
  FROM public.profiles WHERE id = NEW.nominee_profile_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'nomination_signatures: nominee profile % does not exist', NEW.nominee_profile_id;
  END IF;
  NEW.x_handle := v_profile_handle;
  RETURN NEW;
END;
$$;
-- SECURITY DEFINER: anon/auth signature writers must auto-create reserved profiles
-- despite profiles' RLS insert policy. NO EXECUTE grants: reachable only as a trigger.

DROP TRIGGER IF EXISTS sync_nominee_profile ON public.nomination_signatures;
CREATE TRIGGER sync_nominee_profile
  BEFORE INSERT OR UPDATE OF x_handle, nominee_profile_id ON public.nomination_signatures
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_nominee_profile();

-- 5. Lock down + dedupe key + index.
ALTER TABLE public.nomination_signatures ALTER COLUMN nominee_profile_id SET NOT NULL;

DO $$ BEGIN
  ALTER TABLE public.nomination_signatures
    ADD CONSTRAINT nomination_signatures_podcast_nominee_email_unique
    UNIQUE (podcast_id, nominee_profile_id, email);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- Cannot collide on existing data: signatures x_handle is canonical (CHECK) and unique
-- per person (profiles_x_handle_unique), so (podcast,x_handle,email) uniqueness implies
-- (podcast,nominee_profile_id,email) uniqueness for backfilled rows.

CREATE INDEX IF NOT EXISTS idx_nomination_signatures_nominee_profile
  ON public.nomination_signatures (podcast_id, nominee_profile_id);

COMMENT ON COLUMN public.nomination_signatures.nominee_profile_id IS
  'THE nominee identity (profiles.id). x_handle is a derived, optional attribute kept in sync by trigger; NULL x_handle = nominee has no X account.';
```

- [ ] **Step 2: Apply + smoke-check**

Run: `supabase db reset 2>&1 | tail -5`
psql: `SELECT count(*) FROM nomination_signatures WHERE nominee_profile_id IS NULL;` → `0`
Then insert a signature with a brand-new `@somebodybrandnew` handle and confirm a
`reserved` profile with a slug appeared (exact statements in the smoke-check of the
original Task 6 — unchanged).

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260610100003_nomination_signatures_nominee_profile.sql
git commit -m "feat(db): signatures keyed by nominee_profile_id; x_handle now optional (nomination)"
```

### Task 9: pgTAP tests for the signatures trigger + backfill

**Files:**
- Create: `supabase/tests/database/identity/nomination_signatures_profile.test.sql`

- [ ] **Step 1: Write the test file** — 9 assertions covering: fixture signatures all got the
FK; auto-created profile is `reserved/kol`; trigger normalizes `@ElonMusk` → `@elonmusk`
resolving to the SAME profile (no duplicate); FK-only insert derives the handle; X-less
nominee signature stores NULL x_handle; duplicate (podcast, nominee, email) for X-less
nominees throws `23505`; handle/FK mismatch throws `P0001`; neither-set throws `P0001`:

```sql
-- sync_nominee_profile trigger: all four quadrants + X-less nominees + dedupe.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(9);

SELECT is(
  (SELECT count(*)::int FROM public.nomination_signatures WHERE nominee_profile_id IS NULL),
  0,
  'every fixture signature got nominee_profile_id from the trigger'
);

SELECT is(
  (SELECT profile_type || '/' || node_type FROM public.profiles WHERE x_handle = '@elonmusk'),
  'reserved/kol',
  'handle-only insert auto-created a reserved kol profile'
);

INSERT INTO public.nomination_signatures
  (podcast_id, x_handle, first_name, last_name, email, invite_code, signature_number)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', '@ElonMusk', 'Norm', 'Alize', 'norm@test.dlogos', 'norm0001', 1);
SELECT is(
  (SELECT x_handle FROM public.nomination_signatures WHERE email = 'norm@test.dlogos'),
  '@elonmusk',
  'trigger normalizes x_handle to @lowercase'
);
SELECT is(
  (SELECT count(*)::int FROM public.profiles WHERE x_handle = '@elonmusk'),
  1,
  'normalized variant resolved to the SAME profile (no duplicate)'
);

INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003', p.id, 'Fk', 'Only', 'fkonly@test.dlogos', 'fkon0001', 1
FROM public.profiles p WHERE p.x_handle = '@sama';
SELECT is(
  (SELECT x_handle FROM public.nomination_signatures WHERE email = 'fkonly@test.dlogos'),
  '@sama',
  'FK-only insert derives x_handle from the profile'
);

INSERT INTO public.profiles (id, first_name, last_name, profile_type, node_type)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-000000000777', 'No', 'Xaccount', 'reserved', 'kol');
INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000777',
   'Fan', 'One', 'fan1@test.dlogos', 'xles0001', 1);
SELECT is(
  (SELECT x_handle FROM public.nomination_signatures WHERE email = 'fan1@test.dlogos'),
  NULL,
  'X-less nominee signature stores NULL x_handle'
);

SELECT throws_ok(
  $$ INSERT INTO public.nomination_signatures
       (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000777',
        'Fan', 'One', 'fan1@test.dlogos', 'xles0002', 2) $$,
  '23505', NULL,
  'duplicate (podcast, nominee, email) rejected for X-less nominees'
);

SELECT throws_ok(
  $$ INSERT INTO public.nomination_signatures
       (podcast_id, x_handle, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
     SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003', '@elonmusk', p.id, 'Mis', 'Match', 'mm@test.dlogos', 'mism0001', 1
     FROM public.profiles p WHERE p.x_handle = '@sama' $$,
  'P0001', NULL,
  'x_handle/nominee_profile_id mismatch raises'
);

SELECT throws_ok(
  $$ INSERT INTO public.nomination_signatures
       (podcast_id, first_name, last_name, email, invite_code, signature_number)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'No', 'Nominee', 'nn@test.dlogos', 'none0001', 1) $$,
  'P0001', NULL,
  'signature without any nominee identity raises'
);

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: Run + regression gate**

`scripts/run-pgtap.sh supabase/tests/database/identity/nomination_signatures_profile.test.sql` → 9/9.
`npm run test:db:characterization` → still green (v1 RPC writes x_handle only; trigger must keep it working).

- [ ] **Step 3: Commit**

```bash
git add supabase/tests/database/identity/nomination_signatures_profile.test.sql
git commit -m "test(db): nominee_profile trigger quadrants, X-less nominees, dedupe"
```

### Task 10: `nomineeProfileService` — resolvers (TDD)

**Files:**
- Create: `services/nomineeProfileService.ts`
- Test: `services/__tests__/nomineeProfileService.test.ts`

- [ ] **Step 1: Write the failing tests** (mock the supabase client; mirror the
chainable-mock pattern in `pages/api/v2/admin/speakers/[xHandle]/__tests__/photo.test.ts`)

```typescript
import {
  getProfileBySlug,
  getProfileByXHandle,
  getOrCreateNomineeProfile,
} from "@/services/nomineeProfileService";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
}));

type Row = Record<string, unknown>;
function mockClient(rows: { maybeSingle?: Row | null; insertResult?: Row | null }) {
  const chain: any = {
    from: jest.fn(() => chain),
    select: jest.fn(() => chain),
    insert: jest.fn(() => chain),
    eq: jest.fn(() => chain),
    maybeSingle: jest.fn(async () => ({ data: rows.maybeSingle ?? null, error: null })),
    single: jest.fn(async () => ({ data: rows.insertResult ?? null, error: null })),
  };
  (createBackendServiceRoleClient as jest.Mock).mockReturnValue(chain);
  return chain;
}

describe("getProfileBySlug", () => {
  it("queries profiles by slug", async () => {
    const chain = mockClient({ maybeSingle: { id: "p1", slug: "elon-musk-a7b2c9" } });
    const profile = await getProfileBySlug("elon-musk-a7b2c9");
    expect(chain.from).toHaveBeenCalledWith("profiles");
    expect(chain.eq).toHaveBeenCalledWith("slug", "elon-musk-a7b2c9");
    expect(profile?.id).toBe("p1");
  });
});

describe("getProfileByXHandle", () => {
  it("normalizes the handle to @lowercase before querying", async () => {
    const chain = mockClient({ maybeSingle: { id: "p1", x_handle: "@elonmusk" } });
    await getProfileByXHandle("ElonMusk");
    expect(chain.eq).toHaveBeenCalledWith("x_handle", "@elonmusk");
  });
  it("returns null for empty handles", async () => {
    mockClient({});
    expect(await getProfileByXHandle("")).toBeNull();
  });
});

describe("getOrCreateNomineeProfile", () => {
  it("returns the existing profile when the handle is known", async () => {
    const chain = mockClient({ maybeSingle: { id: "p1", x_handle: "@elonmusk" } });
    const profile = await getOrCreateNomineeProfile({ xHandle: "@elonmusk" });
    expect(profile.id).toBe("p1");
    expect(chain.insert).not.toHaveBeenCalled();
  });
  it("creates a reserved kol profile for unknown handles", async () => {
    const chain = mockClient({ maybeSingle: null, insertResult: { id: "p2", x_handle: "@brandnew" } });
    const profile = await getOrCreateNomineeProfile({ xHandle: "@brandnew" });
    expect(chain.insert).toHaveBeenCalledWith(
      expect.objectContaining({ x_handle: "@brandnew", profile_type: "reserved", node_type: "kol" })
    );
    expect(profile.id).toBe("p2");
  });
  it("creates an X-less reserved profile from a name", async () => {
    const chain = mockClient({ maybeSingle: null, insertResult: { id: "p3", x_handle: null } });
    const profile = await getOrCreateNomineeProfile({ name: "No Xaccount" });
    expect(chain.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        first_name: "No",
        last_name: "Xaccount",
        profile_type: "reserved",
        node_type: "kol",
      })
    );
    expect(profile.id).toBe("p3");
  });
  it("throws when neither handle nor name is given", async () => {
    mockClient({});
    await expect(getOrCreateNomineeProfile({})).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx jest services/__tests__/nomineeProfileService.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```typescript
// services/nomineeProfileService.ts
//
// Profile-keyed nominee identity helpers. Plain typed queries, no DB functions —
// the only DB logic is the sync trigger from migration 20260610100003.
// All helpers run server-side with the service-role client.

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { formatTwitterHandle } from "@/utils/utils";

export interface NomineeProfile {
  id: string;
  slug: string;
  first_name: string | null;
  last_name: string | null;
  x_handle: string | null;
  bio: string | null;
  image_url: string | null;
  profile_type: "user" | "reserved";
  node_type: "fan" | "kol" | "org";
  x_follower_count: number | null;
}

const PROFILE_COLUMNS =
  "id, slug, first_name, last_name, x_handle, bio, image_url, profile_type, node_type, x_follower_count";

export async function getProfileBySlug(slug: string): Promise<NomineeProfile | null> {
  if (!slug) return null;
  const sb = createBackendServiceRoleClient();
  const { data, error } = await sb
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`getProfileBySlug(${slug}): ${error.message}`);
  return (data as NomineeProfile | null) ?? null;
}

export async function getProfileByXHandle(xHandle: string): Promise<NomineeProfile | null> {
  const canonical = formatTwitterHandle(xHandle);
  if (!canonical) return null;
  const sb = createBackendServiceRoleClient();
  const { data, error } = await sb
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("x_handle", canonical)
    .maybeSingle();
  if (error) throw new Error(`getProfileByXHandle(${canonical}): ${error.message}`);
  return (data as NomineeProfile | null) ?? null;
}

export async function getProfileById(id: string): Promise<NomineeProfile | null> {
  if (!id) return null;
  const sb = createBackendServiceRoleClient();
  const { data, error } = await sb
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`getProfileById(${id}): ${error.message}`);
  return (data as NomineeProfile | null) ?? null;
}

export interface GetOrCreateNomineeInput {
  xHandle?: string | null;
  name?: string | null;
}

/**
 * Resolve a nominee profile by X handle, creating a reserved profile when the
 * handle (or X-less name) is new. TS twin of the tg_sync_nominee_profile
 * trigger for app flows that need the profile id before writing.
 */
export async function getOrCreateNomineeProfile(
  input: GetOrCreateNomineeInput
): Promise<NomineeProfile> {
  const canonical = formatTwitterHandle(input.xHandle ?? null);
  const name = input.name?.trim() || null;
  if (!canonical && !name) {
    throw new Error("getOrCreateNomineeProfile: xHandle or name is required");
  }

  if (canonical) {
    const existing = await getProfileByXHandle(canonical);
    if (existing) return existing;
  }

  const sb = createBackendServiceRoleClient();
  const [firstName, ...rest] = (name ?? canonical!.slice(1)).split(/\s+/);
  const { data, error } = await sb
    .from("profiles")
    .insert({
      x_handle: canonical, // null for X-less nominees
      first_name: firstName || null,
      last_name: rest.join(" ") || null,
      profile_type: "reserved",
      node_type: "kol",
    })
    .select(PROFILE_COLUMNS)
    .single();
  if (error) {
    // 23505 = lost an insert race on x_handle; the row exists now.
    if (canonical && (error as { code?: string }).code === "23505") {
      const winner = await getProfileByXHandle(canonical);
      if (winner) return winner;
    }
    throw new Error(`getOrCreateNomineeProfile: ${error.message}`);
  }
  return data as NomineeProfile;
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `npx jest services/__tests__/nomineeProfileService.test.ts` → PASS.

- [ ] **Step 5: Commit**

```bash
git add services/nomineeProfileService.ts services/__tests__/nomineeProfileService.test.ts
git commit -m "feat(services): nominee profile resolvers (slug/handle/get-or-create)"
```

### Task 11: Signature read helpers (TDD)

**Files:**
- Modify: `services/nomineeProfileService.ts` (append)
- Test: `services/__tests__/nomineeProfileService.test.ts` (append)

- [ ] **Step 1: Append failing tests**

```typescript
import {
  getNominationSignatures,
  getNominationSignatureCount,
} from "@/services/nomineeProfileService";

describe("getNominationSignatures", () => {
  it("filters by podcast + nominee profile and joins both profiles", async () => {
    const rows = [
      {
        id: "s1",
        display_name: "Alice",
        comment: "Yes!",
        created_at: "2026-06-01T00:00:00Z",
        nominee: { slug: "elon-musk-a7b2c9", x_handle: "@elonmusk" },
        signer: { slug: "alice-signer-1a2b3c", first_name: "Alice" },
      },
    ];
    const chain = mockClient({});
    chain.order = jest.fn(() => chain);
    chain.range = jest.fn(async () => ({ data: rows, error: null, count: 1 }));
    const result = await getNominationSignatures({
      podcastId: "pod1",
      nomineeProfileId: "p1",
      page: 1,
      perPage: 10,
    });
    expect(chain.from).toHaveBeenCalledWith("nomination_signatures");
    expect(chain.eq).toHaveBeenCalledWith("podcast_id", "pod1");
    expect(chain.eq).toHaveBeenCalledWith("nominee_profile_id", "p1");
    expect(result.signatures[0].nominee?.slug).toBe("elon-musk-a7b2c9");
    expect(result.total).toBe(1);
  });
});

describe("getNominationSignatureCount", () => {
  it("returns the exact count", async () => {
    const chain = mockClient({});
    let eqCalls = 0;
    chain.eq = jest.fn(() => {
      eqCalls += 1;
      // terminal .eq resolves the head-count query
      return eqCalls >= 2 ? Promise.resolve({ count: 42, error: null }) : chain;
    });
    const n = await getNominationSignatureCount({ podcastId: "pod1", nomineeProfileId: "p1" });
    expect(n).toBe(42);
  });
});
```

- [ ] **Step 2: Run** → FAIL (not exported).

- [ ] **Step 3: Implement (append to the service)**

```typescript
export interface SignerSummary {
  slug: string | null;
  first_name: string | null;
  last_name: string | null;
  image_url: string | null;
}

export interface NominationSignatureRow {
  id: string;
  display_name: string | null;
  comment: string | null;
  created_at: string;
  is_public: boolean | null;
  signature_number: number | null;
  nominee: { slug: string; x_handle: string | null; first_name: string | null; last_name: string | null; image_url: string | null } | null;
  signer: SignerSummary | null;
}

export interface GetSignaturesInput {
  podcastId: string;
  nomineeProfileId?: string;
  nomineeSlug?: string;
  nomineeXHandle?: string;
  page?: number;
  perPage?: number;
}

async function resolveNomineeProfileId(input: GetSignaturesInput): Promise<string | null> {
  if (input.nomineeProfileId) return input.nomineeProfileId;
  if (input.nomineeSlug) return (await getProfileBySlug(input.nomineeSlug))?.id ?? null;
  if (input.nomineeXHandle) return (await getProfileByXHandle(input.nomineeXHandle))?.id ?? null;
  return null;
}

/**
 * Signatures for a (podcast, nominee) pair — nominee resolvable by profile id,
 * slug, or legacy x_handle. Replaces x_handle-keyed direct queries.
 *
 * NOTE: the `profiles!<fk-name>` embed disambiguation is REQUIRED — the table
 * has two FKs to profiles (signer_id, nominee_profile_id). Verify the generated
 * constraint name with `\d nomination_signatures` (expected:
 * nomination_signatures_nominee_profile_id_fkey) and adjust if it differs.
 */
export async function getNominationSignatures(
  input: GetSignaturesInput
): Promise<{ signatures: NominationSignatureRow[]; total: number }> {
  const nomineeProfileId = await resolveNomineeProfileId(input);
  if (!nomineeProfileId) return { signatures: [], total: 0 };

  const page = Math.max(1, input.page ?? 1);
  const perPage = Math.min(100, Math.max(1, input.perPage ?? 20));
  const sb = createBackendServiceRoleClient();
  const { data, error, count } = await sb
    .from("nomination_signatures")
    .select(
      `
      id, display_name, comment, created_at, is_public, signature_number,
      nominee:profiles!nomination_signatures_nominee_profile_id_fkey (slug, x_handle, first_name, last_name, image_url),
      signer:profiles!nomination_signatures_signer_id_fkey (slug, first_name, last_name, image_url)
      `,
      { count: "exact" }
    )
    .eq("podcast_id", input.podcastId)
    .eq("nominee_profile_id", nomineeProfileId)
    .order("created_at", { ascending: false })
    .range((page - 1) * perPage, page * perPage - 1);

  if (error) throw new Error(`getNominationSignatures: ${error.message}`);
  return { signatures: (data ?? []) as unknown as NominationSignatureRow[], total: count ?? 0 };
}

export async function getNominationSignatureCount(input: {
  podcastId: string;
  nomineeProfileId: string;
}): Promise<number> {
  const sb = createBackendServiceRoleClient();
  const { count, error } = await sb
    .from("nomination_signatures")
    .select("id", { count: "exact", head: true })
    .eq("podcast_id", input.podcastId)
    .eq("nominee_profile_id", input.nomineeProfileId);
  if (error) throw new Error(`getNominationSignatureCount: ${error.message}`);
  return count ?? 0;
}
```

- [ ] **Step 4: Run** → PASS.

- [ ] **Step 5: Commit**

```bash
git add services/nomineeProfileService.ts services/__tests__/nomineeProfileService.test.ts
git commit -m "feat(services): signature read helpers keyed by nominee profile"
```

### Task 12: `createNominationSignature` helper (TDD)

**Files:**
- Modify: `services/nomineeProfileService.ts` (append)
- Test: `services/__tests__/nomineeProfileService.test.ts` (append)

- [ ] **Step 1: Append failing tests**

```typescript
import { createNominationSignature } from "@/services/nomineeProfileService";

describe("createNominationSignature", () => {
  it("uses the v1 RPC when the nominee has an x_handle", async () => {
    const chain = mockClient({ maybeSingle: { id: "p1", x_handle: "@elonmusk" } });
    chain.rpc = jest.fn(async () => ({
      data: [{ id: "s1", invite_code: "abc123", signature_number: 5, is_new: true }],
      error: null,
    }));
    const result = await createNominationSignature({
      podcastId: "pod1",
      nominee: { xHandle: "@elonmusk" },
      signer: { firstName: "A", lastName: "B", email: "a@b.c" },
    });
    expect(chain.rpc).toHaveBeenCalledWith(
      "create_nomination_signature",
      expect.objectContaining({ p_x_handle: "@elonmusk", p_podcast_id: "pod1" })
    );
    expect(result.is_new).toBe(true);
  });

  it("inserts directly for X-less nominees", async () => {
    const chain = mockClient({ maybeSingle: { id: "p9", x_handle: null, slug: "no-x-aaaaaa" } });
    chain.rpc = jest.fn(async () => ({ data: "xinv01", error: null })); // invite code generator
    let eqCalls = 0;
    const origEq = chain.eq;
    chain.eq = jest.fn((...args: unknown[]) => {
      eqCalls += 1;
      // the count query's terminal .eq resolves with count 3
      return eqCalls === 5 ? Promise.resolve({ count: 3, error: null }) : chain;
    });
    chain.single = jest.fn(async () => ({
      data: { id: "s2", invite_code: "xinv01", signature_number: 4 },
      error: null,
    }));
    const result = await createNominationSignature({
      podcastId: "pod1",
      nominee: { profileId: "p9" },
      signer: { firstName: "A", lastName: "B", email: "a@b.c" },
    });
    expect(chain.rpc).toHaveBeenCalledWith("generate_nomination_invite_code");
    expect(result.is_new).toBe(true);
    expect(result.signature_number).toBe(4);
  });
});
```

(If the eqCalls choreography proves brittle while implementing, restructure the mock so the
head-count select returns a thenable — keep the ASSERTIONS identical.)

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement (append)**

```typescript
export interface CreateSignatureInput {
  podcastId: string;
  nominee: { profileId?: string; slug?: string; xHandle?: string };
  signer: {
    signerId?: string | null;
    firstName: string;
    lastName: string;
    email: string;
    displayName?: string | null;
    isPublic?: boolean;
    comment?: string | null;
    ipHash?: string | null;
    referrerCode?: string | null;
  };
}

export interface CreateSignatureResult {
  id: string;
  invite_code: string;
  signature_number: number;
  is_new: boolean;
}

/**
 * Create a nomination signature for any nominee profile.
 *  - Nominee HAS an x_handle  → delegate to the v1 RPC (identical invite_code /
 *    signature_number / idempotency semantics; the DB trigger fills the FK).
 *  - X-less nominee           → direct insert with nominee_profile_id; the unique
 *    (podcast, nominee_profile_id, email) gives the same idempotency.
 */
export async function createNominationSignature(
  input: CreateSignatureInput
): Promise<CreateSignatureResult> {
  const sb = createBackendServiceRoleClient();
  const profile = input.nominee.profileId
    ? await getProfileById(input.nominee.profileId)
    : input.nominee.slug
      ? await getProfileBySlug(input.nominee.slug)
      : await getProfileByXHandle(input.nominee.xHandle ?? "");
  if (!profile) throw new Error("createNominationSignature: nominee profile not found");

  if (profile.x_handle) {
    const { data, error } = await sb.rpc("create_nomination_signature", {
      p_podcast_id: input.podcastId,
      p_x_handle: profile.x_handle,
      p_signer_id: input.signer.signerId ?? null,
      p_first_name: input.signer.firstName,
      p_last_name: input.signer.lastName,
      p_email: input.signer.email,
      p_display_name: input.signer.displayName ?? null,
      p_is_public: input.signer.isPublic ?? true,
      p_comment: input.signer.comment ?? null,
      p_ip_hash: input.signer.ipHash ?? null,
      p_referrer_code: input.signer.referrerCode ?? null,
    });
    if (error) throw new Error(`create_nomination_signature: ${error.message}`);
    const row = Array.isArray(data) ? data[0] : data;
    return row as CreateSignatureResult;
  }

  // X-less path: replicate the v1 RPC's behavior with plain queries.
  const { data: existing } = await sb
    .from("nomination_signatures")
    .select("id, invite_code, signature_number")
    .eq("podcast_id", input.podcastId)
    .eq("nominee_profile_id", profile.id)
    .eq("email", input.signer.email)
    .maybeSingle();
  if (existing) {
    return { ...(existing as Omit<CreateSignatureResult, "is_new">), is_new: false };
  }

  const { data: inviteCode, error: codeError } = await sb.rpc("generate_nomination_invite_code");
  if (codeError) throw new Error(`generate_nomination_invite_code: ${codeError.message}`);

  const nextNumber = (await getNominationSignatureCount({
    podcastId: input.podcastId,
    nomineeProfileId: profile.id,
  })) + 1;

  const { data: created, error: insertError } = await sb
    .from("nomination_signatures")
    .insert({
      podcast_id: input.podcastId,
      nominee_profile_id: profile.id,
      signer_id: input.signer.signerId ?? null,
      first_name: input.signer.firstName,
      last_name: input.signer.lastName,
      email: input.signer.email,
      display_name: input.signer.displayName ?? null,
      is_public: input.signer.isPublic ?? true,
      comment: input.signer.comment ?? null,
      ip_hash: input.signer.ipHash ?? null,
      invite_code: inviteCode,
      referrer_code: input.signer.referrerCode ?? null,
      signature_number: nextNumber,
    })
    .select("id, invite_code, signature_number")
    .single();
  if (insertError) throw new Error(`createNominationSignature insert: ${insertError.message}`);
  return { ...(created as Omit<CreateSignatureResult, "is_new">), is_new: true };
}
```

- [ ] **Step 4: Run full service suite** → PASS.

- [ ] **Step 5: Commit**

```bash
git add services/nomineeProfileService.ts services/__tests__/nomineeProfileService.test.ts
git commit -m "feat(services): createNominationSignature with X-less nominee support"
```

### Task 13: Leaderboard counts by profile — update `get_nomination_counts_v2` in place

**Files:**
- Create: `supabase/migrations/20260610100004_nomination_counts_by_profile.sql`
- Create: `supabase/tests/database/identity/nomination_counts_by_profile.test.sql`

**Why an RPC change is allowed here:** the no-new-RPCs rule targets the parallel v2 RPC
layer. `get_nomination_counts_v2` already exists because app-side aggregation was WRONG
(PostgREST's ~1000-row cap silently truncated counts for big podcasts — see
`20260416100000_add_get_nomination_counts_rpc.sql`). Grouping must stay DB-side; we update
the existing function in place. Grouped by `x_handle` it can never show X-less nominees —
grouped by `nominee_profile_id` it handles everyone.

- [ ] **Step 1: Write the migration**

Start from the body of `20260416100000_add_get_nomination_counts_rpc.sql` and apply
exactly these diffs (DROP + recreate — the return table changes):

```sql
-- Regroup get_nomination_counts_v2 by nominee_profile_id so X-less nominees count.
-- Same name/params (+ p_nominee_profile_id), return table gains nominee_profile_id + slug;
-- x_handle column is kept for back-compat and is NULL for X-less nominees.

DROP FUNCTION IF EXISTS get_nomination_counts_v2(UUID, TEXT, INTEGER, TEXT, BOOLEAN, INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION get_nomination_counts_v2(
  p_podcast_id          UUID,
  p_x_handle            TEXT    DEFAULT NULL,
  p_days                INTEGER DEFAULT NULL,
  p_sort_by             TEXT    DEFAULT 'votes',
  p_sort_desc           BOOLEAN DEFAULT TRUE,
  p_limit               INTEGER DEFAULT 10,
  p_offset              INTEGER DEFAULT 0,
  p_nominee_profile_id  UUID    DEFAULT NULL
)
RETURNS TABLE (
  nominee_profile_id UUID,
  slug               TEXT,
  x_handle           TEXT,
  total_count        BIGINT,
  period_count       BIGINT,
  first_signed_at    TIMESTAMPTZ,
  latest_signed_at   TIMESTAMPTZ,
  total_nominees     BIGINT
)
LANGUAGE sql
STABLE
AS $$
  WITH counts AS (
    SELECT
      ns.nominee_profile_id,
      COUNT(*)                                            AS total_count,
      COUNT(*) FILTER (
        WHERE p_days IS NOT NULL
          AND ns.created_at >= NOW() - (p_days || ' days')::interval
      )                                                   AS period_count,
      MIN(ns.created_at)                                  AS first_signed_at,
      MAX(ns.created_at)                                  AS latest_signed_at
    FROM nomination_signatures ns
    WHERE ns.podcast_id = p_podcast_id
      AND (p_nominee_profile_id IS NULL OR ns.nominee_profile_id = p_nominee_profile_id)
    GROUP BY ns.nominee_profile_id
  )
  SELECT
    c.nominee_profile_id,
    p.slug,
    p.x_handle,
    c.total_count,
    c.period_count,
    c.first_signed_at,
    c.latest_signed_at,
    COUNT(*) OVER ()  AS total_nominees
  FROM counts c
  JOIN profiles p ON p.id = c.nominee_profile_id
  WHERE (p_x_handle IS NULL
         OR p.x_handle = '@' || lower(regexp_replace(p_x_handle, '^@', '')))
  ORDER BY
    CASE WHEN p_sort_by = 'created_at' AND p_sort_desc THEN c.latest_signed_at END DESC,
    CASE WHEN p_sort_by = 'created_at' AND NOT p_sort_desc THEN c.latest_signed_at END ASC,
    CASE WHEN p_sort_by <> 'created_at' AND p_sort_desc THEN c.total_count END DESC,
    CASE WHEN p_sort_by <> 'created_at' AND NOT p_sort_desc THEN c.total_count END ASC
  LIMIT p_limit OFFSET p_offset;
$$;

GRANT EXECUTE ON FUNCTION get_nomination_counts_v2(UUID, TEXT, INTEGER, TEXT, BOOLEAN, INTEGER, INTEGER, UUID)
  TO authenticated, anon, service_role;
```

IMPORTANT: before finalizing, diff against `20260416100000_add_get_nomination_counts_rpc.sql`
and replicate any sort/filter semantics the original implements that this draft missed
(its period-count and sort behavior must match for existing handles — characterization for
this endpoint is the jest test in Task 14).

- [ ] **Step 2: pgTAP test** `nomination_counts_by_profile.test.sql`: fixture has Lex×Elon=4,
Lex×Sama=2, Lex×Naval=1 → assert top row is elon with `total_count` 4 and a non-null slug;
insert an X-less nominee + 1 signature → assert it appears with `x_handle IS NULL`;
assert `p_x_handle => 'elonmusk'` (bare, legacy caller form) still filters to elon.

- [ ] **Step 3: Run + commit**

```bash
scripts/run-pgtap.sh supabase/tests/database/identity/nomination_counts_by_profile.test.sql
git add supabase/migrations/20260610100004_nomination_counts_by_profile.sql supabase/tests/database/identity/nomination_counts_by_profile.test.sql
git commit -m "feat(db): nomination counts grouped by nominee profile (X-less nominees count)"
```

### Task 14: Switch the Nomination endpoints

**Files:**
- Modify: `pages/api/v2/podcasts/[id]/nominations/index.ts` (leaderboard/list)
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts` (GET list / POST vote / DELETE unvote)
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/comment.ts` (PUT/DELETE comment)
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/stats.ts` (signer stats)

Request params stay xHandle-based (data layer only; URL/route changes are PR 7).
Responses gain additive `nominee.slug` / `signer.slug` fields.

- [ ] **Step 1: nominations/index.ts** — consume the new `get_nomination_counts_v2` columns
(`nominee_profile_id`, `slug`, nullable `x_handle`); replace its nominee-profile enrichment
read of `reserved_profiles` with `profiles` (select by the returned `nominee_profile_id`s:
`first_name, last_name, bio, image_url, x_follower_count, slug`). Key response rows by
`nominee_profile_id`; keep emitting `x_handle` for back-compat.

- [ ] **Step 2: signatures/index.ts** —
GET (line ~159): replace the direct `from("nomination_signatures")` query with
`getNominationSignatures({podcastId, nomineeXHandle: xHandle, page, perPage})`, preserving
the existing response mapping.
POST (line ~320): replace `supabase.rpc("create_nomination_signature", ...)` (line ~407)
with `createNominationSignature({...})` passing the same fields.
DELETE/unvote (line ~502): resolve the nominee with `getProfileByXHandle(xHandle)` and
scope the delete by `nominee_profile_id` instead of x_handle equality; keep the same
auth/ownership checks.

- [ ] **Step 3: comment.ts** — the signature lookup currently matches
`.ilike("x_handle", normalizedHandle)` (lines ~78 and ~109): resolve the profile once via
`getProfileByXHandle(xHandle)` and match `.eq("nominee_profile_id", profile.id)` instead
(works for X-less signatures once slug-keyed routes land). PUT and DELETE branches both.

- [ ] **Step 4: stats.ts** — same swap: resolve profile, query by `nominee_profile_id`.

- [ ] **Step 5: Integration tests** — extend the existing `__tests__` next to the endpoints
(mock `@/services/nomineeProfileService`, mirroring sibling endpoint tests):
GET returns rows with `nominee.slug`/`signer.slug`; POST returns the v1-shaped
`{id, invite_code, signature_number, is_new}`; DELETE removes by resolved profile;
comment PUT/DELETE resolve through the profile. Existing tests must pass unmodified
(contract unchanged).

- [ ] **Step 6: Run + commit**

```bash
npx jest "pages/api/v2/podcasts/[id]/nominations" && npx tsc --noEmit
git add "pages/api/v2/podcasts/[id]/nominations"
git commit -m "feat(api): nomination endpoints (vote/unvote/comment/stats/list) keyed by nominee profile"
```

---

# PHASE D — Docs, gate, PR

### Task 15: Surface-map document

**Files:**
- Create: `docs/migrations/2026-06-profiles-consolidation-surface-map.md`

- [ ] **Step 1: Generate the inventory**

`grep -rln "reserved_profiles" pages components services hooks supabase/functions scripts --include="*.ts" --include="*.tsx" --include="*.mjs" | sort`
plus `grep -rln "reserved_profiles" supabase/migrations | sort` (RPC surface).

- [ ] **Step 2: Write the doc**, organized BY FEATURE SET to mirror the PR roadmap:

1. **Updated in PR 1** — Tasks 6/7/13/14 files, one line each.
2. **Per follow-up feature set (PRs 2–6)** — for each: the files/RPCs it owns that still
   read `reserved_profiles` or key on x_handle, what changes, and its priority
   (PR 2 speaker pages first — most-visible stale surface).
3. **Redundant — delete in cleanup PR (8)** — `reserved_profiles` + bridge, legacy
   `(podcast_id, x_handle, email)` unique, x_handle CHECKs once columns retire.
4. **Test documentation** — `identity/*` pgTAP = triggers/backfills/counts;
   `characterization/*` = v1 RPC behavior lock; `services/__tests__` = helper units;
   endpoint `__tests__` = API contracts; how to run each (`npm run test:db`, `npm test`,
   Docker prerequisite).

- [ ] **Step 3: Commit**

```bash
git add docs/migrations/2026-06-profiles-consolidation-surface-map.md
git commit -m "docs: profiles-consolidation surface map by feature set + test docs"
```

### Task 16: Final verification + PR to testnet

- [ ] **Step 1: Full local gate**

```bash
npx tsc --noEmit                       # 0 errors
npx jest                               # all suites green
supabase db reset && npm run test:db   # all pgTAP files green (Docker)
```

- [ ] **Step 2: x_handle audit diff**

`psql "$DB_URL" -f supabase/tests/audits/x_handle_state.sql` vs
`supabase/tests/audits/baseline_local.txt` — only the new columns/constraints differ.

- [ ] **Step 3: CONFIRM WITH ANKIT, then push + PR**

```bash
git push -u origin feature/profiles-consolidation-slugs
gh pr create --base develop --title "feat(identity): profiles consolidation + slug-keyed Nomination feature set" --body "<from template below>"
```
PR body: the four decisions (consolidation / slugs / X-less signatures / no new RPCs),
the feature-set PR roadmap table, migration list, test plan (pgTAP + jest counts), links
to spec + surface map. After Ankit confirms: close PR #1688 with a comment linking here.

---

## Self-review checklist

- Feature-set scope: this PR touches ONLY foundation + Nomination endpoints. Speaker pages,
  topics (`what-people-are-saying` reads topics — moved to PR 3), pledges, media, explore,
  admin remain on frozen `reserved_profiles` data until their PRs (documented in surface map).
- Spec coverage: profiles slug+type ✔ T2 · merge-never-overwrite ✔ T4 · X-less signatures ✔ T8 ·
  writer cutover + claim flip ✔ T6–7 · no new RPCs ✔ (trigger fns ungranted; counts RPC updated
  in place with justification) · helpers ✔ T10–12 · nomination endpoints ✔ T13–14 ·
  surface map + test docs ✔ T15 · unit/integration ✔ T3/5/9/10–14.
- Deploy notes: migrations run in one push against live prod; the signature backfill +
  `SET NOT NULL` can race a concurrent insert (aborts the push — safe to rerun). Deploy in a
  low-traffic window. `supabase db push --include-all` handles out-of-order timestamps.
- Rollback: migrations are additive (new columns/constraints/trigger); emergency rollback =
  drop trigger + constraints, columns stay inert. `reserved_profiles` is untouched as data
  (only frozen), so reverting app code restores the old write path completely.
