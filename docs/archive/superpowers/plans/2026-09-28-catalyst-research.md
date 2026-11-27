# Catalyst Research Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a fan votes on or shares a nomination with fewer than 3 taggable catalysts, research verified people worth tagging (Gemini with Google Search, then our database, then an X lookup) and offer them as tag pills with a hover card.

**Architecture:** A public trigger route claims the nomination through one Postgres function (once per nomination, daily cap) and hands off to an ops-runner job. The job links existing catalysts, calls Gemini twice (grounded research, then formatting), resolves every candidate against `profiles` before any paid X lookup, and inserts add-only rows linked by `nomination_catalysts.catalyst_profile_id`. The same resolution runs after admin seeding and campaign activation generate catalysts.

**Tech Stack:** Next.js Pages Router + TanStack Query (app), Express + tsx + Jest (ops-runner), Supabase Postgres (migration, SECURITY DEFINER function, pgTAP), Gemini `gemini-3.5-flash-lite` on Google Agent Platform, Apify `danek/twitter-profile`, Radix Popover.

**Spec:** `docs/superpowers/specs/2026-09-28-catalyst-research-design.md` (read it before starting). Architecture doc: `docs/features/nominations-discovery/architecture-catalyst-research.md`.

## Global Constraints

- Thresholds, exactly: min taggable `3`, max saved per run `6`, max Gemini candidates `10`, follower floor `10_000`, daily cap `50`, retry after failure `6` hours, retry after an empty run `30` days, stale running claim `15` minutes, poll every `5_000` ms for `90_000` ms. They live in `constants/catalystResearch.ts` only.
- Gemini model `gemini-3.5-flash-lite`; Agent Platform key `GOOGLE_AGENT_PLATFORM_API_KEY` wins over AI Studio `GEMINI_API_KEY`.
- Research briefs stay under 400 characters, use only declared tokens, and never mention an output format.
- A catalyst is **taggable** only when `catalyst_profile_id` points at a profile with an `x_handle`.
- No catalyst is saved on a model-supplied handle or a model-supplied `catalyst_profile_id` alone.
- Research writes are add-only: never overwrite an existing `nomination_catalysts` row.
- User-facing copy (card text, prompt copy rules): no em dashes, no exclamation marks, no hype words (see `docs/german-copy.md`).
- Shared contract files (`schemas/seeding/*`, `schemas/admin-ops/*`, `constants/ai_prompt_registry.ts`, `constants/catalystResearch.ts`) import only `zod` or nothing; ops-runner reaches them through `ops-runner/src/shared.ts` and its `tsconfig.json` `include`.
- New tables and functions are service-role only. Every migration: `npm run migrations:check-order` after committing (it reads committed trees, g103). @arnob reviews the migrations before they run anywhere (n13).
- PostgREST select strings carry no whitespace (g141); `profiles` has no `name` column (g140).
- Never run SQL against staging or production. pgTAP runs only on the PR's Supabase preview branch.
- Every `.from("table")` / `.rpc("x")` in app code is either demo-fixtured or listed in `mocks/demo/OUT_OF_DEMO_SCOPE.ts` (`coverage.test.ts` enforces it).

## Review Focus

1. **The X lookup is down (Apify throws) for every candidate:** the run must end `failed` so it retries in 6 hours, not `done` with 30 days of silence. Pinned in Task 8.
2. **Gemini returns handles in odd shapes** (`@Foo`, `https://x.com/Foo/`, `twitter.com/foo?s=20`, `x.com/i/lists/1`, 16+ characters, spaces): normalize or reject, never save a malformed handle. Pinned in Task 6.
3. **Two fans trigger research for the same nomination at the same moment:** exactly one claim, one job. Pinned in Task 1 (pgTAP) and Task 9 (only `claimed` submits).
4. **Single-token and accented names** (`Naval`, `José Ruiz`): single tokens skip the database name step; accent differences fall through to the X lookup rather than linking the wrong person. Pinned in Task 6.
5. **An X-less nominee** (no handle, reached by slug): the trigger resolves by slug and the nominee is excluded by profile id, not by handle. Pinned in Task 6 (`is_nominee` by id) and Task 9 (route uses `resolveNomineeIdentifier`).

---

## Before you start

```bash
export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH"
WT=/Users/ankit/code/dLogos/.claude/worktrees/catalyst-research
cd $WT && git status --short        # expect only the spec/plan/doc files from brainstorming
cd $WT && [ -d node_modules ] || cp -Rc /Users/ankit/code/dLogos/node_modules ./node_modules
cd $WT/ops-runner && [ -d node_modules ] || cp -Rc /Users/ankit/code/dLogos/ops-runner/node_modules ./node_modules
[ -f $WT/.env.local ] || cp /Users/ankit/code/dLogos/.env.local $WT/.env.local
```

Always `cd` with an absolute path in every Bash call (the shell cwd resets). Run app tests from `$WT`, ops-runner tests from `$WT/ops-runner`. Commit steps assume the user approved per-task commits on `feature/catalyst-research` (no push).

---

### Task 1: Database: catalyst link, research record, claim function, merge support

**Files:**
- Create: `supabase/migrations/20260928120000_catalyst_research.sql`
- Create: `supabase/tests/database/catalysts/claim_catalyst_research.test.sql`

**Interfaces:**
- Produces: column `nomination_catalysts.catalyst_profile_id uuid`; table `nomination_catalyst_research(podcast_id, nominee_profile_id, status, found, rejected, rejections, searches, started_at, finished_at, error)`; function `claim_catalyst_research(p_podcast_id uuid, p_nominee_profile_id uuid, p_daily_cap int, p_stale_running_minutes int default 15, p_retry_failed_hours int default 6, p_retry_empty_days int default 30) returns text` answering `claimed | running | done | cooldown | capped`.

- [ ] **Step 1: Write the pgTAP test**

`supabase/tests/database/catalysts/claim_catalyst_research.test.sql`:

```sql
BEGIN;
SELECT plan(9);

INSERT INTO public.podcasts (id, name, slug) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'Catalyst Claim Show', 'catalyst-claim-show');
INSERT INTO public.profiles (id, first_name, last_name, email) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 'Claim', 'NomineeOne', 'c1@test.dlogos'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-5000000000a2', 'Claim', 'NomineeTwo', 'c2@test.dlogos'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-5000000000a3', 'Claim', 'NomineeThree', 'c3@test.dlogos');

SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 50),
          'claimed', 'first claim for a nomination succeeds');
SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 50),
          'running', 'a second claim while running does not claim again');

UPDATE public.nomination_catalyst_research SET started_at = now() - interval '20 minutes'
 WHERE nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1';
SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 50),
          'claimed', 'a running claim older than 15 minutes is reclaimed');

UPDATE public.nomination_catalyst_research SET status = 'done', found = 4, finished_at = now()
 WHERE nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1';
SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 50),
          'done', 'a finished run with results is never re-run');

UPDATE public.nomination_catalyst_research SET found = 0, finished_at = now() - interval '10 days'
 WHERE nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1';
SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 50),
          'done', 'an empty run waits 30 days');

UPDATE public.nomination_catalyst_research SET status = 'failed', finished_at = now() - interval '1 hour'
 WHERE nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1';
SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 50),
          'cooldown', 'a failed run waits 6 hours');

UPDATE public.nomination_catalyst_research SET finished_at = now() - interval '7 hours'
 WHERE nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1';
SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 50),
          'claimed', 'a failed run is retried after 6 hours');

-- The cap counts every run started in the last 24 hours (this test's one row counts too).
SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a2', 1),
          'capped', 'the daily cap stops a new nomination');

SELECT throws_ok(
  $$ SET LOCAL ROLE anon; SELECT public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a3', 50) $$,
  '42501', NULL, 'anon cannot call the claim function');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: Write the migration**

`supabase/migrations/20260928120000_catalyst_research.sql`:

```sql
-- Catalyst research: link catalysts to profiles, record one research run per nomination,
-- and claim runs atomically under a daily cap.
-- Spec: docs/superpowers/specs/2026-09-28-catalyst-research-design.md §4.1.

BEGIN;

-- 1. The catalyst's own profile. Handle, photo, bio and followers live there.
ALTER TABLE public.nomination_catalysts
  ADD COLUMN IF NOT EXISTS catalyst_profile_id UUID
    REFERENCES public.profiles(id) ON DELETE SET NULL;

-- One person once per nomination.
CREATE UNIQUE INDEX IF NOT EXISTS nomination_catalysts_catalyst_profile_unique
  ON public.nomination_catalysts (podcast_id, nominee_profile_id, catalyst_profile_id)
  WHERE catalyst_profile_id IS NOT NULL;

COMMENT ON COLUMN public.nomination_catalysts.catalyst_profile_id IS
  'The catalyst''s profile. A catalyst is taggable when this profile has an x_handle.';

-- 2. One research record per nomination: the claim, the daily cap and the retry clock.
CREATE TABLE IF NOT EXISTS public.nomination_catalyst_research (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  nominee_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('running', 'done', 'failed', 'skipped')),
  found INTEGER NOT NULL DEFAULT 0,
  rejected INTEGER NOT NULL DEFAULT 0,
  rejections JSONB NOT NULL DEFAULT '[]'::jsonb,
  searches INTEGER,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  error TEXT,
  CONSTRAINT nomination_catalyst_research_pair_unique UNIQUE (podcast_id, nominee_profile_id)
);

CREATE INDEX IF NOT EXISTS idx_nomination_catalyst_research_started_at
  ON public.nomination_catalyst_research (started_at);

ALTER TABLE public.nomination_catalyst_research ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.nomination_catalyst_research FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.nomination_catalyst_research TO service_role;

-- 3. Claim a research run. One global advisory lock makes the daily cap exact: without it
--    two concurrent claims could both read 49 and both start.
CREATE OR REPLACE FUNCTION public.claim_catalyst_research(
  p_podcast_id UUID,
  p_nominee_profile_id UUID,
  p_daily_cap INTEGER,
  p_stale_running_minutes INTEGER DEFAULT 15,
  p_retry_failed_hours INTEGER DEFAULT 6,
  p_retry_empty_days INTEGER DEFAULT 30
) RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_row public.nomination_catalyst_research%ROWTYPE;
  v_started_24h INTEGER;
  v_reclaimable BOOLEAN;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('claim_catalyst_research'));

  SELECT * INTO v_row
    FROM public.nomination_catalyst_research
   WHERE podcast_id = p_podcast_id AND nominee_profile_id = p_nominee_profile_id;

  IF FOUND THEN
    v_reclaimable := CASE v_row.status
      WHEN 'running' THEN v_row.started_at < now() - make_interval(mins => p_stale_running_minutes)
      WHEN 'failed'  THEN COALESCE(v_row.finished_at, v_row.started_at) < now() - make_interval(hours => p_retry_failed_hours)
      WHEN 'skipped' THEN COALESCE(v_row.finished_at, v_row.started_at) < now() - make_interval(hours => p_retry_failed_hours)
      WHEN 'done'    THEN v_row.found = 0
                          AND COALESCE(v_row.finished_at, v_row.started_at) < now() - make_interval(days => p_retry_empty_days)
      ELSE false
    END;
    IF NOT v_reclaimable THEN
      RETURN CASE v_row.status WHEN 'running' THEN 'running' WHEN 'done' THEN 'done' ELSE 'cooldown' END;
    END IF;
  END IF;

  SELECT count(*) INTO v_started_24h
    FROM public.nomination_catalyst_research
   WHERE started_at > now() - interval '24 hours';
  IF v_started_24h >= p_daily_cap THEN
    RETURN 'capped';
  END IF;

  INSERT INTO public.nomination_catalyst_research (podcast_id, nominee_profile_id, status, started_at)
  VALUES (p_podcast_id, p_nominee_profile_id, 'running', now())
  ON CONFLICT (podcast_id, nominee_profile_id) DO UPDATE
    SET status = 'running', started_at = now(), finished_at = NULL, found = 0, rejected = 0,
        rejections = '[]'::jsonb, searches = NULL, error = NULL;
  RETURN 'claimed';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_catalyst_research(UUID, UUID, INTEGER, INTEGER, INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_catalyst_research(UUID, UUID, INTEGER, INTEGER, INTEGER, INTEGER)
  TO service_role;

-- 4. Profile merges and claims move the new references too. Recreated from
--    20260610100012 with three additions, each placed BEFORE the move that could collide
--    with a unique index and abort the merge.
CREATE OR REPLACE FUNCTION public.reparent_nominee_content(
  p_from_profile_id UUID,
  p_to_profile_id   UUID
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
BEGIN
  IF p_from_profile_id IS NULL OR p_to_profile_id IS NULL OR p_from_profile_id = p_to_profile_id THEN
    RAISE EXCEPTION 'reparent_nominee_content: distinct non-null profile ids required';
  END IF;

  -- Primary source-of-truth table
  UPDATE public.nomination_signatures        SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;

  -- NEW: a catalyst linked under both nominees would violate the per-person unique index
  -- once the nominee rows move; keep the target's row.
  DELETE FROM public.nomination_catalysts f
   WHERE f.nominee_profile_id = p_from_profile_id
     AND f.catalyst_profile_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.nomination_catalysts t
                  WHERE t.nominee_profile_id = p_to_profile_id
                    AND t.podcast_id = f.podcast_id
                    AND t.catalyst_profile_id = f.catalyst_profile_id);

  -- 7 nomination-content children (ON DELETE RESTRICT FKs added in 100010)
  UPDATE public.nomination_videos            SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.nomination_catalysts         SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.nomination_updates           SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.podcast_nomination_metadata  SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.podcast_embedded_media       SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.nomination_shares            SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.podcast_nomination_research  SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;

  -- NEW: the research record follows the nominee; the target's record wins.
  DELETE FROM public.nomination_catalyst_research f
   WHERE f.nominee_profile_id = p_from_profile_id
     AND EXISTS (SELECT 1 FROM public.nomination_catalyst_research t
                  WHERE t.nominee_profile_id = p_to_profile_id AND t.podcast_id = f.podcast_id);
  UPDATE public.nomination_catalyst_research SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;

  -- NEW: a catalyst link follows the person too; drop the moving link where the target
  -- person is already a catalyst on the same nomination.
  DELETE FROM public.nomination_catalysts f
   WHERE f.catalyst_profile_id = p_from_profile_id
     AND EXISTS (SELECT 1 FROM public.nomination_catalysts t
                  WHERE t.catalyst_profile_id = p_to_profile_id
                    AND t.podcast_id = f.podcast_id
                    AND t.nominee_profile_id = f.nominee_profile_id);
  UPDATE public.nomination_catalysts SET catalyst_profile_id = p_to_profile_id WHERE catalyst_profile_id = p_from_profile_id;

  -- topics, pledges and boosts follow the person too
  -- (SET NULL FKs, but orphaning them would lose attribution)
  UPDATE public.topics            SET speaker_profile_id  = p_to_profile_id WHERE speaker_profile_id  = p_from_profile_id;
  UPDATE public.podcast_pledges   SET nominee_profile_id  = p_to_profile_id WHERE nominee_profile_id  = p_from_profile_id;
  UPDATE public.nomination_boosts SET nominee_profile_id  = p_to_profile_id WHERE nominee_profile_id  = p_from_profile_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reparent_nominee_content(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.reparent_nominee_content(UUID, UUID) TO service_role;

COMMIT;
```

- [ ] **Step 3: Check the reparent body still matches the original apart from the three NEW blocks**

Run:
```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && diff <(sed -n '/CREATE OR REPLACE FUNCTION public.reparent_nominee_content/,/^\$\$;/p' supabase/migrations/20260610100012_reparent_nominee_content_fn.sql | grep -v '^\s*--' | grep -v '^\s*$') <(sed -n '/CREATE OR REPLACE FUNCTION public.reparent_nominee_content/,/^\$\$;/p' supabase/migrations/20260928120000_catalyst_research.sql | grep -v '^\s*--' | grep -v '^\s*$')
```
Expected: only `>` lines, all inside the three `DELETE ... / UPDATE nomination_catalyst_research / UPDATE ... catalyst_profile_id` additions. No `<` lines.

- [ ] **Step 4: Commit, then check migration order**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && git add supabase/migrations/20260928120000_catalyst_research.sql supabase/tests/database/catalysts/claim_catalyst_research.test.sql && git commit -m "feat(catalysts): catalyst profile link, research record and claim function" && git fetch origin main develop && npm run migrations:check-order
```
Expected: check-order reports the new migration sorts after both heads. The pgTAP file runs in Task 14 against the PR's preview branch (never staging, never locally against a shared DB).

---

### Task 2: Shared contracts: constants, schemas, research brief

**Files:**
- Create: `constants/catalystResearch.ts`
- Modify: `schemas/seeding/catalysts.ts`
- Modify: `schemas/admin-ops/nominationCatalysts.ts`
- Modify: `constants/ai_prompt_registry.ts` (interface + `nomination.catalysts` entry)
- Modify: `ops-runner/src/shared.ts`, `ops-runner/tsconfig.json` (`include`)
- Modify: `ops-runner/src/services/structured/debugFixtures.ts` (`nomination.catalysts`)
- Test: `constants/__tests__/aiPromptRegistry.test.ts`, `schemas/seeding/__tests__/catalysts.test.ts` (create)

**Interfaces:**
- Produces: constants `CATALYST_MIN_TAGGABLE`, `CATALYST_MAX_SAVED`, `CATALYST_MAX_CANDIDATES`, `CATALYST_MIN_FOLLOWERS`, `CATALYST_RESEARCH_DAILY_CAP`, `CATALYST_RESEARCH_RETRY_FAILED_HOURS`, `CATALYST_RESEARCH_RETRY_EMPTY_DAYS`, `CATALYST_RESEARCH_STALE_RUNNING_MINUTES`, `CATALYST_RESEARCH_POLL_INTERVAL_MS`, `CATALYST_RESEARCH_POLL_WINDOW_MS`; types `CatalystResearchStatus`, `CatalystResearchTriggerStatus`, `CatalystRejectionReason`; `CatalystItem` gains `x_handle: string` and `catalyst_profile_id: string | null`; `CatalystsSchema` allows 0 to 10 items; `PromptRegistryEntry.researchBrief?: string`.

- [ ] **Step 1: Write the failing tests**

Append to `constants/__tests__/aiPromptRegistry.test.ts`:

```ts
describe("researchBrief", () => {
  const withBrief = (Object.keys(promptRegistry) as (keyof typeof promptRegistry)[]).filter(
    (k) => promptRegistry[k].researchBrief,
  );

  it("nomination.catalysts carries one", () => {
    expect(withBrief).toContain("nomination.catalysts");
  });

  it.each(withBrief)("%s: short, declared tokens only, no output-format words", (k) => {
    const brief = promptRegistry[k].researchBrief!;
    // A longer prompt, or one that describes an output format, stops Gemini searching.
    expect(brief.length).toBeLessThan(400);
    const tokens = Array.from(brief.matchAll(/\{\{\s*(\w+)\s*\}\}/g)).map((m) => m[1]);
    for (const t of tokens) expect(promptRegistry[k].declaredVars).toContain(t);
    expect(brief).not.toMatch(/json|schema|format|return exactly/i);
  });
});
```

Create `schemas/seeding/__tests__/catalysts.test.ts`:

```ts
import { CatalystsSchema } from "../catalysts";

describe("CatalystsSchema", () => {
  it("accepts an empty list (research can honestly find nobody)", () => {
    expect(CatalystsSchema.parse({ catalysts: [] })).toEqual({ catalysts: [] });
  });

  it("defaults x_handle and catalyst_profile_id", () => {
    const out = CatalystsSchema.parse({ catalysts: [{ name: "Jane Doe", comment: "Covers this." }] });
    expect(out.catalysts[0].x_handle).toBe("");
    expect(out.catalysts[0].catalyst_profile_id).toBeNull();
  });

  it("caps the list at 10", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => ({ name: `P${i}`, comment: "c" }));
    expect(CatalystsSchema.safeParse({ catalysts: eleven }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx jest constants/__tests__/aiPromptRegistry.test.ts schemas/seeding/__tests__/catalysts.test.ts`
Expected: FAIL (`researchBrief` missing; empty list rejected; `x_handle` undefined).

- [ ] **Step 3: Implement**

Create `constants/catalystResearch.ts`:

```ts
// On-demand catalyst research: every threshold and cap in one place.
// Spec: docs/superpowers/specs/2026-09-28-catalyst-research-design.md §4.5.
// Shared contract file: imported by the Next app AND ops-runner (via
// ops-runner/src/shared.ts), so it imports nothing.

/** A nomination with at least this many taggable catalysts is never researched. */
export const CATALYST_MIN_TAGGABLE = 3;
/** New catalysts one research run saves at most. */
export const CATALYST_MAX_SAVED = 6;
/** Candidates Gemini is asked for; checking drops some. */
export const CATALYST_MAX_CANDIDATES = 10;
/** A researched catalyst needs at least this many X followers. */
export const CATALYST_MIN_FOLLOWERS = 10_000;
/** Research runs started across all nominations in any 24 hours. */
export const CATALYST_RESEARCH_DAILY_CAP = 50;
export const CATALYST_RESEARCH_RETRY_FAILED_HOURS = 6;
export const CATALYST_RESEARCH_RETRY_EMPTY_DAYS = 30;
/** A run still "running" after this long was lost (ops-runner's queue is in memory). */
export const CATALYST_RESEARCH_STALE_RUNNING_MINUTES = 15;
export const CATALYST_RESEARCH_POLL_INTERVAL_MS = 5_000;
export const CATALYST_RESEARCH_POLL_WINDOW_MS = 90_000;

/** nomination_catalyst_research.status */
export type CatalystResearchStatus = "running" | "done" | "failed" | "skipped";

/** What POST .../catalysts/research answers. */
export type CatalystResearchTriggerStatus = "ready" | "claimed" | "running" | "done" | "cooldown" | "capped";

/** Why a candidate was not saved; recorded on the research row. */
export type CatalystRejectionReason =
  | "no_handle"
  | "not_found"
  | "name_mismatch"
  | "below_follower_floor"
  | "is_nominee"
  | "is_platform"
  | "already_catalyst"
  | "duplicate"
  | "over_cap"
  | "lookup_unavailable";
```

In `schemas/seeding/catalysts.ts`, add two fields at the end of `CatalystItemSchema` and relax the list:

```ts
  // The X handle as the model found it (bare, "@x" or a profile URL). ops-runner's
  // resolution normalizes and checks it; "" when the model gave none.
  x_handle: z.string().trim().max(60).default(""),
  // Set only by ops-runner's resolution (services/catalysts), never trusted from the
  // model: resolution always overwrites it with the profile it actually matched.
  catalyst_profile_id: z.string().uuid().nullable().default(null),
});

export const CatalystsSchema = z.object({
  // 0 is a real answer: research that finds nobody worth tagging says so.
  catalysts: z.array(CatalystItemSchema).max(10),
});
```

In `schemas/admin-ops/nominationCatalysts.ts`, add to `catalystsRowSchema` after `created_by`:

```ts
    catalyst_profile_id: z.string().uuid().nullish(),
```

In `constants/ai_prompt_registry.ts`, add to `PromptRegistryEntry` after `taxonomySurface`:

```ts
  /**
   * A short research question for the grounded first call of a two-call
   * generation (ops-runner services/structured). Gemini makes zero Google
   * searches when the same call carries an output spec (measured 2026-08-18,
   * see services/webPeopleSearch/provider.ts), so the question is sent alone
   * and the formatting prompt runs second. Tokens must be a subset of
   * declaredVars. Kept in code, not the admin prompt editor, so it stays short.
   */
  researchBrief?: string;
```

and give the `nomination.catalysts` entry a brief:

```ts
  "nomination.catalysts": {
    outputSchema: CatalystsSchema,
    declaredVars: ["podcast_name", "podcast_description", "nominee_name", "guest_identity", "campaign_context", "catalyst_kind_instruction"],
    researchBrief:
      "Who could amplify a podcast conversation between {{nominee_name}} and {{podcast_name}}? Search for people and organizations with X accounts who cover this guest's work or this show's subject. For each, give their name, their X handle, and why they would care.",
  },
```

In `ops-runner/src/shared.ts`, add after the `episodeGuid` line:

```ts
export * from "../../constants/catalystResearch";
```

In `ops-runner/tsconfig.json` `include`, add after `"../constants/episodeGuid.ts",`:

```json
    "../constants/catalystResearch.ts",
```

In `ops-runner/src/services/structured/debugFixtures.ts`, the `nomination.catalysts` fixture item gains:

```ts
        type: "person",
        x_handle: "",
        catalyst_profile_id: null,
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx jest constants/__tests__/aiPromptRegistry.test.ts schemas/seeding/__tests__/catalysts.test.ts`
Expected: PASS.
Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research/ops-runner && npx jest src/__tests__/debugFixtures.test.ts src/__tests__/promptRegistry.test.ts && npx tsc --noEmit -p .`
Expected: PASS and no type errors (proves the new shared path is in both `shared.ts` and `include`).

- [ ] **Step 5: Commit**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && git add constants/catalystResearch.ts schemas/seeding/catalysts.ts schemas/seeding/__tests__/catalysts.test.ts schemas/admin-ops/nominationCatalysts.ts constants/ai_prompt_registry.ts constants/__tests__/aiPromptRegistry.test.ts ops-runner/src/shared.ts ops-runner/tsconfig.json ops-runner/src/services/structured/debugFixtures.ts && git commit -m "feat(catalysts): shared constants, schema fields and research brief"
```

---

### Task 3: ops-runner Gemini: Agent Platform and the two-call grounded mode

**Files:**
- Modify: `ops-runner/src/config.ts`
- Modify: `ops-runner/src/services/llm/types.ts`
- Modify: `ops-runner/src/services/llm/providers/google.ts`
- Modify: `ops-runner/src/services/llm/index.ts`
- Modify: `ops-runner/src/services/prompts/types.ts`, `ops-runner/src/services/prompts/index.ts`
- Modify: `ops-runner/src/services/structured/index.ts`
- Test: `ops-runner/src/__tests__/googleProvider.test.ts`, `ops-runner/src/__tests__/prompts.test.ts`, `ops-runner/src/__tests__/structured.test.ts`

**Interfaces:**
- Consumes: `promptRegistry[key].researchBrief` (Task 2).
- Produces: `config.googleAgentPlatformApiKey: string | null`; `LLMResult.searches?: number`; `geminiEndpoint(model): { url; key } | null`; `RenderedPrompt.research?: string`; `GenerateStructuredResult.stats.searches?: number`; exported `RESEARCH_SYSTEM_PROMPT`.

- [ ] **Step 1: Write the failing tests**

In `ops-runner/src/__tests__/googleProvider.test.ts`, change the top mock to include the new key, and add tests:

```ts
jest.mock("../config", () => ({
  config: { geminiApiKey: "gemini-test-key", googleAgentPlatformApiKey: null, llmRequestTimeoutMs: 720_000 },
}));
```

```ts
describe("google provider endpoint + searches", () => {
  afterEach(() => {
    global.fetch = originalFetch;
    jest.resetModules();
  });

  it("uses Google Agent Platform when its key is set", async () => {
    jest.doMock("../config", () => ({
      config: { geminiApiKey: "studio-key", googleAgentPlatformApiKey: "ap-key", llmRequestTimeoutMs: 720_000 },
    }));
    const { google: ap } = await import("../services/llm/providers/google");
    const fetchMock = jest.fn().mockResolvedValue(okResponse("out"));
    global.fetch = fetchMock as unknown as typeof fetch;

    await ap.generate({ user: "hi", model: "gemini-3.5-flash-lite" });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-3.5-flash-lite:generateContent",
      expect.objectContaining({ headers: expect.objectContaining({ "x-goog-api-key": "ap-key" }) }),
    );
  });

  it("reports how many Google searches the call made", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: "notes" }] }, groundingMetadata: { webSearchQueries: ["a", "b"] } }],
      }),
    }) as unknown as typeof fetch;
    const r = await google.generate({ user: "hi" });
    expect(r.searches).toBe(2);
  });
});
```

Replace the existing "throws a clear error when GEMINI_API_KEY is unset" test body's mock and expectation with:

```ts
    jest.doMock("../config", () => ({
      config: { geminiApiKey: null, googleAgentPlatformApiKey: null, llmRequestTimeoutMs: 720_000 },
    }));
    const { google: noKey } = await import("../services/llm/providers/google");
    await expect(noKey.generate({ user: "hi" })).rejects.toThrow(/GOOGLE_AGENT_PLATFORM_API_KEY/);
```

Append to `ops-runner/src/__tests__/prompts.test.ts` inside `describe("assemblePrompt")`:

```ts
  it("renders the registry research brief for a key that has one", async () => {
    (fetchActivePromptRow as jest.Mock).mockResolvedValue({ ...row, key: "nomination.catalysts" });
    const out = await assemblePrompt("nomination.catalysts", {
      podcast_name: "The Joe Rogan Experience",
      podcast_description: "d",
      nominee_name: "Michael Saylor",
      guest_identity: "g",
      campaign_context: "",
      catalyst_kind_instruction: "k",
    });
    expect(out.research).toContain("Michael Saylor");
    expect(out.research).toContain("The Joe Rogan Experience");
  });

  it("leaves research undefined for a key without a brief", async () => {
    (fetchActivePromptRow as jest.Mock).mockResolvedValue(row);
    const out = await assemblePrompt("nomination.why_this_matters", {
      podcast_name: "P",
      nominee_name: "N",
      campaign_context: "",
    });
    expect(out.research).toBeUndefined();
  });
```

Append to `ops-runner/src/__tests__/structured.test.ts`:

```ts
describe("two-call grounded mode (Gemini)", () => {
  type Req = { system?: string; user: string; tools?: unknown };
  function googleRendered(overrides: Record<string, unknown> = {}) {
    return {
      user: "q",
      provider: "google",
      params: {},
      tools: [{ type: "web_search" }],
      model: "gemini-3.5-flash-lite",
      research: "who could amplify?",
      ...overrides,
    };
  }
  function scripted(results: Array<{ text: string; searches?: number }>) {
    let i = 0;
    return {
      name: "google" as const,
      generate: jest.fn(async (_req: Req) => {
        const r = results[Math.min(i++, results.length - 1)];
        return { text: r.text, usage: { tokens_in: 1, tokens_out: 1 }, raw: {}, searches: r.searches };
      }),
    };
  }

  it("researches with search on, then formats the notes with no tools", async () => {
    (assemblePrompt as jest.Mock).mockResolvedValue(googleRendered());
    const p = scripted([{ text: "notes about people", searches: 3 }, { text: '{"answer":"yes"}' }]);
    (getLLM as jest.Mock).mockReturnValue(p);

    const out = await generateStructured({ schema, promptKey: "nomination.catalysts" as never, variables: {} });

    expect(out.data).toEqual({ answer: "yes" });
    expect(out.stats.searches).toBe(3);
    const [call1, call2] = p.generate.mock.calls.map((c) => c[0]);
    expect(call1.tools).toEqual([{ type: "web_search" }]);
    expect(call1.user).toBe("who could amplify?");
    expect(call1.user).not.toMatch(/JSON Schema/);
    expect(call2.tools).toBeUndefined();
    expect(call2.user).toContain("Research notes from web search:\nnotes about people");
  });

  it("searches once even when formatting needs a retry", async () => {
    (assemblePrompt as jest.Mock).mockResolvedValue(googleRendered());
    const p = scripted([{ text: "notes", searches: 1 }, { text: "not json" }, { text: '{"answer":"ok"}' }]);
    (getLLM as jest.Mock).mockReturnValue(p);

    await generateStructured({ schema, promptKey: "nomination.catalysts" as never, variables: {} });

    const withTools = p.generate.mock.calls.filter((c) => c[0].tools !== undefined);
    expect(p.generate).toHaveBeenCalledTimes(3);
    expect(withTools).toHaveLength(1);
  });

  it("keeps one call for other providers", async () => {
    (assemblePrompt as jest.Mock).mockResolvedValue(googleRendered({ provider: "claude" }));
    const p = scripted([{ text: '{"answer":"yes"}' }]);
    (getLLM as jest.Mock).mockReturnValue(p);

    await generateStructured({ schema, promptKey: "nomination.catalysts" as never, variables: {} });

    expect(p.generate).toHaveBeenCalledTimes(1);
    expect(p.generate.mock.calls[0][0].tools).toEqual([{ type: "web_search" }]);
  });

  it("keeps one call when the prompt has no research brief", async () => {
    (assemblePrompt as jest.Mock).mockResolvedValue(googleRendered({ research: undefined }));
    const p = scripted([{ text: '{"answer":"yes"}' }]);
    (getLLM as jest.Mock).mockReturnValue(p);

    await generateStructured({ schema, promptKey: "nomination.catalysts" as never, variables: {} });

    expect(p.generate).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research/ops-runner && npx jest src/__tests__/googleProvider.test.ts src/__tests__/prompts.test.ts src/__tests__/structured.test.ts`
Expected: FAIL on the new tests.

- [ ] **Step 3: Implement**

`ops-runner/src/config.ts`, directly after the `geminiApiKey` line:

```ts
  // Google Agent Platform (the aiplatform API). Wins over GEMINI_API_KEY when set:
  // the AI Studio key ran on prepaid credits and answers 402 once they are gone
  // (the app moved in PR #2258). Same model names, same request body.
  googleAgentPlatformApiKey: optional("GOOGLE_AGENT_PLATFORM_API_KEY"),
```

`ops-runner/src/services/llm/types.ts`, in `LLMResult`:

```ts
export interface LLMResult {
  text: string;
  usage: { tokens_in: number; tokens_out: number };
  raw: unknown;
  /** Google Search queries a grounded call issued (Gemini only); 0 means it answered from memory. */
  searches?: number;
}
```

`ops-runner/src/services/llm/providers/google.ts`: replace `const API_BASE = ...` with the two bases and an endpoint picker, add `groundingMetadata` to the response type, and use both in `generate`:

```ts
const AI_STUDIO_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const AGENT_PLATFORM_BASE = "https://aiplatform.googleapis.com/v1/publishers/google/models";

/** Which Google surface serves Gemini: Agent Platform when its key is set, else AI Studio. */
export function geminiEndpoint(model: string): { url: string; key: string } | null {
  if (config.googleAgentPlatformApiKey) {
    return { url: `${AGENT_PLATFORM_BASE}/${model}:generateContent`, key: config.googleAgentPlatformApiKey };
  }
  if (config.geminiApiKey) {
    return { url: `${AI_STUDIO_BASE}/${model}:generateContent`, key: config.geminiApiKey };
  }
  return null;
}
```

```ts
type GeminiResponse = {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    groundingMetadata?: { webSearchQueries?: string[] };
  }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
};

export const google: LLMProvider = {
  name: "google",
  async generate(req: GenerateRequest): Promise<LLMResult> {
    const model = req.model ?? DEFAULT_MODEL;
    const endpoint = geminiEndpoint(model);
    if (!endpoint) throw new Error("Gemini not configured: set GOOGLE_AGENT_PLATFORM_API_KEY");
    const timeoutMs = Number(req.params?.timeout_ms ?? config.llmRequestTimeoutMs);

    const res = await fetch(endpoint.url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": endpoint.key },
      body: JSON.stringify(toGeminiBody(req)),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      // Status only — never forward the provider body, it reaches our logs and,
      // via background_jobs.error, the admin client.
      throw new Error(`Gemini request failed: HTTP ${res.status}`);
    }
    const body = (await res.json()) as GeminiResponse;
    const candidate = body.candidates?.[0];
    return {
      text: (candidate?.content?.parts ?? []).map((p) => p.text ?? "").join(""),
      usage: {
        tokens_in: body.usageMetadata?.promptTokenCount ?? 0,
        tokens_out: body.usageMetadata?.candidatesTokenCount ?? 0,
      },
      searches: candidate?.groundingMetadata?.webSearchQueries?.length ?? 0,
      raw: body,
    };
  },
};
```

Keep the per-request timeout comment that sat above `timeoutMs`.

`ops-runner/src/services/llm/index.ts`:

```ts
if (config.geminiApiKey || config.googleAgentPlatformApiKey) registerProvider(google);
```

`ops-runner/src/services/prompts/types.ts`, in `RenderedPrompt`:

```ts
  /** The registry's researchBrief, interpolated; undefined when the key has none. */
  research?: string;
```

`ops-runner/src/services/prompts/index.ts`, in `assemblePrompt`'s return object:

```ts
    research: promptRegistry[key].researchBrief
      ? interpolate(promptRegistry[key].researchBrief!, vars)
      : undefined,
```

`ops-runner/src/services/structured/index.ts`: add the stats field, the research prompt and the split.

```ts
export interface GenerateStructuredResult<T> {
  data: T;
  renderedPrompt: { system?: string; user: string };
  stats: {
    provider: string;
    model?: string;
    tokens_in: number;
    tokens_out: number;
    elapsed_ms?: number;
    attempts: number;
    /** Google searches the grounded research call made (two-call mode only). */
    searches?: number;
  };
}

/**
 * The grounded first call's system prompt. Deliberately short: a longer prompt,
 * notably one describing an output format, stops Gemini calling google_search at
 * all (measured 2026-08-18; see the app's services/webPeopleSearch/provider.ts).
 */
export const RESEARCH_SYSTEM_PROMPT = `You research real people and organizations using Google Search.
Search first, then report what you found as plain notes.
Only report what the search results support.`;

function hasWebSearch(tools: unknown): boolean {
  return Array.isArray(tools) && tools.some((t) => (t as { type?: unknown } | null)?.type === "web_search");
}
```

Inside `generateStructured`, after `const llm = getLLM(providerName);`:

```ts
  // Two calls when Gemini must search: grounding and an output spec cannot share a
  // request. Research runs ONCE here; the retry loop below only repeats the cheap
  // formatting call, so a malformed reply never pays for a second search.
  const twoCall = providerName === "google" && Boolean(rendered.research) && hasWebSearch(rendered.tools);
  let notes = "";
  let searches: number | undefined;
  let researchTokensIn = 0;
  let researchTokensOut = 0;
  if (twoCall) {
    let research: LLMResult;
    try {
      research = await llm.generate({
        system: RESEARCH_SYSTEM_PROMPT,
        user: rendered.research!,
        model: rendered.model,
        params: rendered.params,
        tools: rendered.tools,
      });
    } catch (err) {
      if (isOutOfCreditsError(err)) throw new Error(OUT_OF_CREDITS_MESSAGE);
      throw err;
    }
    notes = research.text;
    searches = research.searches ?? 0;
    researchTokensIn = research.usage.tokens_in;
    researchTokensOut = research.usage.tokens_out;
  }
  const promptUser = twoCall ? `${rendered.user}\n\nResearch notes from web search:\n${notes}` : rendered.user;
```

Change `baseUser` to start from `promptUser` instead of `rendered.user`; in the retry loop pass `tools: twoCall ? undefined : rendered.tools`; and in the success `stats` object use:

```ts
            tokens_in: result.usage.tokens_in + researchTokensIn,
            tokens_out: result.usage.tokens_out + researchTokensOut,
            elapsed_ms: result.elapsed_ms,
            attempts: attempt,
            ...(searches !== undefined ? { searches } : {}),
```

- [ ] **Step 4: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research/ops-runner && npx jest src/__tests__/googleProvider.test.ts src/__tests__/prompts.test.ts src/__tests__/structured.test.ts src/__tests__/webPeopleSearchProvider.test.ts src/__tests__/llm.test.ts && npx tsc --noEmit -p .`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && git add ops-runner/src/config.ts ops-runner/src/services/llm ops-runner/src/services/prompts ops-runner/src/services/structured/index.ts ops-runner/src/__tests__/googleProvider.test.ts ops-runner/src/__tests__/prompts.test.ts ops-runner/src/__tests__/structured.test.ts && git commit -m "feat(ops-runner): Gemini on Agent Platform and a two-call grounded mode"
```

---

### Task 4: The `nomination.catalysts` prompt moves to Gemini

**Files:**
- Create: `supabase/migrations/20260928120100_catalysts_prompt_gemini.sql`
- Test: `constants/__tests__/aiPromptTemplateTokens.test.ts` (existing; must stay green)

**Interfaces:**
- Consumes: the two-call mode (Task 3) and `x_handle` in the schema (Task 2).
- Produces: active `nomination.catalysts` row with provider `google`, model `gemini-3.5-flash-lite`, tools containing `web_search`.

- [ ] **Step 1: Write the migration**

The `SET user_prompt = E'...'` statement stands alone so `aiPromptTemplateTokens.test.ts` recognizes and checks it.

```sql
-- nomination.catalysts moves to Gemini (grounded, two-call) and asks for X handles.
-- Spec: docs/superpowers/specs/2026-09-28-catalyst-research-design.md §4.2.
-- The research question itself lives in constants/ai_prompt_registry.ts (researchBrief);
-- this template is the SECOND call: it reads the research notes ops-runner appends and
-- returns JSON. Token set must equal the key's declaredVars exactly (asserted below, g78).

BEGIN;

UPDATE public.ai_prompts
SET provider = 'google', model = 'gemini-3.5-flash-lite'
WHERE is_active = true
  AND key = 'nomination.catalysts';

UPDATE public.ai_prompts
SET system_prompt = 'You pick Key Catalysts for a dLogos nomination from research notes you are given: people and organizations whose audience would care about this specific guest on this specific show. Use only people and X handles the notes support. Never invent people, handles, or reasons. Respond ONLY with the requested JSON.'
WHERE is_active = true
  AND key = 'nomination.catalysts';

UPDATE public.ai_prompts
SET user_prompt = E'NOMINATION: {{nominee_name}} on {{podcast_name}}\nGUEST IDENTITY:\n{{guest_identity}}\nPODCAST DESCRIPTION: {{podcast_description}}\n\nTASK: From the research notes below, pick up to 10 Key Catalysts who could amplify a conversation between {{nominee_name}} and {{podcast_name}}, most relevant first. {{catalyst_kind_instruction}}\n\nA good catalyst has an audience that would care about this pairing: people who write or talk about the guest''s work or the show''s subject, adjacent hosts, community leaders, and organizations whose mission fits. Fame alone is not a reason.\n\nFor each catalyst:\n- "name": full name of the person or organization (<=200 chars).\n- "type": "person" or "org".\n- "x_handle": their X handle exactly as the research notes show it, without the @. Leave out anyone whose handle the notes do not show.\n- "descriptor": a short role label, e.g. "Bitcoin journalist" (<=100 chars).\n- "comment": one sentence on the specific reason they would care about THIS pairing. Plain and factual: no em dashes, no exclamation marks, no words like "amazing" or "powerful".\n- "social_url": "".\n- "image_url": "".\n- "catalyst_profile_id": null.\n\nDo not include {{nominee_name}}. If the notes support nobody, return {"catalysts": []}.\n\nReturn JSON of exactly this shape (no extra keys, no commentary):\n{"catalysts":[{"name":"...","type":"person","x_handle":"...","descriptor":"...","comment":"...","social_url":"","image_url":"","catalyst_profile_id":null}]}\n\nCAMPAIGN RESEARCH (may be empty; if so, ignore this section and do not mention it):\n{{campaign_context}}\n\nWhen this section has content, prefer its facts and angles over your own recollection of this guest, and do not contradict it. Much of it is itself model-generated research, so treat it as a strong prior rather than verified ground truth.'
WHERE is_active = true
  AND key = 'nomination.catalysts';

DO $$
DECLARE
  v_row     public.ai_prompts%ROWTYPE;
  v_count   INT;
  v_missing TEXT;
  v_extra   TEXT;
  v_declared TEXT[] := ARRAY['nominee_name', 'podcast_name', 'guest_identity',
                             'podcast_description', 'catalyst_kind_instruction', 'campaign_context'];
BEGIN
  SELECT count(*) INTO v_count FROM public.ai_prompts WHERE is_active = true AND key = 'nomination.catalysts';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'expected exactly 1 active nomination.catalysts row, found %', v_count;
  END IF;

  SELECT * INTO v_row FROM public.ai_prompts WHERE is_active = true AND key = 'nomination.catalysts';

  IF v_row.provider <> 'google' THEN
    RAISE EXCEPTION 'nomination.catalysts provider is %, expected google', v_row.provider;
  END IF;
  -- The two-call split only happens when the row asks for web search.
  IF NOT (v_row.tools @> '[{"type": "web_search"}]'::jsonb) THEN
    RAISE EXCEPTION 'nomination.catalysts lost its web_search tool';
  END IF;

  SELECT string_agg(t, ', ') INTO v_missing
    FROM unnest(v_declared) AS t
   WHERE v_row.user_prompt NOT LIKE '%{{' || t || '}}%';
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'nomination.catalysts is missing declared token(s): %', v_missing;
  END IF;

  SELECT string_agg(DISTINCT m[1], ', ') INTO v_extra
    FROM regexp_matches(v_row.user_prompt, '\{\{\s*(\w+)\s*\}\}', 'g') AS m
   WHERE NOT (m[1] = ANY (v_declared));
  IF v_extra IS NOT NULL THEN
    RAISE EXCEPTION 'nomination.catalysts uses undeclared token(s): %', v_extra;
  END IF;
END $$;

COMMIT;
```

- [ ] **Step 2: Run the template-token guard**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx jest constants/__tests__/aiPromptTemplateTokens.test.ts`
Expected: PASS (the new file is now the last full assignment for `nomination.catalysts`).

- [ ] **Step 3: Scan the new copy for banned characters**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && grep -c "—" supabase/migrations/20260928120100_catalysts_prompt_gemini.sql`
Expected: `0`.

- [ ] **Step 4: Commit and check order**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && git add supabase/migrations/20260928120100_catalysts_prompt_gemini.sql && git commit -m "feat(catalysts): catalysts prompt on Gemini with X handles" && npm run migrations:check-order
```

---

### Task 5: ops-runner profile helpers shared by catalyst creation

**Files:**
- Create: `ops-runner/src/people/profileImage.ts`
- Modify: `ops-runner/src/people/createProfileFromWebPerson.ts` (image loop moves out)
- Modify: `ops-runner/src/people/profileResolver.ts` (insert half extracted)
- Test: `ops-runner/src/__tests__/peopleProfileImage.test.ts` (create); existing `peopleProfileResolver.test.ts`, `peopleCreateProfileFromWebPerson.test.ts` stay green

**Interfaces:**
- Produces: `persistProfileImage(slug: string, candidateUrls: string[]): Promise<string | null>`; `insertReservedProfileFromX(normalizedHandle: string, apifyData: ApifyTwitterProfile): Promise<{ id: string; slug: string }>`.

- [ ] **Step 1: Write the failing test**

`ops-runner/src/__tests__/peopleProfileImage.test.ts`:

```ts
jest.mock("../services/supabase", () => ({ getSupabase: jest.fn() }));
jest.mock("../config", () => ({ config: { supabaseUrl: "https://sb.test" } }));
import { getSupabase } from "../services/supabase";
import { persistProfileImage } from "../people/profileImage";

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
  jest.clearAllMocks();
});

function mockStorage(error: unknown = null) {
  const upload = jest.fn(async () => ({ error }));
  (getSupabase as jest.Mock).mockReturnValue({ storage: { from: jest.fn(() => ({ upload })) } });
  return upload;
}
function imageResponse(type: string, bytes = 10) {
  return { ok: true, headers: { get: () => type }, arrayBuffer: async () => new ArrayBuffer(bytes) };
}

describe("persistProfileImage", () => {
  it("skips a non-image and uploads the first usable image", async () => {
    const upload = mockStorage();
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(imageResponse("text/html"))
      .mockResolvedValueOnce(imageResponse("image/jpeg")) as unknown as typeof fetch;

    const url = await persistProfileImage("jane-doe-abc123", ["https://a/1", "https://a/2"]);

    expect(url).toBe("https://sb.test/storage/v1/object/public/speaker-profile-images/web/jane-doe-abc123.jpg");
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("returns null when no candidate is usable", async () => {
    mockStorage();
    global.fetch = jest.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch;
    expect(await persistProfileImage("x", ["https://a/1"])).toBeNull();
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research/ops-runner && npx jest src/__tests__/peopleProfileImage.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

`ops-runner/src/people/profileImage.ts` (the loop moved verbatim from `createProfileFromWebPerson.ts`):

```ts
// Copies a person's photo into our own storage so it never rots (X avatar links die,
// g209). Shared by web-search profile creation and catalyst research.

import { getSupabase } from "../services/supabase";
import { config } from "../config";

const IMAGE_MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** Try each URL in order: fetch server-side, whitelist the content type, cap 5 MB,
 *  upload to the public speaker-profile-images bucket at web/{slug}.{ext}. */
export async function persistProfileImage(slug: string, candidateUrls: string[]): Promise<string | null> {
  for (const url of candidateUrls) {
    try {
      const resp = await fetch(url, {
        headers: { "User-Agent": "dLogos/1.0 (+https://dlogos.xyz)" },
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) continue;
      const mime = resp.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
      const ext = IMAGE_MIME_EXT[mime];
      if (!ext) continue;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.byteLength > IMAGE_MAX_BYTES) continue;
      const storagePath = `web/${slug}.${ext}`;
      const { error } = await getSupabase()
        .storage.from("speaker-profile-images")
        .upload(storagePath, buf, { contentType: mime, upsert: true });
      if (error) continue;
      return `${config.supabaseUrl}/storage/v1/object/public/speaker-profile-images/${storagePath}`;
    } catch {
      continue;
    }
  }
  return null;
}
```

In `createProfileFromWebPerson.ts`, delete `IMAGE_MIME_EXT`, `IMAGE_MAX_BYTES` and the body of `persistWebPersonImage` after `candidates` is built; end it with `return persistProfileImage(slug, candidates);` and add `import { persistProfileImage } from "./profileImage";`. Remove the `config` import if nothing else in the file uses it.

In `profileResolver.ts`, extract the insert:

```ts
import type { ApifyTwitterProfile } from "../services/apify/types";

/** Insert a reserved profile from an X profile the caller already fetched and checked. */
export async function insertReservedProfileFromX(
  normalizedHandle: string,
  apifyData: ApifyTwitterProfile,
): Promise<{ id: string; slug: string }> {
  const cleanHandle = extractNameFromXHandle(normalizedHandle);
  const followerCount = apifyData.sub_count || 0;
  const nodeType = followerCount >= 10000 ? "kol" : "fan";
  const { data, error } = await getSupabase()
    .from("profiles")
    .insert({
      x_handle: normalizedHandle,
      username: cleanHandle,
      first_name: (apifyData.name as string)?.split(" ")[0] || null,
      last_name: (apifyData.name as string)?.split(" ").slice(1).join(" ") || null,
      image_url: (apifyData.avatar as string)?.replace("_normal", "") || null,
      bio: (apifyData.desc as string) || null,
      x_follower_count: followerCount,
      profile_type: "reserved",
      node_type: nodeType,
    })
    .select("id, slug")
    .single();
  if (error) throw new Error(`Failed to create profile: ${error.message}`);
  return data as { id: string; slug: string };
}
```

and in `getOrCreateProfile` replace the inline insert with:

```ts
  const created = await insertReservedProfileFromX(normalizedHandle, apifyData);
  return { handle: normalizedHandle, id: created.id, slug: created.slug, isNew: true };
```

- [ ] **Step 4: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research/ops-runner && npx jest src/__tests__/peopleProfileImage.test.ts src/__tests__/peopleProfileResolver.test.ts src/__tests__/peopleCreateProfileFromWebPerson.test.ts`
Expected: PASS (behaviour of the two existing paths unchanged).

- [ ] **Step 5: Commit**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && git add ops-runner/src/people ops-runner/src/__tests__/peopleProfileImage.test.ts && git commit -m "refactor(ops-runner): share profile image persistence and X profile insert"
```

---

### Task 6: ops-runner catalyst resolution

**Files:**
- Create: `ops-runner/src/services/catalysts/types.ts`
- Create: `ops-runner/src/services/catalysts/resolve.ts`
- Create: `ops-runner/src/services/catalysts/db.ts`
- Test: `ops-runner/src/__tests__/catalystsResolve.test.ts` (create)

**Interfaces:**
- Consumes: `CatalystItem`, `CATALYST_MAX_SAVED`, `CATALYST_MIN_FOLLOWERS`, `CatalystRejectionReason` (Task 2); `insertReservedProfileFromX`, `persistProfileImage` (Task 5).
- Produces:
  - `normalizeCandidateHandle(raw: string): string | null` (lowercase bare handle)
  - `xNameMatches(candidateName: string, type: "person" | "org", displayName: string | null): boolean`
  - `resolveCatalystCandidates(deps: CatalystResolverDeps, input: ResolveInput): Promise<ResolveResult>`
  - `resolveExistingCatalyst(deps, { name, handle }): Promise<NomineeProfile | { reason: CatalystRejectionReason }>`
  - `createCatalystResolverDeps(): CatalystResolverDeps`, `escapeLike(s: string): string`
  - types `CatalystResolverDeps`, `ResolveInput`, `ResolvedCatalyst`, `CatalystRejection`, `ResolveResult`

- [ ] **Step 1: Write the failing tests**

`ops-runner/src/__tests__/catalystsResolve.test.ts`:

```ts
import {
  normalizeCandidateHandle,
  xNameMatches,
  resolveCatalystCandidates,
  resolveExistingCatalyst,
} from "../services/catalysts/resolve";
import type { CatalystResolverDeps } from "../services/catalysts/types";
import type { NomineeProfile } from "../people/types";
import type { ApifyTwitterProfile } from "../services/apify/types";
import type { CatalystItem } from "../shared";

function profile(p: Partial<NomineeProfile> & { id: string }): NomineeProfile {
  return {
    slug: `${p.id}-slug`,
    first_name: null,
    last_name: null,
    x_handle: null,
    bio: null,
    image_url: null,
    profile_type: "reserved",
    node_type: "kol",
    x_follower_count: 50_000,
    ...p,
  };
}
function cand(c: Partial<CatalystItem> & { name: string }): CatalystItem {
  return {
    comment: "Covers this.",
    descriptor: "",
    social_url: "",
    image_url: "",
    type: "person",
    x_handle: "",
    catalyst_profile_id: null,
    ...c,
  };
}
function deps(over: Partial<CatalystResolverDeps> = {}) {
  return {
    findProfileByHandle: jest.fn(async (_h: string) => null as NomineeProfile | null),
    findProfilesByName: jest.fn(async (_f: string, _l: string) => [] as NomineeProfile[]),
    lookupX: jest.fn(async (_h: string) => null as ApifyTwitterProfile | null),
    createProfileFromX: jest.fn(async (h: string) => profile({ id: `new-${h}`, x_handle: h })),
    ...over,
  };
}
const base = {
  nomineeProfileId: "nominee",
  existingCatalystProfileIds: [] as string[],
  existingCatalystNames: [] as string[],
  platformProfileId: "platform",
};

describe("normalizeCandidateHandle", () => {
  it.each([
    ["@Foo", "foo"],
    ["Foo_Bar", "foo_bar"],
    ["https://x.com/Foo/", "foo"],
    ["twitter.com/foo?s=20", "foo"],
    ["https://www.x.com/@Foo", "foo"],
  ])("%s -> %s", (raw, want) => expect(normalizeCandidateHandle(raw)).toBe(want));

  it.each(["", "x.com/i/lists/1", "has space", "a".repeat(16), "https://substack.com/foo"])(
    "rejects %p",
    (raw) => expect(normalizeCandidateHandle(raw)).toBeNull(),
  );
});

describe("xNameMatches", () => {
  it("people need the last name in the display name", () => {
    expect(xNameMatches("Natalie Brunell", "person", "Natalie Brunell ⚡️")).toBe(true);
    // g29: a shared first name is not enough.
    expect(xNameMatches("Clovis Vinant-Tang", "person", "Clovis Santos")).toBe(false);
  });
  it("organizations need one shared word of 3+ letters", () => {
    expect(xNameMatches("The Hashgraph Association", "org", "Hashgraph")).toBe(true);
    expect(xNameMatches("The Hashgraph Association", "org", "Hedera")).toBe(false);
  });
  it("a missing display name never matches", () => {
    expect(xNameMatches("Jane Doe", "person", null)).toBe(false);
  });
});

describe("resolveCatalystCandidates", () => {
  it("links a handle we already have, with no paid lookup", async () => {
    const d = deps({
      findProfileByHandle: jest.fn(async () =>
        profile({ id: "p1", x_handle: "@pete_rizzo_", first_name: "Pete", last_name: "Rizzo" }),
      ),
    });
    const out = await resolveCatalystCandidates(d, { ...base, candidates: [cand({ name: "Pete Rizzo", x_handle: "@Pete_Rizzo_" })] });
    expect(out.accepted[0].item).toMatchObject({ catalyst_profile_id: "p1", x_handle: "pete_rizzo_", name: "Pete Rizzo" });
    expect(out.accepted[0].source).toBe("db_handle");
    expect(d.lookupX).not.toHaveBeenCalled();
  });

  it("links by exact name and uses OUR stored handle, not the model's", async () => {
    const d = deps({
      findProfilesByName: jest.fn(async () => [
        profile({ id: "p2", first_name: "Natalie", last_name: "Brunell", x_handle: "@natbrunell" }),
      ]),
    });
    const out = await resolveCatalystCandidates(d, { ...base, candidates: [cand({ name: "Natalie Brunell", x_handle: "natbrunellx" })] });
    expect(out.accepted[0].item.x_handle).toBe("natbrunell");
    expect(out.accepted[0].source).toBe("db_name");
    expect(d.lookupX).not.toHaveBeenCalled();
  });

  it("breaks a same-name tie with the bio, else falls through to the X lookup", async () => {
    const twins = [
      profile({ id: "a", first_name: "David", last_name: "Smith", x_handle: "@dsmith_btc", bio: "Bitcoin journalist" }),
      profile({ id: "b", first_name: "David", last_name: "Smith", x_handle: "@dsmith_chef", bio: "Chef" }),
    ];
    const d = deps({ findProfilesByName: jest.fn(async () => twins) });
    const hit = await resolveCatalystCandidates(d, {
      ...base,
      candidates: [cand({ name: "David Smith", x_handle: "dsmith", descriptor: "Bitcoin journalist" })],
    });
    expect(hit.accepted[0].item.catalyst_profile_id).toBe("a");

    const d2 = deps({ findProfilesByName: jest.fn(async () => twins) });
    await resolveCatalystCandidates(d2, { ...base, candidates: [cand({ name: "David Smith", x_handle: "dsmith", descriptor: "Writer" })] });
    expect(d2.lookupX).toHaveBeenCalledWith("dsmith");
  });

  it("skips the name step for a single-token name", async () => {
    const d = deps();
    await resolveCatalystCandidates(d, { ...base, candidates: [cand({ name: "Naval", x_handle: "naval" })] });
    expect(d.findProfilesByName).not.toHaveBeenCalled();
    expect(d.lookupX).toHaveBeenCalledWith("naval");
  });

  it("creates a profile only after an active account, a last-name match and the follower floor", async () => {
    const account = { status: "active", name: "Jane Doe", sub_count: 12_000, avatar: "https://pbs/a_normal.jpg" };
    const d = deps({ lookupX: jest.fn(async () => account) });
    const out = await resolveCatalystCandidates(d, { ...base, candidates: [cand({ name: "Jane Doe", x_handle: "janedoe" })] });
    expect(d.createProfileFromX).toHaveBeenCalledWith("@janedoe", account);
    expect(out.accepted[0].source).toBe("x_lookup");
  });

  it.each([
    [{ status: "active", name: "Clovis Santos", sub_count: 90_000 }, "name_mismatch"],
    [{ status: "active", name: "Jane Doe", sub_count: 9_999 }, "below_follower_floor"],
    [{ status: "suspended", name: "Jane Doe", sub_count: 90_000 }, "not_found"],
    [null, "not_found"],
  ])("rejects %p as %s without creating anything", async (account, reason) => {
    const d = deps({ lookupX: jest.fn(async () => account) });
    const name = reason === "name_mismatch" ? "Clovis Vinant-Tang" : "Jane Doe";
    const out = await resolveCatalystCandidates(d, { ...base, candidates: [cand({ name, x_handle: "someone" })] });
    expect(out.rejected[0].reason).toBe(reason);
    expect(d.createProfileFromX).not.toHaveBeenCalled();
  });

  it("records an unavailable lookup rather than guessing", async () => {
    const d = deps({ lookupX: jest.fn(async () => { throw new Error("actor down"); }) });
    const out = await resolveCatalystCandidates(d, { ...base, candidates: [cand({ name: "Jane Doe", x_handle: "janedoe" })] });
    expect(out.rejected[0].reason).toBe("lookup_unavailable");
  });

  it("excludes the nominee (by profile id) and the platform account", async () => {
    const d = deps({
      findProfileByHandle: jest.fn(async (h: string) =>
        h === "@guest" ? profile({ id: "nominee", x_handle: "@guest" }) : profile({ id: "platform", x_handle: "@dlogosxyz" }),
      ),
    });
    const out = await resolveCatalystCandidates(d, {
      ...base,
      candidates: [cand({ name: "The Guest", x_handle: "guest" }), cand({ name: "dLogos", x_handle: "dlogosxyz" })],
    });
    expect(out.rejected.map((r) => r.reason)).toEqual(["is_nominee", "is_platform"]);
  });

  it("skips existing catalysts and duplicates, checking names before any lookup", async () => {
    const d = deps({ findProfileByHandle: jest.fn(async () => profile({ id: "p1", x_handle: "@a" })) });
    const out = await resolveCatalystCandidates(d, {
      ...base,
      existingCatalystNames: ["Already Here"],
      existingCatalystProfileIds: ["p1"],
      candidates: [cand({ name: "Already Here", x_handle: "zzz" }), cand({ name: "Alpha One", x_handle: "a" })],
    });
    expect(out.rejected.map((r) => r.reason)).toEqual(["already_catalyst", "already_catalyst"]);
    expect(d.lookupX).not.toHaveBeenCalled();
  });

  it("stops at 6 and never looks up the rest", async () => {
    const d = deps({
      findProfileByHandle: jest.fn(async (h: string) => profile({ id: `id-${h}`, x_handle: h, first_name: h })),
    });
    const candidates = Array.from({ length: 8 }, (_, i) => cand({ name: `Person ${i}`, x_handle: `p${i}` }));
    const out = await resolveCatalystCandidates(d, { ...base, candidates });
    expect(out.accepted).toHaveLength(6);
    expect(out.rejected.filter((r) => r.reason === "over_cap")).toHaveLength(2);
    expect(d.findProfileByHandle).toHaveBeenCalledTimes(6);
  });

  it("never trusts a model-supplied catalyst_profile_id", async () => {
    const d = deps({ findProfileByHandle: jest.fn(async () => profile({ id: "real", x_handle: "@a" })) });
    const out = await resolveCatalystCandidates(d, {
      ...base,
      candidates: [cand({ name: "Alpha One", x_handle: "a", catalyst_profile_id: "11111111-1111-1111-1111-111111111111" })],
    });
    expect(out.accepted[0].item.catalyst_profile_id).toBe("real");
  });

  it("applies the floor to a stored follower count, and lets an unknown count through", async () => {
    const small = deps({ findProfileByHandle: jest.fn(async () => profile({ id: "s", x_handle: "@s", x_follower_count: 500 })) });
    expect((await resolveCatalystCandidates(small, { ...base, candidates: [cand({ name: "Small One", x_handle: "s" })] })).rejected[0].reason).toBe("below_follower_floor");
    const unknown = deps({ findProfileByHandle: jest.fn(async () => profile({ id: "u", x_handle: "@u", x_follower_count: null })) });
    expect((await resolveCatalystCandidates(unknown, { ...base, candidates: [cand({ name: "Unknown One", x_handle: "u" })] })).accepted).toHaveLength(1);
  });

  it("rejects a candidate with no usable handle", async () => {
    const out = await resolveCatalystCandidates(deps(), { ...base, candidates: [cand({ name: "No Handle", x_handle: "" })] });
    expect(out.rejected[0].reason).toBe("no_handle");
  });
});

describe("resolveExistingCatalyst", () => {
  it("uses a profile we already have", async () => {
    const d = deps({ findProfileByHandle: jest.fn(async () => profile({ id: "p", x_handle: "@a" })) });
    expect(await resolveExistingCatalyst(d, { name: "Alpha", handle: "a" })).toMatchObject({ id: "p" });
  });
  it("creates from X with the lenient name rule and no follower floor", async () => {
    const d = deps({ lookupX: jest.fn(async () => ({ status: "active", name: "Hashgraph", sub_count: 40 })) });
    expect(await resolveExistingCatalyst(d, { name: "The Hashgraph Association", handle: "hashgraph" })).toMatchObject({ id: "new-@hashgraph" });
  });
  it("reports an unavailable lookup", async () => {
    const d = deps({ lookupX: jest.fn(async () => { throw new Error("down"); }) });
    expect(await resolveExistingCatalyst(d, { name: "A", handle: "a" })).toEqual({ reason: "lookup_unavailable" });
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research/ops-runner && npx jest src/__tests__/catalystsResolve.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement**

`ops-runner/src/services/catalysts/types.ts`:

```ts
import type { CatalystItem, CatalystRejectionReason } from "../../shared";
import type { NomineeProfile } from "../../people/types";
import type { ApifyTwitterProfile } from "../apify/types";

/** Everything resolution touches outside itself, injected so tests need no Supabase or Apify. */
export interface CatalystResolverDeps {
  /** handle is canonical "@lower". */
  findProfileByHandle(handle: string): Promise<NomineeProfile | null>;
  /** Case-insensitive exact match on both parts, at most a handful of rows. */
  findProfilesByName(first: string, last: string): Promise<NomineeProfile[]>;
  /** null = no such account; throws = the lookup itself failed. */
  lookupX(handle: string): Promise<ApifyTwitterProfile | null>;
  /** handle is canonical "@lower"; the account already passed every check. */
  createProfileFromX(handle: string, account: ApifyTwitterProfile): Promise<NomineeProfile>;
}

export interface ResolveInput {
  candidates: CatalystItem[];
  /** "" when unknown (an admin draft with no nominee profile yet). */
  nomineeProfileId: string;
  existingCatalystProfileIds: string[];
  /** Names of this nomination's existing rows: (podcast, nominee, name) is unique. */
  existingCatalystNames: string[];
  platformProfileId: string;
}

export type ResolveSource = "db_handle" | "db_name" | "x_lookup";

export interface ResolvedCatalyst {
  item: CatalystItem;
  profile: NomineeProfile;
  source: ResolveSource;
}

export interface CatalystRejection {
  name: string;
  handle: string;
  reason: CatalystRejectionReason;
}

export interface ResolveResult {
  accepted: ResolvedCatalyst[];
  rejected: CatalystRejection[];
}
```

`ops-runner/src/services/catalysts/resolve.ts`:

```ts
// Turns model candidates into verified catalysts: our database first (free), one X
// lookup only for people we do not have. Spec §4.3.

import { CATALYST_MAX_SAVED, CATALYST_MIN_FOLLOWERS, type CatalystItem, type CatalystRejectionReason } from "../../shared";
import type { NomineeProfile } from "../../people/types";
import type { CatalystResolverDeps, CatalystRejection, ResolveInput, ResolveResult, ResolveSource } from "./types";

const NON_PROFILE_PATHS = new Set(["i", "intent", "search", "home", "hashtag", "explore"]);

/** "@Foo" | "Foo" | "https://x.com/Foo/" | "twitter.com/foo?s=20" -> "foo"; anything else -> null. */
export function normalizeCandidateHandle(raw: string): string | null {
  let s = (raw ?? "").trim();
  if (!s) return null;
  const url = s.match(/^(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/([^/?#]+)/i);
  if (url) s = url[1];
  else if (/[/.:]/.test(s)) return null; // some other URL or host
  s = s.replace(/^@/, "");
  if (!/^[A-Za-z0-9_]{1,15}$/.test(s)) return null;
  if (NON_PROFILE_PATHS.has(s.toLowerCase())) return null;
  return s.toLowerCase();
}

const fold = (s: string) =>
  s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
const words = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

/**
 * People: the X display name must contain the candidate's last name. Orgs: share one
 * word of 3+ letters. Stricter than web search's displayNameMatches, whose
 * any-token pass let a same-first-name stranger through (g29).
 */
export function xNameMatches(candidateName: string, type: "person" | "org", displayName: string | null): boolean {
  if (!displayName) return false;
  const hay = fold(displayName).replace(/[^a-z0-9]+/g, "");
  const toks = words(candidateName);
  if (!hay || toks.length === 0) return false;
  if (type === "person") return hay.includes(toks[toks.length - 1]);
  return toks.filter((t) => t.length >= 3 && !ORG_STOPWORDS.has(t)).some((t) => hay.includes(t));
}

/** Words too common in organization names to count as a match ("The ..." matches "Southern"). */
const ORG_STOPWORDS = new Set(["the", "and", "for", "inc", "llc", "org", "ltd"]);

const displayName = (p: NomineeProfile, fallback: string) =>
  [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || fallback;

async function matchByName(deps: CatalystResolverDeps, c: CatalystItem): Promise<NomineeProfile | null> {
  const parts = c.name.trim().split(/\s+/);
  if (parts.length < 2) return null;
  const rows = (await deps.findProfilesByName(parts[0], parts.slice(1).join(" "))).filter(
    (p) => p.x_handle && fold(`${p.first_name ?? ""} ${p.last_name ?? ""}`) === fold(c.name),
  );
  if (rows.length === 1) return rows[0];
  if (rows.length > 1) {
    const roleWords = words(c.descriptor).filter((w) => w.length >= 4);
    const hits = rows.filter((p) => roleWords.some((w) => words(p.bio ?? "").includes(w)));
    if (hits.length === 1) return hits[0];
  }
  return null;
}

export async function resolveCatalystCandidates(deps: CatalystResolverDeps, input: ResolveInput): Promise<ResolveResult> {
  const accepted: ResolveResult["accepted"] = [];
  const rejected: CatalystRejection[] = [];
  const seenProfiles = new Set(input.existingCatalystProfileIds);
  const existingProfiles = new Set(input.existingCatalystProfileIds);
  const seenNames = new Set(input.existingCatalystNames.map(fold));

  for (const c of input.candidates) {
    const handle = normalizeCandidateHandle(c.x_handle);
    const reject = (reason: CatalystRejectionReason) => rejected.push({ name: c.name, handle: handle ?? c.x_handle, reason });

    if (accepted.length >= CATALYST_MAX_SAVED) { reject("over_cap"); continue; }
    if (seenNames.has(fold(c.name))) { reject("already_catalyst"); continue; }
    if (!handle) { reject("no_handle"); continue; }

    let profile: NomineeProfile | null = await deps.findProfileByHandle(`@${handle}`);
    let source: ResolveSource = "db_handle";
    if (!profile) {
      profile = await matchByName(deps, c);
      source = "db_name";
    }
    if (!profile) {
      let account;
      try {
        account = await deps.lookupX(handle);
      } catch {
        reject("lookup_unavailable");
        continue;
      }
      if (!account || account.status !== "active") { reject("not_found"); continue; }
      if (!xNameMatches(c.name, c.type, typeof account.name === "string" ? account.name : null)) { reject("name_mismatch"); continue; }
      if ((account.sub_count ?? 0) < CATALYST_MIN_FOLLOWERS) { reject("below_follower_floor"); continue; }
      profile = await deps.createProfileFromX(`@${handle}`, account);
      source = "x_lookup";
    }

    if (input.nomineeProfileId && profile.id === input.nomineeProfileId) { reject("is_nominee"); continue; }
    if (profile.id === input.platformProfileId) { reject("is_platform"); continue; }
    if (!profile.x_handle) { reject("no_handle"); continue; }
    if (profile.x_follower_count != null && profile.x_follower_count < CATALYST_MIN_FOLLOWERS) { reject("below_follower_floor"); continue; }
    if (seenProfiles.has(profile.id)) { reject(existingProfiles.has(profile.id) ? "already_catalyst" : "duplicate"); continue; }
    const name = displayName(profile, c.name);
    if (seenNames.has(fold(name))) { reject("already_catalyst"); continue; }

    seenProfiles.add(profile.id);
    seenNames.add(fold(name));
    const bare = profile.x_handle.replace(/^@/, "");
    accepted.push({
      source,
      profile,
      item: {
        ...c,
        name,
        x_handle: bare,
        social_url: `https://x.com/${bare}`,
        image_url: profile.image_url ?? "",
        // Always the profile we matched, never the model's value.
        catalyst_profile_id: profile.id,
      },
    });
  }
  return { accepted, rejected };
}

/**
 * Link an existing catalyst row (an admin's or an earlier seed's choice) to a profile:
 * our database by handle, else one X lookup with the lenient name rule and no
 * follower floor, since a person already chose this catalyst.
 */
export async function resolveExistingCatalyst(
  deps: CatalystResolverDeps,
  input: { name: string; handle: string },
): Promise<NomineeProfile | { reason: CatalystRejectionReason }> {
  const existing = await deps.findProfileByHandle(`@${input.handle}`);
  if (existing) return existing;
  let account;
  try {
    account = await deps.lookupX(input.handle);
  } catch {
    return { reason: "lookup_unavailable" };
  }
  if (!account || account.status !== "active") return { reason: "not_found" };
  if (!xNameMatches(input.name, "org", typeof account.name === "string" ? account.name : null)) return { reason: "name_mismatch" };
  return deps.createProfileFromX(`@${input.handle}`, account);
}
```

`ops-runner/src/services/catalysts/db.ts` (real dependencies; exercised end to end in Task 14):

```ts
import { getSupabase } from "../supabase";
import { getApifyDeps, getUserProfile } from "../apify";
import type { ApifyTwitterProfile } from "../apify/types";
import { getElasticsearchDeps, indexSpeaker } from "../elasticsearch";
import { getProfileById, getProfileByXHandle } from "../../people/profiles";
import { insertReservedProfileFromX } from "../../people/profileResolver";
import { persistProfileImage } from "../../people/profileImage";
import { PROFILE_COLUMNS, type NomineeProfile } from "../../people/types";
import { getHighResTwitterAvatar } from "../../utils/twitterHandle";
import { log } from "../../log";
import type { CatalystResolverDeps } from "./types";

/** Escape LIKE wildcards so "john_doe" matches only itself (a14). */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (m) => `\\${m}`);
}

async function findProfilesByName(first: string, last: string): Promise<NomineeProfile[]> {
  const { data, error } = await getSupabase()
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .ilike("first_name", escapeLike(first))
    .ilike("last_name", escapeLike(last))
    .limit(10);
  if (error) throw new Error(`findProfilesByName: ${error.message}`);
  return (data ?? []) as unknown as NomineeProfile[];
}

/** Insert, copy the photo into our storage, index for search. A race with another
 *  creator of the same handle resolves to the winner's row. */
async function createProfileFromX(handle: string, account: ApifyTwitterProfile): Promise<NomineeProfile> {
  let created: { id: string; slug: string };
  try {
    created = await insertReservedProfileFromX(handle, account);
  } catch (e) {
    const winner = await getProfileByXHandle(handle);
    if (winner) return winner;
    throw e;
  }
  const avatar = typeof account.avatar === "string" && account.avatar ? getHighResTwitterAvatar(account.avatar) : null;
  if (avatar) {
    try {
      const stored = await persistProfileImage(created.slug, [avatar]);
      if (stored) await getSupabase().from("profiles").update({ image_url: stored }).eq("id", created.id);
    } catch (e) {
      log.warn("catalyst profile image persistence failed (non-fatal)", { error: (e as Error).message });
    }
  }
  const profile = await getProfileById(created.id);
  if (!profile) throw new Error(`createProfileFromX: profile ${created.id} not found after insert`);
  try {
    await indexSpeaker(getElasticsearchDeps(), { ...profile });
  } catch (e) {
    log.warn("catalyst profile ES index failed (non-fatal)", { error: (e as Error).message });
  }
  return profile;
}

export function createCatalystResolverDeps(): CatalystResolverDeps {
  return {
    findProfileByHandle: (h) => getProfileByXHandle(h),
    findProfilesByName,
    // Built per call: getApifyDeps throws when Apify is not configured, which the
    // resolver records as lookup_unavailable instead of crashing the run.
    lookupX: (h) => getUserProfile(getApifyDeps(), h),
    createProfileFromX,
  };
}
```

- [ ] **Step 4: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research/ops-runner && npx jest src/__tests__/catalystsResolve.test.ts && npx tsc --noEmit -p .`
Expected: PASS, no type errors.

- [ ] **Step 5: Mutation check (the handle-trust rule)**

Temporarily change `if (!profile) { profile = await matchByName(...)` block so that, when both database steps miss, it builds the item from the model's handle without calling `deps.lookupX` (for example `if (!profile) { profile = { ...fakeProfile } }`). Run the test file; expect at least the "creates a profile only after..." and `it.each` rejection tests to FAIL. Restore with the editor (not `git checkout`, g93) and re-run to PASS.

- [ ] **Step 6: Commit**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && git add ops-runner/src/services/catalysts ops-runner/src/__tests__/catalystsResolve.test.ts && git commit -m "feat(ops-runner): resolve catalyst candidates against profiles before X lookups"
```

---

### Task 7: Every catalyst generation returns resolved people; seeding writes add-only

**Files:**
- Create: `ops-runner/src/services/catalysts/rows.ts`, `ops-runner/src/services/catalysts/index.ts`
- Create: `ops-runner/src/services/structured/postGenerate.ts`
- Modify: `ops-runner/src/queue/handlers/aiGenerate.ts`
- Modify: `ops-runner/src/campaigns/seeding/runCampaignSeeding.ts` (`generateSection` exported, takes ctx, calls `postGenerate`; ops pass `ignoreDuplicates`)
- Modify: `ops-runner/src/campaigns/seeding/sections.ts` (`CampaignSeedSection.ignoreDuplicates`, catalysts formatRows)
- Modify: `ops-runner/src/services/writes/validate.ts`, `ops-runner/src/services/writes/execute.ts`
- Test: `ops-runner/src/__tests__/catalystsPostGenerate.test.ts` (create), `ops-runner/src/__tests__/campaignGenerateSection.test.ts` (create), `ops-runner/src/__tests__/writesExecute.test.ts`, `ops-runner/src/__tests__/campaignSeedSections.test.ts`, `ops-runner/src/__tests__/aiGenerate.handler.test.ts`

**Interfaces:**
- Consumes: `resolveCatalystCandidates`, `createCatalystResolverDeps` (Task 6).
- Produces:
  - `catalystInsertRow(item: CatalystItem, ctx: { podcastId: string; nomineeProfileId: string; displayOrder: number; createdBy: string }): Record<string, unknown>`
  - `loadExistingCatalysts(podcastId, nomineeProfileId): Promise<ExistingCatalyst[]>` where `ExistingCatalyst = { id; name; descriptor; social_url; social_links; display_order; image_url; catalyst_profile_id; linked_x_handle }`
  - `resolveGeneratedCatalysts(data: Catalysts, ctx: { podcast_id?: string; profile_id?: string; x_handle?: string }, deps?): Promise<{ data: Catalysts; rejected: CatalystRejection[] }>`
  - `postGenerate(promptKey: PromptKey, data: unknown, ctx): Promise<{ data: unknown; detail?: unknown }>`
  - `generateSection(promptKey, variables, debug, ctx)` exported from `runCampaignSeeding.ts`
  - `WriteOp` upsert variant gains `ignoreDuplicates?: boolean`

- [ ] **Step 1: Write the failing tests**

`ops-runner/src/__tests__/catalystsPostGenerate.test.ts`:

```ts
jest.mock("../services/catalysts", () => ({ resolveGeneratedCatalysts: jest.fn() }));
import { resolveGeneratedCatalysts } from "../services/catalysts";
import { postGenerate } from "../services/structured/postGenerate";

describe("postGenerate", () => {
  beforeEach(() => jest.clearAllMocks());

  it("resolves catalysts and reports the rejections", async () => {
    (resolveGeneratedCatalysts as jest.Mock).mockResolvedValue({
      data: { catalysts: [] },
      rejected: [{ name: "X", handle: "x", reason: "not_found" }],
    });
    const ctx = { podcast_id: "pod", profile_id: "nom", x_handle: "" };
    const out = await postGenerate("nomination.catalysts", { catalysts: [{ name: "X", comment: "c", x_handle: "x" }] }, ctx);
    expect(resolveGeneratedCatalysts).toHaveBeenCalledWith(
      expect.objectContaining({ catalysts: [expect.objectContaining({ name: "X", catalyst_profile_id: null })] }),
      ctx,
    );
    expect(out).toEqual({ data: { catalysts: [] }, detail: { rejected: [{ name: "X", handle: "x", reason: "not_found" }] } });
  });

  it("passes every other prompt key through untouched", async () => {
    const data = { why_this_matters: "x", sources: [] };
    expect(await postGenerate("nomination.why_this_matters", data, { x_handle: "" })).toEqual({ data });
    expect(resolveGeneratedCatalysts).not.toHaveBeenCalled();
  });
});
```

`ops-runner/src/__tests__/campaignGenerateSection.test.ts`:

```ts
jest.mock("../services/structured", () => ({ generateStructured: jest.fn() }));
jest.mock("../services/structured/postGenerate", () => ({ postGenerate: jest.fn(async (_k: string, data: unknown) => ({ data: { resolved: data } })) }));
// The real debug path sleeps 5-30s to simulate a generation.
jest.mock("../services/structured/debugGenerate", () => ({ runDebugGenerate: jest.fn(async () => ({ result: {} })) }));
import { generateStructured } from "../services/structured";
import { postGenerate } from "../services/structured/postGenerate";
import { generateSection } from "../campaigns/seeding/runCampaignSeeding";

describe("generateSection", () => {
  beforeEach(() => jest.clearAllMocks());

  it("runs postGenerate on a real generation, with the seeding context", async () => {
    (generateStructured as jest.Mock).mockResolvedValue({ data: { catalysts: [] } });
    const ctx = { podcast_id: "pod", profile_id: "nom", x_handle: "", attribution_id: "a" };
    const out = await generateSection("nomination.catalysts", {}, false, ctx);
    expect(postGenerate).toHaveBeenCalledWith("nomination.catalysts", { catalysts: [] }, ctx);
    expect(out.result).toEqual({ resolved: { catalysts: [] } });
  });

  it("never runs postGenerate on debug fixtures (no X lookups for fake people)", async () => {
    await generateSection("nomination.catalysts", null, true, { x_handle: "", attribution_id: "a" });
    expect(postGenerate).not.toHaveBeenCalled();
  });
});
```

Append to `ops-runner/src/__tests__/writesExecute.test.ts` (reuse its Supabase mock setup; if the file builds its mock with a helper, call that helper; the assertion is what matters):

```ts
it("passes ignoreDuplicates through on an upsert", async () => {
  const select = jest.fn(async () => ({ data: [], error: null }));
  const upsert = jest.fn(() => ({ select }));
  (getSupabase as jest.Mock).mockReturnValue({ from: jest.fn(() => ({ upsert })) });
  await executeOperation({ table: "nomination_catalysts", action: "upsert", rows: [{ a: 1 }], onConflict: "x", ignoreDuplicates: true });
  expect(upsert).toHaveBeenCalledWith([{ a: 1 }], { onConflict: "x", ignoreDuplicates: true });
});
```

Append to `ops-runner/src/__tests__/campaignSeedSections.test.ts`:

```ts
it("catalysts: links the profile and writes add-only", () => {
  const section = getCampaignSeedSection("catalysts")!;
  expect(section.ignoreDuplicates).toBe(true);
  const rows = section.formatRows(
    { catalysts: [{ name: "Jane Doe", comment: "c", x_handle: "janedoe", catalyst_profile_id: "11111111-1111-1111-1111-111111111111" }] },
    { podcast_id: "pod", profile_id: "nom", attribution_id: "a" },
  );
  expect(rows[0]).toMatchObject({ catalyst_profile_id: "11111111-1111-1111-1111-111111111111", nominee_profile_id: "nom", display_order: 0 });
});
```

(If the file does not import `getCampaignSeedSection`, add `import { getCampaignSeedSection } from "../campaigns/seeding/sections";`.)

In `ops-runner/src/__tests__/aiGenerate.handler.test.ts`, add a mock near the others and a test:

```ts
jest.mock("../services/structured/postGenerate", () => ({
  postGenerate: jest.fn(async (_k: string, data: unknown) => ({ data })),
}));
import { postGenerate } from "../services/structured/postGenerate";
```

```ts
  it("runs postGenerate on real generations and returns its data", async () => {
    (generateStructured as jest.Mock).mockResolvedValue({ data: { catalysts: [] }, stats: { attempts: 1 } });
    (postGenerate as jest.Mock).mockResolvedValueOnce({ data: { catalysts: ["resolved"] }, detail: { rejected: [] } });
    const out = await runAiGenerateWork({ ...payload, promptKey: "nomination.catalysts" });
    expect(postGenerate).toHaveBeenCalledWith("nomination.catalysts", { catalysts: [] }, payload.context);
    expect(out.result).toEqual({ catalysts: ["resolved"] });
    expect(out.stats).toEqual({ attempts: 1, postGenerate: { rejected: [] } });
  });
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research/ops-runner && npx jest src/__tests__/catalystsPostGenerate.test.ts src/__tests__/campaignGenerateSection.test.ts src/__tests__/writesExecute.test.ts src/__tests__/campaignSeedSections.test.ts src/__tests__/aiGenerate.handler.test.ts`
Expected: FAIL on the new tests.

- [ ] **Step 3: Implement**

`ops-runner/src/services/catalysts/rows.ts`:

```ts
import type { CatalystItem } from "../../shared";

/** The one row shape every catalyst writer inserts (campaign seeding and research). */
export function catalystInsertRow(
  item: CatalystItem,
  ctx: { podcastId: string; nomineeProfileId: string; displayOrder: number; createdBy: string },
): Record<string, unknown> {
  return {
    podcast_id: ctx.podcastId,
    nominee_profile_id: ctx.nomineeProfileId,
    name: item.name,
    comment: item.comment,
    descriptor: item.descriptor ? item.descriptor : null,
    social_url: item.social_url ? item.social_url : null,
    image_url: item.image_url ? item.image_url : null,
    display_order: ctx.displayOrder,
    created_by: ctx.createdBy,
    catalyst_profile_id: item.catalyst_profile_id,
  };
}
```

Add to `ops-runner/src/services/catalysts/db.ts`:

```ts
export interface ExistingCatalyst {
  id: string;
  name: string;
  descriptor: string | null;
  social_url: string | null;
  social_links: { platform?: string | null; url?: string | null }[] | null;
  display_order: number | null;
  image_url: string | null;
  catalyst_profile_id: string | null;
  /** The linked profile's x_handle, when linked. */
  linked_x_handle: string | null;
}

const EXISTING_SELECT =
  "id,name,descriptor,social_url,social_links,display_order,image_url,catalyst_profile_id,catalyst_profile:profiles!catalyst_profile_id(x_handle)";

export async function loadExistingCatalysts(podcastId: string, nomineeProfileId: string): Promise<ExistingCatalyst[]> {
  const { data, error } = await getSupabase()
    .from("nomination_catalysts")
    .select(EXISTING_SELECT)
    .eq("podcast_id", podcastId)
    .eq("nominee_profile_id", nomineeProfileId);
  if (error) throw new Error(`loadExistingCatalysts: ${error.message}`);
  return (data ?? []).map((r) => {
    const row = r as unknown as Omit<ExistingCatalyst, "linked_x_handle"> & { catalyst_profile?: { x_handle?: string | null } | null };
    const { catalyst_profile, ...rest } = row;
    return { ...rest, linked_x_handle: catalyst_profile?.x_handle ?? null };
  });
}
```

`ops-runner/src/services/catalysts/index.ts`:

```ts
import type { Catalysts } from "../../shared";
import { getDlogosPlatformProfileId } from "../../people/nominationSignatures";
import { getProfileByXHandle } from "../../people/profiles";
import { createCatalystResolverDeps, loadExistingCatalysts } from "./db";
import { resolveCatalystCandidates } from "./resolve";
import type { CatalystRejection, CatalystResolverDeps } from "./types";

export * from "./types";
export { resolveCatalystCandidates, resolveExistingCatalyst, normalizeCandidateHandle, xNameMatches } from "./resolve";
export { catalystInsertRow } from "./rows";
export { createCatalystResolverDeps, loadExistingCatalysts, type ExistingCatalyst } from "./db";

export interface GeneratedCatalystsContext {
  podcast_id?: string;
  profile_id?: string;
  x_handle?: string;
}

/** After any catalysts generation: keep only people resolution could verify. The admin
 *  seed passes the nominee by profile_id OR x_handle, so both are accepted. */
export async function resolveGeneratedCatalysts(
  data: Catalysts,
  ctx: GeneratedCatalystsContext,
  deps: CatalystResolverDeps = createCatalystResolverDeps(),
): Promise<{ data: Catalysts; rejected: CatalystRejection[] }> {
  const nomineeProfileId =
    ctx.profile_id ?? (ctx.x_handle ? (await getProfileByXHandle(ctx.x_handle))?.id : undefined) ?? "";
  const existing = ctx.podcast_id && nomineeProfileId ? await loadExistingCatalysts(ctx.podcast_id, nomineeProfileId) : [];
  const out = await resolveCatalystCandidates(deps, {
    candidates: data.catalysts,
    nomineeProfileId,
    existingCatalystProfileIds: existing.map((e) => e.catalyst_profile_id).filter((id): id is string => Boolean(id)),
    existingCatalystNames: existing.map((e) => e.name),
    platformProfileId: await getDlogosPlatformProfileId(),
  });
  return { data: { catalysts: out.accepted.map((a) => a.item) }, rejected: out.rejected };
}
```

`ops-runner/src/services/structured/postGenerate.ts`:

```ts
// Work that must happen after a generation, whichever flow asked for it (admin
// review, campaign seeding). Keyed by prompt key; most keys have none.

import { CatalystsSchema, type PromptKey } from "../../shared";
import { resolveGeneratedCatalysts, type GeneratedCatalystsContext } from "../catalysts";

export interface PostGenerateResult {
  data: unknown;
  detail?: unknown;
}

type PostGenerateFn = (data: unknown, ctx: GeneratedCatalystsContext) => Promise<PostGenerateResult>;

const POST_GENERATE: Partial<Record<PromptKey, PostGenerateFn>> = {
  // A catalyst is only worth saving if its handle is real (a fan will @-mention it).
  "nomination.catalysts": async (data, ctx) => {
    const out = await resolveGeneratedCatalysts(CatalystsSchema.parse(data), ctx);
    return { data: out.data, detail: { rejected: out.rejected } };
  },
};

export async function postGenerate(
  promptKey: PromptKey,
  data: unknown,
  ctx: GeneratedCatalystsContext,
): Promise<PostGenerateResult> {
  const fn = POST_GENERATE[promptKey];
  return fn ? fn(data, ctx) : { data };
}
```

`ops-runner/src/queue/handlers/aiGenerate.ts`, replace the success path:

```ts
import { postGenerate } from "../../services/structured/postGenerate";
```

```ts
    const out = await generateStructured({ /* unchanged args */ } as GenerateStructuredArgs<unknown>);
    const post = await postGenerate(promptKey as PromptKey, out.data, context);
    return {
      result: post.data,
      stats: post.detail ? { ...out.stats, postGenerate: post.detail } : out.stats,
    };
```

`ops-runner/src/campaigns/seeding/runCampaignSeeding.ts`: export `generateSection`, give it the ctx, call `postGenerate`, and pass `ignoreDuplicates`:

```ts
import { postGenerate } from "../../services/structured/postGenerate";
```

```ts
export async function generateSection(
  promptKey: PromptKey,
  variables: Record<string, string> | null,
  debug: boolean,
  ctx: { podcast_id?: string; profile_id?: string; x_handle: string; attribution_id: string },
): Promise<{ result?: unknown; error?: string }> {
  // Debug fixtures name fake people; resolving them would spend X lookups on nobody.
  if (debug) return runDebugGenerate(promptKey);
  const out = await generateStructured({
    schema: promptRegistry[promptKey].outputSchema,
    promptKey,
    variables: variables as Record<string, string>,
  });
  const post = await postGenerate(promptKey, out.data, ctx);
  return { result: post.data };
}
```

In `seedOneSection` call `generateSection(section.promptKey, variables, debug, ctx)` and change the upsert op to:

```ts
          ? [{ table: section.table, action: "upsert" as const, rows, onConflict: section.onConflict, ignoreDuplicates: section.ignoreDuplicates }]
```

`ops-runner/src/campaigns/seeding/sections.ts`: add to the `CampaignSeedSection` interface:

```ts
  /** Upsert only: skip conflicting rows instead of overwriting them (add-only writers). */
  ignoreDuplicates?: boolean;
```

and change the `catalysts` entry:

```ts
import { catalystInsertRow } from "../../services/catalysts/rows";
```

```ts
  catalysts: {
    promptKey: "nomination.catalysts",
    scope: "nomination",
    table: "nomination_catalysts",
    action: "upsert",
    onConflict: "podcast_id,nominee_profile_id,name",
    // Add-only: a campaign re-seed never overwrites an admin's catalyst.
    ignoreDuplicates: true,
    formatRows: (data, ctx) => {
      const d = CatalystsSchema.parse(data);
      return d.catalysts.map((c, idx) =>
        catalystInsertRow(c, {
          podcastId: ctx.podcast_id as string,
          nomineeProfileId: ctx.profile_id as string,
          displayOrder: idx,
          createdBy: ctx.attribution_id,
        }),
      );
    },
  },
```

`ops-runner/src/services/writes/validate.ts`, the upsert variant:

```ts
  | { table: string; action: "upsert"; rows: Record<string, unknown>[]; onConflict?: string; ignoreDuplicates?: boolean }
```

and inside the `insert`/`upsert` branch, after the rows check:

```ts
      if (raw.ignoreDuplicates !== undefined && typeof raw.ignoreDuplicates !== "boolean") {
        return add("ignoreDuplicates must be a boolean");
      }
```

`ops-runner/src/services/writes/execute.ts`, the upsert branch:

```ts
    } else if (op.action === "upsert") {
      const options =
        op.onConflict || op.ignoreDuplicates
          ? { ...(op.onConflict ? { onConflict: op.onConflict } : {}), ...(op.ignoreDuplicates ? { ignoreDuplicates: true } : {}) }
          : undefined;
      result = (await supabase.from(op.table).upsert(op.rows, options).select("id")) as DbResult;
```

- [ ] **Step 4: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research/ops-runner && npx jest src/__tests__/catalystsPostGenerate.test.ts src/__tests__/campaignGenerateSection.test.ts src/__tests__/writesExecute.test.ts src/__tests__/campaignSeedSections.test.ts src/__tests__/aiGenerate.handler.test.ts src/__tests__/campaignRunSeeding.test.ts src/__tests__/writesPolicyValidate.test.ts && npx tsc --noEmit -p .`
Expected: PASS. If `campaignRunSeeding.test.ts` fails because it does not mock `postGenerate`, add `jest.mock("../services/structured/postGenerate", () => ({ postGenerate: jest.fn(async (_k: string, data: unknown) => ({ data })) }));` to it (a pass-through, same as the handler test).

- [ ] **Step 5: Commit**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && git add ops-runner/src && git commit -m "feat(ops-runner): resolve catalysts after every generation; add-only catalyst writes"
```

---

### Task 8: ops-runner research job and route

**Files:**
- Create: `ops-runner/src/services/catalysts/research.ts`
- Create: `ops-runner/src/queue/jobs/catalystResearch.ts`
- Create: `ops-runner/src/http/routes/catalystResearch.ts`
- Modify: `ops-runner/src/http/server.ts` (mount before `jobRoutes`)
- Test: `ops-runner/src/__tests__/catalystResearch.test.ts`, `ops-runner/src/__tests__/catalystResearchRoute.test.ts` (create; both dependency-free, so they also run under bun)

**Interfaces:**
- Consumes: Task 6/7 exports; `hydrateVariables`, `generateStructured`, `getAppConfigGuardrails`, `getDlogosPlatformProfileId`, `validateOperations`, `executeOperation`.
- Produces: `runCatalystResearch(podcastId, nomineeProfileId, deps?): Promise<ResearchReport>`; `ResearchReport = { status: CatalystResearchStatus; found: number; rejected: CatalystRejection[]; searches: number | null; error?: string }`; job type `"catalyst-research"`; `POST /jobs/catalyst-research { podcast_id, nominee_profile_id }` answering 202 `{ jobId, deduped }`; `validateCatalystResearchBody(body)`, `catalystResearchDedupeKey(body)`.

- [ ] **Step 1: Write the failing tests**

`ops-runner/src/__tests__/catalystResearch.test.ts`:

```ts
import { runCatalystResearch, type ResearchDeps, type ResearchReport } from "../services/catalysts/research";
import type { ExistingCatalyst } from "../services/catalysts/db";
import type { NomineeProfile } from "../people/types";

function profile(id: string, x_handle: string | null = `@${id}`): NomineeProfile {
  return { id, slug: id, first_name: id, last_name: "Person", x_handle, bio: null, image_url: null, profile_type: "reserved", node_type: "kol", x_follower_count: 50_000 };
}
function row(o: Partial<ExistingCatalyst> & { id: string; name: string }): ExistingCatalyst {
  return { descriptor: null, social_url: null, social_links: [], display_order: 0, image_url: null, catalyst_profile_id: null, linked_x_handle: null, ...o };
}
function fakeDeps(o: Partial<ResearchDeps> & { rows?: ExistingCatalyst[] } = {}) {
  const finalized: ResearchReport[] = [];
  const inserted: Record<string, unknown>[][] = [];
  const linked: string[] = [];
  const deps: ResearchDeps = {
    guardrails: async () => ({ adminManagementDisabled: false, opsRunnerSeedingDebug: false }),
    loadCatalysts: async () => o.rows ?? [],
    linkCatalyst: async (r) => { linked.push(r.id); return true; },
    generate: async () => ({ data: { catalysts: [] }, searches: 2 }),
    insertCatalysts: async (rows) => { inserted.push(rows); },
    finalize: async (_p, _n, report) => { finalized.push(report); },
    platformProfileId: async () => "platform",
    resolver: {
      findProfileByHandle: async (h) => profile(h.replace("@", "")),
      findProfilesByName: async () => [],
      lookupX: async () => null,
      createProfileFromX: async (h) => profile(h.replace("@", "")),
    },
    ...o,
  };
  return { deps, finalized, inserted, linked };
}
const cand = (name: string, x_handle: string) => ({ name, comment: "c", descriptor: "", social_url: "", image_url: "", type: "person" as const, x_handle, catalyst_profile_id: null });

describe("runCatalystResearch", () => {
  it("does nothing and spends nothing when seeding debug is on", async () => {
    const generate = jest.fn();
    const { deps, finalized } = fakeDeps({ guardrails: async () => ({ adminManagementDisabled: false, opsRunnerSeedingDebug: true }), generate });
    const out = await runCatalystResearch("pod", "nom", deps);
    expect(out.status).toBe("skipped");
    expect(generate).not.toHaveBeenCalled();
    expect(finalized).toHaveLength(1);
  });

  it("links existing catalysts first and stops when that reaches 3", async () => {
    const generate = jest.fn();
    const rows = ["a", "b", "c"].map((h) => row({ id: `r-${h}`, name: `${h} Person`, social_url: `https://x.com/${h}` }));
    const { deps, linked } = fakeDeps({ rows, generate });
    const out = await runCatalystResearch("pod", "nom", deps);
    expect(linked).toEqual(["r-a", "r-b", "r-c"]);
    expect(generate).not.toHaveBeenCalled();
    expect(out).toMatchObject({ status: "done", found: 3 });
  });

  it("generates when short, inserts verified rows after the existing order", async () => {
    const rows = [row({ id: "r1", name: "Old One", display_order: 4, catalyst_profile_id: "old", linked_x_handle: "@old" })];
    const { deps, inserted } = fakeDeps({
      rows,
      generate: async () => ({ data: { catalysts: [cand("Jane Doe", "jane"), cand("Kai Lee", "kai")] }, searches: 4 }),
    });
    const out = await runCatalystResearch("pod", "nom", deps);
    expect(out).toMatchObject({ status: "done", found: 2, searches: 4 });
    expect(inserted[0].map((r) => r.display_order)).toEqual([5, 6]);
    expect(inserted[0][0]).toMatchObject({ catalyst_profile_id: "jane", nominee_profile_id: "nom", created_by: "platform" });
  });

  it("an empty but healthy run is done with found 0", async () => {
    const { deps } = fakeDeps();
    expect(await runCatalystResearch("pod", "nom", deps)).toMatchObject({ status: "done", found: 0 });
  });

  it("fails (6h retry) when nobody was saved because the X lookup was down", async () => {
    const { deps } = fakeDeps({
      generate: async () => ({ data: { catalysts: [cand("Jane Doe", "jane")] }, searches: 1 }),
      resolver: {
        findProfileByHandle: async () => null,
        findProfilesByName: async () => [],
        lookupX: async () => { throw new Error("apify down"); },
        createProfileFromX: async (h) => profile(h),
      },
    });
    expect(await runCatalystResearch("pod", "nom", deps)).toMatchObject({ status: "failed", error: "x_lookup_unavailable" });
  });

  it("records a thrown generation as failed", async () => {
    const { deps, finalized } = fakeDeps({ generate: async () => { throw new Error("quota"); } });
    expect(await runCatalystResearch("pod", "nom", deps)).toMatchObject({ status: "failed", error: "quota" });
    expect(finalized[0].status).toBe("failed");
  });
});
```

`ops-runner/src/__tests__/catalystResearchRoute.test.ts`:

```ts
import { validateCatalystResearchBody, catalystResearchDedupeKey } from "../http/routes/catalystResearch";

const P = "11111111-1111-1111-1111-111111111111";
const N = "22222222-2222-2222-2222-222222222222";

describe("validateCatalystResearchBody", () => {
  it("accepts two uuids", () => {
    expect(validateCatalystResearchBody({ podcast_id: P, nominee_profile_id: N })).toEqual({ podcast_id: P, nominee_profile_id: N });
  });
  it.each([{}, { podcast_id: P }, { podcast_id: "x", nominee_profile_id: N }, null])("rejects %p", (body) => {
    expect(validateCatalystResearchBody(body)).toEqual({ error: "podcast_id and nominee_profile_id must be uuids" });
  });
});

it("dedupes per nomination", () => {
  expect(catalystResearchDedupeKey({ podcast_id: P, nominee_profile_id: N })).toBe(`${P}:${N}`);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research/ops-runner && npx jest src/__tests__/catalystResearch.test.ts src/__tests__/catalystResearchRoute.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement**

`ops-runner/src/services/catalysts/research.ts`:

```ts
// The on-demand research run for one nomination. Spec §4.4.

import {
  CATALYST_MIN_TAGGABLE,
  CatalystsSchema,
  type Catalysts,
  type CatalystResearchStatus,
} from "../../shared";
import type { NomineeProfile } from "../../people/types";
import { getProfileById } from "../../people/profiles";
import { getDlogosPlatformProfileId } from "../../people/nominationSignatures";
import { getSupabase } from "../supabase";
import { getAppConfigGuardrails } from "../appConfig";
import { generateStructured } from "../structured";
import { hydrateVariables } from "../../campaigns/seeding/hydrateVariables";
import { validateOperations } from "../writes/validate";
import { executeOperation } from "../writes/execute";
import { createCatalystResolverDeps, loadExistingCatalysts, type ExistingCatalyst } from "./db";
import { normalizeCandidateHandle, resolveCatalystCandidates, resolveExistingCatalyst } from "./resolve";
import { catalystInsertRow } from "./rows";
import type { CatalystRejection, CatalystResolverDeps } from "./types";

export interface ResearchReport {
  status: CatalystResearchStatus;
  found: number;
  rejected: CatalystRejection[];
  searches: number | null;
  error?: string;
}

export interface ResearchDeps {
  guardrails(): Promise<{ adminManagementDisabled: boolean; opsRunnerSeedingDebug: boolean }>;
  loadCatalysts(podcastId: string, nomineeProfileId: string): Promise<ExistingCatalyst[]>;
  /** false when the link would duplicate a person already linked on this nomination. */
  linkCatalyst(row: ExistingCatalyst, profile: NomineeProfile): Promise<boolean>;
  generate(podcastId: string, nomineeProfileId: string): Promise<{ data: Catalysts; searches: number | null }>;
  insertCatalysts(rows: Record<string, unknown>[]): Promise<void>;
  finalize(podcastId: string, nomineeProfileId: string, report: ResearchReport): Promise<void>;
  platformProfileId(): Promise<string>;
  resolver: CatalystResolverDeps;
}

function existingRowHandle(row: ExistingCatalyst): string | null {
  const urls = [
    ...(Array.isArray(row.social_links) ? row.social_links.map((l) => l?.url ?? "") : []),
    row.social_url ?? "",
  ].filter(Boolean);
  for (const u of urls) {
    const h = normalizeCandidateHandle(u);
    if (h) return h;
  }
  return null;
}

async function research(podcastId: string, nomineeProfileId: string, deps: ResearchDeps): Promise<ResearchReport> {
  const g = await deps.guardrails();
  if (g.adminManagementDisabled || g.opsRunnerSeedingDebug) {
    return { status: "skipped", found: 0, rejected: [], searches: null, error: g.adminManagementDisabled ? "admin_management_disabled" : "seeding_debug" };
  }

  const rows = await deps.loadCatalysts(podcastId, nomineeProfileId);
  let taggable = rows.filter((r) => r.catalyst_profile_id && r.linked_x_handle).length;
  let found = 0;
  const rejected: CatalystRejection[] = [];
  const linkedIds = new Set(rows.map((r) => r.catalyst_profile_id).filter((id): id is string => Boolean(id)));

  // 1. Link rows that already name someone (no Gemini).
  for (const row of rows) {
    if (taggable >= CATALYST_MIN_TAGGABLE) break;
    if (row.catalyst_profile_id) continue;
    const handle = existingRowHandle(row);
    if (!handle) continue;
    const r = await resolveExistingCatalyst(deps.resolver, { name: row.name, handle });
    if ("reason" in r) {
      rejected.push({ name: row.name, handle, reason: r.reason });
      continue;
    }
    if (r.id === nomineeProfileId || linkedIds.has(r.id)) continue;
    if (await deps.linkCatalyst(row, r)) {
      linkedIds.add(r.id);
      if (r.x_handle) {
        taggable++;
        found++;
      }
    }
  }
  if (taggable >= CATALYST_MIN_TAGGABLE) return { status: "done", found, rejected, searches: null };

  // 2. Find new people.
  const generated = await deps.generate(podcastId, nomineeProfileId);
  const fresh = await deps.loadCatalysts(podcastId, nomineeProfileId);
  const platform = await deps.platformProfileId();
  const out = await resolveCatalystCandidates(deps.resolver, {
    candidates: generated.data.catalysts,
    nomineeProfileId,
    existingCatalystProfileIds: fresh.map((r) => r.catalyst_profile_id).filter((id): id is string => Boolean(id)),
    existingCatalystNames: fresh.map((r) => r.name),
    platformProfileId: platform,
  });
  rejected.push(...out.rejected);

  if (out.accepted.length > 0) {
    const nextOrder = Math.max(-1, ...fresh.map((r) => r.display_order ?? -1)) + 1;
    await deps.insertCatalysts(
      out.accepted.map((a, i) =>
        catalystInsertRow(a.item, { podcastId, nomineeProfileId, displayOrder: nextOrder + i, createdBy: platform }),
      ),
    );
    found += out.accepted.length;
  }

  // An outage is not an answer: retry in hours, not in 30 days.
  if (out.accepted.length === 0 && out.rejected.some((r) => r.reason === "lookup_unavailable")) {
    return { status: "failed", found, rejected, searches: generated.searches, error: "x_lookup_unavailable" };
  }
  return { status: "done", found, rejected, searches: generated.searches };
}

export async function runCatalystResearch(
  podcastId: string,
  nomineeProfileId: string,
  deps: ResearchDeps = createResearchDeps(),
): Promise<ResearchReport> {
  let report: ResearchReport;
  try {
    report = await research(podcastId, nomineeProfileId, deps);
  } catch (err) {
    report = { status: "failed", found: 0, rejected: [], searches: null, error: err instanceof Error ? err.message : String(err) };
  }
  await deps.finalize(podcastId, nomineeProfileId, report);
  return report;
}

export function createResearchDeps(): ResearchDeps {
  return {
    guardrails: () => getAppConfigGuardrails(getSupabase()),
    loadCatalysts: loadExistingCatalysts,
    async linkCatalyst(row, profile) {
      const values: Record<string, unknown> = { catalyst_profile_id: profile.id };
      if (!row.image_url && profile.image_url) values.image_url = profile.image_url;
      const { error } = await getSupabase().from("nomination_catalysts").update(values).eq("id", row.id);
      if (error) {
        if ((error as { code?: string }).code === "23505") return false;
        throw new Error(`linkCatalyst: ${error.message}`);
      }
      return true;
    },
    async generate(podcastId, nomineeProfileId) {
      const nominee = await getProfileById(nomineeProfileId);
      const variables = await hydrateVariables("nomination.catalysts", {
        podcast_id: podcastId,
        profile_id: nomineeProfileId,
        x_handle: nominee?.x_handle ?? "",
      });
      const out = await generateStructured({ schema: CatalystsSchema, promptKey: "nomination.catalysts", variables });
      return { data: out.data, searches: out.stats.searches ?? null };
    },
    async insertCatalysts(rows) {
      const validated = validateOperations([
        { table: "nomination_catalysts", action: "upsert", rows, onConflict: "podcast_id,nominee_profile_id,name", ignoreDuplicates: true },
      ]);
      if (!validated.ok) throw new Error(validated.issues.map((i) => i.error).join("; "));
      const [result] = await Promise.all(validated.operations.map(executeOperation));
      if (result?.error) throw new Error(result.error);
    },
    async finalize(podcastId, nomineeProfileId, report) {
      const { error } = await getSupabase()
        .from("nomination_catalyst_research")
        .update({
          status: report.status,
          found: report.found,
          rejected: report.rejected.length,
          rejections: report.rejected,
          searches: report.searches,
          error: report.error ?? null,
          finished_at: new Date().toISOString(),
        })
        .eq("podcast_id", podcastId)
        .eq("nominee_profile_id", nomineeProfileId);
      if (error) throw new Error(`finalize catalyst research: ${error.message}`);
    },
    platformProfileId: getDlogosPlatformProfileId,
    resolver: createCatalystResolverDeps(),
  };
}
```

`ops-runner/src/queue/jobs/catalystResearch.ts`:

```ts
import { defineBackgroundJob } from "../defineBackgroundJob";
import { runCatalystResearch } from "../../services/catalysts/research";

export const CATALYST_RESEARCH_TYPE = "catalyst-research";

export interface CatalystResearchBody {
  podcast_id: string;
  nominee_profile_id: string;
}

interface CatalystResearchPayload extends CatalystResearchBody {
  jobId: string;
}

/** Concurrency 2: each run is two Gemini calls and a few X lookups, and the claim
 *  function already caps how many start a day. */
export const catalystResearchJob = defineBackgroundJob<CatalystResearchBody, CatalystResearchPayload>({
  type: CATALYST_RESEARCH_TYPE,
  concurrency: 2,
  work: async (payload) => {
    const report = await runCatalystResearch(payload.podcast_id, payload.nominee_profile_id);
    return report.status === "failed"
      ? { error: report.error ?? "catalyst research failed", result: report }
      : { result: report };
  },
});
```

`ops-runner/src/http/routes/catalystResearch.ts`:

```ts
import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { catalystResearchJob, type CatalystResearchBody } from "../../queue/jobs/catalystResearch";
import { log } from "../../log";

const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateCatalystResearchBody(body: unknown): CatalystResearchBody | { error: string } {
  const b = (body ?? {}) as Partial<CatalystResearchBody>;
  if (typeof b.podcast_id !== "string" || !UUID.test(b.podcast_id) || typeof b.nominee_profile_id !== "string" || !UUID.test(b.nominee_profile_id)) {
    return { error: "podcast_id and nominee_profile_id must be uuids" };
  }
  return { podcast_id: b.podcast_id, nominee_profile_id: b.nominee_profile_id };
}

/** One in-flight run per nomination (the app's claim already enforces this; this is the backstop). */
export function catalystResearchDedupeKey(body: CatalystResearchBody): string {
  return `${body.podcast_id}:${body.nominee_profile_id}`;
}

/** POST /jobs/catalyst-research — research catalysts for one nomination. Async: 202 + jobId. */
router.post("/jobs/catalyst-research", async (req, res) => {
  const body = validateCatalystResearchBody(req.body);
  if ("error" in body) {
    res.status(400).json(errorResponse(body.error));
    return;
  }
  try {
    const out = await catalystResearchJob.submit(body, catalystResearchDedupeKey(body));
    res.status(202).json(successResponse(out));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    log.error(`[catalyst-research] submit failed: ${message}`);
    res.status(500).json(errorResponse(message));
  }
});

export default router;
```

`ops-runner/src/http/server.ts`: import `catalystResearchRoutes from "./routes/catalystResearch"` and mount it directly after `app.use(episodeVideoRoutes);`, before `app.use(jobRoutes);`.

- [ ] **Step 4: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research/ops-runner && npx jest src/__tests__/catalystResearch.test.ts src/__tests__/catalystResearchRoute.test.ts && npx tsc --noEmit -p .`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && git add ops-runner/src && git commit -m "feat(ops-runner): catalyst-research job and route"
```

---

### Task 9: App trigger endpoint

**Files:**
- Create: `services/catalystResearch/index.ts`
- Create: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/research.ts`
- Modify: `services/opsRunner/client.ts` (`submitCatalystResearch`)
- Modify: `mocks/demo/OUT_OF_DEMO_SCOPE.ts`
- Test: `services/__tests__/catalystResearch.test.ts` (create)

**Interfaces:**
- Consumes: `claim_catalyst_research` (Task 1); `POST /jobs/catalyst-research` (Task 8); constants (Task 2).
- Produces: `triggerCatalystResearch(deps: TriggerDeps): Promise<TriggerOutcome>`; `supabaseTriggerDeps(sb, podcastId, nomineeProfileId, submit)`; `submitCatalystResearch(body): Promise<SubmitResult>`; route answering `{ success: true, data: { status } }`.

- [ ] **Step 1: Write the failing test**

`services/__tests__/catalystResearch.test.ts`:

```ts
import { triggerCatalystResearch, type TriggerDeps } from "@/services/catalystResearch";

function deps(o: Partial<TriggerDeps> = {}) {
  return {
    hasVotes: jest.fn(async () => true),
    countTaggable: jest.fn(async () => 0),
    claim: jest.fn(async () => "claimed" as const),
    submit: jest.fn(),
    ...o,
  };
}

describe("triggerCatalystResearch", () => {
  it("refuses a nomination with no votes", async () => {
    const d = deps({ hasVotes: jest.fn(async () => false) });
    expect(await triggerCatalystResearch(d)).toBe("not_found");
    expect(d.claim).not.toHaveBeenCalled();
  });

  it("answers ready without claiming when 3 are already taggable", async () => {
    const d = deps({ countTaggable: jest.fn(async () => 3) });
    expect(await triggerCatalystResearch(d)).toBe("ready");
    expect(d.claim).not.toHaveBeenCalled();
  });

  it("submits the job only on a fresh claim", async () => {
    const d = deps();
    expect(await triggerCatalystResearch(d)).toBe("claimed");
    expect(d.submit).toHaveBeenCalledTimes(1);
  });

  it.each(["running", "done", "cooldown", "capped"] as const)("spends nothing when the claim answers %s", async (status) => {
    const d = deps({ claim: jest.fn(async () => status) });
    expect(await triggerCatalystResearch(d)).toBe(status);
    expect(d.submit).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx jest services/__tests__/catalystResearch.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

`services/catalystResearch/index.ts`:

```ts
// On-demand catalyst research, app side: the cheap checks and the atomic claim that
// decide whether anything is spent. The research itself runs in ops-runner.
// Spec: docs/superpowers/specs/2026-09-28-catalyst-research-design.md §4.5.

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CATALYST_MIN_TAGGABLE,
  CATALYST_RESEARCH_DAILY_CAP,
  CATALYST_RESEARCH_RETRY_EMPTY_DAYS,
  CATALYST_RESEARCH_RETRY_FAILED_HOURS,
  CATALYST_RESEARCH_STALE_RUNNING_MINUTES,
  type CatalystResearchTriggerStatus,
} from "@/constants/catalystResearch";

export type ClaimStatus = Exclude<CatalystResearchTriggerStatus, "ready">;
export type TriggerOutcome = CatalystResearchTriggerStatus | "not_found";

export interface TriggerDeps {
  hasVotes(): Promise<boolean>;
  countTaggable(): Promise<number>;
  claim(): Promise<ClaimStatus>;
  /** Fire-and-forget hand-off to ops-runner. */
  submit(): void;
}

export async function triggerCatalystResearch(deps: TriggerDeps): Promise<TriggerOutcome> {
  if (!(await deps.hasVotes())) return "not_found";
  if ((await deps.countTaggable()) >= CATALYST_MIN_TAGGABLE) return "ready";
  const status = await deps.claim();
  if (status === "claimed") deps.submit();
  return status;
}

/** The real checks. `sb` must be the service-role client: the research table and the
 *  claim function are service-role only. */
export function supabaseTriggerDeps(
  sb: SupabaseClient,
  podcastId: string,
  nomineeProfileId: string,
  submit: () => void,
): TriggerDeps {
  return {
    async hasVotes() {
      const { count, error } = await sb
        .from("nomination_signatures")
        .select("id", { count: "exact", head: true })
        .eq("podcast_id", podcastId)
        .eq("nominee_profile_id", nomineeProfileId);
      if (error) throw new Error(`hasVotes: ${error.message}`);
      return (count ?? 0) > 0;
    },
    async countTaggable() {
      const { data, error } = await sb
        .from("nomination_catalysts")
        .select("id,catalyst_profile:profiles!catalyst_profile_id(x_handle)")
        .eq("podcast_id", podcastId)
        .eq("nominee_profile_id", nomineeProfileId)
        .not("catalyst_profile_id", "is", null);
      if (error) throw new Error(`countTaggable: ${error.message}`);
      return (data ?? []).filter((r) => Boolean((r as { catalyst_profile?: { x_handle?: string | null } | null }).catalyst_profile?.x_handle)).length;
    },
    async claim() {
      const { data, error } = await sb.rpc("claim_catalyst_research", {
        p_podcast_id: podcastId,
        p_nominee_profile_id: nomineeProfileId,
        p_daily_cap: CATALYST_RESEARCH_DAILY_CAP,
        p_stale_running_minutes: CATALYST_RESEARCH_STALE_RUNNING_MINUTES,
        p_retry_failed_hours: CATALYST_RESEARCH_RETRY_FAILED_HOURS,
        p_retry_empty_days: CATALYST_RESEARCH_RETRY_EMPTY_DAYS,
      });
      if (error) throw new Error(`claim_catalyst_research: ${error.message}`);
      return data as ClaimStatus;
    },
    submit,
  };
}
```

`services/opsRunner/client.ts`, after `submitEpisodeVideoResolve`:

```ts
/**
 * Research catalysts for one nomination (Gemini + profile resolution + X checks).
 * Callers claim the run first (claim_catalyst_research) and fire this without
 * waiting; the result is rows in nomination_catalysts, not a response payload.
 *
 * SERVER-SIDE ONLY, like every method here.
 */
export function submitCatalystResearch(body: { podcast_id: string; nominee_profile_id: string }): Promise<SubmitResult> {
  return request<SubmitResult>("/jobs/catalyst-research", { method: "POST", body });
}
```

`pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/research.ts`:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { runInBackground, submitCatalystResearch } from "@/services/opsRunner";
import { supabaseTriggerDeps, triggerCatalystResearch } from "@/services/catalystResearch";
import { isDemoMode } from "@/mocks/demo/flags";

const QuerySchema = z.object({
  id: z.string().uuid(),
  // A nominee identifier: profile slug (canonical, the only option for an X-less
  // nominee) or legacy handle. resolveNomineeIdentifier accepts either.
  xHandle: z.string().min(1),
});

/**
 * POST — "a fan reached the share step; research catalysts if this nomination needs them."
 * Public and rate limited. The real spending bound is the database: one run per
 * nomination (claim_catalyst_research) and a daily cap. A failure here never affects the
 * fan's share: the client treats it as "no pills".
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const check = await withPublicReadApi(req, res, { allowedMethods: ["POST", "OPTIONS"] });
  if (!check || !("success" in check) || !check.success) return;

  const q = QuerySchema.safeParse(req.query);
  if (!q.success) return res.status(400).json(errorResponse("invalid_parameters", "Couldn't find that nomination."));

  // Research spends money and ops-runner is out of demo scope.
  if (isDemoMode()) return res.status(200).json(successResponse({ status: "done" }));

  try {
    const nominee = await resolveNomineeIdentifier(q.data.xHandle);
    if (!nominee) return res.status(404).json(errorResponse("nomination_not_found", "Couldn't find that nomination."));

    const podcastId = q.data.id;
    const status = await triggerCatalystResearch(
      supabaseTriggerDeps(createBackendServiceRoleClient(), podcastId, nominee.id, () =>
        runInBackground(submitCatalystResearch({ podcast_id: podcastId, nominee_profile_id: nominee.id })),
      ),
    );
    if (status === "not_found") {
      return res.status(404).json(errorResponse("nomination_not_found", "Couldn't find that nomination."));
    }
    return res.status(200).json(successResponse({ status }));
  } catch (err) {
    console.error("[catalysts/research] trigger failed:", err);
    return res.status(500).json(errorResponse("catalyst_research_failed", "Couldn't look for people to tag right now."));
  }
}
```

`mocks/demo/OUT_OF_DEMO_SCOPE.ts`: in `rpcs`, add:

```ts
    claim_catalyst_research:
      "catalyst research spends money (Gemini + X lookups) and runs in ops-runner, which demo mode never reaches; the research route answers 'done' in demo",
```

and in `tables`, add:

```ts
    nomination_catalyst_research:
      "service-role run record for catalyst research, which demo mode never starts; the catalysts GET reads it only for research_status, so empty is correct",
```

- [ ] **Step 4: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx jest services/__tests__/catalystResearch.test.ts mocks/demo/__tests__/coverage.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && git add services/catalystResearch services/__tests__/catalystResearch.test.ts services/opsRunner/client.ts "pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/research.ts" mocks/demo/OUT_OF_DEMO_SCOPE.ts && git commit -m "feat(catalysts): public research trigger with claim and daily cap"
```

---

### Task 10: Catalysts GET returns the linked profile and the research status

**Files:**
- Create: `services/catalystResearch/catalystRow.ts`
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts.ts` (GET branch + `NominationCatalyst` interface)
- Modify: `mocks/demo/supabase/relations.ts`
- Test: `services/__tests__/catalystRow.test.ts` (create)

**Interfaces:**
- Produces: `CATALYST_PROFILE_SELECT`, `CatalystProfileSummary`, `toCatalystProfile(raw): CatalystProfileSummary | null`; GET response `{ catalysts: (NominationCatalyst & { catalyst_profile_id; profile })[], research_status: CatalystResearchStatus | null }`.

- [ ] **Step 1: Write the failing test**

`services/__tests__/catalystRow.test.ts`:

```ts
import { CATALYST_PROFILE_SELECT, toCatalystProfile } from "@/services/catalystResearch/catalystRow";

describe("CATALYST_PROFILE_SELECT", () => {
  it("is a valid PostgREST embed: no whitespace (g141), no profiles.name (g140)", () => {
    expect(CATALYST_PROFILE_SELECT).not.toMatch(/\s/);
    expect(CATALYST_PROFILE_SELECT).not.toMatch(/[,(]name[,)]/);
    expect(CATALYST_PROFILE_SELECT).toContain("profiles!catalyst_profile_id(");
  });
});

describe("toCatalystProfile", () => {
  it("maps an embedded profile", () => {
    expect(
      toCatalystProfile({ id: "p", slug: "s", first_name: "Jane", last_name: "Doe", x_handle: "@jane", image_url: null, bio: "Writes.", x_follower_count: 1200 }),
    ).toEqual({ id: "p", slug: "s", first_name: "Jane", last_name: "Doe", x_handle: "@jane", image_url: null, bio: "Writes.", x_follower_count: 1200 });
  });
  it("returns null for no link", () => {
    expect(toCatalystProfile(null)).toBeNull();
    expect(toCatalystProfile(undefined)).toBeNull();
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx jest services/__tests__/catalystRow.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

`services/catalystResearch/catalystRow.ts`:

```ts
/** The catalyst's own profile, embedded in the catalysts GET for pills and hover cards. */
export interface CatalystProfileSummary {
  id: string;
  slug: string | null;
  first_name: string | null;
  last_name: string | null;
  x_handle: string | null;
  image_url: string | null;
  bio: string | null;
  x_follower_count: number | null;
}

export const CATALYST_PROFILE_SELECT =
  "catalyst_profile:profiles!catalyst_profile_id(id,slug,first_name,last_name,x_handle,image_url,bio,x_follower_count)";

const str = (v: unknown) => (typeof v === "string" ? v : null);

export function toCatalystProfile(raw: unknown): CatalystProfileSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string") return null;
  return {
    id: r.id,
    slug: str(r.slug),
    first_name: str(r.first_name),
    last_name: str(r.last_name),
    x_handle: str(r.x_handle),
    image_url: str(r.image_url),
    bio: str(r.bio),
    x_follower_count: typeof r.x_follower_count === "number" ? r.x_follower_count : null,
  };
}
```

In the catalysts route:

- Imports:

```ts
import { CATALYST_PROFILE_SELECT, toCatalystProfile, type CatalystProfileSummary } from "@/services/catalystResearch/catalystRow";
```

- `NominationCatalyst` interface gains:

```ts
  catalyst_profile_id: string | null;
  /** The linked profile; a catalyst is taggable when this has an x_handle. */
  profile: CatalystProfileSummary | null;
```

- In the GET query, `.select("*")` becomes `.select(\`*,${CATALYST_PROFILE_SELECT}\`)`.
- In the `response` mapping, add `catalyst_profile_id: c.catalyst_profile_id ?? null, profile: toCatalystProfile(c.catalyst_profile),`.
- In `needScrape`, skip linked rows (their photo comes from the profile): first line becomes `if (c.image_url || c.profile) return false;`.
- Before the final `return res.status(200)...`, read the research status with the service-role client (the table is service-role only; a read error just means "unknown"):

```ts
      const { data: research } = await createBackendServiceRoleClient()
        .from("nomination_catalyst_research")
        .select("status")
        .eq("podcast_id", podcastId)
        .eq("nominee_profile_id", nomineeProfileId)
        .maybeSingle();

      return res.status(200).json(
        successResponse({ catalysts: response, research_status: (research?.status as string | undefined) ?? null }),
      );
```

`mocks/demo/supabase/relations.ts`: add a `nomination_catalysts` entry (or extend it if one exists):

```ts
  nomination_catalysts: {
    // Powers the catalysts GET's catalyst_profile:profiles!catalyst_profile_id(...) embed.
    catalyst_profile_id: { references: "profiles", column: "id" },
    nominee_profile_id: { references: "profiles", column: "id" },
    podcast_id: { references: "podcasts", column: "id" },
  },
```

- [ ] **Step 4: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx jest services/__tests__/catalystRow.test.ts mocks/demo "pages/api/v2/podcasts"`
Expected: PASS (plus the documented pre-existing failures only; compare against `git stash`-free baseline by running the same command on `origin/develop` in a scratch worktree if anything unexpected fails).

- [ ] **Step 5: Commit**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && git add services/catalystResearch/catalystRow.ts services/__tests__/catalystRow.test.ts "pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts.ts" mocks/demo/supabase/relations.ts && git commit -m "feat(catalysts): catalysts GET returns the linked profile and research status"
```

---

### Task 11: Admin review keeps the catalyst link

**Files:**
- Modify: `components/admin/sections/sectionAdapters.ts` (`catalysts.rowsToData`)
- Modify: `constants/seedSectionRegistry.ts` (`catalysts.buildWriteOps` insert rows)
- Test: `constants/__tests__/seedSectionRegistry.buildWriteOps.test.ts`

**Interfaces:**
- Consumes: `CatalystItem.catalyst_profile_id`, `x_handle` (Task 2); ops-runner's postGenerate output (Task 7).

- [ ] **Step 1: Write the failing test**

Append to `constants/__tests__/seedSectionRegistry.buildWriteOps.test.ts`:

```ts
test("catalysts: a new row keeps the catalyst profile link from the resolved draft", () => {
  const s = getSeedSection("catalysts")!;
  const ops = s.buildWriteOps(
    {
      inserts: [
        { _tempId: "t1", name: "Jane Doe", comment: "Covers this.", descriptor: "Writer", social_url: "https://x.com/janedoe", image_url: "", catalyst_profile_id: "11111111-1111-1111-1111-111111111111" } as never,
      ],
      updates: [],
      deletes: [],
    },
    ctx,
  );
  const upsert = ops.find((o) => o.action === "upsert") as Extract<typeof ops[number], { action: "upsert" }>;
  expect(upsert.rows[0]).toMatchObject({ catalyst_profile_id: "11111111-1111-1111-1111-111111111111" });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx jest constants/__tests__/seedSectionRegistry.buildWriteOps.test.ts`
Expected: FAIL (`catalyst_profile_id` missing from the row).

- [ ] **Step 3: Implement**

In `constants/seedSectionRegistry.ts`, `catalysts.buildWriteOps`, widen the insert cast and add the field:

```ts
        const c = r as { name?: string; comment?: string; descriptor?: string; social_url?: string; image_url?: string; display_order?: number; catalyst_profile_id?: string | null };
```

```ts
          created_by: ctx.attribution_id, // always from ctx
          // Set by ops-runner's resolution; null for a row the admin typed by hand.
          catalyst_profile_id: c.catalyst_profile_id ?? null,
```

(Edits by id deliberately do not touch the link.)

In `components/admin/sections/sectionAdapters.ts`, `catalysts.rowsToData` keeps the two new fields:

```ts
        .map((r) => ({
          name: r.name,
          comment: r.comment,
          descriptor: str(r.descriptor),
          social_url: str(r.social_url),
          image_url: str(r.image_url),
          x_handle: str(r.x_handle),
          catalyst_profile_id: typeof r.catalyst_profile_id === "string" ? r.catalyst_profile_id : null,
        })),
```

- [ ] **Step 4: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx jest constants/__tests__/seedSectionRegistry components/admin/sections`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && git add constants/seedSectionRegistry.ts components/admin/sections/sectionAdapters.ts constants/__tests__/seedSectionRegistry.buildWriteOps.test.ts && git commit -m "feat(catalysts): admin seed review keeps the catalyst profile link"
```

---

### Task 12: Nominate flow data layer: taggable rule, trigger, polling

**Files:**
- Modify: `prototypes/nominate/components/liveData.ts` (`CatalystRow`, `TagCatalyst`, `taggableCatalysts`, `catalystResearchUrl`; delete `catalystXHandle` and `xHandleFromUrl`)
- Modify: `prototypes/nominate/components/useLiveRails.ts` (`useNominationCatalysts`, new `useCatalystResearch`)
- Modify: `prototypes/nominate/components/NominateFlow.tsx`
- Test: `prototypes/nominate/components/__tests__/liveData.test.ts`, `NominateFlow.entries.test.tsx`, `NominateFlow.pendingFlow.test.tsx`

**Interfaces:**
- Consumes: GET response `profile`, `research_status` (Task 10); trigger route (Task 9).
- Produces:
  - `TagCatalyst = { id; name; handle; imageUrl; bio: string; followers: number | null; descriptor: string; reason: string; profileSlug: string }`
  - `catalystResearchUrl(podcastId: string, speaker: LiveSpeaker): string | null`
  - `useCatalystResearch(speaker, show, trigger: boolean): number | null` (research start time while polling, else null)
  - `useNominationCatalysts(speaker, show, researchStartedAt?: number | null): { catalysts: TagCatalyst[]; researching: boolean }`

- [ ] **Step 1: Write the failing tests**

In `prototypes/nominate/components/__tests__/liveData.test.ts`, delete the `describe("catalystXHandle")` block and the `catalystXHandle` import, and replace the `taggableCatalysts` tests with:

```ts
describe("taggableCatalysts", () => {
  const linked = (id: string, x_handle: string | null, extra: Record<string, unknown> = {}) => ({
    id,
    name: `Row ${id}`,
    image_url: null,
    descriptor: "Bitcoin journalist",
    comment: "Has covered Saylor's treasury strategy.",
    profile: { id: `p-${id}`, slug: `slug-${id}`, first_name: "Pete", last_name: "Rizzo", x_handle, image_url: null, bio: "Editor.", x_follower_count: 180_000 },
    ...extra,
  });

  it("offers only catalysts linked to a profile with an X handle", () => {
    const out = taggableCatalysts([
      linked("a", "@pete_rizzo_"),
      linked("b", null),
      { id: "c", name: "Unlinked", image_url: null, social_links: [{ platform: "x", url: "https://x.com/unlinked" }] } as never,
    ]);
    expect(out.map((c) => c.id)).toEqual(["a"]);
  });

  it("carries the hover-card data from the profile and the row", () => {
    const [c] = taggableCatalysts([linked("a", "@pete_rizzo_")]);
    expect(c).toMatchObject({
      name: "Pete Rizzo",
      handle: "pete_rizzo_",
      bio: "Editor.",
      followers: 180_000,
      descriptor: "Bitcoin journalist",
      reason: "Has covered Saylor's treasury strategy.",
      profileSlug: "slug-a",
    });
  });

  it("dedupes the same handle", () => {
    expect(taggableCatalysts([linked("a", "@x"), linked("b", "@X")])).toHaveLength(1);
  });
});

describe("catalystResearchUrl", () => {
  it("is the catalysts URL plus /research, and null for a web pick", () => {
    const speaker = { key: "k", slug: "michael-saylor-62a357", handle: "saylor" } as never;
    expect(catalystResearchUrl("pod-1", speaker)).toBe(
      "/api/v2/podcasts/pod-1/nominations/michael-saylor-62a357/catalysts/research",
    );
    expect(catalystResearchUrl("pod-1", { key: "web:x", slug: "", handle: "" } as never)).toBeNull();
  });
});
```

Add `catalystResearchUrl` to the file's import from `../liveData`.

In `NominateFlow.entries.test.tsx` and `NominateFlow.pendingFlow.test.tsx`, change the `useLiveRails` mock entries to:

```ts
  useNominationCatalysts: jest.fn(() => ({ catalysts: [], researching: false })),
  useCatalystResearch: jest.fn(() => null),
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx jest prototypes/nominate/components/__tests__/liveData.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

`liveData.ts`: replace the catalyst block (from `export interface CatalystRow` through `taggableCatalysts`, keeping `catalystsUrl` and `withCatalystTags`) with:

```ts
/** The catalyst's own profile as the catalysts GET embeds it. */
export interface CatalystProfile {
  id: string;
  slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  x_handle?: string | null;
  image_url?: string | null;
  bio?: string | null;
  x_follower_count?: number | null;
}

/**
 * One row as GET .../nominations/{identifier}/catalysts returns it. Only the fields
 * the pills and hover card read; the route sends more and the extra keys pass through.
 */
export interface CatalystRow {
  id: string;
  name: string;
  image_url?: string | null;
  descriptor?: string | null;
  comment?: string | null;
  profile?: CatalystProfile | null;
}

/** A catalyst the fan can tag, with what the hover card shows. */
export interface TagCatalyst {
  id: string;
  name: string;
  /** Bare X handle, no "@". */
  handle: string;
  /** Proxied and ready to render, or "" so the pill draws an initial. */
  imageUrl: string;
  bio: string;
  followers: number | null;
  /** Role label, e.g. "Bitcoin journalist". */
  descriptor: string;
  /** Why they would care about this pairing. */
  reason: string;
  profileSlug: string;
}
```

(keep `catalystsUrl` as is, then:)

```ts
export function catalystResearchUrl(podcastId: string, speaker: LiveSpeaker): string | null {
  const base = catalystsUrl(podcastId, speaker);
  return base ? `${base}/research` : null;
}

/**
 * Rows -> tag pills. A catalyst is taggable only when it is LINKED to a profile that
 * has an X handle: that handle was checked when the link was made (catalyst research,
 * spec §4.3). An unlinked row's social link is never trusted; research links it first.
 * Deduped case-insensitively; server order (supported first, display_order) kept.
 */
export function taggableCatalysts(rows: CatalystRow[]): TagCatalyst[] {
  const seen = new Set<string>();
  const out: TagCatalyst[] = [];
  for (const row of rows) {
    const p = row.profile;
    const handle = (p?.x_handle ?? "").replace(/^@/, "");
    if (!p || !handle) continue;
    const key = handle.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const profileName = [p.first_name, p.last_name].filter(Boolean).join(" ").trim();
    out.push({
      id: row.id,
      name: profileName || row.name,
      handle,
      // Same person-photo semantics as the rails: "" for an unusable photo.
      imageUrl: speakerAvatar(p.image_url ?? row.image_url),
      bio: (p.bio ?? "").trim(),
      followers: typeof p.x_follower_count === "number" ? p.x_follower_count : null,
      descriptor: (row.descriptor ?? "").trim(),
      reason: (row.comment ?? "").trim(),
      profileSlug: p.slug ?? "",
    });
  }
  return out;
}
```

Delete `xHandleFromUrl` and `catalystXHandle` (no remaining callers; confirm with `grep -rn "catalystXHandle\|xHandleFromUrl" prototypes components pages lib`).

`useLiveRails.ts`: add imports `useMutation` (from `@tanstack/react-query`), `useRef`, `catalystResearchUrl`, and from `@/constants/catalystResearch` the `CATALYST_RESEARCH_POLL_INTERVAL_MS`, `CATALYST_RESEARCH_POLL_WINDOW_MS`, `CatalystResearchTriggerStatus`. Replace `useNominationCatalysts` and add `useCatalystResearch`:

```ts
/**
 * Ask the server to research catalysts for this pairing, once per pairing per flow.
 * Returns the moment research started (for polling), or null when nothing is running.
 * Best-effort by design: a failure means no new pills, never a broken share step.
 */
export function useCatalystResearch(
  speaker: LiveSpeaker | null,
  show: LiveShow | null,
  trigger: boolean,
): number | null {
  const isWeb = Boolean(speaker && isWebSpeaker(speaker));
  const url = speaker && show?.id && !isWeb ? catalystResearchUrl(show.id, speaker) : null;
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const firedFor = useRef<string | null>(null);
  const { mutate } = useMutation({
    mutationFn: async (target: string) => {
      const res = await fetch(target, { method: "POST" });
      const body = await res.json().catch(() => null);
      return unwrap<{ status: CatalystResearchTriggerStatus }>(body, "catalyst research");
    },
    onSuccess: (data) => {
      if (data.status === "claimed" || data.status === "running") setStartedAt(Date.now());
    },
  });

  useEffect(() => {
    if (!trigger || !url || firedFor.current === url) return;
    firedFor.current = url;
    setStartedAt(null);
    mutate(url);
  }, [trigger, url, mutate]);

  // Stop polling after the window even if the run never reports back.
  useEffect(() => {
    if (startedAt === null) return;
    const t = setTimeout(() => setStartedAt(null), CATALYST_RESEARCH_POLL_WINDOW_MS);
    return () => clearTimeout(t);
  }, [startedAt]);

  return startedAt;
}

export interface NominationCatalystsState {
  catalysts: TagCatalyst[];
  /** Research is running for this pairing: show the placeholder row. */
  researching: boolean;
}

/**
 * The nomination's taggable catalysts. While research runs (researchStartedAt set) it
 * re-reads every 5 seconds until the server reports the run finished or the window ends.
 */
export function useNominationCatalysts(
  speaker: LiveSpeaker | null,
  show: LiveShow | null,
  researchStartedAt: number | null = null,
): NominationCatalystsState {
  const isWeb = Boolean(speaker && isWebSpeaker(speaker));
  const url = speaker && show?.id ? catalystsUrl(show.id, speaker) : null;
  const enabled = Boolean(url) && !isWeb;
  const polling = researchStartedAt !== null;

  const query = useQuery<{ catalysts: TagCatalyst[]; researchStatus: string | null }>({
    queryKey: nominateKeys.catalysts(speaker?.key ?? "", show?.slug ?? ""),
    enabled,
    queryFn: async () => {
      const payload = await getJson(url!, "key catalysts");
      const data = unwrap<{ catalysts?: CatalystRow[]; research_status?: string | null }>(payload, "key catalysts");
      return { catalysts: taggableCatalysts(data.catalysts ?? []), researchStatus: data.research_status ?? null };
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
    refetchInterval: (q) =>
      polling && (q.state.data?.researchStatus ?? "running") === "running" ? CATALYST_RESEARCH_POLL_INTERVAL_MS : false,
  });

  const status = query.data?.researchStatus ?? null;
  const catalysts = query.data?.catalysts ?? NO_CATALYSTS;
  const researching = polling && (status === "running" || status === null);
  return useMemo(() => ({ catalysts, researching }), [catalysts, researching]);
}
```

`NominateFlow.tsx`:

```ts
  /*
   * Catalyst research fires when this fan commits a vote, or when the share step
   * opens (share-only, pledge and boost entries reach it without this commit). Keyed
   * per pairing inside the hook, so re-picking never re-fires for the old pair.
   */
  const [voteCommitted, setVoteCommitted] = useState(false);
  useEffect(() => setVoteCommitted(false), [speaker?.key, show?.slug]);
```

In `useVoteCommit`'s `onCommitted`, add as the first line: `setVoteCommitted(true);`.

Replace `const rallyCatalysts = useNominationCatalysts(speaker, show);` with:

```ts
  const researchStartedAt = useCatalystResearch(speaker, show, voteCommitted || step === "rally");
  const { catalysts: rallyCatalysts, researching: rallyCatalystsResearching } = useNominationCatalysts(
    speaker,
    show,
    researchStartedAt,
  );
```

and pass `catalystsResearching={rallyCatalystsResearching}` to `<RallyStep>` next to `catalysts={rallyCatalysts}`. Update the `useLiveRails` import to include `useCatalystResearch`.

- [ ] **Step 4: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx jest prototypes/nominate/components/__tests__/liveData.test.ts prototypes/nominate/components/__tests__/NominateFlow.entries.test.tsx prototypes/nominate/components/__tests__/NominateFlow.pendingFlow.test.tsx`
Expected: PASS. (`RallyStep` does not accept `catalystsResearching` until Task 13; if tsc complains now, land Tasks 12 and 13 in one commit.)

- [ ] **Step 5: Commit** (together with Task 13 if the prop type blocks tsc)

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && git add prototypes/nominate/components/liveData.ts prototypes/nominate/components/useLiveRails.ts prototypes/nominate/components/NominateFlow.tsx prototypes/nominate/components/__tests__ && git commit -m "feat(nominate): taggable catalysts come from linked profiles; trigger and poll research"
```

---

### Task 13: Share step: pills in view, researching row, hover card, analytics

**Files:**
- Create: `prototypes/nominate/components/CatalystTagRow.tsx`
- Modify: `prototypes/nominate/components/Steps.tsx` (RallyStep)
- Modify: `prototypes/nominate/components/nominate.module.css`
- Modify: `docs/analytics-events.md`
- Test: `prototypes/nominate/components/__tests__/CatalystTagRow.test.tsx` (create), `RallyStep.share.test.tsx`

**Interfaces:**
- Consumes: `TagCatalyst` (Task 12); `useShare`'s `share(platform, extra)`.
- Produces: `CatalystTagRow({ catalysts, taggedIds, onToggle, researching })`; `formatFollowers(n: number): string`; RallyStep prop `catalystsResearching?: boolean`.

- [ ] **Step 1: Write the failing tests**

`prototypes/nominate/components/__tests__/CatalystTagRow.test.tsx`:

```tsx
import { act, fireEvent, render, screen } from "@testing-library/react";
import { CatalystTagRow, formatFollowers } from "../CatalystTagRow";
import type { TagCatalyst } from "../liveData";

const pete: TagCatalyst = {
  id: "c1",
  name: "Pete Rizzo",
  handle: "pete_rizzo_",
  imageUrl: "",
  bio: "Editor at Bitcoin Magazine.",
  followers: 180_000,
  descriptor: "Bitcoin journalist",
  reason: "Has covered Saylor's treasury strategy for years.",
  profileSlug: "pete-rizzo",
};

describe("CatalystTagRow", () => {
  it("renders nothing with no catalysts and no research", () => {
    const { container } = render(<CatalystTagRow catalysts={[]} taggedIds={new Set()} onToggle={() => {}} researching={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("holds the space while research runs", () => {
    render(<CatalystTagRow catalysts={[]} taggedIds={new Set()} onToggle={() => {}} researching />);
    expect(screen.getByText("Finding people you could tag")).toBeInTheDocument();
  });

  it("toggles a tag on click", () => {
    const onToggle = jest.fn();
    render(<CatalystTagRow catalysts={[pete]} taggedIds={new Set(["c1"])} onToggle={onToggle} researching={false} />);
    const pill = screen.getByRole("button", { name: "@pete_rizzo_" });
    expect(pill).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(pill);
    expect(onToggle).toHaveBeenCalledWith("c1");
  });

  it("shows who they are and why on keyboard focus", () => {
    render(<CatalystTagRow catalysts={[pete]} taggedIds={new Set()} onToggle={() => {}} researching={false} />);
    fireEvent.focus(screen.getByRole("button", { name: "@pete_rizzo_" }));
    expect(screen.getByText("Has covered Saylor's treasury strategy for years.")).toBeInTheDocument();
    expect(screen.getByText("Editor at Bitcoin Magazine.")).toBeInTheDocument();
    expect(screen.getByText(/180k followers/)).toBeInTheDocument();
  });

  it("a press-and-hold opens the card without toggling the tag", () => {
    jest.useFakeTimers();
    const onToggle = jest.fn();
    render(<CatalystTagRow catalysts={[pete]} taggedIds={new Set()} onToggle={onToggle} researching={false} />);
    const pill = screen.getByRole("button", { name: "@pete_rizzo_" });
    fireEvent.pointerDown(pill, { pointerType: "touch" });
    act(() => { jest.advanceTimersByTime(500); });
    fireEvent.pointerUp(pill, { pointerType: "touch" });
    fireEvent.click(pill);
    expect(onToggle).not.toHaveBeenCalled();
    expect(screen.getByText("Bitcoin journalist")).toBeInTheDocument();
    jest.useRealTimers();
  });
});

describe("formatFollowers", () => {
  it.each([[950, "950"], [12_400, "12.4k"], [180_000, "180k"], [1_250_000, "1.3M"], [24_000_000, "24M"]])(
    "%d -> %s",
    (n, want) => expect(formatFollowers(n)).toBe(want),
  );
});
```

In `RallyStep.share.test.tsx`'s `describe("tag key catalysts")`: give the fixtures the new fields, drop every `openCustomize()` call in that block, and add a test that the pills are visible without Customize:

```ts
  const catalysts = [
    { id: "c1", name: "Vinod Khosla", handle: "vkhosla", imageUrl: "", bio: "", followers: null, descriptor: "", reason: "", profileSlug: "" },
    { id: "c2", name: "Jim Fan", handle: "DrJimFan", imageUrl: "", bio: "", followers: null, descriptor: "", reason: "", profileSlug: "" },
  ];

  it("shows the tag row without opening Customize", () => {
    renderRally({ catalysts });
    expect(screen.getByRole("group", { name: "Tag key catalysts" })).toBeInTheDocument();
  });

  it("records how many catalysts a share tagged", () => {
    renderRally({ catalysts });
    fireEvent.click(screen.getByRole("button", { name: "@vkhosla" }));
    // Two buttons share this name (the primary and the platform row's icon); either shares to X.
    fireEvent.click(screen.getAllByRole("button", { name: /share on x/i })[0]);
    expect(mockShare).toHaveBeenLastCalledWith("x", { catalysts_tagged: 1 });
  });
```

The file's `useShare` mock currently returns a fresh `share: jest.fn()` per render, so nothing can assert on it. Capture it: add `const mockShare = jest.fn();` next to `shareArgs` (the `mock` prefix lets the hoisted `jest.mock` factory reference it), change the factory's return to `{ share: mockShare, copied: false, canNativeShare: false }`, and add `beforeEach(() => mockShare.mockClear());` inside the `describe("tag key catalysts")` block.

- [ ] **Step 2: Run them to see them fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx jest prototypes/nominate/components/__tests__/CatalystTagRow.test.tsx prototypes/nominate/components/__tests__/RallyStep.share.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

`prototypes/nominate/components/CatalystTagRow.tsx`:

```tsx
import { useEffect, useRef, useState } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import type { TagCatalyst } from "./liveData";
import s from "./nominate.module.css";

/** Pointer hover waits a beat so a pointer crossing the row does not flash cards. */
const HOVER_OPEN_MS = 250;
/** Touch has no hover: press and hold shows the card; a tap still toggles the tag. */
const LONG_PRESS_MS = 450;

export function formatFollowers(n: number): string {
  const trim = (v: string) => v.replace(/\.0$/, "");
  if (n >= 1_000_000) return `${trim((n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1))}M`;
  if (n >= 1_000) return `${trim((n / 1_000).toFixed(n >= 100_000 ? 0 : 1))}k`;
  return String(n);
}

/** A person's face, or their initial when the photo is missing or broken. */
function CatalystFace({ name, imageUrl, className }: { name: string; imageUrl: string; className: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [imageUrl]);
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? "";
  return (
    <span className={className} aria-hidden="true">
      {imageUrl && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={s.catalystPillImg} src={imageUrl} alt="" onError={() => setBroken(true)} />
      ) : (
        initial
      )}
    </span>
  );
}

function CatalystCard({ catalyst: c }: { catalyst: TagCatalyst }) {
  return (
    <>
      <div className={s.catalystCardHead}>
        <CatalystFace name={c.name} imageUrl={c.imageUrl} className={`${s.catalystPillFace} ${s.catalystCardFace}`} />
        <div>
          <div className={s.catalystCardName}>{c.name}</div>
          <div className={s.catalystCardMeta}>
            @{c.handle}
            {c.followers != null ? ` · ${formatFollowers(c.followers)} followers` : ""}
          </div>
        </div>
      </div>
      {c.descriptor ? <div className={s.catalystCardRole}>{c.descriptor}</div> : null}
      {c.reason ? <p className={s.catalystCardReason}>{c.reason}</p> : null}
      {c.bio ? <p className={s.catalystCardBio}>{c.bio}</p> : null}
    </>
  );
}

function CatalystPill({ catalyst: c, on, onToggle }: { catalyst: TagCatalyst; on: boolean; onToggle: () => void }) {
  const [open, setOpen] = useState(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const clear = (t: typeof hoverTimer) => {
    if (t.current) clearTimeout(t.current);
    t.current = null;
  };
  useEffect(() => () => {
    clear(hoverTimer);
    clear(pressTimer);
  }, []);

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Anchor asChild>
        <button
          type="button"
          className={on ? `${s.catalystPill} ${s.catalystPillOn}` : s.catalystPill}
          aria-pressed={on}
          onClick={() => {
            if (longPressed.current) {
              longPressed.current = false;
              return;
            }
            onToggle();
          }}
          onPointerEnter={(e) => {
            if (e.pointerType !== "mouse") return;
            clear(hoverTimer);
            hoverTimer.current = setTimeout(() => setOpen(true), HOVER_OPEN_MS);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType !== "mouse") return;
            clear(hoverTimer);
            setOpen(false);
          }}
          onPointerDown={(e) => {
            if (e.pointerType === "mouse") return;
            longPressed.current = false;
            clear(pressTimer);
            pressTimer.current = setTimeout(() => {
              longPressed.current = true;
              setOpen(true);
            }, LONG_PRESS_MS);
          }}
          onPointerUp={() => clear(pressTimer)}
          onPointerCancel={() => clear(pressTimer)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
        >
          <CatalystFace name={c.name} imageUrl={c.imageUrl} className={s.catalystPillFace} />@{c.handle}
        </button>
      </PopoverPrimitive.Anchor>
      {/* No Portal: the card must stay inside the flow's .root to inherit its tokens
          (CSS-module tokens do not reach document.body, g106). */}
      <PopoverPrimitive.Content
        side="top"
        align="start"
        sideOffset={8}
        className={s.catalystCard}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <CatalystCard catalyst={c} />
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Root>
  );
}

/**
 * The tag row under the share message. Pills default off: tagging real people from
 * a fan's own account is the fan's call, pill by pill. While research runs with
 * nothing found yet, placeholder pills hold the row's space so the share buttons
 * below do not jump when the real ones arrive.
 */
export function CatalystTagRow({
  catalysts,
  taggedIds,
  onToggle,
  researching,
}: {
  catalysts: TagCatalyst[];
  taggedIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
  researching: boolean;
}) {
  if (catalysts.length === 0 && !researching) return null;
  if (catalysts.length === 0) {
    return (
      <div className={s.catalystTagGroup} aria-live="polite">
        <span className={s.catalystTagLabel}>Finding people you could tag</span>
        <div className={s.catalystTagPills} aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className={`${s.catalystPill} ${s.catalystPillGhost}`} />
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className={s.catalystTagGroup} role="group" aria-label="Tag key catalysts">
      <span className={s.catalystTagLabel}>Tag key catalysts</span>
      <div className={s.catalystTagPills}>
        {catalysts.map((c) => (
          <CatalystPill key={c.id} catalyst={c} on={taggedIds.has(c.id)} onToggle={() => onToggle(c.id)} />
        ))}
      </div>
    </div>
  );
}
```

`Steps.tsx`:

1. Delete the `CatalystPillFace` function (moved into `CatalystTagRow.tsx`).
2. Add `import { CatalystTagRow } from "./CatalystTagRow";` and `import type { SharePlatform } from "@/hooks/useShare";` (merge with the existing `useShare` import).
3. RallyStep props: add `catalystsResearching = false,` to the destructure and to the props type:

```ts
  /** Catalyst research is running for this pairing: show the placeholder row. */
  catalystsResearching?: boolean;
```

4. Delete the `{customizing && catalysts.length > 0 ? ( ... ) : null}` block inside Customize.
5. Directly after the message card's closing `</div>` (the one that ends the `<textarea ... aria-label="Edit your share message" />` card, before `<div className={s.shareImageFrame}>`), insert:

```tsx
        {/*
         * Tag key catalysts, in view rather than inside Customize: the research that
         * found them is worth nothing if the fan never sees the offer.
         */}
        <CatalystTagRow
          catalysts={catalysts}
          taggedIds={taggedIds}
          onToggle={toggleCatalyst}
          researching={catalystsResearching}
        />
```

6. After the `useShare({...})` call, add:

```ts
  // Every share records how many catalysts it tagged (share_v1:* property; no new event).
  const shareTagged = (platform: SharePlatform) => share(platform, { catalysts_tagged: taggedHandles.length });
```

and replace each `onClick={() => share(` in RallyStep with `onClick={() => shareTagged(`. Verify: `grep -c "shareTagged(" prototypes/nominate/components/Steps.tsx` prints `8` (the eight buttons; the definition line reads `shareTagged =`) and `grep -c 'onClick={() => share(' prototypes/nominate/components/Steps.tsx` prints `0`.

`nominate.module.css`: append directly after the `.catalystPillImg` rule (NOT after the "DARK OVERRIDES" marker; these use only tokens, which already flip in dark, so no dark block is needed, and the words "DARK OVERRIDES" must not appear in any comment, g194):

```css
/* Research running: three placeholder pills hold the row's space. */
.catalystPillGhost {
  width: 96px;
  height: 26px;
  background: var(--surface2);
  animation: catalystGhostPulse 1.4s ease-in-out infinite;
}

@keyframes catalystGhostPulse {
  0%,
  100% {
    opacity: 0.55;
  }
  50% {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .catalystPillGhost {
    animation: none;
  }
}

/* The hover card: who they are, why they fit this pairing, their X bio. */
.catalystCard {
  z-index: 60;
  width: 280px;
  padding: 12px;
  border-radius: 12px;
  background: var(--surface);
  color: var(--body-c);
  box-shadow: inset 0 0 0 1px var(--hairline), 0 12px 32px rgba(37, 22, 51, 0.16);
  font-size: 12.5px;
  line-height: 1.45;
}

.catalystCardHead {
  display: flex;
  align-items: center;
  gap: 10px;
}

.catalystCardFace {
  width: 40px;
  height: 40px;
  font-size: 15px;
}

.catalystCardName {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ink);
}

.catalystCardMeta {
  color: var(--ink-muted);
}

.catalystCardRole {
  margin-top: 8px;
  font-weight: 500;
  color: var(--ink);
}

.catalystCardReason {
  margin-top: 4px;
}

.catalystCardBio {
  margin-top: 6px;
  color: var(--ink-muted);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
```

`docs/analytics-events.md`: in the `share_v1` section (find it with `grep -n "share_v1" docs/analytics-events.md`), add under the event list:

```md
- **`catalysts_tagged`** (number, nominate rally step only, surface `nominate_prototype_rally`): how many key catalysts the fan tagged into this share. Sent as a `useShare` extra property; 0 when none.
```

- [ ] **Step 4: Run the tests and the dark-theme guard**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx jest prototypes/nominate/components/__tests__/CatalystTagRow.test.tsx prototypes/nominate/components/__tests__/RallyStep prototypes/nominate/components/__tests__/darkTheme.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && git add prototypes/nominate/components docs/analytics-events.md && git commit -m "feat(nominate): catalyst pills in view with a hover card; shares record tag count"
```

---

### Task 14: Docs, full gates, preview-branch verification

**Files:**
- Modify: `docs/features/nominations-discovery/architecture-catalyst-research.md` (Status stays Planned until merge; confirm file list matches what was built)
- Modify: `docs/features/seeding/architecture.md` (one paragraph: catalysts are resolved after generation, `nomination.catalysts` runs on Gemini two-call)

- [ ] **Step 1: Update the docs**

In `docs/features/nominations-discovery/architecture-catalyst-research.md`, fix the component table to the real files: add `services/catalystResearch/{index,catalystRow}.ts`, `prototypes/nominate/components/CatalystTagRow.tsx`, `ops-runner/src/services/structured/postGenerate.ts`, `ops-runner/src/services/catalysts/{research,rows,db}.ts`, `ops-runner/src/people/profileImage.ts`. In `docs/features/seeding/architecture.md`, next to the catalysts row or section, add:

```md
**Catalysts are resolved after generation.** `nomination.catalysts` runs on Gemini in two calls (a short grounded research brief from the prompt registry, then the admin-editable prompt with the notes). Every candidate then goes through `ops-runner/src/services/catalysts` (our `profiles` by handle, then name, then one X lookup) via `services/structured/postGenerate.ts`, in the admin review flow and campaign seeding alike. See [catalyst-research.md](catalyst-research.md).
```

- [ ] **Step 2: Full gates**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx tsc --noEmit && npx eslint --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to . "prototypes/nominate/components/**/*.{ts,tsx}" "services/catalystResearch/**/*.ts" "pages/api/v2/podcasts/**/*.ts" constants schemas
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research/ops-runner && npm run typecheck && npm test
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && npx jest --maxWorkers=2 2>&1 | tail -40
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && NEXT_DIST_DIR=.next-catalysts npx next build 2>&1 | tail -15; rm -rf .next-catalysts
```

Expected: tsc 0, eslint 0 errors, ops-runner green (ops-runner CI is not a PR check, g94, so this run is the proof), app jest failing set identical to `origin/develop`'s documented baseline (n21), `✓ Generating static pages` in the build log. Remove the custom dist dir so jest does not scan it (g150).

- [ ] **Step 3: Commit docs**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/catalyst-research && git add docs && git commit -m "docs(catalysts): architecture and seeding docs for catalyst research"
```

- [ ] **Step 4: Stop for approvals before anything leaves the machine**

Report to Ankit: gates output; then ask for (a) @arnob's review of `20260928120000_catalyst_research.sql` and `20260928120100_catalysts_prompt_gemini.sql` (n13), (b) permission to push and open the PR to `develop`, (c) `GOOGLE_AGENT_PLATFORM_API_KEY` set in both ops-runner droplet env files.

- [ ] **Step 5: Preview-branch verification (after the push is approved)**

1. Wait for the PR's Supabase preview branch; run pgTAP there only:
   `PGTAP_DB_URL=<preview branch pooler URL> ./scripts/run-pgtap.sh supabase/tests/database/catalysts/claim_catalyst_research.test.sql` → all 9 ok.
2. Point the Vercel preview at the preview branch (all four Supabase vars, j160 recipe) and set `app_configs` `ops_runner_seeding_debug = false` on the PREVIEW BRANCH database only.
3. In a real browser on the preview, vote on a nomination with no catalysts. Check: the "Finding people you could tag" row appears; within 90 seconds pills appear or the row collapses; `nomination_catalyst_research` shows `done` with `searches > 0`; new `nomination_catalysts` rows carry `catalyst_profile_id`; each linked profile's `x_handle` opens the right person on x.com; hover and keyboard focus show the card; zero page errors.
4. Report what was verified and what was not.
