# General-Purpose Nominations — PR 1: X-less Guest Pages Render — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A nominee with no X handle gets a fully working guest page (`/podcasts/<podcast>/guests/<profile-slug>`): nomination hero, vote counts, topics, comments, share links, and sitemap entry — with zero behavior change for X-having nominees.

**Architecture:** Convert the guest page's read path from x_handle-keyed to profile-keyed. Five read RPCs gain an additive `p_nominee_profile_id`/`p_speaker_profile_id` param (id wins when both given; defaults keep every existing caller byte-compatible — the `20260610100004` recipe). `get_podcast_nomination_votes` additionally switches its nominee join from handle-equality to the FK and its grouping to `(nominee_profile_id, x_handle)` so X-less rows stop returning `nominee: NULL` and stop collapsing into one NULL group. The page resolves the slug to a `ResolvedNominee {id, slug, x_handle|null}` once and threads it through every fetch, query key, and URL builder (replacing the existing `resolvedXHandle: string` seam).

**Tech Stack:** Next.js Pages Router (getServerSideProps), Supabase RPCs (plpgsql), pgTAP (`npm run test:db`), Jest, TanStack Query keys in `lib/queryKeys.ts`.

**Spec:** `docs/superpowers/specs/2026-07-01-general-purpose-nominations-design.md` (§4 D6, §6.3, §7 PR 1).

## Global Constraints

- Branch off `origin/develop`; PR targets `develop`. Branch name: `feature/general-purpose-nominations-pr1` (swap in the Linear ticket's `gitBranchName` if a ticket exists).
- Work in a worktree: `.claude/worktrees/<branch>` (never edit the main checkout — Task 0).
- **Commit policy (repo standing rule): STOP and ask Ankit before the first `git commit`.** If he authorizes committing for the session, subsequent task commits proceed; never push unless asked.
- New migration must pass `MIGRATION_BASE=dLogos npm run migrations:check-order` (rename to a later timestamp if another migration-bearing PR merges first). Never apply SQL directly to staging/prod — CI deploys on merge.
- RPC changes are **additive only**: new params appended with `DEFAULT NULL`, `RETURNS TABLE` shapes unchanged, grants recreated for the new signatures. `npm run test:db:characterization` must stay green (proves v1 callers unaffected).
- API envelope + no-silent-failure rules per CLAUDE.md apply to any touched route.
- Full `npx jest` on develop has 6 pre-existing failures (speakers getServerSideProps, embedded-media submit, useNominationSignatures, NominationSignForm.vote, useTopicEngagement) — these are NOT regressions; anything else failing is.
- Worktree tooling gotchas (from project memory): run jest/tsc **from inside the worktree**, using the main checkout's `node_modules/.bin` with nvm node v22 on PATH (worktrees have no `node_modules`; default PATH node is v12). ESLint inside the worktree needs `--no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to <main-checkout>`.

---

### Task 0: Worktree + toolchain setup

**Files:** none (environment)

- [ ] **Step 1: Create the worktree off latest develop**

```bash
cd /Users/ankit/code/dLogos
git fetch origin
git worktree add .claude/worktrees/general-purpose-nominations-pr1 -b feature/general-purpose-nominations-pr1 origin/develop
cd .claude/worktrees/general-purpose-nominations-pr1
```

- [ ] **Step 2: Set up node v22 + tool paths for this shell**

```bash
export PATH="$HOME/.nvm/versions/node/v22.14.0/bin:/Users/ankit/code/dLogos/node_modules/.bin:$PATH"
node --version   # must print v22.x — if the nvm dir differs, ls ~/.nvm/versions/node/ and use the v22 entry
```

- [ ] **Step 3: Sanity-check the suites run from the worktree**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/general-purpose-nominations-pr1 && npx jest services/__tests__/nomineeProfileService.test.ts 2>&1 | tail -3`
Expected: PASS (14 tests). If you see "Invalid hook call"/duplicate-React failures, your CWD drifted to the main checkout — cd back into the worktree.

---

### Task 1: pgTAP tests for profile-keyed RPC reads (write failing tests first)

**Files:**
- Create: `supabase/tests/database/identity/nomination_read_rpcs_profile_keyed.test.sql`

**Interfaces:**
- Consumes: fixtures from `supabase/tests/fixtures/_load.sql` — podcast `aaaaaaaa-aaaa-aaaa-aaaa-200000000001` (Lex) has nominees elon=4, sama=2, naval=1 signatures.
- Produces: the executable contract for Task 2's migration. New RPC params under test: `get_podcast_nomination_votes(p_nominee_profile_id UUID DEFAULT NULL)` (arg #22), `get_podcast_votes(p_nominee_profile_id UUID DEFAULT NULL)` (arg #9), `get_topics_with_stats(p_speaker_profile_id UUID DEFAULT NULL)` (arg #10), `get_nomination_shares_count(p_nominee_profile_id UUID DEFAULT NULL)` (arg #6), `get_nomination_page_views(p_nominee_profile_id UUID DEFAULT NULL)` (arg #3).

- [ ] **Step 1: Write the test file**

```sql
-- Profile-keyed reads for X-less nominees (general-purpose nominations PR 1).
-- Two X-less reserved profiles are nominated on Lex's podcast; the RPCs must
-- filter by nominee_profile_id, keep them as SEPARATE grouped rows, join the
-- nominee JSONB via the FK (not the handle), and not fan votes out.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(8);

-- Fixture: two X-less nominees, one signature each, on Lex's podcast.
INSERT INTO public.profiles (id, first_name, last_name, profile_type, node_type)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-000000000771', 'Ada', 'Historian', 'reserved', 'kol'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-000000000772', 'Grace', 'Archivist', 'reserved', 'kol');

INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000771',
   'Fan', 'One', 'xless-fan1@test.dlogos', 'xlpr1001', 1),
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000772',
   'Fan', 'Two', 'xless-fan2@test.dlogos', 'xlpr1002', 1);

-- 1. Filter by p_nominee_profile_id returns exactly that nominee's row.
SELECT is(
  (SELECT count(*)::int FROM get_podcast_nomination_votes(
     p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_group_by_voter => false,
     p_nominee_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000771')),
  1,
  'p_nominee_profile_id filters to one grouped row');

-- 2. That row's nominee JSONB is joined via the FK: slug present, x_handle NULL.
SELECT is(
  (SELECT row((nominee->>'slug') IS NOT NULL, nominee->>'x_handle' IS NULL,
              nominee->>'first_name')::text
   FROM get_podcast_nomination_votes(
     p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_group_by_voter => false,
     p_nominee_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000771')),
  row(true, true, 'Ada')::text,
  'X-less nominee JSONB resolves via FK join');

-- 3. No NULL-group collapse: podcast-wide grouping yields 2 distinct X-less rows.
SELECT is(
  (SELECT count(*)::int FROM get_podcast_nomination_votes(
     p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_group_by_voter => false,
     p_nominations_per_page => 100)
   WHERE x_handle IS NULL),
  2,
  'two X-less nominees stay separate grouped rows');

-- 4. Votes JSONB does not fan out for an X-less nominee (1 signature -> 1 vote).
SELECT is(
  (SELECT jsonb_array_length(votes) FROM get_podcast_nomination_votes(
     p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_group_by_voter => false,
     p_nominee_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000771',
     p_include_votes => true)),
  1,
  'nested get_podcast_votes is scoped by nominee_profile_id');

-- 5. get_podcast_votes direct: p_nominee_profile_id filter works standalone.
SELECT is(
  (SELECT count(*)::int FROM get_podcast_votes(
     p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_nominee_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000772')),
  1,
  'get_podcast_votes filters by nominee_profile_id');

-- 6. Characterization guard: handle-keyed call still returns elon with 4 votes.
SELECT is(
  (SELECT votes_count FROM get_podcast_nomination_votes(
     p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_x_handle => '@elonmusk',
     p_group_by_voter => false)),
  4::bigint,
  'legacy p_x_handle path unchanged');

-- 7. get_topics_with_stats: p_speaker_profile_id filter (no topics seeded -> 0 rows, not error).
SELECT is(
  (SELECT count(*)::int FROM get_topics_with_stats(
     p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_speaker_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000771')),
  0,
  'topics RPC accepts p_speaker_profile_id');

-- 8. shares/page-views RPCs accept the profile-id param (0 baselines, not errors).
SELECT is(
  (SELECT row(
     get_nomination_shares_count(
       p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
       p_nominee_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000771'),
     get_nomination_page_views(
       p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
       p_x_handle => NULL,
       p_nominee_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000771'))::text),
  row(0::bigint, 0::bigint)::text,
  'shares + page views RPCs accept p_nominee_profile_id');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: Run to verify the tests fail on the missing params**

Run: `npm run test:db -- 'supabase/tests/database/identity/nomination_read_rpcs_profile_keyed.test.sql'`
Expected: FAIL — errors like `function get_podcast_nomination_votes(... p_nominee_profile_id => uuid ...) does not exist`. (If the runner needs the whole suite, `npm run test:db` and check this file's block.)

- [ ] **Step 3: Commit (ask Ankit first — see Global Constraints)**

```bash
git add supabase/tests/database/identity/nomination_read_rpcs_profile_keyed.test.sql
git commit -m "test(db): profile-keyed read RPC contract for X-less nominees (red)"
```

---

### Task 2: Migration — profile-id params on the five read RPCs

**Files:**
- Create: `supabase/migrations/20260701120000_nomination_read_rpcs_profile_keyed.sql`
- Reference (copy bodies from): `supabase/migrations/20260610100009_get_podcast_votes_reads_profiles.sql`, `supabase/migrations/20260610100005_speaker_rpcs_read_profiles.sql` (lines 34–248), `supabase/migrations/20260401000002_update_topics_rpc_add_source.sql`, `supabase/migrations/20260107180000_create_nomination_shares.sql` (lines 72–105), `supabase/migrations/20260107213233_add_page_views_to_nomination_metadata.sql` (lines 48–69)

**Interfaces:**
- Produces (consumed by Tasks 5–7): the five new signatures listed in Task 1's Interfaces block. Semantics: when both an id param and a handle param are non-NULL, **both filters apply** (they agree by trigger-synced invariant); id alone works for X-less rows.

The migration is five DROP-and-recreate blocks. For each: copy the full current body **verbatim from the reference file**, then apply exactly the hunks below. Structure of the file:

```sql
-- Profile-keyed nomination read RPCs (general-purpose nominations PR 1).
-- Additive p_nominee_profile_id / p_speaker_profile_id params (DEFAULT NULL);
-- get_podcast_nomination_votes also switches nominee join to the FK and groups
-- by (nominee_profile_id, x_handle) so X-less nominees resolve and don't
-- collapse into one NULL group. RETURNS shapes unchanged; old positional
-- callers unaffected (params appended last).
-- Sources copied: 20260610100009 (get_podcast_votes), 20260610100005
-- (get_podcast_nomination_votes), 20260401000002 (get_topics_with_stats),
-- 20260107180000 (get_nomination_shares_count), 20260107213233
-- (get_nomination_page_views).
```

- [ ] **Step 1: `get_podcast_votes` — add the param + WHERE clause**

Copy the whole function from `20260610100009`. Hunks:

```sql
DROP FUNCTION IF EXISTS get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN);

CREATE OR REPLACE FUNCTION public.get_podcast_votes(
  p_podcast_id       UUID    DEFAULT NULL,
  p_x_handle         TEXT    DEFAULT NULL,
  p_voter_id         UUID    DEFAULT NULL,
  p_current_page     INTEGER DEFAULT 1,
  p_items_per_page   INTEGER DEFAULT 10,
  p_include_podcast  BOOLEAN DEFAULT TRUE,
  p_include_nominee  BOOLEAN DEFAULT TRUE,
  p_include_voter    BOOLEAN DEFAULT TRUE,
  p_nominee_profile_id UUID  DEFAULT NULL          -- NEW (appended last)
)
```

In its `WHERE` block (currently `AND (p_x_handle IS NULL OR LOWER(REPLACE(ns.x_handle, '@', '')) = LOWER(REPLACE(p_x_handle, '@', '')))` around source line 124), add directly below:

```sql
    AND (p_nominee_profile_id IS NULL OR ns.nominee_profile_id = p_nominee_profile_id)
```

Recreate the trailing `GRANT EXECUTE ... TO anon, authenticated, service_role` lines with the new 9-param signature `(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, UUID)`.

- [ ] **Step 2: `get_podcast_nomination_votes` — param, WHERE, FK join, grouping, nested call**

Copy lines 34–248 of `20260610100005`. Five hunks:

(a) Signature — the existing 21-param DROP stays as-is; append the new param and update the DROP/GRANT signatures to 22 params `(UUID, TEXT, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT, UUID)`:

```sql
  p_sort_by TEXT DEFAULT 'votes',
  p_nominee_profile_id UUID DEFAULT NULL           -- NEW (appended last)
```

(b) Grouping (source lines 112–117) — group X-handle grouping by the FK as well, so distinct X-less nominees stay distinct (x_handle is functionally dependent on the profile, so adding it to GROUP BY is behavior-identical for X-having rows):

```sql
  IF p_group_by_x_handle THEN
    IF v_group_by_clause != '' THEN
      v_group_by_clause := v_group_by_clause || ', ';
    END IF;
    v_group_by_clause := v_group_by_clause || 'ns.nominee_profile_id, ns.x_handle';
  END IF;
```

(c) Inner SELECT (source lines 195–200) — carry the FK out of the grouped subquery:

```sql
      SELECT
        %s AS podcast_id,
        %s AS x_handle,
        %s AS voter_id,
        %s AS nominee_profile_id,
        COUNT(*) AS votes_count,
        MIN(ns.created_at) AS first_vote_at
```

and in the `format(...)` argument list (source lines 219–221) add, after the voter CASE:

```sql
    CASE WHEN p_group_by_x_handle THEN 'ns.nominee_profile_id' ELSE 'NULL::uuid' END,
```

(d) WHERE (source line 204 area) — add the id filter as `$17` and renumber NOTHING (it appends to the USING list):

```sql
        ($11 IS NULL OR LOWER(REPLACE(ns.x_handle, '@', '')) = LOWER(REPLACE($11, '@', ''))) AND
        ($17 IS NULL OR ns.nominee_profile_id = $17) AND
```

and append `p_nominee_profile_id` at the end of the `USING` list (source line 242, after `p_field` — making it the 17th USING item).

(e) Nominee join (source lines 213–214) — FK equality replaces handle equality, and the nested votes call (source lines 180–189) passes the FK through:

```sql
    LEFT JOIN public.profiles pr
      ON pr.id = nom.nominee_profile_id
```

```sql
              SELECT * FROM get_podcast_votes(
                nom.podcast_id,
                nom.x_handle,
                nom.voter_id,
                $5,
                $6,
                $7,
                $8,
                $9,
                nom.nominee_profile_id
              )
```

Note: the outer `SELECT nom.podcast_id, nom.x_handle, …` projection is unchanged — `RETURNS TABLE` keeps its exact 9-column shape.

- [ ] **Step 3: `get_topics_with_stats` — param + WHERE clause**

Copy from `20260401000002` (9-param DROP `(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, UUID)` → new 10-param). Append:

```sql
  p_user_id UUID DEFAULT NULL,
  p_speaker_profile_id UUID DEFAULT NULL           -- NEW (appended last)
```

WHERE hunk (source line 77):

```sql
      AND (p_speaker_x_handle IS NULL OR LOWER(t.speaker_x_handle) = LOWER(p_speaker_x_handle))
      AND (p_speaker_profile_id IS NULL OR t.speaker_profile_id = p_speaker_profile_id)
```

- [ ] **Step 4: `get_nomination_shares_count` + `get_nomination_page_views`**

Shares (copy 20260107180000:72–105; new DROP for `(UUID, TEXT, TEXT, UUID, INTEGER)`):

```sql
  p_days INTEGER DEFAULT NULL,
  p_nominee_profile_id UUID DEFAULT NULL           -- NEW
```
```sql
    AND (p_x_handle IS NULL OR LOWER(x_handle) = LOWER(p_x_handle))
    AND (p_nominee_profile_id IS NULL OR nominee_profile_id = p_nominee_profile_id)
```

Page views (copy 20260107213233:48–67) — make the handle optional and match on either key; new signature `(UUID, TEXT, UUID)` with `p_x_handle TEXT DEFAULT NULL, p_nominee_profile_id UUID DEFAULT NULL`:

```sql
  SELECT page_views_count INTO result_count
  FROM public.podcast_nomination_metadata
  WHERE podcast_id = p_podcast_id
    AND (
      (p_nominee_profile_id IS NOT NULL AND nominee_profile_id = p_nominee_profile_id)
      OR (p_nominee_profile_id IS NULL AND p_x_handle IS NOT NULL AND LOWER(x_handle) = LOWER(p_x_handle))
    );
```

(The old 2-arg positional call `get_nomination_page_views(uuid, text)` still resolves against the new default-bearing signature — verify in Step 6. Recreate both functions' GRANTs for the new signatures; page-views' original had none beyond default — mirror whatever the source file grants.)

- [ ] **Step 5: Verify migration ordering**

Run: `MIGRATION_BASE=dLogos npm run migrations:check-order`
Expected: PASS. If it fails, rename the file to a timestamp after the reported head and re-run.

- [ ] **Step 6: Run the pgTAP suites**

Run: `npm run test:db`
Expected: Task 1's 8 assertions PASS; every pre-existing identity + characterization test stays green (`npm run test:db:characterization` explicitly if the runner doesn't include it).

- [ ] **Step 7: Commit (per commit policy)**

```bash
git add supabase/migrations/20260701120000_nomination_read_rpcs_profile_keyed.sql
git commit -m "feat(db): profile-keyed params + FK join for nomination read RPCs (BLD-XXXX)"
```

---

### Task 3: `ResolvedNominee` identity helper

**Files:**
- Create: `utils/nomineeIdentity.ts`
- Test: `utils/__tests__/nomineeIdentity.test.ts`

**Interfaces:**
- Produces (used by Tasks 5–7):

```typescript
export interface ResolvedNominee {
  id: string | null;        // profiles.id — null only on the legacy handle-without-row path
  slug: string | null;      // profiles.slug — null only on that same legacy path
  x_handle: string | null;  // canonical @lowercase, null for X-less nominees
}
// Stable identifier for query keys and API route segments: slug first, bare handle fallback.
export function nomineeKey(n: ResolvedNominee): string
// RPC filter fragment: { p_nominee_profile_id } when id is known, else { p_x_handle }.
export function nomineeRpcFilter(n: ResolvedNominee): { p_nominee_profile_id: string } | { p_x_handle: string }
```

- [ ] **Step 1: Write the failing tests**

```typescript
import { nomineeKey, nomineeRpcFilter, type ResolvedNominee } from "../nomineeIdentity";

const xless: ResolvedNominee = { id: "id-1", slug: "ada-historian-a1b2c3", x_handle: null };
const withX: ResolvedNominee = { id: "id-2", slug: "elon-musk-bd8ff6", x_handle: "@elonmusk" };
const legacy: ResolvedNominee = { id: null, slug: null, x_handle: "@ghosthandle" };

describe("nomineeKey", () => {
  it("prefers the slug", () => {
    expect(nomineeKey(withX)).toBe("elon-musk-bd8ff6");
    expect(nomineeKey(xless)).toBe("ada-historian-a1b2c3");
  });
  it("falls back to the bare lowercase handle on the legacy path", () => {
    expect(nomineeKey(legacy)).toBe("ghosthandle");
  });
  it("throws when neither identifier exists", () => {
    expect(() => nomineeKey({ id: null, slug: null, x_handle: null })).toThrow(
      "ResolvedNominee has neither slug nor x_handle",
    );
  });
});

describe("nomineeRpcFilter", () => {
  it("filters by profile id when known", () => {
    expect(nomineeRpcFilter(xless)).toEqual({ p_nominee_profile_id: "id-1" });
  });
  it("falls back to the handle on the legacy path", () => {
    expect(nomineeRpcFilter(legacy)).toEqual({ p_x_handle: "@ghosthandle" });
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx jest utils/__tests__/nomineeIdentity.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```typescript
/**
 * Nominee identity resolved once by guest-page getServerSideProps and threaded
 * through every fetch, query key, and URL builder. Post profiles-consolidation
 * the slug is the durable identifier; x_handle is an optional display /
 * legacy-filter attribute (null for X-less nominees).
 */
export interface ResolvedNominee {
  id: string | null;
  slug: string | null;
  x_handle: string | null;
}

export function nomineeKey(n: ResolvedNominee): string {
  if (n.slug) return n.slug;
  if (n.x_handle) return n.x_handle.replace(/^@/, "").toLowerCase();
  throw new Error("ResolvedNominee has neither slug nor x_handle");
}

export function nomineeRpcFilter(
  n: ResolvedNominee,
): { p_nominee_profile_id: string } | { p_x_handle: string } {
  if (n.id) return { p_nominee_profile_id: n.id };
  if (n.x_handle) return { p_x_handle: n.x_handle };
  throw new Error("ResolvedNominee has neither profile id nor x_handle");
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx jest utils/__tests__/nomineeIdentity.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit (per commit policy)**

```bash
git add utils/nomineeIdentity.ts utils/__tests__/nomineeIdentity.test.ts
git commit -m "feat(nominations): ResolvedNominee identity helper (slug-first keys, id-first RPC filters)"
```

---

### Task 4: `assemblePodcastActivity` accepts a speaker profile id

**Files:**
- Modify: `lib/podcast/assembleActivity.ts` (option type ~line 29; signature filter ~line 66; topics filter ~line 83; any further `speakerXHandle` filters — enumerate with the grep below)
- Test: `lib/podcast/__tests__/assembleActivity.test.ts` (create if absent; follow the mocked-supabase pattern of `services/__tests__/nomineeProfileService.test.ts`)

**Interfaces:**
- Produces: `assemblePodcastActivity(supabase, { podcastId, speakerXHandle?, speakerProfileId?, limit })` — when `speakerProfileId` is provided it takes precedence; handle-based filtering is untouched otherwise. Consumed by Task 5.

- [ ] **Step 1: Enumerate every handle filter in the assembler**

Run: `grep -n "speakerXHandle\|x_handle" lib/podcast/assembleActivity.ts`
Expected: the option (~29), `formatTwitterHandle` normalization (~46), `signaturesQuery.ilike("x_handle", …)` (~66), `topicsQuery.ilike("speaker_x_handle", …)` (~83), one more filter (~106). Note each line.

- [ ] **Step 2: Write the failing test** — mocked supabase client records `.eq`/`.ilike` calls:

```typescript
import { assemblePodcastActivity } from "../assembleActivity";

function mockQuery(recorder: string[][]) {
  const q: any = { data: [], error: null };
  for (const m of ["select", "eq", "ilike", "in", "order", "limit", "gte"]) {
    q[m] = (...args: any[]) => {
      recorder.push([m, ...args.map(String)]);
      return q;
    };
  }
  q.then = (resolve: any) => resolve({ data: [], error: null });
  return q;
}

it("filters by nominee/speaker profile id when speakerProfileId is given", async () => {
  const calls: string[][] = [];
  const supabase: any = { from: () => mockQuery(calls), rpc: () => mockQuery(calls) };
  await assemblePodcastActivity(supabase, {
    podcastId: "pod-1",
    speakerProfileId: "prof-1",
    limit: 10,
  });
  const eqPairs = calls.filter(([m]) => m === "eq").map(([, col, val]) => `${col}=${val}`);
  expect(eqPairs).toEqual(expect.arrayContaining(["nominee_profile_id=prof-1"]));
  expect(calls.some(([m, col]) => m === "ilike" && String(col).includes("x_handle"))).toBe(false);
});
```

- [ ] **Step 3: Run to verify failure**

Run: `npx jest lib/podcast/__tests__/assembleActivity.test.ts`
Expected: FAIL — `speakerProfileId` unknown / ilike still called.

- [ ] **Step 4: Implement** — add to the options interface and branch each filter site found in Step 1:

```typescript
  speakerXHandle?: string | null;
  /** Preferred over speakerXHandle — profile-keyed filtering works for X-less nominees. */
  speakerProfileId?: string | null;
```

```typescript
  if (opts.speakerProfileId) {
    signaturesQuery = signaturesQuery.eq("nominee_profile_id", opts.speakerProfileId);
  } else if (speakerXHandle) {
    signaturesQuery = signaturesQuery.ilike("x_handle", speakerXHandle);
  }
```

```typescript
  if (opts.speakerProfileId) {
    topicsQuery = topicsQuery.eq("speaker_profile_id", opts.speakerProfileId);
  } else if (speakerXHandle) {
    topicsQuery = topicsQuery.ilike("speaker_x_handle", `%${speakerXHandle}%`);
  }
```

Apply the same `if/else` shape to every remaining site from Step 1 (the ~106 filter uses whichever column its table carries — all nominee-side tables have `nominee_profile_id` since migration `20260610100010`).

- [ ] **Step 5: Run to verify pass, then run the file's whole suite**

Run: `npx jest lib/podcast/__tests__/assembleActivity.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit (per commit policy)**

```bash
git add lib/podcast/assembleActivity.ts lib/podcast/__tests__/assembleActivity.test.ts
git commit -m "feat(activity): profile-keyed speaker filtering in assemblePodcastActivity"
```

---

### Task 5: Guest page getServerSideProps — resolve once, fetch by profile

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` (getServerSideProps only; component side is Task 6)

**Interfaces:**
- Consumes: `ResolvedNominee`, `nomineeKey`, `nomineeRpcFilter` (Task 3); RPC params (Task 2); `assemblePodcastActivity.speakerProfileId` (Task 4).
- Produces: `GuestPageProps.resolvedNominee: ResolvedNominee` (replaces `resolvedXHandle: string`, line 706) — Task 6 consumes it.

Each step below is one hunk; after all hunks, one `tsc` run verifies the file (no unit test — the page is covered by pgTAP (Task 2), the helpers' jest suites, and Task 9's QA).

- [ ] **Step 1: Slug resolution keeps X-less profiles (lines 855–865)**

```typescript
    } else {
      const { data: slugProfile } = await supabase
        .from("profiles")
        .select("id, slug, x_handle")
        .eq("slug", xHandle)
        .maybeSingle();
      // Unknown slug → 404. X-less profiles (x_handle NULL) render profile-keyed.
      if (!slugProfile) return { notFound: true };
      resolvedNominee = {
        id: slugProfile.id,
        slug: slugProfile.slug,
        x_handle: slugProfile.x_handle ?? null,
      };
      formattedHandle = slugProfile.x_handle ?? "";
    }
```

Above the `if (segmentIsHandle)` block, declare the seam and set it on the handle branches too (line 830 area — the 308 branch returns before it matters; the legacy handle-no-row fallback at line 853–854 becomes):

```typescript
    let resolvedNominee: ResolvedNominee;
```
```typescript
      // Legacy/data gap: a handle with no profile row — render on the handle.
      formattedHandle = segmentAsHandle as string;
      resolvedNominee = { id: null, slug: null, x_handle: formattedHandle };
```

(When the handle DOES resolve, the 308 redirect fires, so only the no-row case reaches rendering. Import `type ResolvedNominee, nomineeKey, nomineeRpcFilter` from `@/utils/nomineeIdentity` at the top of the file.)

- [ ] **Step 2: Nomination RPC by profile (lines 868–879)**

```typescript
    const { data: nominations, error: nominationsError } = await supabase.rpc(
      "get_podcast_nomination_votes",
      {
        p_podcast_id: podcast.id,
        ...nomineeRpcFilter(resolvedNominee),
        p_group_by_voter: false,
        p_include_podcast: false,
        p_include_votes_podcast: false,
        p_include_votes_nominee: false,
        p_include_votes_voter: true,
      }
    );
```

- [ ] **Step 3: Signature count by FK (lines 898–902)** — profile-id when known, else keep the handle filter:

```typescript
    const signatureCountQuery = supabase
      .from("nomination_signatures")
      .select("*", { count: "exact", head: true })
      .eq("podcast_id", podcast.id);
    const { count: signaturesCount } = await (resolvedNominee.id
      ? signatureCountQuery.eq("nominee_profile_id", resolvedNominee.id)
      : signatureCountQuery.eq("x_handle", formattedHandle));
```

- [ ] **Step 4: Share templates + OG image chain gate on the handle (lines 932–975)**

Wrap both `nomination_custom_share_templates` lookups' `.eq("x_handle", formattedHandle)` in a `formattedHandle ? … : Promise.resolve({ data: null })` guard (X-less nominees have no custom templates yet — tech-debt entry in Task 8), and make the two `getGuestShareImageUrl(...)` entries of the `resolveFirstReachableImageUrl` candidate list conditional:

```typescript
        boostParam && formattedHandle ? getGuestShareImageUrl(podcast.slug, formattedHandle, boostParam) : null,
        customImageUrl,
        formattedHandle ? getGuestShareImageUrl(podcast.slug, formattedHandle, shareParam) : null,
        formattedHandle ? getGuestShareImageUrl(podcast.slug, formattedHandle, "gd") : null,
        nominee.image_url ? getHighResTwitterAvatar(nominee.image_url) : null,
```

(The chain already ends at the nominee avatar → site logo, so X-less pages get a valid OG image.)

- [ ] **Step 5: Topics RPCs + counts + metadata by profile (lines 985–1035)**

Both `get_topics_with_stats` calls: replace `p_speaker_x_handle: formattedHandle` with

```typescript
        ...(resolvedNominee.id
          ? { p_speaker_profile_id: resolvedNominee.id }
          : { p_speaker_x_handle: formattedHandle }),
```

Both topics count queries: replace `.ilike("speaker_x_handle", formattedHandle)` with the same conditional shape (`.eq("speaker_profile_id", resolvedNominee.id)` when id known). Metadata: replace `.eq("x_handle", formattedHandle)` with `.eq("nominee_profile_id", resolvedNominee.id)` (same conditional).

- [ ] **Step 6: Phase-2 fetches by profile (lines 1193–1357)**

Apply the identical conditional to: `findUserSignature`'s `baseQuery` (line 1198), both `podcast_embedded_media` queries (1236, 1250), the first-signatures-page query (1338), shares count (`...nomineeRpcFilter(resolvedNominee)` replacing `p_x_handle` at 1271), page views (1282, same), activity assembler (1292):

```typescript
          assemblePodcastActivity(supabase, {
            podcastId: podcast.id,
            ...(resolvedNominee.id
              ? { speakerProfileId: resolvedNominee.id }
              : { speakerXHandle: formattedHandle }),
            limit: 30,
          })
```

cross-podcast votes (1348): `...nomineeRpcFilter(resolvedNominee)` replacing `p_x_handle: formattedHandle`. Other-nominees list (1259–1265) needs no filter change (podcast-wide) but its self-exclusion (line 1379) becomes slug-based:

```typescript
        .filter((nom) => (nom.nominee?.slug ?? nom.x_handle?.toLowerCase()) !==
          (resolvedNominee.slug ?? formattedHandle.toLowerCase()))
```

- [ ] **Step 7: Query keys + props (lines 1363–1562)**

Define once, right after the resolution block: `const nomineeCacheKey = nomineeKey(resolvedNominee);` — then replace `formattedHandle` with `nomineeCacheKey` in **every** `guestPageKeys.*` call inside getServerSideProps (enumerate: `grep -n "guestPageKeys\." pages/podcasts/\[slug\]/guests/\[xHandle\]/index.tsx` — the SSR block spans ~1363–1530). Replace the props (lines 1539/1562):

```typescript
        resolvedNominee,
```
```typescript
        resolvedNominee: { id: null, slug: null, x_handle: "" },
```

and the prop type (line 706):

```typescript
  resolvedNominee: ResolvedNominee;
```

- [ ] **Step 8: Typecheck**

Run: `npx tsc --noEmit 2>&1 | grep -v node_modules | head -30`
Expected: errors ONLY in the component half of this file (Task 6 fixes them — `resolvedXHandle` no longer exists). No errors elsewhere.

---

### Task 6: Guest page component — thread the resolved identity

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` (component from line 1682; key sites at 1695, 1716, 1810–1887, 1921, 2261, 3897)

**Interfaces:**
- Consumes: `resolvedNominee` prop (Task 5), `nomineeKey` (Task 3).

- [ ] **Step 1: Swap the seam (lines 1695–1716)**

```typescript
  resolvedNominee,
```
```typescript
  // Slug-first cache/API identifier; equals the bare handle only on the legacy
  // handle-without-profile path. X-display spots use canonicalHandle and must
  // tolerate "" (X-less nominees).
  const nomineeCacheKey = nomineeKey(resolvedNominee);
  const canonicalHandle = resolvedNominee.x_handle ?? "";
```

- [ ] **Step 2: Re-key the client queries (lines 1810–1887, 3897)**

Run: `grep -n "canonicalHandle" "pages/podcasts/[slug]/guests/[xHandle]/index.tsx"` and change every `guestPageKeys.*(…, canonicalHandle, …)` argument to `nomineeCacheKey` (these must mirror Task 5 Step 7 exactly — key mismatch breaks SSR hydration silently). Line 1921 `sponsorHandle` and any JSX that *displays* the handle keep `canonicalHandle`.

- [ ] **Step 3: API-path identifiers (line 2261 area)**

`formattedXHandle` feeds hooks that build `/api/v2/podcasts/{id}/nominations/{identifier}/…` URLs; those endpoints resolve slug-or-handle via `resolveNomineeIdentifier` (Phase 7), so switch the value to the slug-first key:

```typescript
  const formattedXHandle = nomineeCacheKey || null;
```

Verify each consumer of `formattedXHandle` in this file is a URL/identifier use (grep it); any consumer that renders it as text switches to `canonicalHandle`.

- [ ] **Step 4: Typecheck + targeted jest**

Run: `npx tsc --noEmit 2>&1 | grep -v node_modules | head -20`
Expected: clean.
Run: `npx jest hooks --silent 2>&1 | tail -5`
Expected: only the pre-existing failures listed in Global Constraints.

- [ ] **Step 5: Commit Tasks 5+6 together (per commit policy — one logical change)**

```bash
git add "pages/podcasts/[slug]/guests/[xHandle]/index.tsx"
git commit -m "feat(guest-page): render X-less nominees — profile-keyed reads, slug-first cache keys"
```

---

### Task 7: URL builders, sitemap, share/comment sub-pages

**Files:**
- Modify: `utils/utils.ts` (add `generateGuestPath` next to `generatePodGuestUrl`, ~line 890)
- Modify: `pages/api/sitemap-guests.xml.ts`
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/share.tsx` (lines 141, 243–250, 442, 456, 769)
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/comment.tsx` (same recipe — enumerate first)
- Test: `utils/__tests__/generateGuestPath.test.ts`

**Interfaces:**
- Produces: `generateGuestPath(podcastSlug: string, guest: { slug?: string | null; x_handle?: string | null }): string | null` — slug-first guest URL; null only when both identifiers are missing. `generatePodGuestUrl` is unchanged (legacy callers).

- [ ] **Step 1: Failing tests for `generateGuestPath`**

```typescript
import { generateGuestPath } from "../utils";

describe("generateGuestPath", () => {
  it("prefers the profile slug", () => {
    expect(generateGuestPath("lex", { slug: "ada-a1b2c3", x_handle: "@ada" }))
      .toBe("/podcasts/lex/guests/ada-a1b2c3");
  });
  it("works for X-less guests", () => {
    expect(generateGuestPath("lex", { slug: "ada-a1b2c3", x_handle: null }))
      .toBe("/podcasts/lex/guests/ada-a1b2c3");
  });
  it("falls back to the bare handle", () => {
    expect(generateGuestPath("lex", { slug: null, x_handle: "@ada" }))
      .toBe("/podcasts/lex/guests/ada");
  });
  it("returns null when no identifier exists", () => {
    expect(generateGuestPath("lex", { slug: null, x_handle: null })).toBeNull();
  });
});
```

Run: `npx jest utils/__tests__/generateGuestPath.test.ts` — Expected: FAIL (not exported).

- [ ] **Step 2: Implement in `utils/utils.ts`**

```typescript
/**
 * Slug-first guest URL. Guest routes are canonical on profiles.slug
 * (handle URLs 308-redirect); the handle branch survives for legacy
 * callers whose data doesn't carry a slug yet.
 */
export function generateGuestPath(
  podcastSlug: string,
  guest: { slug?: string | null; x_handle?: string | null },
): string | null {
  if (guest.slug) return `/podcasts/${podcastSlug}/guests/${guest.slug}`;
  if (guest.x_handle) return generatePodGuestUrl(podcastSlug, guest.x_handle);
  return null;
}
```

Run: `npx jest utils/__tests__/generateGuestPath.test.ts` — Expected: PASS (4 tests).

- [ ] **Step 3: Sitemap includes X-less guests (`pages/api/sitemap-guests.xml.ts`)**

Replace the RPC options + filter + loc (lines 12–43):

```typescript
      {
        p_group_by_voter: false,
        p_nominations_per_page: 1000,
        p_include_podcast: true,
        p_include_nominee: true,
        p_include_votes: false,
      }
```
```typescript
    const validNominations = nominations?.filter(
      (nom: any) => nom.podcast?.slug && (nom.nominee?.slug || nom.x_handle)
    ) || [];
```
```typescript
  ${validNominations.map((nom: any) => {
    const segment = nom.nominee?.slug ?? extractNameFromXHandle(nom.x_handle);
    return `
  <url>
    <loc>${baseUrl}/podcasts/${nom.podcast.slug}/guests/${segment}</loc>
    <changefreq>daily</changefreq>
    <priority>0.7</priority>
  </url>`;
  }).join("")}
```

- [ ] **Step 4: share.tsx profile-keyed (it already resolves `resolvedProfile` with `id`/`slug`)**

Line 141 — the votes RPC call gains the id (keep the handle for legacy parity):

```typescript
          p_x_handle: formattedHandle,
          p_nominee_profile_id: resolvedProfile.id,
```

Lines 243–250 — build from the slug:

```typescript
  const displayName = guest ? generateDisplayName(guest) : "";
  const guestPath = podcast
    ? generateGuestPath(podcast.slug, { slug: guest?.slug, x_handle: guest?.x_handle }) || ""
    : "";
  const baseShareUrl =
    typeof window !== "undefined" && guestPath
      ? `${window.location.origin}${guestPath}`
      : guestPath;
```

Lines 442/456/769 — replace `generatePodGuestUrl(podcast.slug, guestXHandle)` / hand-built `/guests/${guestXHandle.replace("@","")}/…` segments with `guestPath` / `` `${guestPath}/comment` `` / `` `${guestPath}/next-step` ``. Ensure `guest` carries `slug` (the gSSP already selects it at line ~171's construction — add `slug: resolvedProfile.slug` beside `x_handle` if absent).

- [ ] **Step 5: comment.tsx — same recipe**

Run: `grep -n "generatePodGuestUrl\|guestXHandle\|p_x_handle\|resolvedProfile" "pages/podcasts/[slug]/guests/[xHandle]/comment.tsx"`
Apply the identical three changes (RPC id param; slug-built `guestPath`; link segments). The file mirrors share.tsx's Phase-7 structure.

- [ ] **Step 6: Typecheck + commit (per commit policy)**

Run: `npx tsc --noEmit 2>&1 | grep -v node_modules | head` — Expected: clean.

```bash
git add utils/utils.ts utils/__tests__/generateGuestPath.test.ts pages/api/sitemap-guests.xml.ts "pages/podcasts/[slug]/guests/[xHandle]/share.tsx" "pages/podcasts/[slug]/guests/[xHandle]/comment.tsx"
git commit -m "feat(nominations): slug-first guest URLs — builder, sitemap, share/comment sub-pages"
```

---

### Task 8: Static verification, docs, tech-debt

**Files:**
- Create: `docs/features/nominations-discovery/architecture.md`
- Modify: `docs/README.md` (register the new doc in the index)
- Modify: `docs/tech-debt.md` (append entries)

- [ ] **Step 1: Full static pass**

```bash
npx tsc --noEmit
npx jest --silent 2>&1 | tail -8
npx eslint "pages/podcasts/[slug]/guests/[xHandle]" utils/nomineeIdentity.ts lib/podcast/assembleActivity.ts pages/api/sitemap-guests.xml.ts --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to /Users/ankit/code/dLogos
```
Expected: tsc clean; jest failures limited to the 6 pre-existing ones; eslint clean.

- [ ] **Step 2: Write `docs/features/nominations-discovery/architecture.md`** — per the CLAUDE.md architecture SOP (design pillars, core components + files, trade-offs, strengths/weaknesses, feedback & improvements, one Mermaid diagram). Scope it to what EXISTS after PR 1 (profile-keyed guest page reads; `ResolvedNominee` seam; slug-first URLs) and name the spec for the full roadmap. Keep it under ~120 lines; reuse the spec's sequence diagram reduced to the PR-1 slice (slug → ResolvedNominee → profile-keyed RPCs → page). Register it in `docs/README.md`.

- [ ] **Step 3: Append tech-debt entries to `docs/tech-debt.md`**

```markdown
- **[2026-07-01] Custom share templates are x_handle-keyed** — X-less nominees skip
  `nomination_custom_share_templates` lookups and share-image variants
  (guest page gates them on `formattedHandle`); storage paths + admin upload are
  handle-based. Generalize to slug keys in general-purpose-nominations PR 4.
- **[2026-07-01] RecommendedNominationsStep still filters `!!n.x_handle`** —
  unfiltering needs `nominations/hottest` to return `slug` and
  `/api/v2/batch-vote-status` to accept slug-or-profile-id pairs; moved from PR 1
  to PR 2 (engage identity fidelity) of general-purpose nominations.
- **[2026-07-01] Guest-page topics counts** now `.eq(speaker_profile_id)` when
  resolved; the legacy handle-path `.ilike` branches survive for
  handle-without-profile URLs — delete once that legacy path is retired.
```

- [ ] **Step 4: Commit (per commit policy)**

```bash
git add docs/features/nominations-discovery/architecture.md docs/README.md docs/tech-debt.md
git commit -m "docs: nominations-discovery architecture doc + PR1 tech-debt entries"
```

---

### Task 9: Staging QA + PR

**Files:** none (runbook)

- [ ] **Step 1: Open the PR to develop** (after Ankit approves push)

```bash
git push -u origin feature/general-purpose-nominations-pr1
gh pr create --base develop --title "feat: X-less nominees render end-to-end (general-purpose nominations PR 1)" --body "$(cat <<'EOF'
## Summary
- Five nomination read RPCs gain additive profile-id params; nominee join moves to the FK; grouping keys on (nominee_profile_id, x_handle) — X-less nominees resolve and stay distinct
- Guest page resolves the slug once into ResolvedNominee {id, slug, x_handle|null} and keys every fetch + TanStack cache key + URL on it
- Slug-first guest URLs: generateGuestPath, sitemap-guests, share/comment sub-pages

Spec: docs/superpowers/specs/2026-07-01-general-purpose-nominations-design.md (PR 1 of 4)

## Test plan
- [ ] pgTAP: new identity suite + characterization green
- [ ] jest: nomineeIdentity, generateGuestPath, assembleActivity suites
- [ ] Staging QA below

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

Migration CI (`check-migrations.yml`) must pass — if another migration merged meanwhile, rename + re-run per Global Constraints.

- [ ] **Step 2: Staging QA (after merge → staging deploy)** — X-less end-to-end probe (repeat of the consolidation's live probe, now covering the PAGE):

1. Find an X-less reserved profile on staging (the 2026-06-11 testnet QA created one), or create one by inserting a signature through the API with a fresh slug via `getOrCreateNomineeProfile`-backed flows. Record its `slug`.
2. `GET https://<staging>/podcasts/<any-podcast-slug>/guests/<slug>` → **200** (was 404), hero shows the name + initials avatar, no X chip.
3. Vote via the engage flow on that page → signature lands (check `nomination_signatures` by `nominee_profile_id` through the API, not SQL).
4. Comment on it → appears in "What People Are Saying".
5. `GET /api/sitemap-guests.xml` → the slug URL is present.
6. Share page `/guests/<slug>/share` → renders; copied link uses the slug URL.
7. Regression: one X-having guest page (e.g. an @elonmusk nomination) — identical content before/after, vote + comment still work, `?t=` share template still resolves.

---

## Plan deviations from the spec (recorded)

- **RecommendedNominationsStep unfilter moved PR 1 → PR 2**: its data source (`nominations/hottest`) doesn't carry `slug` and `/api/v2/batch-vote-status` is handle-keyed — both are PR 2 (engage identity) surfaces. Logged in tech-debt (Task 8).
- **`get_nomination_shares_count` / `get_nomination_page_views` param additions pulled INTO PR 1** (spec bundled them implicitly with D6): the guest page's stats fetches would otherwise fan out / miss for X-less nominees.
