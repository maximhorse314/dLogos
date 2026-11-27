# General-Purpose Nominations — PR 2: Engage Identity Fidelity + ES Slug — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Any speaker — with or without an X handle — can be found, selected, and voted for in the engage modal ("Start a Campaign"), including the Recommended-nominations step; every speaker object carries `{id, slug, x_handle?}` end-to-end.

**Architecture:** Four seams. (1) One migration: `get_user_list` (backing `/api/v2/kols`) switches its vote source from the frozen legacy `podcast_nomination_votes` table to `nomination_signatures` grouped by `nominee_profile_id`, and gains additive `id`/`slug` output columns — a deliberate, precedented behavior change (counts go live; X-less speakers can rank; same class of fix as `get_kol_activity_feed` in `20260610100007`). (2) The engage picker stops dropping identity: `SpeakerCard` passes `{id, slug, …}`, selection compares by id, `signedTarget` keys slug-first. (3) ES self-heal parity: `transformSpeakerForElasticsearch` + the self-heal call site emit `slug` (mapping, sync script, and `searchSpeakers` read-back already handle it). (4) The Recommended step chain goes profile-aware: `nominations/hottest` aggregates by `nominee_profile_id` (app-side, no migration), `batch-vote-status` accepts profile-id pairs, the step's `!!n.x_handle` filter is removed.

**Tech Stack:** Next.js Pages Router, Supabase RPC (plpgsql) + PostgREST, Elasticsearch (`speakers_active`), pgTAP, Jest, zod.

**Spec:** `docs/superpowers/specs/2026-07-01-general-purpose-nominations-design.md` §7 PR 2. **Stacks on PR 1** (`feature/general-purpose-nominations-pr1` @ `81dbb737` — needs its RPC grouping fix so X-less signature rows aggregate correctly).

## Global Constraints

- Branch `feature/general-purpose-nominations-pr2` off `feature/general-purpose-nominations-pr1` (NOT develop — PR 1's migration is a prerequisite). PR base = `feature/general-purpose-nominations-pr1`; retarget to `develop` after #1918 merges.
- Worktree at `.claude/worktrees/general-purpose-nominations-pr2`; never edit the main checkout. Shell setup per task: `export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:/Users/ankit/code/dLogos/node_modules/.bin:$PATH"`.
- Commit per task on the worktree branch (authorized); push + PR at the end (authorized); never merge.
- **Identifier discipline (from PR 1, in `docs/features/nominations-discovery/architecture.md`):** TanStack/cache/engage-state keys are slug-first; anything sent to a REST endpoint keyed `[xHandle]` must be a value that endpoint actually resolves. The signature endpoints resolve slug-or-handle (`resolveNomineeIdentifier`) — slug-first is correct there. `batch-vote-status` resolves ONLY handles until Task 5 extends it.
- Migration: additive output columns appended LAST in `RETURNS TABLE`; timestamp after PR 1's `20260701120000` (use `20260701150000`); must pass `MIGRATION_BASE=dLogos npm run migrations:check-order` (base branches don't yet contain PR 1's migration — the check is against origin heads, which is fine; also keep it later than `20260701120000` manually). No local DB (standing rule): pgTAP written, run on the Supabase preview branch; static SQL verification in-task.
- **Deliberate behavior change to call out in the PR body:** `get_user_list` counts switch from the frozen legacy table (stale since the 2026-01 signature cutover) to live `nomination_signatures`. Featured/trending speaker ordering in the engage picker and `/api/v2/kols` consumers will change. This is a bug fix (consolidation precedent: `get_kol_activity_feed`, migration `20260610100007`).
- Zero behavior change for X-having speakers otherwise; `/api/v2/podcasts/batch-vote-status` (the camelCase sibling used by `RecentVotes`) is OUT of scope — do not touch it.
- Full-suite jest tolerance: only the pre-existing failures documented in PR 1's ledger (7 suites — dynamic-labs import, frontendAuthService, auth-callback/seed-save drift families). Anything new is a regression.

---

### Task 0: Worktree setup (controller)

- [ ] `cd /Users/ankit/code/dLogos && git worktree add .claude/worktrees/general-purpose-nominations-pr2 -b feature/general-purpose-nominations-pr2 feature/general-purpose-nominations-pr1`
- [ ] Sanity: `npx jest utils/__tests__/nomineeIdentity.test.ts --silent` from inside the worktree (expect 6 passing).

---

### Task 1: Migration — `get_user_list` v2 (live counts, profile-keyed, +id/+slug) + pgTAP

**Files:**
- Create: `supabase/migrations/20260701150000_get_user_list_signatures_profile_keyed.sql`
- Create: `supabase/tests/database/identity/get_user_list_profile_keyed.test.sql`
- Reference: current definition in `supabase/migrations/20260610100015_retire_reserved_profiles_readers.sql` (`CREATE OR REPLACE FUNCTION public.get_user_list` — 4 params: `sort_by text DEFAULT 'votes_count'`, `period_days integer DEFAULT NULL`, `items_per_page integer DEFAULT 10`, `current_page integer DEFAULT 1`; GRANT to `anon, authenticated, service_role`)

**Interfaces:**
- Produces: `get_user_list(...)` same 4 params; `RETURNS TABLE` = existing 12 columns in the same order (`x_handle, first_name, last_name, image_url, bio, created_at, x_follower_count, pledge_amount, podcasts_count, votes_count, votes_count_period, latest_nomination_date`) **plus, appended last:** `id uuid, slug text`. `x_handle` may now be NULL (X-less speakers). Consumed by Task 3 (`/api/v2/kols` pass-through).

- [ ] **Step 1: Write the pgTAP test (red — new columns don't exist)**

```sql
-- get_user_list v2: live signature counts, profile-keyed, X-less speakers included.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(4);

-- Fixture: one X-less reserved speaker with a live signature on Lex's podcast.
INSERT INTO public.profiles (id, first_name, last_name, profile_type, node_type)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-000000000791', 'Ada', 'Historian', 'reserved', 'kol');
INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000791',
        'Fan', 'One', 'gul-fan1@test.dlogos', 'gulpr201', 1);

-- 1. Output includes id + slug for a handle-having speaker (elon, 4 fixture signatures).
SELECT is(
  (SELECT row(id IS NOT NULL, slug IS NOT NULL, votes_count)::text
   FROM get_user_list('votes_count', NULL, 100, 1)
   WHERE x_handle = '@elonmusk'),
  row(true, true, 4::bigint)::text,
  'elon: id + slug present, live signature count');

-- 2. X-less speaker appears with NULL x_handle, a slug, and its count.
SELECT is(
  (SELECT row(x_handle IS NULL, slug IS NOT NULL, votes_count)::text
   FROM get_user_list('votes_count', NULL, 100, 1)
   WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000791'),
  row(true, true, 1::bigint)::text,
  'X-less speaker ranks with live count and slug');

-- 3. Counts come from nomination_signatures, not the legacy table (fixtures seed
--    signatures only): total speakers with votes_count > 0 equals the distinct
--    nominee count in nomination_signatures.
SELECT is(
  (SELECT count(*)::bigint FROM get_user_list('votes_count', NULL, 100, 1) WHERE votes_count > 0),
  (SELECT count(DISTINCT nominee_profile_id) FROM public.nomination_signatures),
  'source of truth is nomination_signatures');

-- 4. period filter still works (30-day window includes the fresh insert).
SELECT is(
  (SELECT votes_count_period FROM get_user_list('votes_count_period', 30, 100, 1)
   WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000791'),
  1::bigint,
  'period counts computed from signatures');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: Write the migration.** Copy the full body from `20260610100015`, then restructure the CTEs (this is a source-table switch, not a copy-with-hunk — the new body below is complete for the aggregation core; keep the header comment, sorting CASE, GRANTs pattern from the source):

```sql
-- get_user_list v2 (general-purpose nominations PR 2).
-- 1. Vote source switches podcast_nomination_votes (legacy, FROZEN since the
--    2026-01 signature cutover — counts were stale) -> nomination_signatures.
--    Same latent-bug fix as get_kol_activity_feed in 20260610100007.
-- 2. Grouped by nominee_profile_id: X-less speakers rank; handle collisions
--    impossible. Profile joined by id.
-- 3. Output: same 12 columns + id uuid, slug text appended last (additive).
--    x_handle is now nullable in the output.

DROP FUNCTION IF EXISTS public.get_user_list(text, integer, integer, integer);

CREATE OR REPLACE FUNCTION public.get_user_list(
  sort_by text DEFAULT 'votes_count'::text,
  period_days integer DEFAULT NULL::integer,
  items_per_page integer DEFAULT 10,
  current_page integer DEFAULT 1
)
RETURNS TABLE(
  x_handle character varying,
  first_name character varying,
  last_name character varying,
  image_url text,
  bio text,
  created_at timestamp with time zone,
  x_follower_count integer,
  pledge_amount numeric,
  podcasts_count bigint,
  votes_count bigint,
  votes_count_period bigint,
  latest_nomination_date timestamp with time zone,
  id uuid,
  slug text
)
LANGUAGE plpgsql
STABLE
AS $function$
DECLARE
  period_start TIMESTAMPTZ;
BEGIN
  period_start := CASE
    WHEN period_days IS NULL THEN NULL
    ELSE NOW() - (period_days || ' days')::INTERVAL
  END;

  RETURN QUERY
  WITH
  total_votes_agg AS (
    SELECT
      ns.nominee_profile_id,
      COUNT(*) AS total_votes,
      COUNT(DISTINCT ns.podcast_id) AS total_podcasts,
      MAX(ns.created_at) AS latest_nomination_date
    FROM nomination_signatures ns
    GROUP BY ns.nominee_profile_id
  ),
  period_votes_agg AS (
    SELECT
      ns.nominee_profile_id,
      COUNT(*) AS period_votes
    FROM nomination_signatures ns
    WHERE period_start IS NOT NULL AND ns.created_at >= period_start
    GROUP BY ns.nominee_profile_id
  ),
  user_profiles AS (
    SELECT
      p.id AS profile_id,
      p.slug AS profile_slug,
      p.x_handle,
      tv.total_votes,
      tv.total_podcasts,
      tv.latest_nomination_date,
      CASE
        WHEN period_start IS NULL THEN tv.total_votes
        ELSE COALESCE(pv.period_votes, 0)
      END AS period_votes,
      p.first_name::VARCHAR AS first_name,
      p.last_name::VARCHAR AS last_name,
      p.image_url,
      p.bio,
      p.created_at,
      COALESCE(p.x_follower_count, 0) AS x_follower_count
    FROM total_votes_agg tv
    JOIN profiles p ON p.id = tv.nominee_profile_id
    LEFT JOIN period_votes_agg pv ON pv.nominee_profile_id = tv.nominee_profile_id
  ),
  user_metrics AS (
    SELECT
      up.*,
      COALESCE(petition_metrics.pledge_amt, 0)::NUMERIC AS pledge_amount
    FROM user_profiles up
    LEFT JOIN LATERAL (
      -- petition_speakers is handle-keyed; X-less speakers simply get 0.
      SELECT SUM(pet.current_amount) AS pledge_amt
      FROM petitions pet
      INNER JOIN petition_speakers ps ON pet.id = ps.petition_id
      WHERE up.x_handle IS NOT NULL
        AND ps.x_handle = up.x_handle
        AND pet.deleted_at IS NULL
    ) petition_metrics ON true
  )
  SELECT
    um.x_handle::VARCHAR,
    um.first_name::VARCHAR,
    um.last_name::VARCHAR,
    um.image_url,
    um.bio,
    um.created_at,
    um.x_follower_count,
    um.pledge_amount,
    um.total_podcasts::BIGINT,
    um.total_votes::BIGINT,
    um.period_votes::BIGINT,
    um.latest_nomination_date,
    um.profile_id,
    um.profile_slug
  FROM user_metrics um
  ORDER BY
    CASE
      WHEN sort_by = 'votes_count' THEN um.total_votes::NUMERIC
      WHEN sort_by = 'votes_count_period' THEN um.period_votes::NUMERIC
      WHEN sort_by = 'popularity' THEN um.x_follower_count::NUMERIC
      ELSE 0
    END DESC,
    um.total_votes DESC,
    um.profile_slug ASC
  LIMIT items_per_page
  OFFSET (current_page - 1) * items_per_page;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_user_list(text, integer, integer, integer) TO anon, authenticated, service_role;
```

**IMPORTANT — verify against the source before finalizing:** the source's final SELECT has LIMIT/OFFSET pagination and possibly extra clauses after the ORDER BY (the reference excerpt above reconstructs them — copy the source's exact pagination lines). The old tiebreaker `um.x_handle ASC` becomes `um.profile_slug ASC` (x_handle is nullable now; slug is NOT NULL — deterministic ordering preserved).

- [ ] **Step 3:** `MIGRATION_BASE=dLogos npm run migrations:check-order` (fallback without the env var if the remote is `origin`) → PASS.
- [ ] **Step 4: Static verification** (no local DB): DROP signature matches old 4-param signature; RETURNS lists the 12 original columns in the original order + `id, slug` appended; every output column name/type matches; GRANT recreated; `$function$` quoting balanced. Paste checklist in report.
- [ ] **Step 5: Commit** `feat(db): get_user_list reads nomination_signatures, profile-keyed, +id/+slug (live counts)`.

---

### Task 2: ES self-heal emits slug

**Files:**
- Modify: `services/elasticsearchService.ts` (`transformSpeakerForElasticsearch`, ~line 589-626)
- Modify: `pages/api/v2/profiles/search.ts` (insert `.select()` ~line 187; `indexSpeaker` call ~196-209)

Already done elsewhere (verify, don't re-do): sync-script mapping has `slug: {type:"keyword"}` (`scripts/search-sync/run.mjs:580`) and `buildSpeakerDocument` emits slug (`:415`); `searchSpeakers` maps `slug: hit._source.slug ?? null` (`elasticsearchService.ts:~903`).

- [ ] **Step 1:** In `transformSpeakerForElasticsearch`'s returned object add `slug: speaker.slug ?? null,` beside `id` (the input type `UserIdentity & { id: string }` already carries `slug?`).
- [ ] **Step 2:** In `profiles/search.ts`: the post-insert `.select(...)` gains `slug`; the `indexSpeaker({...})` call gains `slug: newReservedProfile.slug,`.
- [ ] **Step 3:** `npx tsc --noEmit` clean. If `services/__tests__/elasticsearchService*` exists, extend it; otherwise note "no existing suite" in the report (do not create test infra for a two-line change).
- [ ] **Step 4: Commit** `fix(search): self-heal indexed speakers carry slug (parity with sync script)`.

**Post-deploy note (goes in PR body, not code):** docs indexed via self-heal before this fix lack `slug`; the smart-sync cron's periodic full sync backfills them, or run `node scripts/search-sync/run.mjs full speakers` once per environment for immediacy.

---

### Task 3: Engage picker identity — cards, selection, signedTarget, favorites, guest-page openers

**Files:**
- Modify: `components/engage/TestVotePicker.tsx` (SpeakerCard `handleClick` ~112-119; `isSelected` ~651-654; favorites enrichment ~372-384)
- Modify: `components/engage/EngageProvider.tsx` (`signedTarget` set/compare/persist ~140-178, ~319-386, ~465-484)
- Modify: `pages/api/v2/kols/favorites/[userId].ts` (verify/extend the nested speaker select to include `id, slug`)
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` (the two `engage.open`/`openModal` `initialSpeaker` objects — add `slug`)
- Test: `components/engage/__tests__/` — follow existing patterns there for the pure pieces (identifier derivation); UI wiring is covered by tsc + QA.

**Interfaces:**
- The engage speaker object now reliably carries `{id?, slug?, x_handle?}`; the posting identifier remains `postNominationSignature`'s existing rule (slug-first — unchanged); `signedTarget` stores that same identifier.

- [ ] **Step 1: SpeakerCard** (`TestVotePicker.tsx:112-119`):

```typescript
  const handleClick = () => {
    onSelect({
      id: profile.id || undefined,
      slug: profile.slug ?? null,
      first_name: displayName,
      bio: profile.bio || "",
      image_url: profile.image_url || "",
      x_handle: profile.x_handle || "",
    });
  };
```

- [ ] **Step 2: selection identity** (~651-654) — id-first, then slug, then the legacy handle/image pair:

```typescript
  isSelected={
    !!selectedSpeaker &&
    ((!!profile.id && selectedSpeaker.id === profile.id) ||
      (!!profile.slug && selectedSpeaker.slug === profile.slug) ||
      (!profile.id && !profile.slug &&
        (selectedSpeaker.x_handle === profile.x_handle ||
          selectedSpeaker.image_url === profile.image_url)))
  }
```

- [ ] **Step 3: favorites carry slug.** In `pages/api/v2/kols/favorites/[userId].ts`, find the profiles select that builds the nested `speaker` object; ensure it includes `id, slug` (grep `speaker` / `select` in that file; if it embeds via PostgREST `profiles!...(...)`, add the columns). In `TestVotePicker.tsx:372-384`, the merge spreads `...(f.speaker || {})` then `...(apiData || {})` — apiData rows (from `/api/v2/kols`) gain `id`/`slug` via Task 1; verify the spread order doesn't clobber a present slug with `undefined` (spread of missing key doesn't overwrite — confirm apiData actually HAS the keys post-Task-1, else reorder).
- [ ] **Step 4: signedTarget slug-first** (`EngageProvider.tsx`). Wherever `setSignedTarget({ podcastId, xHandle })` is called after a successful vote (~375) and wherever the short-circuit compares (~328-339): derive the identifier with the same rule as `postNominationSignature` (extract a tiny local helper or inline: `speaker.slug ?? speaker.x_handle?.replace(/^@/, "").toLowerCase() ?? ""`), store it in the existing `xHandle` field (rename NOT required — add a comment `// slug-first identifier, not necessarily a handle`), persist `"${podcastId}:${identifier}"`, compare against the same derivation. Old persisted handle-keyed entries won't match slug-first comparisons for the same guest — acceptable: the server's idempotent 409/already-signed path absorbs the re-vote attempt (verify `handleAutoVote` treats 409 as success — it does, per `postNominationSignature`'s alreadySigned normalization).
- [ ] **Step 5: guest-page openers.** In `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`, grep `initialSpeaker` (2 sites). Add `slug: resolvedNominee.slug ?? nominee.slug ?? undefined` (and `id` where missing) to both objects; remove any `as any` cast that was masking the missing fields if it now type-checks.
- [ ] **Step 6:** `npx tsc --noEmit` clean; `npx jest components/engage --silent` → only pre-existing failures.
- [ ] **Step 7: Commit** `feat(engage): speaker identity {id, slug} end-to-end — picker, selection, signedTarget, favorites, guest-page openers`.

---

### Task 4: `nominations/hottest` profile-keyed (app-side; no migration)

**Files:**
- Modify: `pages/api/v2/nominations/hottest.ts` (aggregation ~96-158; profile fetch ~208-224; response build ~242-266)
- Modify: `hooks/useHottestNominees.ts` (`HottestNomination` + `NomineeProfile` types)
- Modify: `components/explore/TrendingGuestsScroller.tsx` (explicit X-less guard — preserves its handle-URL behavior)
- Test: contract test beside the route if `pages/api/v2/**/__tests__` pattern fits (it does — follow `nominations` siblings)

**Interfaces:**
- Response rows gain `nominee_profile_id: string` (top-level) and `nominee.slug: string | null`; `x_handle` becomes nullable. All additions additive; existing consumers unchanged except the explicit guard added to TrendingGuestsScroller.

- [ ] **Step 1:** Aggregation keys switch from `(x_handle, podcast_id)` to `(nominee_profile_id, podcast_id)`; select `nominee_profile_id` in the signature pages; keep emitting `x_handle` per row (`MIN`/first-seen from the group — trigger-synced so constant per profile).
- [ ] **Step 2:** Profile fetch: `.in("id", [...profileIds])` selecting `id, slug, x_handle, first_name, last_name, image_url, bio`; result map keyed by id; drop the handle-normalization keying.
- [ ] **Step 3:** Response rows: `nominee_profile_id`, `x_handle: profile.x_handle ?? null`, `nominee: { id, slug, ... }`. Types updated in the hook (additive optional fields; `x_handle: string | null`).
- [ ] **Step 4:** `TrendingGuestsScroller.tsx`: add `.filter((n) => !!n.x_handle)` (or slug-aware URL if trivially available via its existing `profileUrl` helper — implementer's judgment; if filtered, add one-line comment referencing the tech-debt entry).
- [ ] **Step 5:** Contract test: X-less signature rows produce a response row with `x_handle: null`, `nominee.slug` set; handle rows unchanged shape. Follow the repo's mocked-supabase route-test pattern.
- [ ] **Step 6:** tsc clean; focused jest green. **Commit** `feat(nominations): hottest aggregates by nominee_profile_id — X-less nominees included, nominee carries slug`.

---

### Task 5: `batch-vote-status` accepts profile ids + Recommended step unfiltered

**Files:**
- Modify: `pages/api/v2/batch-vote-status.ts` (BodySchema ~14-25; query ~91-96; keying ~80-84)
- Modify: `components/engage/RecommendedNominationsStep.tsx` (filter ~50; payload ~45-56; keying ~85; `handleSign` speaker object ~266-321)
- Test: route contract test (new + legacy payloads) following the API-route test pattern

**Interfaces:**
- Request items become `{ podcast_id: uuid } & ({ x_handle: string } | { nominee_profile_id: uuid })` (zod union with refine "at least one"); max 50 unchanged. Response `statuses` keyed by `"${podcast_id}:${x_handle_normalized}"` for handle items and `"${podcast_id}:${nominee_profile_id}"` for id items — each item keyed by the identifier IT sent. `/api/v2/podcasts/batch-vote-status` (camelCase sibling) untouched.

- [ ] **Step 1: schema.** Extend the item schema: `x_handle` optional, `nominee_profile_id: z.string().uuid()` optional, `.refine(i => i.x_handle || i.nominee_profile_id, "x_handle or nominee_profile_id required")`. Legacy payloads (handle-only) validate unchanged.
- [ ] **Step 2: query.** Split items into handle-items and id-items; one `nomination_signatures` query selecting `podcast_id, x_handle, nominee_profile_id` filtered `email` + `podcast_id IN (...)` + `.or(\`x_handle.in.(${handles}),nominee_profile_id.in.(${ids})\`)` (or two queries unioned — implementer's judgment, keep it simple); build `statuses` by checking each request item against the returned rows by its own identifier.
- [ ] **Step 3: step unfilter** (`RecommendedNominationsStep.tsx`): filter becomes `.filter((n) => !!n.top_podcast_id && (!!n.x_handle || !!n.nominee?.slug))`; payload items send `x_handle` when present else `nominee_profile_id: n.nominee_profile_id ?? n.nominee?.id`; result keying mirrors (`${podcast_id}:${handle}` vs `${podcast_id}:${profileId}` — one shared key helper in the file so payload and lookup can't drift).
- [ ] **Step 4: vote action.** `handleSign`'s speaker object gains `slug: nomination.nominee?.slug ?? null` (and `id: nomination.nominee?.id`) so `postNominationSignature` posts slug-first for X-less cards. The bottom "view guest page" link is already slug-first (verified) — leave.
- [ ] **Step 5:** Contract tests: legacy handle payload → same response shape/keys as before; id payload → keyed by profile id; mixed payload; refine rejection (neither identifier). Focused jest green; tsc clean.
- [ ] **Step 6: Commit** `feat(engage): recommended nominations include X-less speakers — batch-vote-status accepts profile ids`.

---

### Task 6: Statics, docs, tech-debt reconciliation

**Files:** `docs/features/nominations-discovery/architecture.md`, `docs/tech-debt.md`

- [ ] Full statics: `npx tsc --noEmit`; `npx jest --silent` (only pre-existing failures); scoped eslint (PR-1 flags: `--no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to /Users/ankit/code/dLogos`) on all touched files.
- [ ] Architecture doc: add a short PR-2 section (engage identity flow, get_user_list source switch, hottest/batch-vote-status identifier support); update the mermaid if the picker flow is drawn.
- [ ] Tech-debt: mark the "RecommendedNominationsStep still filters `!!n.x_handle`" entry RESOLVED (this PR); add entries: TrendingGuestsScroller still handle-URL-only (if Step 4 chose the filter); `/api/v2/podcasts/batch-vote-status` (camelCase sibling) still handle-only; legacy engage `signedKey` entries in users' localStorage degrade to a server-side 409 (self-healing, no action).
- [ ] **Commit** `docs: PR2 architecture section + tech-debt reconciliation`.

---

### Task 7: Final whole-branch review → push → stacked PR (controller)

- [ ] Final review (most capable model) over `81dbb737..HEAD` with the per-task Minors list; fix wave if needed.
- [ ] Push; `gh pr create --base feature/general-purpose-nominations-pr1 --title "feat: engage identity fidelity + ES slug (general-purpose nominations PR 2)"` — body: summary, **the get_user_list behavior-change callout**, ES re-sync note, test plan (pgTAP on preview branch; contract tests; staging QA: X-less speaker appears in picker search + featured, votable end-to-end, appears in Recommended step unvoted, TrendingGuestsScroller unchanged). Note: retarget to `develop` after #1918 merges.

## Plan deviations from the spec (recorded)

- **ES work shrank:** mapping/sync/read-back already slug-aware since the consolidation re-sync; only the service-side transform + self-heal call site needed (spec assumed doc+mapping+re-sync were all new).
- **`get_user_list` scope grew deliberately:** the spec asked for `+slug`; the function still read the frozen legacy `podcast_nomination_votes` table, so the migration also switches the source (Phase-3 precedent). Counts change — flagged as intentional in the PR body.
- **`nominations/hottest` needs no migration** (spec §7 implied DB work): it aggregates app-side; the fix is in the route.
