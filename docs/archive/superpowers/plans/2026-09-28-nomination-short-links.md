# Nomination Short Links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every nomination gets one readable `/d/<speaker>-on-<show>` link, minted on its first vote and backfilled; every share uses the entity's share link and every stored share card prints it.

**Architecture:** Postgres owns naming and collisions (a statement-level trigger on `nomination_signatures` calls `ensure_nomination_alias`, which walks a ladder of candidates against the unique alias index) and precedence (view `share_link_aliases`: newest enabled admin link, else the auto alias). The app reads the winner through one batched public route into one client cache that both `useShare` (URL rewrite) and the card mint path (`withEntityOverrides`, printed label) use. Stored cards are re-rendered by the hub on an admin change, and at release by a Node port of the same draw code draining a queue the migration fills.

**Tech Stack:** Next.js pages router, TypeScript, Supabase Postgres + PostgREST, pgTAP, Jest + node-mocks-http + React Testing Library, `@napi-rs/canvas` 1.0, Playwright + esbuild (parity check), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-09-28-nomination-short-links-design.md` (approved 2026-09-28). Architecture doc: `docs/features/short-links/architecture.md`.

**Deviations from the spec (decided while planning, flag in the PR):**
1. §9 said `useShare`'s lookup is a TanStack query with a fallback client. It is instead ONE module-level cache (`lib/urlAliases/shareLinkClient.ts`) behind `useSyncExternalStore`. Reason: the card mint path runs outside React (`lib/canvas-share/generate.ts`) and must read and write the same cache, and the vote chokepoint must seed it. A TanStack cache would be a second copy of the same fact. Same pattern as `fetchShareOverrides` in `lib/share-templates/effectiveImages.ts`.
2. §9's SSR priming of the nomination page is dropped: share buttons read the link at click time, the batched lookup lands in ~100ms after mount, and a missing link falls back to the long URL. YAGNI.

## Global Constraints

- Work only in `.claude/worktrees/nomination-short-links` (branch `feature/nomination-short-links`, base `origin/develop`). PR targets `develop`.
- **Commits:** the dev's standing rule is no `git commit`/`push` without an explicit go-ahead. Each task ends with a commit step; run it only if the dev has authorized per-task commits for this build, otherwise stage and move on.
- **Migration gate (n13):** NO migration runs on any database (preview branch included) until @arnob has reviewed it. `npm run migrations:check-order` only after the migration is committed (g103).
- **Tooling on this machine:** PATH `node` is v12. Use `export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH"` in every shell that runs node tools. Before the first test run, clone node_modules: `cp -Rc /Users/ankit/code/dLogos/node_modules ./node_modules` (APFS clone, never a symlink, g28). Run jest from the worktree root with `npx jest --testPathPatterns '<pattern>'` (plural flag). Lint with `npx eslint --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to . <files>`.
- **zsh:** use arrays for file lists (`F=(${(f)"$(git diff --name-only --diff-filter=d origin/develop)"}); npx eslint ... "${F[@]}"`) and read the tool's exit code (g213).
- **API envelope:** every new route answers `{ success, data, message, error }` via `successResponse` / `errorResponse` from `utils/apiHelpers`; `error` is a stable code, never a driver message.
- **Copy register:** any user-facing string follows `docs/german-copy.md` (no em dashes, no exclamation marks, no hype words).
- **Printed label format:** `dlogos.xyz/d/<alias>`; fallback `dlogos.xyz` (the existing `SITE_LABEL`).
- **Naming:** speaker first name (honorifics dropped) + `on` + whole words of the show name up to 20 chars; speaker full name capped at 28 chars; every candidate at most 59 chars and matching `^[a-z0-9]+(-[a-z0-9]+)*$`.
- **Precedence:** newest enabled `source = 'admin'` alias for the entity, else its `source = 'auto'` alias.
- **Demo mode:** every new `.from("<table>")` in app code needs a fixture in `mocks/demo/fixtures/index.ts` (the coverage test fails otherwise).
- **No new SWR.** No `import "server-only"` in code reachable from pages.

## Review Focus

1. A nominee whose name yields no Latin letters, a one-word stage name, or only an honorific (`Dr`) still gets an alias from the next fallback (username, handle, slug). Pinned in Task 1.
2. Two first votes for a new pair racing each other end with exactly one auto alias, and `ensure_nomination_alias` returns the one that already exists instead of minting a second. Pinned in Task 1 (pre-existing auto row path).
3. A share URL that already carries `?ref=…&t=gc`, or points at a sub-page (`/guests/<x>/voices`), keeps its query on the rewrite and leaves sub-pages untouched. Pinned in Task 3.
4. A 60-char admin alias on a card whose button sits bottom-left falls back to `dlogos.xyz` instead of running into the button. Pinned in Task 2.
5. The share-links route failing or slow at the moment someone taps Share: the share still happens with the long URL and nothing throws; the mint path still renders a card (with `dlogos.xyz`). Pinned in Tasks 4, 5 and 6.

---

### Task 1: Database: source column, naming, ensure, trigger, view, queue, backfill

**Files:**
- Create: `supabase/migrations/20260929100000_nomination_short_links.sql`
- Create: `supabase/tests/database/admin-hub/nomination_short_links.test.sql`

**Interfaces:**
- Produces (SQL, used by Tasks 3, 7, 8, 10):
  - `url_aliases.source text` (`'admin' | 'auto'`, default `'admin'`)
  - `public.ensure_nomination_alias(p_podcast_id uuid, p_profile_id uuid) returns text`
  - view `public.share_link_aliases(entity_type, podcast_id, profile_id, alias, source)` (service_role SELECT only)
  - table `public.share_card_regen_queue(id, entity_type, podcast_id, profile_id, reason, enqueued_at, attempts, last_error)`, unique `(entity_type, podcast_id, profile_id) NULLS NOT DISTINCT`

- [ ] **Step 1: Write the pgTAP test**

Create `supabase/tests/database/admin-hub/nomination_short_links.test.sql`:

```sql
-- Nomination short links (20260929100000): naming, the ladder, the trigger,
-- precedence, the queue. Fixture entities (supabase/tests/fixtures/nominee_migration_seed.sql):
--   Lex 200000000001 'Lex Fridman Podcast' · All-In 200000000002 · Tim 200000000003 'Tim Ferriss Show'
--   Elon 100000000001 · Sama 100000000002 · Naval 100000000003 · Marc 100000000004 · Tucker 100000000005
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(25);

-- ── Shape ──────────────────────────────────────────────────────────────────
SELECT has_column('public', 'url_aliases', 'source', 'url_aliases.source exists');
SELECT has_view('public', 'share_link_aliases', 'share_link_aliases view exists');
SELECT has_table('public', 'share_card_regen_queue', 'regen queue exists');
SELECT ok(NOT has_table_privilege('anon', 'public.share_link_aliases', 'SELECT'), 'anon cannot read the share-link view');
SELECT ok(NOT has_table_privilege('anon', 'public.share_card_regen_queue', 'SELECT'), 'anon cannot read the regen queue');

-- ── The fixture's own votes already went through the trigger ───────────────
SELECT is(
  (SELECT alias FROM public.url_aliases WHERE source = 'auto' AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001' AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  'elon-on-lex-fridman', 'first vote minted speaker-first-name-on-show');
SELECT is(
  (SELECT alias FROM public.url_aliases WHERE source = 'auto' AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003' AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000004'),
  'marc-on-tim-ferriss', 'a trailing "Show" is dropped from the show part');

-- A later vote mints nothing new.
INSERT INTO public.nomination_signatures (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001', 'Late', 'Voter', 'late@test.dlogos', 'lexelo99', 99);
SELECT is(
  (SELECT count(*)::int FROM public.url_aliases WHERE source = 'auto' AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001' AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  1, 'a second vote does not mint a second auto alias');

-- ── The show part ──────────────────────────────────────────────────────────
INSERT INTO public.podcasts (id, name, slug) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a1', 'The Diary Of A CEO with Steven Bartlett', 'doac-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a2', 'This Past Weekend w/ Theo Von', 'tpw-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a3', 'The Joe Rogan Experience', 'jre-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a4', 'Pod Save America', 'psa-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a5', 'The Beyond Tomorrow Podcast with Julian Issa', 'btp-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a6', 'All-In with Chamath, Jason, Sacks & Friedberg', 'allin-t1');
SELECT is(public.nomination_alias_show('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a1'), 'diary-of-a-ceo', 'cut at " with ", leading "The" dropped');
SELECT is(public.nomination_alias_show('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a2'), 'this-past-weekend', 'cut at " w/ "');
SELECT is(public.nomination_alias_show('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a3'), 'joe-rogan-experience', 'whole words up to 20 chars');
SELECT is(public.nomination_alias_show('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a4'), 'pod-save-america', 'a LEADING generic word stays');
SELECT is(public.nomination_alias_show('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a5'), 'beyond-tomorrow', 'trailing "podcast" dropped after the cut');
SELECT is(public.nomination_alias_show('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a6'), 'all-in', 'one word before " with " is enough to cut');

-- ── The speaker part and the ladder ────────────────────────────────────────
INSERT INTO public.profiles (id, profile_type, first_name, last_name, x_handle, slug) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-1000000000b1', 'reserved', 'Elon', 'Tusk', '@elontusk', 'elon-tusk-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-1000000000b2', 'reserved', 'Elon', 'Tusk', '@elontusk2', 'elon-tusk-t2'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-1000000000b3', 'reserved', 'Dr', 'John Vervaeke', '@vervaeke', 'john-vervaeke-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-1000000000b4', 'reserved', 'อันโดรเมด้า', 'ชุน', '@chenrcj', 'chun-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-1000000000b5', 'reserved', 'Dr', NULL, '@onlyhonorific', 'dr-t1');
SELECT is(public.ensure_nomination_alias('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-1000000000b1'),
  'elon-tusk-on-lex-fridman', 'first-name collision steps to the full name');
SELECT is(public.ensure_nomination_alias('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-1000000000b2'),
  'elon-tusk-on-lex-fridman-2', 'full-name collision steps to a number');
SELECT is(public.ensure_nomination_alias('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-1000000000b3'),
  'john-on-lex-fridman', 'an honorific is not a first name');
SELECT is(public.ensure_nomination_alias('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-1000000000b4'),
  'chenrcj-on-lex-fridman', 'a name with no Latin letters falls back to the handle');
SELECT is(public.ensure_nomination_alias('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-1000000000b5'),
  'onlyhonorific-on-lex-fridman', 'a name that is only an honorific falls back to the handle');

-- An admin alias holds its name: Marc on Lex cannot take "marc-on-lex-fridman".
INSERT INTO public.url_aliases (alias, entity_type, podcast_id, source)
VALUES ('marc-on-lex-fridman', 'podcast', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'admin');
SELECT is(public.ensure_nomination_alias('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000004'),
  'marc-andreessen-on-lex-fridman', 'an admin-held name is skipped, not taken');

-- Idempotent: the pair already has one, so it is returned, not re-minted.
SELECT is(public.ensure_nomination_alias('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000004'),
  'marc-andreessen-on-lex-fridman', 'ensure returns the existing auto alias');

-- ── Precedence (the view) ──────────────────────────────────────────────────
INSERT INTO public.url_aliases (alias, entity_type, podcast_id, profile_id, source, created_at)
VALUES ('saylor-campaign', 'nomination', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001', 'admin', now() - interval '1 day');
SELECT is(
  (SELECT alias FROM public.share_link_aliases WHERE entity_type = 'nomination' AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001' AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  'saylor-campaign', 'an enabled admin link wins over the auto alias');
UPDATE public.url_aliases SET disabled = true WHERE alias = 'saylor-campaign';
SELECT is(
  (SELECT alias FROM public.share_link_aliases WHERE entity_type = 'nomination' AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001' AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  'elon-on-lex-fridman', 'a disabled admin link hands the share back to the auto alias');

-- ── The trigger never fails a vote ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.ensure_nomination_alias(p_podcast_id uuid, p_profile_id uuid)
RETURNS text LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$;
SELECT lives_ok(
  $$INSERT INTO public.nomination_signatures (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001', 'Brave', 'Voter', 'brave@test.dlogos', 'allelo01', 1)$$,
  'a naming failure does not fail the vote');

-- ── The queue dedupes a NULL ref ───────────────────────────────────────────
INSERT INTO public.share_card_regen_queue (entity_type, podcast_id, reason) VALUES ('podcast', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'test');
SELECT throws_ok(
  $$INSERT INTO public.share_card_regen_queue (entity_type, podcast_id, reason) VALUES ('podcast', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'again')$$,
  '23505', NULL, 'a podcast row with a NULL profile_id is still unique');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: Write the migration**

Create `supabase/migrations/20260929100000_nomination_short_links.sql` (check the timestamp still sorts after `origin/develop`'s newest migration with `ls supabase/migrations | tail -1`; bump it if not):

```sql
-- Nomination short links (t202).
-- Spec: docs/superpowers/specs/2026-09-28-nomination-short-links-design.md
--
-- Every nomination gets one readable /d/<speaker>-on-<show> alias on its first
-- vote. The naming lives HERE because votes arrive from at least four writers
-- (the vote route, the OAuth callback, create_nomination_signature callers,
-- ops-runner's campaign activation, admin seeding) and only a trigger covers all
-- of them. The UNIQUE alias index decides collisions; the ladder below just
-- offers candidates in order.

-- ── 1. Who made the alias ──────────────────────────────────────────────────
ALTER TABLE public.url_aliases
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'admin';

DO $$ BEGIN
  ALTER TABLE public.url_aliases
    ADD CONSTRAINT url_aliases_source_check CHECK (source IN ('admin', 'auto'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- At most one auto alias per nomination: two first votes racing each other
-- cannot mint two.
CREATE UNIQUE INDEX IF NOT EXISTS url_aliases_one_auto_per_nomination
  ON public.url_aliases (podcast_id, profile_id)
  WHERE source = 'auto' AND entity_type = 'nomination';

-- ── 2. Naming ──────────────────────────────────────────────────────────────
-- Lowercase, accents folded, split on anything that is not a-z0-9.
CREATE OR REPLACE FUNCTION public.alias_tokens(p_text text)
RETURNS text[]
LANGUAGE sql STABLE
SET search_path = public, extensions, pg_catalog
AS $$
  SELECT coalesce(array_agg(t ORDER BY ord), '{}'::text[])
  FROM regexp_split_to_table(lower(unaccent(coalesce(p_text, ''))), '[^a-z0-9]+') WITH ORDINALITY AS s(t, ord)
  WHERE t <> '';
$$;

-- Whole words joined by '-', stopping before the one that would pass p_max.
CREATE OR REPLACE FUNCTION public.alias_join_capped(p_tokens text[], p_max int)
RETURNS text
LANGUAGE plpgsql IMMUTABLE
AS $$
DECLARE
  v text := '';
  t text;
BEGIN
  FOREACH t IN ARRAY coalesce(p_tokens, '{}'::text[]) LOOP
    IF v = '' THEN
      v := left(t, p_max);
      CONTINUE;
    END IF;
    EXIT WHEN length(v) + 1 + length(t) > p_max;
    v := v || '-' || t;
  END LOOP;
  RETURN v;
END;
$$;

-- The speaker half: first name and full name, honorifics dropped, falling back
-- through username, handle and slug when the name has no Latin letters.
CREATE OR REPLACE FUNCTION public.nomination_alias_speaker(p_profile_id uuid, OUT first_part text, OUT full_part text)
LANGUAGE plpgsql STABLE
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  r record;
  src text;
  toks text[];
  honorifics text[] := ARRAY['dr', 'mr', 'mrs', 'ms', 'sir', 'prof', 'professor', 'rev'];
BEGIN
  SELECT first_name, last_name, username, x_handle, slug INTO r FROM public.profiles WHERE id = p_profile_id;
  FOREACH src IN ARRAY ARRAY[
    trim(coalesce(r.first_name, '') || ' ' || coalesce(r.last_name, '')),
    coalesce(r.username, ''),
    replace(coalesce(r.x_handle, ''), '@', ''),
    regexp_replace(coalesce(r.slug, ''), '-[0-9a-f]{6}$', '')
  ] LOOP
    toks := ARRAY(
      SELECT t FROM unnest(public.alias_tokens(src)) WITH ORDINALITY AS u(t, o)
      WHERE NOT (t = ANY (honorifics)) ORDER BY o
    );
    EXIT WHEN cardinality(toks) > 0;
  END LOOP;
  IF cardinality(toks) = 0 THEN
    toks := ARRAY['guest'];
  END IF;
  first_part := left(toks[1], 28);
  full_part := public.alias_join_capped(toks, 28);
END;
$$;

-- The show half: cut at the first subtitle separator that has a word before it,
-- drop a leading article and a trailing generic word, whole words up to 20 chars,
-- then no trailing stopword.
CREATE OR REPLACE FUNCTION public.nomination_alias_show(p_podcast_id uuid)
RETURNS text
LANGUAGE plpgsql STABLE
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_name text;
  v_slug text;
  v_cut text;
  toks text[];
  kept text[];
  lead_words text[] := ARRAY['the', 'a', 'an'];
  trailing_generic text[] := ARRAY['podcast', 'pod', 'show'];
  trailing_stop text[] := ARRAY['of', 'and', 'the', 'a', 'an', 'with', 'on', 'in', 'for', 'to'];
BEGIN
  SELECT name, slug INTO v_name, v_slug FROM public.podcasts WHERE id = p_podcast_id;
  v_name := coalesce(v_name, '');
  v_cut := (regexp_match(v_name, '^\s*(\S.*?)\s*(?::|\||–|—|\s-\s|\(|\sw/\s|\swith\s)', 'i'))[1];
  toks := public.alias_tokens(coalesce(v_cut, v_name));
  WHILE cardinality(toks) > 1 AND toks[1] = ANY (lead_words) LOOP
    toks := toks[2:];
  END LOOP;
  IF cardinality(toks) > 1 AND toks[cardinality(toks)] = ANY (trailing_generic) THEN
    toks := toks[1:cardinality(toks) - 1];
  END IF;
  kept := string_to_array(public.alias_join_capped(toks, 20), '-');
  WHILE cardinality(kept) > 1 AND kept[cardinality(kept)] = ANY (trailing_stop) LOOP
    kept := kept[1:cardinality(kept) - 1];
  END LOOP;
  IF cardinality(kept) > 0 AND kept[1] <> '' THEN
    RETURN array_to_string(kept, '-');
  END IF;
  toks := public.alias_tokens(v_name);
  IF cardinality(toks) > 0 THEN RETURN left(toks[1], 20); END IF;
  toks := public.alias_tokens(regexp_replace(coalesce(v_slug, ''), '-[0-9a-f]{8}$', ''));
  IF cardinality(toks) > 0 THEN RETURN public.alias_join_capped(toks, 20); END IF;
  RETURN 'show';
END;
$$;

-- ── 3. Ensure ──────────────────────────────────────────────────────────────
-- Returns the pair's auto alias, minting it if it has none. Candidates are tried
-- shortest first; ON CONFLICT DO NOTHING against BOTH unique indexes (the alias,
-- and one-auto-per-nomination) is the collision check. A conflict on the second
-- index means a concurrent first vote won, so its alias is read back and returned.
CREATE OR REPLACE FUNCTION public.ensure_nomination_alias(p_podcast_id uuid, p_profile_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_existing text;
  v_inserted text;
  v_first text;
  v_full text;
  v_show text;
  v_candidate text;
  n int;
BEGIN
  IF p_podcast_id IS NULL OR p_profile_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT alias INTO v_existing FROM public.url_aliases
   WHERE source = 'auto' AND entity_type = 'nomination'
     AND podcast_id = p_podcast_id AND profile_id = p_profile_id;
  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.podcasts WHERE id = p_podcast_id)
     OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_profile_id) THEN
    RETURN NULL;
  END IF;

  SELECT s.first_part, s.full_part INTO v_first, v_full FROM public.nomination_alias_speaker(p_profile_id) AS s;
  v_show := public.nomination_alias_show(p_podcast_id);

  FOR n IN 0..100 LOOP
    CONTINUE WHEN n = 1 AND v_full = v_first;
    v_candidate := CASE
      WHEN n = 0 THEN v_first || '-on-' || v_show
      WHEN n = 1 THEN v_full || '-on-' || v_show
      WHEN n < 100 THEN v_full || '-on-' || v_show || '-' || n
      ELSE v_full || '-on-' || v_show || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6)
    END;

    v_inserted := NULL;
    INSERT INTO public.url_aliases (alias, entity_type, podcast_id, profile_id, source)
    VALUES (v_candidate, 'nomination', p_podcast_id, p_profile_id, 'auto')
    ON CONFLICT DO NOTHING
    RETURNING alias INTO v_inserted;
    IF v_inserted IS NOT NULL THEN
      RETURN v_inserted;
    END IF;

    SELECT alias INTO v_existing FROM public.url_aliases
     WHERE source = 'auto' AND entity_type = 'nomination'
       AND podcast_id = p_podcast_id AND profile_id = p_profile_id;
    IF v_existing IS NOT NULL THEN
      RETURN v_existing;
    END IF;
  END LOOP;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_nomination_alias(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_nomination_alias(uuid, uuid) TO service_role;

-- ── 4. The trigger: mint on the first vote, never fail the vote ────────────
CREATE OR REPLACE FUNCTION public.nomination_signatures_ensure_alias()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT DISTINCT i.podcast_id, i.nominee_profile_id
      FROM ins AS i
     WHERE i.podcast_id IS NOT NULL
       AND i.nominee_profile_id IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM public.url_aliases AS a
          WHERE a.source = 'auto' AND a.entity_type = 'nomination'
            AND a.podcast_id = i.podcast_id AND a.profile_id = i.nominee_profile_id
       )
  LOOP
    BEGIN
      PERFORM public.ensure_nomination_alias(r.podcast_id, r.nominee_profile_id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'nomination_signatures_ensure_alias: no alias for (%, %) (%): %',
        r.podcast_id, r.nominee_profile_id, SQLSTATE, SQLERRM;
    END;
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'nomination_signatures_ensure_alias: skipped for this statement (%): %', SQLSTATE, SQLERRM;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS nomination_signatures_ensure_alias ON public.nomination_signatures;
CREATE TRIGGER nomination_signatures_ensure_alias
  AFTER INSERT ON public.nomination_signatures
  REFERENCING NEW TABLE AS ins
  FOR EACH STATEMENT EXECUTE FUNCTION public.nomination_signatures_ensure_alias();

-- ── 5. The one share link per entity ───────────────────────────────────────
CREATE OR REPLACE VIEW public.share_link_aliases
WITH (security_invoker = true) AS
SELECT DISTINCT ON (entity_type, podcast_id, profile_id)
       entity_type, podcast_id, profile_id, alias, source
  FROM public.url_aliases
 WHERE NOT disabled
 ORDER BY entity_type, podcast_id, profile_id, (source = 'admin') DESC, created_at DESC, alias;

REVOKE ALL ON public.share_link_aliases FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.share_link_aliases TO service_role;

COMMENT ON VIEW public.share_link_aliases IS
  'The one share link per entity: the newest enabled admin alias, else the nomination''s auto alias. Every reader (share-links route, vote response, release re-render) uses this.';

-- ── 6. The regen queue ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.share_card_regen_queue (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('podcast', 'speaker', 'nomination')),
  podcast_id  uuid REFERENCES public.podcasts(id) ON DELETE CASCADE,
  profile_id  uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason      text NOT NULL,
  enqueued_at timestamptz NOT NULL DEFAULT now(),
  attempts    int NOT NULL DEFAULT 0,
  last_error  text,
  CONSTRAINT share_card_regen_queue_refs_match_type CHECK (
    (entity_type = 'podcast'    AND podcast_id IS NOT NULL AND profile_id IS NULL) OR
    (entity_type = 'speaker'    AND podcast_id IS NULL     AND profile_id IS NOT NULL) OR
    (entity_type = 'nomination' AND podcast_id IS NOT NULL AND profile_id IS NOT NULL)
  )
);

-- NULLS NOT DISTINCT: a podcast or speaker row carries one NULL ref, and a plain
-- unique index would let the same entity queue twice.
CREATE UNIQUE INDEX IF NOT EXISTS share_card_regen_queue_entity
  ON public.share_card_regen_queue (entity_type, podcast_id, profile_id) NULLS NOT DISTINCT;

REVOKE ALL ON public.share_card_regen_queue FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.share_card_regen_queue TO service_role;

COMMENT ON TABLE public.share_card_regen_queue IS
  'Entities whose stored share cards may print the wrong link. Filled by this migration and by the admin links route; drained by scripts/share-cards/regen-queued.ts after each deploy.';

-- ── 7. Backfill ────────────────────────────────────────────────────────────
-- Most-voted first, so the most-supported nominations get the plainest names.
DO $$
DECLARE
  r record;
  n int := 0;
BEGIN
  FOR r IN
    SELECT podcast_id, nominee_profile_id
      FROM public.nomination_signatures
     WHERE podcast_id IS NOT NULL AND nominee_profile_id IS NOT NULL
     GROUP BY podcast_id, nominee_profile_id
     ORDER BY count(*) DESC, min(created_at) ASC
  LOOP
    PERFORM public.ensure_nomination_alias(r.podcast_id, r.nominee_profile_id);
    n := n + 1;
  END LOOP;
  RAISE NOTICE 'nomination short links: ensured % nominations', n;
END $$;

INSERT INTO public.share_card_regen_queue (entity_type, podcast_id, profile_id, reason)
SELECT DISTINCT 'nomination', podcast_id, nominee_profile_id, 'short-links backfill'
  FROM public.nomination_signatures
 WHERE podcast_id IS NOT NULL AND nominee_profile_id IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO public.share_card_regen_queue (entity_type, podcast_id, profile_id, reason)
SELECT DISTINCT entity_type, podcast_id, profile_id, 'short-links backfill'
  FROM public.url_aliases
 WHERE source = 'admin' AND NOT disabled AND entity_type IN ('podcast', 'speaker')
ON CONFLICT DO NOTHING;
```

- [ ] **Step 3: Static checks (no database)**

Run: `grep -c "SELECT is(\|SELECT ok(\|SELECT has_\|SELECT lives_ok(\|SELECT throws_ok(" supabase/tests/database/admin-hub/nomination_short_links.test.sql`
Expected: `25`, matching `plan(25)`. If you add or remove an assertion, update `plan(N)`.

The pgTAP run itself happens in Task 11 on the PR's Supabase preview branch, AFTER @arnob reviews the migration (n13). Do not run it anywhere before that.

- [ ] **Step 4: Commit, then check migration order**

```bash
git add supabase/migrations/20260929100000_nomination_short_links.sql supabase/tests/database/admin-hub/nomination_short_links.test.sql
git commit -m "feat(short-links): auto alias per nomination, share-link view, regen queue, backfill"
npm run migrations:check-order
```
Expected: the check names the new file and passes (it reads committed trees, g103).

---

### Task 2: The printed link on share cards

**Files:**
- Modify: `lib/canvas-share/candidates/types.ts` (`CardCta`)
- Modify: `lib/canvas-share/candidates/copy.ts` (`resolveCta`, add `resolveSiteLabel`, `fitSiteLabel`)
- Modify: `lib/canvas-share/candidates/draw-shared.ts` (`drawFooterCta`, `drawFooter`, `drawStackedFooter`)
- Modify: `lib/canvas-share/candidates/draw-podcast-print.ts` (podium footer)
- Modify: `lib/canvas-share/candidates/fromGenerateOpts.ts` (`CardCtaSource`, `ctaFromOpts`, `applyOverridesToCandidate`)
- Test: `lib/canvas-share/candidates/__tests__/siteLabel.test.ts` (create)
- Test: `lib/canvas-share/__tests__/applyOverridesToCandidate.test.ts` (extend)

**Interfaces:**
- Produces:
  - `CardCta { label: string; style?: CtaStyle; align?: CtaAlign; siteLabel?: string | null }` (`style` becomes optional)
  - `resolveSiteLabel(cta: CardCta | null | undefined): string`
  - `fitSiteLabel(label: string, measure: (text: string) => number, maxWidth: number): string`
  - `CardCtaSource.siteLabel?: string | null`
  - `applyOverridesToCandidate(item, overrides, extra?: { siteLabel?: string | null }): AppliedCandidate`
  - `drawFooterCta(...)` now returns `number | null` (the drawn button's right edge, null when no button)

- [ ] **Step 1: Write the failing tests**

Create `lib/canvas-share/candidates/__tests__/siteLabel.test.ts`:

```ts
/**
 * The printed link: `dlogos.xyz/d/<alias>` where the card used to print
 * `dlogos.xyz`, falling back to the plain domain when it does not fit.
 */
import fs from "fs";
import path from "path";
import { SITE_LABEL, fitSiteLabel, resolveCta, resolveSiteLabel } from "../copy";
import { ctaFromOpts } from "../fromGenerateOpts";

const perChar = (px: number) => (text: string) => text.length * px;

describe("resolveSiteLabel", () => {
  it("prints the domain when the card carries no link", () => {
    expect(resolveSiteLabel(null)).toBe(SITE_LABEL);
    expect(resolveSiteLabel({ label: "" })).toBe(SITE_LABEL);
    expect(resolveSiteLabel({ label: "", siteLabel: "   " })).toBe(SITE_LABEL);
  });
  it("prints the link when there is one", () => {
    expect(resolveSiteLabel({ label: "", siteLabel: "dlogos.xyz/d/michael-on-lex-fridman" })).toBe(
      "dlogos.xyz/d/michael-on-lex-fridman",
    );
  });
});

describe("fitSiteLabel", () => {
  it("keeps a label that fits", () => {
    expect(fitSiteLabel("dlogos.xyz/d/sam-on-dwarkesh", perChar(10), 400)).toBe("dlogos.xyz/d/sam-on-dwarkesh");
  });
  it("falls back to the domain when a 60-char admin alias would run into the button", () => {
    const long = `dlogos.xyz/d/${"a".repeat(60)}`;
    expect(fitSiteLabel(long, perChar(11), 700)).toBe(SITE_LABEL);
  });
  it("falls back when there is no room at all", () => {
    expect(fitSiteLabel("dlogos.xyz/d/x-on-y", perChar(10), 0)).toBe(SITE_LABEL);
  });
});

describe("a link-only CTA leaves the button alone", () => {
  it("keeps the family's own label, style and alignment", () => {
    const cta = ctaFromOpts({ siteLabel: "dlogos.xyz/d/x-on-y" });
    expect(cta).toEqual({ label: "", siteLabel: "dlogos.xyz/d/x-on-y" });
    expect(resolveCta(cta, "Vote", "none", "center")).toEqual({ label: "Vote", style: "none", align: "center" });
  });
  it("carries the link beside an admin's own CTA", () => {
    expect(ctaFromOpts({ ctaLabel: "Back this", siteLabel: "dlogos.xyz/d/x-on-y" })).toEqual({
      label: "Back this",
      style: "primary",
      siteLabel: "dlogos.xyz/d/x-on-y",
    });
  });
  it("is undefined when there is nothing at all", () => {
    expect(ctaFromOpts({})).toBeUndefined();
  });
});

describe("no draw site prints the bare domain constant", () => {
  it("every site label goes through resolveSiteLabel", () => {
    for (const file of ["draw-shared.ts", "draw-podcast-print.ts"]) {
      const src = fs.readFileSync(path.join(__dirname, "..", file), "utf-8");
      expect(src).not.toMatch(/drawSiteLabel\(ctx, p, SITE_LABEL/);
      expect(src).not.toMatch(/measureText\(SITE_LABEL\)/);
    }
  });
});
```

Append to `lib/canvas-share/__tests__/applyOverridesToCandidate.test.ts` (inside the existing `describe`):

```ts
  it("puts the share link on the card even when there are no overrides", () => {
    const { item } = applyOverridesToCandidate(NOMINATION, null, { siteLabel: "dlogos.xyz/d/michael-on-joe-rogan-experience" });
    expect(item).not.toBe(NOMINATION);
    expect((item.data as { cta?: unknown }).cta).toEqual({ label: "", siteLabel: "dlogos.xyz/d/michael-on-joe-rogan-experience" });
  });

  it("returns the item untouched when the link is absent too", () => {
    const { item } = applyOverridesToCandidate(NOMINATION, {}, { siteLabel: null });
    expect(item).toBe(NOMINATION);
  });
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx jest --testPathPatterns 'lib/canvas-share/(candidates/__tests__/siteLabel|__tests__/applyOverridesToCandidate)'`
Expected: FAIL (`fitSiteLabel` / `resolveSiteLabel` not exported; `siteLabel` ignored).

- [ ] **Step 3: Implement**

`lib/canvas-share/candidates/types.ts`, `CardCta`:

```ts
export interface CardCta {
  label: string;
  /**
   * Absent keeps the family's own default style (`resolveCta`). Optional so a
   * CTA can carry only the printed link without turning a family's "none" or
   * "gold" default into a primary button.
   */
  style?: CtaStyle;
  align?: CtaAlign;
  /**
   * The link printed in the footer instead of `dlogos.xyz` (the entity's share
   * link, `dlogos.xyz/d/<alias>`). Drawn text on a JPEG, not a hyperlink. Absent
   * keeps `SITE_LABEL`; `fitSiteLabel` falls back to it when it does not fit.
   */
  siteLabel?: string | null;
}
```

`lib/canvas-share/candidates/copy.ts`: in `resolveCta` replace the final return with

```ts
  return { label: label || defaultLabel, style: cta.style ?? defaultStyle, align: cta.align ?? defaultAlign };
```

and add below it:

```ts
/**
 * What the footer prints: the card's share link when it carries one, else the
 * domain. Every draw site goes through this (pinned by siteLabel.test.ts), so a
 * link cannot reach one family's footer and miss another's.
 */
export function resolveSiteLabel(cta: CardCta | null | undefined): string {
  const custom = cta?.siteLabel ? normalizeCtaLabel(cta.siteLabel) : "";
  return custom || SITE_LABEL;
}

/**
 * The label if it fits the room the footer has, else the domain. A shrunk URL
 * nobody can read is worse than the plain domain, so this never scales text.
 */
export function fitSiteLabel(label: string, measure: (text: string) => number, maxWidth: number): string {
  if (label === SITE_LABEL) return label;
  return maxWidth > 0 && measure(label) <= maxWidth ? label : SITE_LABEL;
}
```

`lib/canvas-share/candidates/draw-shared.ts`:
- import `fitSiteLabel, resolveSiteLabel` from `./copy` (drop `SITE_LABEL` from that import if nothing else uses it).
- add near `drawSiteLabel`:

```ts
/** The footer label's type, shared by the draw and the fit check. */
const SITE_LABEL_FONT = { size: 20, weight: 500, letterSpacing: 0.4 } as const;
/** Clear space between the button's right edge and the label's left edge. */
export const SITE_LABEL_GAP = 32;

/** The label the right-aligned footer can hold, given where the button ends. */
export function footerSiteLabel(ctx: CanvasRenderingContext2D, cta: CardCta | null | undefined, leftEdge: number): string {
  const room = W - PAD_X - leftEdge - SITE_LABEL_GAP;
  return fitSiteLabel(resolveSiteLabel(cta), (t) => measureOne(ctx, t, SITE_LABEL_FONT), room);
}
```

- in `drawSiteLabel`, build the font from `SITE_LABEL_FONT`: `const font = { ...SITE_LABEL_FONT, color: p.mutedText, align: "right" as const };`
- `drawFooterCta` returns the right edge:

```ts
): number | null {
  const resolved = resolveCta(cta, defaultLabel, defaultStyle, defaultAlign);
  if (resolved.style === "none") return null;
  const centred = resolved.align === "center";
  const x = centred ? W / 2 : place?.leftX ?? PAD_X;
  const w = drawCta(ctx, p, {
    label: resolved.label,
    style: resolved.style,
    x,
    y: place?.y ?? FOOTER_TOP,
    size: place?.size ?? 26,
    height: place?.height ?? CTA_H,
    align: centred ? "center" : "left",
    pill: place?.pill,
    minWidth: place?.minWidth,
  });
  return centred ? x + w / 2 : x + w;
}
```

- `drawFooter`:

```ts
  const ctaRight = drawFooterCta(ctx, p, defaultLabel, cta, defaultStyle, defaultAlign);
  const label = footerSiteLabel(ctx, cta, ctaRight ?? PAD_X);
  drawSiteLabel(ctx, p, label, W - PAD_X, FOOTER_TOP + CTA_H / 2 + 7, { halo: opts?.haloSiteLabel });
```

- `drawStackedFooter`: after `const spacing = …`, add

```ts
  // Centred between two 56px hairlines 14px off the label, inside the page gutters.
  const room = W - 2 * (PAD_X + 14 + 56);
  const label = fitSiteLabel(resolveSiteLabel(cta), (t) => measureOne(ctx, t, { size, weight: 500, letterSpacing: spacing }), room);
```

  and replace the three `SITE_LABEL` uses below it (`ctx.measureText(SITE_LABEL)`, `measureOne(ctx, SITE_LABEL, …)`, `drawLine(ctx, SITE_LABEL, …)`) with `label`.

`lib/canvas-share/candidates/draw-podcast-print.ts`, podium footer (the `drawSiteLabel(ctx, p, SITE_LABEL, …)` line before `drawFooterCta(ctx, p, CTA_VOTE, d.cta, "gold", "center")`):

```ts
  // The label shares the paper right of the third plinth, so that is its room.
  const plinthsRight = Math.max(...stands.map((s) => s.x + PODIUM_PLINTH_W));
  drawSiteLabel(ctx, p, footerSiteLabel(ctx, d.cta, plinthsRight), W - PAD_X, FOOTER_TOP + CTA_H / 2 + 7);
```

(import `footerSiteLabel` from `./draw-shared`; drop `SITE_LABEL` from its imports if now unused).

`lib/canvas-share/candidates/fromGenerateOpts.ts`:

```ts
export interface CardCtaSource {
  ctaLabel?: string;
  ctaStyle?: ShareCtaStyle | "";
  ctaAlign?: ShareCtaAlign | "";
  /** The entity's share link as printed (`dlogos.xyz/d/<alias>`), resolved by the mint path. */
  siteLabel?: string | null;
}

export function ctaFromOpts(opts: CardCtaSource): CardCta | undefined {
  const label = opts.ctaLabel?.trim() ?? "";
  const style = opts.ctaStyle || undefined;
  const align = opts.ctaAlign || undefined;
  const siteLabel = opts.siteLabel?.trim() || undefined;
  if (!label && !style && !align) return siteLabel ? { label: "", siteLabel } : undefined;
  return { label, style: style ?? "primary", ...(align ? { align } : null), ...(siteLabel ? { siteLabel } : null) };
}
```

In `applyOverridesToCandidate`, change the signature and the CTA line:

```ts
export function applyOverridesToCandidate(
  item: CandidateData,
  overrides: ShareOverrides | null | undefined,
  extra?: { siteLabel?: string | null },
): AppliedCandidate {
  const resolved = resolveEffectiveShareImages<RawShareImages>({}, overrides);
  const renderOptions: RenderOptions = { backgroundUrl: resolved.backgroundUrl || null };
  const person = resolved.guestImageUrl ? resolvePersonImage(resolved.guestImageUrl) : null;
  const show = resolved.podcastImageUrl ? resolveShowImage(resolved.podcastImageUrl) : null;
  const cta = ctaFromOpts({ ...resolved, siteLabel: extra?.siteLabel }) ?? null;
```

(the rest of the function is unchanged; its early return already keys on `cta`).

- [ ] **Step 4: Run the tests**

Run: `npx jest --testPathPatterns 'lib/canvas-share'`
Expected: PASS, including the existing `cta.test.ts` source scan (the draw files still end in `drawFooter(ctx, p, …, d.cta…)` / `drawStackedFooter(ctx, p, …, d.cta, {`).

- [ ] **Step 5: Typecheck and commit**

Run: `npx tsc --noEmit -p .` (expect 0 errors). Then:

```bash
git add lib/canvas-share
git commit -m "feat(share-cards): print the entity's share link in the footer, fall back to dlogos.xyz"
```

---

### Task 3: Share-link helpers and the batched read route

**Files:**
- Create: `lib/urlAliases/shareLink.ts`
- Create: `lib/urlAliases/resolveShareRefs.ts`
- Create: `pages/api/v2/share-links.ts`
- Modify: `mocks/demo/fixtures/index.ts` (fixtures for `share_link_aliases`, `share_card_regen_queue`)
- Test: `lib/urlAliases/__tests__/shareLink.test.ts` (create)
- Test: `__tests__/pages/api/v2/share-links.test.ts` (create)

**Interfaces:**
- Consumes: view `share_link_aliases` (Task 1); `ShareEntityRef` from `lib/share-templates/effectiveImages.ts`; `SITE_LABEL` from `lib/canvas-share/candidates/copy.ts`.
- Produces:
  - `interface ShareLink { alias: string; url: string; label: string }`
  - `shareLinkLabel(alias: string): string` → `"dlogos.xyz/d/<alias>"`
  - `shareLinkFromAlias(alias: string, origin?: string): ShareLink`
  - `shareLinkKey(ref: ShareEntityRef): string | null` (`"<kind>~<podcast>~<profile>"`, lowercase)
  - `parseShareLinkKey(key: string): ShareEntityRef | null`
  - `shortShareUrl(url: string, alias: string, kind: ShareEntityRef["kind"]): string`
  - `GET /api/v2/share-links?refs=<key>,…[&fresh=1]` → `data: { links: Record<key, ShareLink | null> }`
  - `resolveShareRefs(client, refs): Promise<Map<string, { podcastId: string | null; profileId: string | null }>>` keyed by `shareLinkKey`

- [ ] **Step 1: Write the failing tests**

Create `lib/urlAliases/__tests__/shareLink.test.ts`:

```ts
import { parseShareLinkKey, shareLinkFromAlias, shareLinkKey, shareLinkLabel, shortShareUrl } from "../shareLink";

describe("shareLinkLabel / shareLinkFromAlias", () => {
  it("prints without a scheme, like the domain it replaces", () => {
    expect(shareLinkLabel("michael-on-lex-fridman")).toBe("dlogos.xyz/d/michael-on-lex-fridman");
  });
  it("builds the absolute URL from the origin", () => {
    expect(shareLinkFromAlias("x-on-y", "https://testnet.dlogos.xyz")).toEqual({
      alias: "x-on-y",
      url: "https://testnet.dlogos.xyz/d/x-on-y",
      label: "dlogos.xyz/d/x-on-y",
    });
  });
});

describe("shareLinkKey", () => {
  it("round-trips and lowercases", () => {
    const key = shareLinkKey({ kind: "nomination", podcast: "ABC-uuid", profile: "@Saylor" });
    expect(key).toBe("nomination~abc-uuid~@saylor");
    expect(parseShareLinkKey(key!)).toEqual({ kind: "nomination", podcast: "abc-uuid", profile: "@saylor" });
  });
  it("refuses a ref that is incomplete for its kind", () => {
    expect(shareLinkKey({ kind: "nomination", podcast: "p" })).toBeNull();
    expect(shareLinkKey({ kind: "podcast", podcast: "  " })).toBeNull();
    expect(shareLinkKey({ kind: "speaker", profile: "s" })).toBe("speaker~~s");
  });
  it("rejects a malformed key", () => {
    expect(parseShareLinkKey("nomination~p")).toBeNull();
    expect(parseShareLinkKey("episode~p~q")).toBeNull();
  });
});

describe("shortShareUrl", () => {
  const nom = "https://dlogos.xyz/podcasts/the-joe-rogan-experience-684639a4/guests/michael-saylor-62a357";
  it("rewrites the nomination page and keeps the query", () => {
    expect(shortShareUrl(`${nom}?ref=abc&t=gc`, "michael-on-joe-rogan-experience", "nomination")).toBe(
      "https://dlogos.xyz/d/michael-on-joe-rogan-experience?ref=abc&t=gc",
    );
  });
  it("accepts a trailing slash", () => {
    expect(shortShareUrl(`${nom}/`, "a-on-b", "nomination")).toBe("https://dlogos.xyz/d/a-on-b");
  });
  it("leaves a sub-page alone", () => {
    expect(shortShareUrl(`${nom}/voices`, "a-on-b", "nomination")).toBe(`${nom}/voices`);
  });
  it("only rewrites the kind it was asked about", () => {
    expect(shortShareUrl(nom, "a-on-b", "podcast")).toBe(nom);
    expect(shortShareUrl("https://dlogos.xyz/podcasts/jre", "jre", "podcast")).toBe("https://dlogos.xyz/d/jre");
    expect(shortShareUrl("https://dlogos.xyz/profiles/saylor", "saylor", "speaker")).toBe("https://dlogos.xyz/d/saylor");
  });
  it("keeps the caller's origin (testnet links stay on testnet)", () => {
    expect(shortShareUrl("https://testnet.dlogos.xyz/podcasts/p/guests/g", "g-on-p", "nomination")).toBe(
      "https://testnet.dlogos.xyz/d/g-on-p",
    );
  });
  it("leaves a relative or unparseable URL alone", () => {
    expect(shortShareUrl("/podcasts/p/guests/g", "g-on-p", "nomination")).toBe("/podcasts/p/guests/g");
  });
});
```

Create `__tests__/pages/api/v2/share-links.test.ts`:

```ts
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/pages/api/v2/share-links";

jest.mock("@/utils/apiSecurity", () => ({ withPublicReadApi: jest.fn(async () => ({ success: true })) }));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: jest.fn() }));
jest.mock("@/lib/urlAliases/resolveShareRefs", () => ({ resolveShareRefs: jest.fn() }));
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { resolveShareRefs } from "@/lib/urlAliases/resolveShareRefs";

const POD = "10000000-0000-4000-8000-000000000001";
const PRO = "20000000-0000-4000-8000-000000000002";
const NOM_KEY = `nomination~${POD}~@saylor`;

/** A chain that records filters and resolves with `rows` for the view. */
function client(rows: unknown[], error: unknown = null) {
  const b: Record<string, jest.Mock> = {} as never;
  for (const m of ["select", "eq", "in"]) b[m] = jest.fn(() => b);
  (b as unknown as { then: unknown }).then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: rows, error }).then(resolve);
  return { from: jest.fn(() => b), builder: b };
}

async function call(query: Record<string, string>) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET", query });
  await handler(req, res);
  return res;
}

beforeEach(() => {
  (resolveShareRefs as jest.Mock).mockResolvedValue(new Map([[NOM_KEY, { podcastId: POD, profileId: PRO }]]));
});

it("answers the winning alias per key", async () => {
  (createBackendServiceRoleClient as jest.Mock).mockReturnValue(
    client([{ entity_type: "nomination", podcast_id: POD, profile_id: PRO, alias: "michael-on-joe-rogan-experience" }]),
  );
  const res = await call({ refs: NOM_KEY });
  expect(res._getStatusCode()).toBe(200);
  expect(res._getJSONData().data.links[NOM_KEY]).toEqual({
    alias: "michael-on-joe-rogan-experience",
    url: "https://dlogos.xyz/d/michael-on-joe-rogan-experience",
    label: "dlogos.xyz/d/michael-on-joe-rogan-experience",
  });
  expect(res.getHeader("Cache-Control")).toBe("public, s-maxage=60, stale-while-revalidate=300");
});

it("answers null for a key with no link, and no-store when asked for a fresh read", async () => {
  (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client([]));
  const res = await call({ refs: NOM_KEY, fresh: "1" });
  expect(res._getJSONData().data.links[NOM_KEY]).toBeNull();
  expect(res.getHeader("Cache-Control")).toBe("no-store");
});

it("rejects a request with no usable ref", async () => {
  const res = await call({ refs: "nope" });
  expect(res._getStatusCode()).toBe(400);
  expect(res._getJSONData()).toMatchObject({ success: false, error: "bad_request" });
});

it("rejects more than 50 refs", async () => {
  const refs = Array.from({ length: 51 }, (_, i) => `podcast~p${i}~`).join(",");
  const res = await call({ refs });
  expect(res._getStatusCode()).toBe(400);
});

it("does not leak a driver error", async () => {
  (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client([], { message: "relation does not exist" }));
  const res = await call({ refs: NOM_KEY });
  expect(res._getStatusCode()).toBe(500);
  expect(JSON.stringify(res._getJSONData())).not.toContain("relation");
});
```

- [ ] **Step 2: Run to see them fail**

Run: `npx jest --testPathPatterns '(lib/urlAliases|pages/api/v2/share-links)'`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement the helpers**

Create `lib/urlAliases/shareLink.ts`:

```ts
// lib/urlAliases/shareLink.ts
//
// The share link: the one /d/<alias> an entity is shared with (view
// `share_link_aliases`: newest enabled admin alias, else the nomination's auto
// alias). Pure helpers only; the read lives in shareLinkClient.ts.

import { SITE_LABEL } from "@/lib/canvas-share/candidates/copy";
import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";

export interface ShareLink {
  alias: string;
  /** Absolute URL on the origin the link was built for. */
  url: string;
  /** What a share card prints: `dlogos.xyz/d/<alias>`. */
  label: string;
}

export type ShareLinkKind = ShareEntityRef["kind"];
const KINDS: readonly ShareLinkKind[] = ["nomination", "podcast", "speaker"];

export const DEFAULT_SHARE_ORIGIN = "https://dlogos.xyz";

export function shareLinkLabel(alias: string): string {
  return `${SITE_LABEL}/d/${alias}`;
}

export function shareLinkFromAlias(alias: string, origin: string = DEFAULT_SHARE_ORIGIN): ShareLink {
  return { alias, url: `${origin}/d/${alias}`, label: shareLinkLabel(alias) };
}

const norm = (v?: string | null): string => (v ?? "").trim().toLowerCase();

/** A cache/request key for a ref, or null when the ref lacks what its kind needs. */
export function shareLinkKey(ref: ShareEntityRef): string | null {
  const podcast = norm(ref.podcast);
  const profile = norm(ref.profile);
  if (ref.kind === "nomination" && (!podcast || !profile)) return null;
  if (ref.kind === "podcast" && !podcast) return null;
  if (ref.kind === "speaker" && !profile) return null;
  return `${ref.kind}~${ref.kind === "speaker" ? "" : podcast}~${ref.kind === "podcast" ? "" : profile}`;
}

export function parseShareLinkKey(key: string): ShareEntityRef | null {
  const parts = key.split("~");
  if (parts.length !== 3) return null;
  const [kind, podcast, profile] = parts as [ShareLinkKind, string, string];
  if (!KINDS.includes(kind)) return null;
  const ref: ShareEntityRef = { kind, podcast: podcast || null, profile: profile || null };
  return shareLinkKey(ref) === key ? ref : null;
}

/** The entity's own page, per kind. Sub-pages (`/voices`, `/share`) are never rewritten. */
const ROOT_PAGE: Record<ShareLinkKind, RegExp> = {
  nomination: /^\/podcasts\/[^/]+\/guests\/[^/]+\/?$/,
  podcast: /^\/podcasts\/[^/]+\/?$/,
  speaker: /^\/profiles\/[^/]+\/?$/,
};

/**
 * `https://dlogos.xyz/podcasts/<p>/guests/<g>?ref=x` → `https://dlogos.xyz/d/<alias>?ref=x`.
 * The query survives because `/d/` passes it through its 307. Anything that is not
 * the entity's own page comes back unchanged.
 */
export function shortShareUrl(url: string, alias: string, kind: ShareLinkKind): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (!ROOT_PAGE[kind].test(parsed.pathname)) return url;
  return `${parsed.origin}/d/${alias}${parsed.search}${parsed.hash}`;
}
```

Create `lib/urlAliases/resolveShareRefs.ts`:

```ts
// lib/urlAliases/resolveShareRefs.ts
//
// Batched ref → id resolution for the share-links route. A ref names a podcast
// by uuid or slug and a profile by uuid, slug or @handle; slug is tried BEFORE
// handle for a bare string (g176: junk rows put slug-shaped values in x_handle).

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";
import { shareLinkKey } from "./shareLink";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ResolvedIds {
  podcastId: string | null;
  profileId: string | null;
}

async function idsBy(client: SupabaseClient, table: string, column: string, values: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!values.length) return out;
  const { data, error } = await client.from(table).select(`id, ${column}`).in(column, values);
  if (error) throw error;
  for (const row of (data ?? []) as Array<Record<string, string>>) out.set(String(row[column]).toLowerCase(), row.id);
  return out;
}

export async function resolveShareRefs(client: SupabaseClient, refs: ShareEntityRef[]): Promise<Map<string, ResolvedIds>> {
  const podcasts = refs.map((r) => r.podcast).filter((v): v is string => !!v);
  const profiles = refs.map((r) => r.profile).filter((v): v is string => !!v);

  const [podById, podBySlug, proById, proBySlug, proByHandle] = await Promise.all([
    idsBy(client, "podcasts", "id", podcasts.filter((v) => UUID_RE.test(v))),
    idsBy(client, "podcasts", "slug", podcasts.filter((v) => !UUID_RE.test(v))),
    idsBy(client, "profiles", "id", profiles.filter((v) => UUID_RE.test(v))),
    idsBy(client, "profiles", "slug", profiles.filter((v) => !UUID_RE.test(v) && !v.startsWith("@"))),
    idsBy(
      client,
      "profiles",
      "x_handle",
      profiles.filter((v) => !UUID_RE.test(v)).map((v) => `@${v.replace(/^@/, "")}`),
    ),
  ]);

  const podcastId = (v?: string | null) => (!v ? null : (UUID_RE.test(v) ? podById : podBySlug).get(v.toLowerCase()) ?? null);
  const profileId = (v?: string | null) => {
    if (!v) return null;
    if (UUID_RE.test(v)) return proById.get(v.toLowerCase()) ?? null;
    if (v.startsWith("@")) return proByHandle.get(v.toLowerCase()) ?? null;
    return proBySlug.get(v.toLowerCase()) ?? proByHandle.get(`@${v.toLowerCase()}`) ?? null;
  };

  const out = new Map<string, ResolvedIds>();
  for (const ref of refs) {
    const key = shareLinkKey(ref);
    if (key) out.set(key, { podcastId: podcastId(ref.podcast), profileId: profileId(ref.profile) });
  }
  return out;
}
```

- [ ] **Step 4: Implement the route**

Create `pages/api/v2/share-links.ts`:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { parseShareLinkKey, shareLinkFromAlias, shareLinkKey, type ShareLink } from "@/lib/urlAliases/shareLink";
import { resolveShareRefs } from "@/lib/urlAliases/resolveShareRefs";
import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";
import type { ApiResponse } from "@/types/api";

/**
 * GET /api/v2/share-links?refs=<kind~podcast~profile>,…[&fresh=1]
 *
 * The share link for each ref: the view `share_link_aliases` (newest enabled
 * admin alias, else the nomination's auto alias). PUBLIC because the answer is a
 * public URL and share buttons render for anonymous visitors. Service-role read:
 * the table and view are revoked from anon.
 *
 * BATCHED: every share button rendered in the same tick asks once
 * (`shareLinkClient.requestShareLink`), so a grid of cards is one call.
 *
 * `fresh=1` answers no-store. The card mint path asks fresh because it runs right
 * after an admin changed a link, and a CDN copy of the old answer would print the
 * old link on the new card.
 */
const MAX_REFS = 50;
const CACHED = "public, s-maxage=60, stale-while-revalidate=300";
const TAG = "[share-links GET]";

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v ?? "").trim();
}

interface ViewRow {
  entity_type: ShareEntityRef["kind"];
  podcast_id: string | null;
  profile_id: string | null;
  alias: string;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const security = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 240, windowMs: 60_000 },
  });
  if (!security || !("success" in security) || !security.success) return;

  const keys = Array.from(new Set(one(req.query.refs).split(",").map((k) => k.trim().toLowerCase()).filter(Boolean)));
  const refs = keys.map(parseShareLinkKey).filter((r): r is ShareEntityRef => r !== null);
  if (!refs.length || keys.length > MAX_REFS) {
    return res.status(400).json(errorResponse("bad_request", "Pick up to 50 pages to load share links for."));
  }

  try {
    const client = createBackendServiceRoleClient();
    const ids = await resolveShareRefs(client, refs);

    const want = (kind: ShareEntityRef["kind"]) =>
      refs.filter((r) => r.kind === kind).map((r) => ids.get(shareLinkKey(r)!)).filter((v) => v !== undefined);
    const noms = want("nomination").filter((v) => v!.podcastId && v!.profileId);
    const pods = want("podcast").filter((v) => v!.podcastId);
    const spks = want("speaker").filter((v) => v!.profileId);

    const reads: Array<PromiseLike<{ data: unknown; error: unknown }>> = [];
    if (noms.length)
      reads.push(
        client
          .from("share_link_aliases")
          .select("entity_type, podcast_id, profile_id, alias")
          .eq("entity_type", "nomination")
          .in("podcast_id", noms.map((v) => v!.podcastId!))
          .in("profile_id", noms.map((v) => v!.profileId!)),
      );
    if (pods.length)
      reads.push(
        client
          .from("share_link_aliases")
          .select("entity_type, podcast_id, profile_id, alias")
          .eq("entity_type", "podcast")
          .in("podcast_id", pods.map((v) => v!.podcastId!)),
      );
    if (spks.length)
      reads.push(
        client
          .from("share_link_aliases")
          .select("entity_type, podcast_id, profile_id, alias")
          .eq("entity_type", "speaker")
          .in("profile_id", spks.map((v) => v!.profileId!)),
      );

    const results = await Promise.all(reads);
    const rows: ViewRow[] = [];
    for (const r of results) {
      if (r.error) throw r.error;
      rows.push(...((r.data ?? []) as ViewRow[]));
    }

    const origin = process.env.NEXT_PUBLIC_SITE_URL || "https://dlogos.xyz";
    const links: Record<string, ShareLink | null> = {};
    for (const ref of refs) {
      const key = shareLinkKey(ref)!;
      const id = ids.get(key);
      const row = id
        ? rows.find(
            (w) =>
              w.entity_type === ref.kind &&
              (ref.kind === "speaker" || w.podcast_id === id.podcastId) &&
              (ref.kind === "podcast" || w.profile_id === id.profileId),
          )
        : undefined;
      links[key] = row ? shareLinkFromAlias(row.alias, origin) : null;
    }

    res.setHeader("Cache-Control", one(req.query.fresh) === "1" ? "no-store" : CACHED);
    return res.status(200).json(successResponse({ links }));
  } catch (error) {
    console.error(`${TAG} read failed:`, error);
    return res.status(500).json(errorResponse("read_failed", "Could not load share links right now."));
  }
}
```

Before using `NEXT_PUBLIC_SITE_URL`, run `grep -rn "NEXT_PUBLIC_SITE_URL\|export const SITE_URL" lib utils constants | head` and use the repo's existing site-origin constant if one exists (the NominationCard imports a `SITE_URL`); do not add a second one.

- [ ] **Step 5: Demo fixtures**

In `mocks/demo/fixtures/index.ts`, next to `url_aliases: []`:

```ts
  // The share-link view (/d/ precedence) and the card regen queue. Known and
  // empty: the demo journey shares canonical URLs and never re-renders stored cards.
  share_link_aliases: [],
  share_card_regen_queue: [],
```

- [ ] **Step 6: Run the tests**

Run: `npx jest --testPathPatterns '(lib/urlAliases|pages/api/v2/share-links|mocks/demo)'`
Expected: PASS (including `mocks/demo/.../coverage.test.ts`).

- [ ] **Step 7: Commit**

```bash
git add lib/urlAliases pages/api/v2/share-links.ts __tests__/pages/api/v2/share-links.test.ts mocks/demo/fixtures/index.ts
git commit -m "feat(short-links): share-link helpers and the batched public read"
```

---

### Task 4: One client cache for share links, and its hook

**Files:**
- Create: `lib/urlAliases/shareLinkClient.ts`
- Create: `hooks/useShareLink.ts`
- Test: `lib/urlAliases/__tests__/shareLinkClient.test.ts` (create)
- Test: `hooks/__tests__/useShareLink.test.tsx` (create)

**Interfaces:**
- Consumes: `shareLinkKey`, `parseShareLinkKey`, `ShareLink` (Task 3); `GET /api/v2/share-links`.
- Produces:
  - `requestShareLink(ref: ShareEntityRef): void` (batched, cached 60s)
  - `fetchShareLink(ref: ShareEntityRef): Promise<ShareLink | null>` (fresh; never throws)
  - `readShareLink(key: string): ShareLink | null | undefined` (undefined = unknown)
  - `primeShareLink(ref: ShareEntityRef, link: ShareLink | null): void`
  - `invalidateShareLinkCache(): void`
  - `subscribeShareLinks(listener: () => void): () => void`
  - `__resetShareLinkClient(): void` (tests only)
  - `useShareLink(ref: ShareEntityRef | null | undefined): ShareLink | null`

- [ ] **Step 1: Write the failing tests**

Create `lib/urlAliases/__tests__/shareLinkClient.test.ts`:

```ts
import {
  __resetShareLinkClient,
  fetchShareLink,
  invalidateShareLinkCache,
  primeShareLink,
  readShareLink,
  requestShareLink,
} from "../shareLinkClient";

const A = { kind: "nomination" as const, podcast: "p1", profile: "g1" };
const B = { kind: "nomination" as const, podcast: "p1", profile: "g2" };
const KEY_A = "nomination~p1~g1";
const KEY_B = "nomination~p1~g2";
const LINK = { alias: "g-on-p", url: "https://dlogos.xyz/d/g-on-p", label: "dlogos.xyz/d/g-on-p" };

function answer(links: Record<string, unknown>) {
  return { json: async () => ({ success: true, data: { links } }) };
}

beforeEach(() => {
  __resetShareLinkClient();
  jest.useFakeTimers();
  (global as unknown as { fetch: jest.Mock }).fetch = jest.fn(async () => answer({ [KEY_A]: LINK, [KEY_B]: null }));
});
afterEach(() => jest.useRealTimers());

it("batches every request in the same tick into one call", async () => {
  requestShareLink(A);
  requestShareLink(B);
  requestShareLink(A);
  await jest.runAllTimersAsync();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect((fetch as jest.Mock).mock.calls[0][0]).toBe(`/api/v2/share-links?refs=${encodeURIComponent(`${KEY_A},${KEY_B}`)}`);
  expect(readShareLink(KEY_A)).toEqual(LINK);
  expect(readShareLink(KEY_B)).toBeNull();
});

it("does not ask again while the answer is fresh", async () => {
  requestShareLink(A);
  await jest.runAllTimersAsync();
  requestShareLink(A);
  await jest.runAllTimersAsync();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("fetchShareLink always asks fresh and updates the cache", async () => {
  primeShareLink(A, null);
  await expect(fetchShareLink(A)).resolves.toEqual(LINK);
  expect((fetch as jest.Mock).mock.calls[0][0]).toContain("fresh=1");
  expect(readShareLink(KEY_A)).toEqual(LINK);
});

it("a failed read never throws and keeps what was known", async () => {
  (fetch as jest.Mock).mockRejectedValueOnce(new Error("offline"));
  primeShareLink(A, LINK);
  await expect(fetchShareLink(A)).resolves.toEqual(LINK);
  (fetch as jest.Mock).mockResolvedValueOnce({ json: async () => ({ success: false }) });
  requestShareLink(B);
  await jest.runAllTimersAsync();
  expect(readShareLink(KEY_B)).toBeUndefined();
});

it("invalidate forgets everything", () => {
  primeShareLink(A, LINK);
  invalidateShareLinkCache();
  expect(readShareLink(KEY_A)).toBeUndefined();
});
```

Create `hooks/__tests__/useShareLink.test.tsx`:

```tsx
import { act, renderHook } from "@testing-library/react";
import { useShareLink } from "@/hooks/useShareLink";
import { __resetShareLinkClient, primeShareLink } from "@/lib/urlAliases/shareLinkClient";

const REF = { kind: "nomination" as const, podcast: "p1", profile: "g1" };
const LINK = { alias: "g-on-p", url: "https://dlogos.xyz/d/g-on-p", label: "dlogos.xyz/d/g-on-p" };

beforeEach(() => {
  __resetShareLinkClient();
  (global as unknown as { fetch: jest.Mock }).fetch = jest.fn(async () => ({ json: async () => ({ success: true, data: { links: {} } }) }));
});

it("is null until known, then follows the cache", () => {
  const { result } = renderHook(() => useShareLink(REF));
  expect(result.current).toBeNull();
  act(() => primeShareLink(REF, LINK));
  expect(result.current).toEqual(LINK);
});

it("is null for no ref and asks for nothing", () => {
  const { result } = renderHook(() => useShareLink(null));
  expect(result.current).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run to see them fail**

Run: `npx jest --testPathPatterns '(shareLinkClient|useShareLink)'`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement the cache**

Create `lib/urlAliases/shareLinkClient.ts`:

```ts
// lib/urlAliases/shareLinkClient.ts
//
// ONE client-side cache of share links, read by `useShare` (the URL it shares)
// and by the card mint path (`withEntityOverrides` in lib/canvas-share/generate.ts,
// the link it prints). Module-level on purpose, like `fetchShareOverrides`: the
// mint path runs outside React and the vote chokepoint seeds it, so a React
// query cache would be a second copy of the same fact.

import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";
import { shareLinkKey, type ShareLink } from "./shareLink";

/** Matches the route's s-maxage, so a card grid is one request per minute at most. */
const TTL_MS = 60_000;
/** Long enough to gather every share button a render mounts. */
const BATCH_MS = 10;
const MAX_BATCH = 50;

interface Entry {
  at: number;
  link: ShareLink | null;
}

const store = new Map<string, Entry>();
const listeners = new Set<() => void>();
const pending = new Set<string>();
const inflight = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

function emit(): void {
  listeners.forEach((l) => l());
}

export function subscribeShareLinks(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The cached link, null when known to have none, undefined when not known. */
export function readShareLink(key: string): ShareLink | null | undefined {
  return store.get(key)?.link;
}

function put(key: string, link: ShareLink | null): void {
  store.set(key, { at: Date.now(), link });
}

export function primeShareLink(ref: ShareEntityRef, link: ShareLink | null): void {
  const key = shareLinkKey(ref);
  if (!key) return;
  put(key, link);
  emit();
}

export function invalidateShareLinkCache(): void {
  store.clear();
  emit();
}

async function fetchBatch(keys: string[], fresh: boolean): Promise<Record<string, ShareLink | null> | null> {
  const q = new URLSearchParams({ refs: keys.join(",") });
  if (fresh) q.set("fresh", "1");
  try {
    const res = await fetch(`/api/v2/share-links?${q.toString()}`);
    const json = (await res.json().catch(() => null)) as
      | { success?: boolean; data?: { links?: Record<string, ShareLink | null> } }
      | null;
    return json?.success && json.data?.links ? json.data.links : null;
  } catch {
    return null;
  }
}

function flush(): void {
  timer = null;
  const keys = Array.from(pending);
  pending.clear();
  for (let i = 0; i < keys.length; i += MAX_BATCH) {
    const chunk = keys.slice(i, i + MAX_BATCH);
    chunk.forEach((k) => inflight.add(k));
    void fetchBatch(chunk, false).then((links) => {
      chunk.forEach((k) => inflight.delete(k));
      // A failed read caches nothing: the next render asks again.
      if (!links) return;
      chunk.forEach((k) => put(k, links[k] ?? null));
      emit();
    });
  }
}

/** Ask for a ref's link; coalesced with every other ask in the same tick. */
export function requestShareLink(ref: ShareEntityRef): void {
  if (typeof window === "undefined") return;
  const key = shareLinkKey(ref);
  if (!key || pending.has(key) || inflight.has(key)) return;
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return;
  pending.add(key);
  if (!timer) timer = setTimeout(flush, BATCH_MS);
}

/**
 * The mint path's read: always fresh (an admin may have just changed the link),
 * never throws. A failed read answers what was already known, else null, and the
 * card then prints `dlogos.xyz`.
 */
export async function fetchShareLink(ref: ShareEntityRef): Promise<ShareLink | null> {
  if (typeof window === "undefined") return null;
  const key = shareLinkKey(ref);
  if (!key) return null;
  const links = await fetchBatch([key], true);
  if (!links) return readShareLink(key) ?? null;
  const link = links[key] ?? null;
  put(key, link);
  emit();
  return link;
}

export function __resetShareLinkClient(): void {
  store.clear();
  pending.clear();
  inflight.clear();
  if (timer) clearTimeout(timer);
  timer = null;
}
```

- [ ] **Step 4: Implement the hook**

Create `hooks/useShareLink.ts`:

```ts
import { useEffect, useSyncExternalStore } from "react";
import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";
import { parseShareLinkKey, shareLinkKey, type ShareLink } from "@/lib/urlAliases/shareLink";
import { readShareLink, requestShareLink, subscribeShareLinks } from "@/lib/urlAliases/shareLinkClient";

/**
 * The entity's share link (`/d/<alias>`), or null while unknown or when it has
 * none. Works on any route, providers or not. Callers fall back to the page's own
 * URL on null, so a slow or failed read never blocks a share.
 */
export function useShareLink(ref: ShareEntityRef | null | undefined): ShareLink | null {
  const key = ref ? shareLinkKey(ref) : null;
  const link = useSyncExternalStore(
    subscribeShareLinks,
    () => (key ? readShareLink(key) ?? null : null),
    () => null,
  );
  useEffect(() => {
    const parsed = key ? parseShareLinkKey(key) : null;
    if (parsed) requestShareLink(parsed);
  }, [key]);
  return link;
}
```

- [ ] **Step 5: Run the tests**

Run: `npx jest --testPathPatterns '(shareLinkClient|useShareLink)'`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/urlAliases/shareLinkClient.ts lib/urlAliases/__tests__/shareLinkClient.test.ts hooks/useShareLink.ts hooks/__tests__/useShareLink.test.tsx
git commit -m "feat(short-links): one client cache for share links, batched, with a hook"
```

---

### Task 5: Every share sends the short link

**Files:**
- Modify: `hooks/useShare.ts`
- Modify: `docs/analytics-events.md` (`share_v1:` section)
- Test: `hooks/__tests__/useShare.test.ts` (extend)

**Interfaces:**
- Consumes: `useShareLink` (Task 4), `shortShareUrl` (Task 3).
- Produces: `shareLinkRefFor(target: ShareTarget): ShareEntityRef | null` (exported from `hooks/useShare.ts`, used by Task 6). Every `share_v1:*` event gains `link_type: "short" | "full"`.

- [ ] **Step 1: Write the failing tests**

Read the top of `hooks/__tests__/useShare.test.ts` to reuse its `captureEvent` / `window.open` mocks, then add:

```ts
jest.mock("@/hooks/useShareLink", () => ({ useShareLink: jest.fn(() => null) }));
import { useShareLink } from "@/hooks/useShareLink";
import { shareLinkRefFor } from "@/hooks/useShare";

describe("the short link", () => {
  const NOM = "https://dlogos.xyz/podcasts/jre/guests/michael-saylor-62a357";
  const target = { kind: "guest" as const, podcastId: "pod-uuid", nomineeSlug: "michael-saylor-62a357", nomineeXHandle: "saylor" };

  it("maps each target to the ref its link is stored under", () => {
    expect(shareLinkRefFor(target)).toEqual({ kind: "nomination", podcast: "pod-uuid", profile: "michael-saylor-62a357" });
    expect(shareLinkRefFor({ kind: "guest", podcastId: "p", nomineeXHandle: "@Saylor" })).toEqual({
      kind: "nomination", podcast: "p", profile: "@Saylor",
    });
    expect(shareLinkRefFor({ kind: "podcast", podcastId: "p" })).toEqual({ kind: "podcast", podcast: "p" });
    expect(shareLinkRefFor({ kind: "profile", profileType: "fan", profileSlug: "x" })).toBeNull();
    expect(shareLinkRefFor({ kind: "content", contentType: "topic" })).toBeNull();
  });

  it("shares /d/<alias> with the query kept, and says so in the event", async () => {
    (useShareLink as jest.Mock).mockReturnValue({ alias: "michael-on-joe-rogan-experience", url: "", label: "" });
    const { result } = renderHook(() => useShare({ target, surface: "test", url: `${NOM}?ref=abc`, text: "Vote" }));
    await act(() => result.current.share("x"));
    expect(window.open).toHaveBeenCalledWith(
      expect.stringContaining(encodeURIComponent("https://dlogos.xyz/d/michael-on-joe-rogan-experience?ref=abc")),
      "_blank", "noopener,noreferrer",
    );
    expect(captureEvent).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ link_type: "short" }));
  });

  it("shares the page URL when no link is known", async () => {
    (useShareLink as jest.Mock).mockReturnValue(null);
    const { result } = renderHook(() => useShare({ target, surface: "test", url: NOM }));
    await act(() => result.current.share("copy_link"));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(NOM);
    expect(captureEvent).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ link_type: "full" }));
  });
});
```

(Adapt the mock names to the ones the file already defines: `captureEvent`, `window.open`, `navigator.clipboard.writeText`.)

- [ ] **Step 2: Run to see them fail**

Run: `npx jest --testPathPatterns 'hooks/__tests__/useShare.test'`
Expected: FAIL (`shareLinkRefFor` not exported, URL unchanged).

- [ ] **Step 3: Implement**

In `hooks/useShare.ts`:
- imports:

```ts
import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";
import { shortShareUrl } from "@/lib/urlAliases/shareLink";
import { useShareLink } from "@/hooks/useShareLink";
```

- add, after the `ShareTarget` type:

```ts
const at = (handle?: string) => (handle ? `@${handle.replace(/^@/, "")}` : undefined);

/**
 * Which share link a target is shared with. Profile id first, then slug, then
 * handle (d10: the slug is the canonical key; a bare handle is written `@x` so
 * the route never mistakes it for a slug, g176). Fans and content have none.
 */
export function shareLinkRefFor(target: ShareTarget): ShareEntityRef | null {
  switch (target.kind) {
    case "guest": {
      const profile = target.nomineeProfileId ?? target.nomineeSlug ?? at(target.nomineeXHandle);
      return target.podcastId && profile ? { kind: "nomination", podcast: target.podcastId, profile } : null;
    }
    case "podcast":
      return target.podcastId ? { kind: "podcast", podcast: target.podcastId } : null;
    case "profile": {
      if (target.profileType !== "speaker") return null;
      const profile = target.profileId ?? target.profileSlug ?? at(target.xHandle);
      return profile ? { kind: "speaker", profile } : null;
    }
    default:
      return null;
  }
}
```

- `recordForTarget` gets the link type and puts it on every event: add a parameter `linkType: "short" | "full"` and add `link_type: linkType,` inside each of the four `clean({...})` objects (next to `platform`).
- `RunShareInput` gains `linkType: "short" | "full"`; `runShare` passes it: `recordForTarget(target, platform, surface, extra, linkType)` (update the parameter order to `(target, platform, surface, extra, linkType)`).
- `useShare`:

```ts
export function useShare(args: UseShareArgs): UseShareResult {
  const argsRef = useRef(args);
  argsRef.current = args;

  // The entity's /d/ link, looked up from the target the caller already passes,
  // so no share button has to know it exists. Null means share the page URL.
  const linkRef = shareLinkRefFor(args.target);
  const link = useShareLink(linkRef);
  const linkNow = useRef<{ alias: string; kind: ShareEntityRef["kind"] } | null>(null);
  linkNow.current = link && linkRef ? { alias: link.alias, kind: linkRef.kind } : null;

  // …existing copied / canNativeShare state and effect unchanged…

  const share = useCallback(async (platform: SharePlatform, extra?: Record<string, unknown>) => {
    const a = argsRef.current;
    const l = linkNow.current;
    const url = l ? shortShareUrl(a.url, l.alias, l.kind) : a.url;
    const res = await runShare({
      platform,
      url,
      text: a.text,
      title: a.title,
      target: a.target,
      surface: a.surface,
      extra,
      linkType: url === a.url ? "full" : "short",
    });
    if (res.copied) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, []);
```

In `docs/analytics-events.md`, under the `share_v1:` table, add a line: ``Every `share_v1:*` event carries `link_type`: `short` when the chokepoint sent the entity's `/d/<alias>` link, `full` when it sent the page URL (no link known yet, or not the entity's own page).``

- [ ] **Step 4: Run the tests**

Run: `npx jest --testPathPatterns '(hooks/__tests__/useShare|components/.*[Ss]hare)'`
Expected: PASS. Share-component tests that assert an exact event payload may need `link_type: "full"` added to their expectation (their links are unknown in tests); restate those expectations rather than weakening them.

- [ ] **Step 5: Commit**

```bash
git add hooks/useShare.ts hooks/__tests__/useShare.test.ts docs/analytics-events.md
git commit -m "feat(share): the chokepoint shares the entity's /d/ link and records which link it sent"
```

---

### Task 6: Cards print the link on every surface; the mint path can force a re-render

**Files:**
- Modify: `lib/canvas-share/generate.ts` (`withEntityOverrides`, `force` on three `ensure*`)
- Create: `components/admin/hub/storedCards.ts` (extracted from `ShareCardsSection`)
- Modify: `components/admin/hub/sections/ShareCardsSection.tsx`
- Modify: `components/share/pageShareLogic.ts`, `components/share/PageShareSection.tsx`
- Modify: `prototypes/nominate/components/shareCard.ts` (`useShareCardDeck`)
- Test: `lib/canvas-share/__tests__/mintSiteLabel.test.ts` (create)
- Test: `components/admin/hub/__tests__/storedCards.test.ts` (create)

**Interfaces:**
- Consumes: `fetchShareLink` (Task 4), `useShareLink` (Task 4), `shareLinkRefFor` (Task 5), `applyOverridesToCandidate(…, { siteLabel })` and `CardCtaSource.siteLabel` (Task 2).
- Produces:
  - `resolveMintOpts<T>(opts: T, deps?): Promise<T & RawShareImages & ResolvedShareCta & { siteLabel?: string }>` (exported from `generate.ts`; `withEntityOverrides` becomes a call to it)
  - `ensureGuestShareImageTone(rawOpts, toneId, opts?: { force?: boolean })`, `ensurePodcastShareImage(rawOpts, opts?: { force?: boolean })`, `ensureSpeakerShareImage(rawOpts, opts?: { force?: boolean })`
  - `components/admin/hub/storedCards.ts`: `STORED_CARD_CODES`, `storedCardData(entity, families)`, `renderStoredCard(entity, data, code, opts?: { force?: boolean })`, `regenerateStoredCards(entity, families): Promise<{ ok: number; failed: number }>`, `hubShareRef(entity): ShareEntityRef | null`
  - `shareSectionCards(subject, facts, overrides, siteLabel?: string | null)`

- [ ] **Step 1: Write the failing tests**

Create `lib/canvas-share/__tests__/mintSiteLabel.test.ts`:

```ts
/**
 * The mint path resolves the printed link beside the admin's overrides, so every
 * caller of an `ensure*` (page visit, vote chokepoint, share modal, hub) prints it.
 */
import { resolveMintOpts } from "../generate";

const LINK = { alias: "x-on-y", url: "https://dlogos.xyz/d/x-on-y", label: "dlogos.xyz/d/x-on-y" };
const ENTITY = { kind: "nomination" as const, podcast: "p", profile: "g" };

it("adds the link's label when the entity has one", async () => {
  const out = await resolveMintOpts({ entity: ENTITY }, { overrides: async () => null, link: async () => LINK });
  expect(out.siteLabel).toBe("dlogos.xyz/d/x-on-y");
});

it("adds nothing when there is no link or no entity", async () => {
  const none = await resolveMintOpts({ entity: ENTITY }, { overrides: async () => null, link: async () => null });
  expect(none.siteLabel).toBeUndefined();
  const noEntity = await resolveMintOpts({}, { overrides: jest.fn(), link: jest.fn() });
  expect(noEntity).toEqual({});
});

it("still applies the admin's overrides", async () => {
  const out = await resolveMintOpts(
    { entity: ENTITY, guestImageUrl: "raw.jpg" },
    { overrides: async () => ({ guestImageUrl: "override.jpg" }), link: async () => null },
  );
  expect(out.guestImageUrl).toBe("override.jpg");
});
```

Create `components/admin/hub/__tests__/storedCards.test.ts`:

```ts
jest.mock("@/lib/canvas-share/generate", () => ({
  ensureGuestShareImageTone: jest.fn(async () => ({})),
  ensurePodcastShareImage: jest.fn(async () => ({})),
  ensureSpeakerShareImage: jest.fn(async () => ({})),
}));
import { ensureGuestShareImageTone } from "@/lib/canvas-share/generate";
import { hubShareRef, regenerateStoredCards, STORED_CARD_CODES } from "../storedCards";

const ENTITY = {
  kind: "nomination" as const,
  key: "p:g",
  name: "G on P",
  href: "",
  podcast: { id: "pid", slug: "p", name: "P", imageUrl: null },
  speaker: { id: "gid", slug: "g", name: "G", xHandle: null, imageUrl: null },
};
const FAMILIES = [
  { kind: "nomination-default", id: "default", item: { kind: "nomination-default", data: { guest: { name: "G", imageUrl: null }, podcast: { name: "P", imageUrl: null }, votes: 3, customTitle: null } } },
];

it("re-renders all five nomination tones with force", async () => {
  const res = await regenerateStoredCards(ENTITY, FAMILIES as never);
  expect(STORED_CARD_CODES.nomination).toHaveLength(5);
  expect(ensureGuestShareImageTone).toHaveBeenCalledTimes(5);
  expect((ensureGuestShareImageTone as jest.Mock).mock.calls[0][2]).toEqual({ force: true });
  expect(res).toEqual({ ok: 5, failed: 0 });
});

it("maps the hub entity to its share-link ref by id", () => {
  expect(hubShareRef(ENTITY)).toEqual({ kind: "nomination", podcast: "pid", profile: "gid" });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `npx jest --testPathPatterns '(mintSiteLabel|hub/__tests__/storedCards)'`
Expected: FAIL.

- [ ] **Step 3: The mint path**

In `lib/canvas-share/generate.ts`:
- import `fetchShareLink` from `@/lib/urlAliases/shareLinkClient` and `type ShareLink` from `@/lib/urlAliases/shareLink`.
- replace `withEntityOverrides` with:

```ts
interface MintDeps {
  overrides: (ref: ShareEntityRef) => Promise<ShareOverrides | null>;
  link: (ref: ShareEntityRef) => Promise<ShareLink | null>;
}
const MINT_DEPS: MintDeps = { overrides: fetchShareOverrides, link: fetchShareLink };

/**
 * The admin's overrides AND the entity's printed link, resolved together for the
 * card about to be drawn. Exported (with injectable reads) because the `ensure*`
 * functions themselves need a canvas and cannot run in jsdom.
 */
export async function resolveMintOpts<T extends EntityScopedOpts>(
  opts: T,
  deps: MintDeps = MINT_DEPS,
): Promise<T & RawShareImages & ResolvedShareCta & { siteLabel?: string }> {
  if (!opts.entity) return opts;
  const [overrides, link] = await Promise.all([deps.overrides(opts.entity), deps.link(opts.entity)]);
  const resolved = applyOverridesToDefaultOpts(opts, overrides);
  return link ? { ...resolved, siteLabel: link.label } : resolved;
}

const withEntityOverrides = <T extends EntityScopedOpts>(opts: T) => resolveMintOpts(opts);
```

- `force`: `ensureGuestShareImageTone(rawOpts, toneId, mint?: { force?: boolean })` → `if (!mint?.force && (await imageExists(expectedUrl)))`; the same change in `ensurePodcastShareImage(rawOpts, mint?)` and `ensureSpeakerShareImage(rawOpts, mint?)`. The upload route already upserts, so a forced render overwrites in place with no delete gap.

- [ ] **Step 4: Extract the hub's stored-card helper**

Create `components/admin/hub/storedCards.ts` by MOVING from `ShareCardsSection.tsx`: `SEO_TONE_CODES` (rename `STORED_CARD_CODES`, export it; keep `SEO_TONE_CODES` as an alias import in the section if that keeps the diff small), the body of `rawDefaultData` as `storedCardData(entity, families)`, and the body of `renderSeoTone` as `renderStoredCard(entity, data, code, opts)` passing `opts` through to each `ensure*` call. Then add:

```ts
import { fromShareParamCode } from "@/lib/share-templates/config";
import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";
import type { HubEntity } from "./types";

/** The page's share-link ref, by id (every hub entity carries both ids). */
export function hubShareRef(entity: HubEntity): ShareEntityRef | null {
  if (entity.kind === "podcast") return entity.podcast ? { kind: "podcast", podcast: entity.podcast.id } : null;
  if (entity.kind === "speaker") return entity.speaker ? { kind: "speaker", profile: entity.speaker.id } : null;
  return entity.podcast && entity.speaker ? { kind: "nomination", podcast: entity.podcast.id, profile: entity.speaker.id } : null;
}

/**
 * Re-render every stored card this page owns, in place (upsert, no delete, so the
 * page is never without an og:image). Sequential: five parallel renders of the
 * same card data would race each other's uploads for nothing.
 */
export async function regenerateStoredCards(
  entity: HubEntity,
  families: Array<{ kind: string; id: string; item: { data: unknown } }>,
): Promise<{ ok: number; failed: number }> {
  const data = storedCardData(entity, families as never);
  if (!data) return { ok: 0, failed: 0 };
  let ok = 0;
  let failed = 0;
  for (const code of STORED_CARD_CODES[entity.kind]) {
    try {
      await renderStoredCard(entity, data, code, { force: true });
      ok += 1;
    } catch {
      failed += 1;
    }
  }
  return { ok, failed };
}
```

`ShareCardsSection.tsx` now imports and calls `storedCardData` / `renderStoredCard` where it called its local copies; its Generate/Regenerate flow (clear, render, poll) is otherwise unchanged. Its gallery gets the link:

```ts
  const shareLink = useShareLink(hubShareRef(entity));
  // …inside the existing `gallery` useMemo:
      const { item, renderOptions } = applyOverridesToCandidate(family.item, effective, { siteLabel: shareLink?.label });
  // …and add shareLink to that useMemo's dependency list.
```

- [ ] **Step 5: Public share sections and the rally deck**

`components/share/pageShareLogic.ts`, `shareSectionCards`:

```ts
export function shareSectionCards(
  subject: ShareSubject | null,
  facts: ShareFacts,
  overrides?: ShareOverrides | null,
  siteLabel?: string | null,
): ShareSectionCards {
  // …
    const { item, renderOptions } = applyOverridesToCandidate(family.item, overrides, { siteLabel });
```

`components/share/PageShareSection.tsx`:

```ts
  const shareLink = useShareLink(subject ? shareLinkRefFor(shareSectionTarget(subject)) : null);
  const cards = useMemo(
    () => shareSectionCards(subject, facts, overrides, shareLink?.label),
    [subject, facts, overrides, shareLink],
  );
```

`prototypes/nominate/components/shareCard.ts`, in `useShareCardDeck`, after the destructuring of `identity`:

```ts
  // The printed link on the drawn tone cards, same as the stored ones.
  const shareLink = useShareLink(
    podcastSlug && shareIdentity ? { kind: "nomination", podcast: podcastSlug, profile: shareIdentity } : null,
  );
  const siteLabel = shareLink?.label ?? null;
```

pass it in the tone render: `guestCardFromOpts({ guestName, podcastName, voteCount, guestImageUrl, podcastImageUrl, siteLabel }, slide.tone)`, and add `siteLabel` to the deck's restart dependency (the primitive key that decides when cached renders are stale) so a link that arrives after the first draw redraws the tones.

- [ ] **Step 6: Run the tests**

Run: `npx jest --testPathPatterns '(lib/canvas-share|components/admin/hub|components/share|prototypes/nominate)'`
Expected: PASS; failures only in the documented pre-existing set (compare against develop with the same pattern before blaming this task).

- [ ] **Step 7: Typecheck, commit**

Run: `npx tsc --noEmit -p .` (expect 0). Then:

```bash
git add lib/canvas-share/generate.ts lib/canvas-share/__tests__/mintSiteLabel.test.ts components/admin/hub components/share prototypes/nominate/components/shareCard.ts
git commit -m "feat(share-cards): every surface prints the entity's link; ensure* can force a re-render"
```

---

### Task 7: A first vote returns its link, and the chokepoint seeds the cache

**Files:**
- Create: `lib/urlAliases/readShareAlias.ts`
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts`
- Modify: `lib/nomination/postNominationSignature.ts`
- Test: `lib/urlAliases/__tests__/readShareAlias.test.ts` (create)
- Test: the existing signatures route test under `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/__tests__/` (extend)

**Interfaces:**
- Consumes: view `share_link_aliases` (Task 1); `primeShareLink`, `shareLinkFromAlias` (Tasks 3, 4).
- Produces: `readNominationShareAlias(client, podcastId, profileId): Promise<string | null>`; the signatures POST response carries `share_alias: string | null` (201 inside `data`, beside `signature`; 200 already-signed inside `data`).

- [ ] **Step 1: Write the failing tests**

Create `lib/urlAliases/__tests__/readShareAlias.test.ts`:

```ts
import { readNominationShareAlias } from "../readShareAlias";

function client(result: { data: unknown; error: unknown }) {
  const b: Record<string, jest.Mock> = {} as never;
  for (const m of ["select", "eq"]) b[m] = jest.fn(() => b);
  b.maybeSingle = jest.fn(async () => result);
  return { from: jest.fn(() => b) } as never;
}

it("reads the winning alias for the pair", async () => {
  await expect(readNominationShareAlias(client({ data: { alias: "a-on-b" }, error: null }), "p", "g")).resolves.toBe("a-on-b");
});

it("answers null on a miss or an error, never throws", async () => {
  await expect(readNominationShareAlias(client({ data: null, error: null }), "p", "g")).resolves.toBeNull();
  await expect(readNominationShareAlias(client({ data: null, error: { message: "x" } }), "p", "g")).resolves.toBeNull();
});
```

In the signatures route test, add a case asserting the 201 body's `data.share_alias` equals the alias the mocked `share_link_aliases` read returns (extend that test's client mock for the one new `.from("share_link_aliases")` read, g91).

- [ ] **Step 2: Run to see them fail**

Run: `npx jest --testPathPatterns '(readShareAlias|nominations/\[xHandle\]/signatures)'`
Expected: FAIL.

- [ ] **Step 3: Implement**

Create `lib/urlAliases/readShareAlias.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The nomination's share link alias (view `share_link_aliases`), for the vote
 * response. Best-effort: a vote answer never fails over its link.
 */
export async function readNominationShareAlias(
  client: SupabaseClient,
  podcastId: string,
  profileId: string,
): Promise<string | null> {
  try {
    const { data, error } = await client
      .from("share_link_aliases")
      .select("alias")
      .eq("entity_type", "nomination")
      .eq("podcast_id", podcastId)
      .eq("profile_id", profileId)
      .maybeSingle();
    if (error) {
      console.warn("[share-alias] read failed:", error);
      return null;
    }
    return (data as { alias?: string } | null)?.alias ?? null;
  } catch (error) {
    console.warn("[share-alias] read threw:", error);
    return null;
  }
}
```

Signatures route: add `share_alias?: string | null` to `CreateSignatureResponse`. Right before the 201 `res.status(201).json(...)`, read it (the trigger has already run inside the insert statement):

```ts
      const shareAlias = await readNominationShareAlias(
        createBackendServiceRoleClient(),
        podcastId,
        nomineeProfileForPost.id,
      );
```

and put `share_alias: shareAlias` in the 201 `successResponse({ signature: {...}, share_alias: shareAlias })`. In both already-signed 200 answers add `share_alias` read the same way.

`lib/nomination/postNominationSignature.ts`: after `signature` is normalized, seed the cache under every ref a consumer might build for this pair:

```ts
    const alias =
      (data as { share_alias?: string | null } | null)?.share_alias ?? null;
    if (alias && typeof window !== "undefined") {
      const link = shareLinkFromAlias(alias, window.location.origin);
      const podcasts = [podcastId, target.podcast.slug].filter(Boolean) as string[];
      const profiles = [
        target.speaker.id,
        target.speaker.slug,
        target.speaker.x_handle ? `@${target.speaker.x_handle.replace(/^@/, "")}` : null,
      ].filter(Boolean) as string[];
      for (const podcast of podcasts) for (const profile of profiles) primeShareLink({ kind: "nomination", podcast, profile }, link);
    }
```

(import `primeShareLink` from `@/lib/urlAliases/shareLinkClient` and `shareLinkFromAlias` from `@/lib/urlAliases/shareLink`; check the target type's actual field names with the file's own `target.speaker.*` reads and adjust.)

- [ ] **Step 4: Run the tests**

Run: `npx jest --testPathPatterns '(readShareAlias|nominations/\[xHandle\]/signatures|postNominationSignature)'`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/urlAliases/readShareAlias.ts lib/urlAliases/__tests__/readShareAlias.test.ts "pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures" lib/nomination/postNominationSignature.ts
git commit -m "feat(short-links): a vote returns its share link and seeds the share cache"
```

---

### Task 8: Admin hub: Auto and Shared chips, enable/disable, re-render on change

**Files:**
- Modify: `pages/api/v2/admin/hub/links.ts` (GET adds `source` + `shared`; PATCH enable/disable; every write enqueues)
- Modify: `schemas/adminHub.ts` (`HubAliasToggleSchema`)
- Modify: `components/admin/hub/types.ts` (`HubLink`, `HubDataSource.setAliasDisabled`)
- Modify: `components/admin/hub/data/live.ts`, `components/admin/hub/data/mock.ts`
- Modify: `components/admin/hub/sections/LinksPanel.tsx`, `components/admin/hub/copy.ts`
- Test: `__tests__/pages/api/v2/admin/hub/links.test.ts` (extend), `components/admin/hub/__tests__/LinksPanel.test.tsx` (extend)

**Interfaces:**
- Consumes: `url_aliases.source`, view `share_link_aliases`, table `share_card_regen_queue` (Task 1); `regenerateStoredCards` (Task 6); `invalidateShareLinkCache` (Task 4); `useHubCards` (existing).
- Produces:
  - `HubLink { id; alias; disabled; createdAt; source: "admin" | "auto"; shared: boolean }`
  - `PATCH /api/v2/admin/hub/links { kind, podcastId, profileId, alias, disabled }`
  - `HubDataSource.setAliasDisabled(entity, alias, disabled): Promise<HubLink>`

- [ ] **Step 1: Write the failing tests**

Extend `__tests__/pages/api/v2/admin/hub/links.test.ts`. First widen its `makeClient` (fix the mock, not the route, g91):
- `Rec.op` becomes `"select" | "insert" | "delete" | "update" | "upsert"`; `Rec` gains `onConflict?: unknown`.
- the builder gains `update(values)` (sets `rec.op = "update"`, `rec.values`, pushes `rec`, returns `b`) and `upsert(values, o)` (sets `rec.op = "upsert"`, `rec.values`, `rec.onConflict = o`, pushes `rec`, resolves `{ data: null, error: opts.upsertError ?? null }`).
- `select()` after an `update` resolves `{ data: opts.updated ?? [], error: opts.error ?? null }`, the way it already does after a `delete`.
- `opts` gains `updated?: unknown[]` and `upsertError?: { message?: string }`.
- `run()` accepts `"PATCH"`.
- The `share_link_aliases` read ends in `maybeSingle`, so it answers `opts.existing`.

Restate the existing "GET lists this page's links" case: its row gains `source: "admin"` and the expected link gains `source: "admin", shared: false` (the contract grew). Then add:

```ts
  it("GET marks the auto alias and the one shares use", async () => {
    const { client } = makeClient({
      rows: [
        { id: "l2", alias: "campaign", disabled: false, created_at: "2026-09-02T00:00:00.000Z", source: "admin" },
        { id: "l1", alias: "g-on-p", disabled: false, created_at: "2026-09-01T00:00:00.000Z", source: "auto" },
      ],
      existing: { alias: "campaign" },
    });
    gateWith(client);
    const { res, done } = run("GET", { query: { kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID } });
    await done;
    expect(JSON.parse(res._getData()).data).toEqual([
      { id: "l2", alias: "campaign", disabled: false, createdAt: "2026-09-02T00:00:00.000Z", source: "admin", shared: true },
      { id: "l1", alias: "g-on-p", disabled: false, createdAt: "2026-09-01T00:00:00.000Z", source: "auto", shared: false },
    ]);
  });

  it("POST enqueues the page's cards for a re-render", async () => {
    const { client, calls } = makeClient({
      inserted: { id: "l3", alias: "jre-saylor", disabled: false, created_at: "2026-09-03T00:00:00.000Z", source: "admin" },
    });
    gateWith(client);
    const { res, done } = run("POST", { body: { kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID, alias: "jre-saylor" } });
    await done;
    expect(res._getStatusCode()).toBe(201);
    const queued = calls.find((c) => c.table === "share_card_regen_queue");
    expect(queued?.op).toBe("upsert");
    expect(queued?.values).toMatchObject({ entity_type: "nomination", podcast_id: PODCAST_ID, profile_id: PROFILE_ID, reason: "link created" });
    expect(queued?.onConflict).toEqual({ onConflict: "entity_type,podcast_id,profile_id" });
  });

  it("a failed enqueue never fails the admin's change", async () => {
    const { client } = makeClient({
      inserted: { id: "l3", alias: "jre-saylor", disabled: false, created_at: "2026-09-03T00:00:00.000Z", source: "admin" },
      upsertError: { message: "queue down" },
    });
    gateWith(client);
    const { res, done } = run("POST", { body: { kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID, alias: "jre-saylor" } });
    await done;
    expect(res._getStatusCode()).toBe(201);
  });

  it("PATCH turns a link off, scoped to the page, and enqueues", async () => {
    const { client, calls } = makeClient({
      updated: [{ id: "l1", alias: "g-on-p", disabled: true, created_at: "2026-09-01T00:00:00.000Z", source: "auto" }],
    });
    gateWith(client);
    const { res, done } = run("PATCH", {
      body: { kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID, alias: "g-on-p", disabled: true },
    });
    await done;
    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.message).toBe("Link turned off.");
    expect(body.data).toMatchObject({ alias: "g-on-p", disabled: true, source: "auto" });
    const upd = calls.find((c) => c.table === "url_aliases" && c.op === "update");
    expect(upd?.values).toEqual({ disabled: true });
    expect(upd?.eq).toEqual(
      expect.arrayContaining([["alias", "g-on-p"], ["entity_type", "nomination"], ["podcast_id", PODCAST_ID], ["profile_id", PROFILE_ID]]),
    );
    expect(calls.some((c) => c.table === "share_card_regen_queue")).toBe(true);
  });

  it("PATCH on another page's alias answers 404", async () => {
    const { client } = makeClient({ updated: [] });
    gateWith(client);
    const { res, done } = run("PATCH", { body: { kind: "podcast", podcastId: PODCAST_ID, alias: "not-mine", disabled: true } });
    await done;
    expect(res._getStatusCode()).toBe(404);
    expect(JSON.parse(res._getData())).toMatchObject({ success: false, error: "not_found" });
  });
```

Extend `components/admin/hub/__tests__/LinksPanel.test.tsx` (import `createMockHubDataSource` and `HUB_FIXTURES` from the modules `testUtils.tsx` imports them from):

```tsx
jest.mock("@/components/admin/hub/storedCards", () => ({
  ...jest.requireActual("@/components/admin/hub/storedCards"),
  regenerateStoredCards: jest.fn(async () => ({ ok: 5, failed: 0 })),
}));
import { regenerateStoredCards } from "@/components/admin/hub/storedCards";

  it("shows Auto and Shared chips", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const source = {
      ...base,
      links: jest.fn(async () => [
        { id: "a1", alias: "g-on-p", disabled: false, createdAt: "2026-09-01T00:00:00.000Z", source: "auto" as const, shared: true },
      ]),
    };
    renderWithHub(<LinksPanel />, { kind: "nomination", source });
    jest.runOnlyPendingTimers();
    const row = await screen.findByTestId("hub-link");
    expect(row).toHaveTextContent("Auto");
    expect(row).toHaveTextContent("Shared");
  });

  it("re-renders the page's cards after creating a link", async () => {
    renderWithHub(<LinksPanel />, { kind: "nomination" });
    type("jre-saylor");
    await settle();
    await waitFor(() => expect(confirm()).toBeEnabled());
    await act(async () => {
      fireEvent.click(confirm());
    });
    await waitFor(() => expect(regenerateStoredCards).toHaveBeenCalledTimes(1));
  });
```

- [ ] **Step 2: Run to see them fail**

Run: `npx jest --testPathPatterns '(admin/hub/links|LinksPanel)'`
Expected: FAIL.

- [ ] **Step 3: Route**

`schemas/adminHub.ts`:

```ts
/** PATCH /api/v2/admin/hub/links — turn one of this page's links off or back on. */
export const HubAliasToggleSchema = HubEntityRefSchema.and(z.object({ alias: HubAliasSchema, disabled: z.boolean() }));
```

`pages/api/v2/admin/hub/links.ts`:
- `allowedMethods: ["GET", "POST", "PATCH", "DELETE"]`; `parseEntityRef(req, req.method === "POST" || req.method === "PATCH" ? "body" : "query")`.
- `LinkRow` gains `source`; `scoped()` selects `"id, alias, disabled, created_at, source"`.
- helpers:

```ts
async function sharedAlias(client: SupabaseClient, ref: HubEntityRef): Promise<string | null> {
  let q = client.from("share_link_aliases").select("alias").eq("entity_type", ref.kind);
  q = ref.podcastId ? q.eq("podcast_id", ref.podcastId) : q.is("podcast_id", null);
  q = ref.profileId ? q.eq("profile_id", ref.profileId) : q.is("profile_id", null);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  return (data as { alias?: string } | null)?.alias ?? null;
}

/** Queue the page's stored cards for a re-render. Best-effort: never fails the change. */
async function enqueue(client: SupabaseClient, ref: HubEntityRef, reason: string): Promise<void> {
  const { error } = await client.from("share_card_regen_queue").upsert(
    { entity_type: ref.kind, podcast_id: ref.podcastId ?? null, profile_id: ref.profileId ?? null, reason, enqueued_at: new Date().toISOString(), attempts: 0, last_error: null },
    { onConflict: "entity_type,podcast_id,profile_id" },
  );
  if (error) console.error("[admin/hub/links] enqueue failed:", error);
}

function toLink(row: LinkRow, shared: string | null): HubLink {
  return { id: row.id, alias: row.alias, disabled: row.disabled, createdAt: row.created_at, source: row.source, shared: row.alias === shared };
}
```

- GET list: `const shared = await sharedAlias(gate.serviceClient, ref)` alongside the list read; map with `toLink(row, shared)`. A failed `sharedAlias` read answers the list with `shared: false` everywhere rather than failing the panel (wrap it in try/catch → null).
- POST success, DELETE success: `await enqueue(gate.serviceClient, ref, "link created" | "link removed")` before answering. The inserted link answers `toLink(data, null)` with `shared` computed after the insert via `sharedAlias`.
- PATCH:

```ts
  if (req.method === "PATCH") {
    const parsed = HubAliasToggleSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json(errorResponse("bad_request", "That is not one of this page's links."));
    try {
      let query = gate.serviceClient.from("url_aliases").update({ disabled: parsed.data.disabled }).eq("alias", parsed.data.alias).eq("entity_type", ref.kind);
      query = ref.podcastId ? query.eq("podcast_id", ref.podcastId) : query.is("podcast_id", null);
      query = ref.profileId ? query.eq("profile_id", ref.profileId) : query.is("profile_id", null);
      const { data, error } = await query.select("id, alias, disabled, created_at, source");
      if (error) {
        console.error("[admin/hub/links] toggle failed:", error);
        return res.status(500).json(errorResponse("save_failed", "That link did not change. Try again."));
      }
      if (!data || data.length === 0) return res.status(404).json(errorResponse("not_found", "That is not one of this page's links."));
      await enqueue(gate.serviceClient, ref, parsed.data.disabled ? "link turned off" : "link turned on");
      const shared = await sharedAlias(gate.serviceClient, ref).catch(() => null);
      return res.status(200).json(successResponse(toLink(data[0] as LinkRow, shared), parsed.data.disabled ? "Link turned off." : "Link turned on."));
    } catch (error) {
      console.error("[admin/hub/links] PATCH error:", error);
      return res.status(500).json(errorResponse("save_failed", "That link did not change. Try again."));
    }
  }
```

- [ ] **Step 4: Data sources, types, copy**

`components/admin/hub/types.ts`: `HubLink` gains `source: "admin" | "auto"; shared: boolean`; `HubDataSource` gains `setAliasDisabled(entity: HubEntity, alias: string, disabled: boolean): Promise<HubLink>;`.

`live.ts`:

```ts
    async setAliasDisabled(entity, alias, disabled) {
      return hubFetch<HubLink>(`${BASE}/links`, json("PATCH", { ...refOf(entity), alias, disabled }));
    },
```

`mock.ts`: created links get `source: "admin"`; `links(e)` computes `shared` with the view's rule (newest enabled admin link, else the enabled auto link) so the mock cannot disagree with live; add `setAliasDisabled` flipping `disabled` on the matching row of `state(e).links` and returning it with `shared` recomputed (throw `new Error(HUB_COPY.links.notFound)` if absent). Any fixture links in `components/admin/hub/data/fixtures` gain `source`.

`copy.ts`, `links`:

```ts
    auto: "Auto",
    shared: "Shared",
    sharedHint: "Shares and share cards use the link marked Shared: the newest active link you made, else the automatic one.",
    turnOff: "Turn off",
    turnOn: "Turn on",
    turnedOff: "Link turned off.",
    turnedOn: "Link turned on.",
    notFound: "That is not one of this page's links.",
    cardsUpdated: "Share cards updated.",
    cardsNotUpdated: "The link changed, but the share cards did not update. Regenerate them in Share Cards.",
```

- [ ] **Step 5: The panel**

`LinksPanel.tsx`:
- `const cards = useHubCards();`
- after every successful create, remove and toggle (inside the existing try, after `await invalidate()`):

```ts
      invalidateShareLinkCache();
      await refreshCards();
```

with

```ts
  /** The printed link just changed: re-render this page's stored cards now. */
  async function refreshCards() {
    if (!cards.data) return;
    const { failed } = await regenerateStoredCards(entity, cards.data.families);
    if (failed) toast.error(HUB_COPY.links.cardsNotUpdated);
    else toast.success(HUB_COPY.links.cardsUpdated);
  }
```

- a toggle action per row:

```ts
  async function toggle(value: string, disabled: boolean) {
    setBusy(true);
    try {
      await source.setAliasDisabled(entity, value, disabled);
      await invalidate();
      toast.success(disabled ? HUB_COPY.links.turnedOff : HUB_COPY.links.turnedOn);
      invalidateShareLinkCache();
      await refreshCards();
    } catch (err) {
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    } finally {
      setBusy(false);
    }
  }
```

- in each row, after the disabled chip:

```tsx
                    {link.source === "auto" && <span className={h.chip}>{HUB_COPY.links.auto}</span>}
                    {link.shared && <span className={`${h.chip} ${h.chipOk ?? ""}`}>{HUB_COPY.links.shared}</span>}
```

  (use whichever positive chip class `hub.module.css` already defines; do not add a colour), and a button before Remove:

```tsx
                  <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled={busy} onClick={() => toggle(link.alias, !link.disabled)}>
                    {link.disabled ? HUB_COPY.links.turnOn : HUB_COPY.links.turnOff}
                  </button>
```

- under the hint: `<p className={h.sectionHint}>{HUB_COPY.links.sharedHint}</p>`.

- [ ] **Step 6: Run the tests**

Run: `npx jest --testPathPatterns '(admin/hub|components/admin/hub)'`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add pages/api/v2/admin/hub/links.ts schemas/adminHub.ts components/admin/hub __tests__/pages/api/v2/admin/hub/links.test.ts
git commit -m "feat(admin-hub): Auto and Shared chips, turn links off and on, re-render cards on change"
```

---

### Task 9: A server renderer for the same cards

**Files:**
- Create: `lib/canvas-share/candidates/scratch.ts`
- Modify: `lib/canvas-share/candidates/draw-nomination.ts`, `draw-podcast-print.ts`, `draw-print.ts`, `duotone.ts` (use `createScratchCanvas`)
- Modify: `lib/canvas-share/candidates/render.ts` (`RenderOptions.loadImage`)
- Create: `scripts/share-cards/lib/nodeRender.ts`
- Create: `scripts/share-cards/parity/browserEntry.ts`, `scripts/share-cards/parity.ts`
- Delete: `scripts/share-cards/regen-share-images.ts` (draws the retired templates; replaced by Task 10)
- Test: `lib/canvas-share/candidates/__tests__/scratch.test.ts` (create)

**Interfaces:**
- Produces:
  - `createScratchCanvas(width: number, height: number): HTMLCanvasElement | null`, `setScratchCanvasFactory(f: ((w: number, h: number) => HTMLCanvasElement) | null): void`
  - `RenderOptions.loadImage?: (url: string) => Promise<HTMLImageElement | null>`
  - `initNodeRenderer(): void`, `nodeLoadImage(url: string): Promise<HTMLImageElement | null>`, `renderCardJpeg(item: CandidateData, opts?: RenderOptions): Promise<Buffer>` (light theme, 1200×630, JPEG q92, same as the browser mint)

- [ ] **Step 1: Write the failing test**

Create `lib/canvas-share/candidates/__tests__/scratch.test.ts`:

```ts
import fs from "fs";
import path from "path";
import { createScratchCanvas, setScratchCanvasFactory } from "../scratch";

afterEach(() => setScratchCanvasFactory(null));

it("uses the injected factory (the server renderer's canvas)", () => {
  const fake = { width: 0, height: 0 } as HTMLCanvasElement;
  setScratchCanvasFactory((w, h) => Object.assign(fake, { width: w, height: h }));
  expect(createScratchCanvas(10, 20)).toBe(fake);
  expect(fake.width).toBe(10);
});

it("no draw file creates its own canvas", () => {
  const dir = path.join(__dirname, "..");
  for (const f of fs.readdirSync(dir).filter((n) => /^(draw-|duotone).*\.ts$/.test(n))) {
    expect(fs.readFileSync(path.join(dir, f), "utf-8")).not.toMatch(/document\.createElement\("canvas"\)/);
  }
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx jest --testPathPatterns 'candidates/__tests__/scratch'`
Expected: FAIL.

- [ ] **Step 3: The two seams (browser behaviour unchanged)**

Create `lib/canvas-share/candidates/scratch.ts`:

```ts
/**
 * Scratch canvases for the draw code (grain tiles, duotone surfaces, layers).
 * The browser gets a DOM canvas; the server renderer injects its own, which is
 * the only way the same draw code runs outside a browser.
 */
type Factory = (width: number, height: number) => HTMLCanvasElement;
let factory: Factory | null = null;

export function setScratchCanvasFactory(f: Factory | null): void {
  factory = f;
}

export function createScratchCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (factory) return factory(width, height);
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}
```

Replace each `document.createElement("canvas")` in the four draw files with `createScratchCanvas(w, h)` and a null guard, keeping the surrounding logic:
- `draw-nomination.ts` ~335: `if (typeof document === "undefined") return; const layer = document.createElement("canvas"); layer.width = W; layer.height = H;` → `const layer = createScratchCanvas(W, H); if (!layer) return;`
- `draw-podcast-print.ts` ~265: `const scratch = createScratchCanvas(w, h); if (!scratch) return null;` (drop the two size lines)
- `draw-print.ts` ~45 (grain tile): `const tile = createScratchCanvas(size, size); if (!tile) return;`
- `draw-print.ts` ~104: `const scratch = createScratchCanvas(W, H); if (!scratch) return;` (match what the function returns on failure)
- `duotone.ts` ~143: `const made = createScratchCanvas(width, height); if (!made) return null; canvas = made;`
- `duotone.ts` ~293: `surface = createScratchCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));` (the next line's null check already handles it)

`render.ts`: add to `RenderOptions`:

```ts
  /**
   * How images are fetched. The browser default proxies external hosts so the
   * canvas never taints; the server renderer passes its own loader.
   */
  loadImage?: (url: string) => Promise<HTMLImageElement | null>;
```

and make `img` / `wordmark` closures over it inside `loadCandidateImages` (replacing the module-level versions and the two direct `loadImageCORS(WORDMARK.dark)` calls further down):

```ts
export async function loadCandidateImages(item: CandidateData, theme: CandidateTheme, opts?: RenderOptions): Promise<CandidateImages> {
  const load = opts?.loadImage ?? ((url: string) => loadImageCORS(url));
  const img = async (url: string | null | undefined) => (url ? load(url).catch(() => null) : null);
  const mark = (t: CandidateTheme) => load(WORDMARK[t]).catch(() => null).then((m) => m ?? load(WORDMARK_PNG[t]).catch(() => null));
  const wm = mark(theme);
  // …every later `wordmark(theme)` → `wm`, every `loadImageCORS(WORDMARK.dark)…` → `mark("dark")`,
  //    every `img(...)` now uses this closure.
```

- [ ] **Step 4: The Node renderer**

Create `scripts/share-cards/lib/nodeRender.ts`:

```ts
/**
 * The candidates register drawn in Node (@napi-rs/canvas): the same
 * `drawCandidate` the browser runs, with a Node canvas, Node image loading and
 * the Author faces registered locally. Used by regen-queued.ts.
 *
 * FONT FAMILY ALIAS: an OS-installed "Author" (designers have it) would shadow
 * a registered one, so the files are registered as "AuthorShare" and every
 * context rewrites "Author" in its font string (the retired regen script's
 * proven trick).
 */
import fs from "node:fs";
import path from "node:path";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import { drawCandidate, loadCandidateImages, type RenderOptions } from "../../../lib/canvas-share/candidates/render";
import { setScratchCanvasFactory } from "../../../lib/canvas-share/candidates/scratch";
import { W, H } from "../../../lib/canvas-share/candidates/draw-shared";
import type { CandidateData } from "../../../lib/canvas-share/candidates/types";

const ROOT = path.resolve(__dirname, "../../..");
const FONT_DIR = path.join(ROOT, "public/fonts/Author");
const FAMILY = "AuthorShare";
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
export const APP_BASE = process.env.SHARE_RENDER_APP_BASE || "https://dlogos.xyz";

let ready = false;

export function initNodeRenderer(): void {
  if (ready) return;
  for (const face of ["Author-Regular", "Author-Medium", "Author-Semibold", "Author-Bold"]) {
    const ttf = path.join(FONT_DIR, `${face}.ttf`);
    const woff2 = path.join(FONT_DIR, `${face}.woff2`);
    const src = fs.existsSync(ttf) ? ttf : woff2;
    if (!GlobalFonts.registerFromPath(src, FAMILY)) throw new Error(`could not register ${src}`);
  }
  // Every 2D context (the card's AND every scratch canvas) maps "Author" to the alias.
  const proto = Object.getPrototypeOf(createCanvas(1, 1)) as { getContext: (...a: unknown[]) => unknown };
  const getContext = proto.getContext;
  proto.getContext = function patched(this: unknown, ...a: unknown[]) {
    const ctx = getContext.apply(this, a) as Record<string | symbol, unknown>;
    return new Proxy(ctx, {
      get(t, p) {
        const v = t[p];
        return typeof v === "function" ? (v as (...x: unknown[]) => unknown).bind(t) : v;
      },
      set(t, p, value) {
        t[p] = p === "font" && typeof value === "string" ? value.replace(/"Author"/g, `"${FAMILY}"`) : value;
        return true;
      },
    });
  };
  setScratchCanvasFactory((w, h) => createCanvas(w, h) as unknown as HTMLCanvasElement);
  ready = true;
}

/** Same-origin assets from public/, the image proxy unwrapped, the rest fetched with a browser UA. */
export async function nodeLoadImage(url: string): Promise<HTMLImageElement | null> {
  try {
    let target = url;
    if (target.startsWith("/api/v2/image-proxy")) {
      const inner = new URL(target, APP_BASE).searchParams.get("url");
      if (inner) target = inner;
    }
    if (target.startsWith("/")) {
      const file = path.join(ROOT, "public", decodeURIComponent(target.split("?")[0]));
      if (fs.existsSync(file)) return (await loadImage(fs.readFileSync(file))) as unknown as HTMLImageElement;
      target = `${APP_BASE}${target}`;
    }
    const res = await fetch(target, { headers: { "User-Agent": BROWSER_UA } });
    if (!res.ok) return null;
    return (await loadImage(Buffer.from(await res.arrayBuffer()))) as unknown as HTMLImageElement;
  } catch {
    return null;
  }
}

export async function renderCardJpeg(item: CandidateData, opts: RenderOptions = {}): Promise<Buffer> {
  initNodeRenderer();
  const canvas = createCanvas(W, H);
  const images = await loadCandidateImages(item, "light", { ...opts, loadImage: nodeLoadImage });
  drawCandidate(canvas.getContext("2d") as unknown as CanvasRenderingContext2D, item, "light", images);
  return canvas.toBuffer("image/jpeg", 92);
}
```

If importing a candidates module pulls in a browser-only module at load time (the error names it), move the pure function this path needs out of that module rather than shimming globals.

- [ ] **Step 5: The parity gate**

Create `scripts/share-cards/parity/browserEntry.ts`:

```ts
import { renderCandidate } from "../../../lib/canvas-share/candidates/render";
import type { CandidateData } from "../../../lib/canvas-share/candidates/types";

(window as unknown as { renderFixture: (item: CandidateData) => Promise<string> }).renderFixture = async (item) => {
  const canvas = document.createElement("canvas");
  await renderCandidate(canvas, item, "light", {
    loadImage: (url) =>
      new Promise((resolve) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => resolve(null);
        i.src = url;
      }),
  });
  return canvas.toDataURL("image/png");
};
```

Create `scripts/share-cards/parity.ts`. It must:
1. Build the browser bundle: `node_modules/.bin/esbuild scripts/share-cards/parity/browserEntry.ts --bundle --format=iife --outfile=<tmp>/bundle.js` (esbuild reads the root tsconfig `paths`).
2. Serve `public/` plus `<tmp>/bundle.js` and an `index.html` loading it, with `node:http` on a free port.
3. Define three fixtures using only tracked local images (pick with `git ls-files public | grep -E '\.(jpg|png)$'`): the vote card (`kind: "nomination-default"`, `votes: 1031`, `cta: { label: "", siteLabel: "dlogos.xyz/d/michael-on-joe-rogan-experience" }`), a right-footer family (`nomination-milestone`), and `podcast-default`.
4. Render each in Chromium (Playwright `page.evaluate(renderFixture)`, decode the PNG) and with `renderCardJpeg`-equivalent drawing to PNG (use `drawCandidate` on a Node canvas and `toBuffer("image/png")` so JPEG compression is out of the comparison).
5. Compare with `@napi-rs/canvas` `getImageData`: mean absolute channel difference; write `node.png`, `browser.png` and a diff heat map per fixture to the output dir; print the numbers; exit 1 if any mean exceeds `4.0` (out of 255).

Run it:

```bash
node_modules/.bin/tsx scripts/share-cards/parity.ts --out=/private/tmp/claude-501/share-parity
```
Expected: three means under 4.0, and the images look alike when opened (text in Author, not a fallback serif). If a mean is high, look at the diff image before touching the threshold: a font fallback shows as every glyph differing.

Then delete the retired script: `git rm scripts/share-cards/regen-share-images.ts`.

- [ ] **Step 6: Run the tests and typecheck**

Run: `npx jest --testPathPatterns 'lib/canvas-share'` (PASS) and `npx tsc --noEmit -p .` (0 errors; `scripts/` is covered by the root tsconfig if it includes `**/*.ts`, otherwise typecheck the three new files with `npx tsc --noEmit --esModuleInterop --skipLibCheck <files>`).

- [ ] **Step 7: Commit**

```bash
git add lib/canvas-share/candidates scripts/share-cards
git commit -m "feat(share-cards): a Node renderer for the candidates register, pixel-checked against Chromium"
```

---

### Task 10: The release job drains the queue

**Files:**
- Create: `scripts/share-cards/regen-queued.ts`
- Create: `scripts/share-cards/lib/regenEntity.ts`
- Modify: `.github/workflows/deploy-supabase-to-staging.yaml`, `.github/workflows/deploy-supabase-to-production.yaml`
- Modify: `CI.md`
- Test: `scripts/share-cards/lib/__tests__/regenEntity.test.ts` (create)

**Interfaces:**
- Consumes: `share_card_regen_queue`, `share_link_aliases`, `podcast_nomination_metadata` (existing), `renderCardJpeg` (Task 9), `guestCardFromOpts` / `podcastCardFromOpts` / `speakerCardFromOpts` / `renderOptionsFromOpts` (existing), `applyOverridesToDefaultOpts` (existing, `lib/canvas-share/generate.ts`), `overridesFromPageConfig` (existing), `ShareOverridesSchema` (existing), `loadPodcastCard` / `loadSpeakerCard` (existing, `lib/canvas-share/candidates/boardFacts.ts`), `getGuestShareImagePath` / `getPodcastShareImagePath` / `getSpeakerShareImagePath` (existing), `shareLinkLabel` (Task 3).
- Produces: `regenEntity(deps, row): Promise<"done" | "skipped">` (throws on failure); CLI `regen-queued.ts [--dry-run] [--limit=N] [--concurrency=N]`.

- [ ] **Step 1: Write the failing tests**

Create `scripts/share-cards/lib/__tests__/regenEntity.test.ts`:

```ts
import { regenEntity, type RegenDeps } from "../regenEntity";

const NOM_ROW = { id: "q1", entity_type: "nomination" as const, podcast_id: "pid", profile_id: "gid", attempts: 0 };

function deps(over: Partial<RegenDeps> = {}): RegenDeps {
  return {
    loadNomination: jest.fn(async () => ({
      podcast: { id: "pid", slug: "jre", name: "The Joe Rogan Experience", image_url: "a.jpg" },
      profile: { id: "gid", slug: "michael-saylor-62a357", x_handle: "@saylor", first_name: "Michael", last_name: "Saylor", username: null, image_url: "b.jpg" },
      votes: 1031,
      customTitle: null,
      pageConfig: null,
      hidden: false,
    })),
    loadPodcast: jest.fn(),
    loadSpeaker: jest.fn(),
    shareAlias: jest.fn(async () => "michael-on-joe-rogan-experience"),
    podcastFacts: jest.fn(async () => null),
    speakerFacts: jest.fn(async () => null),
    render: jest.fn(async () => Buffer.from("jpeg")),
    upload: jest.fn(async () => undefined),
    ...over,
  };
}

it("renders all five tones with the printed link and uploads each to its path", async () => {
  const d = deps();
  await expect(regenEntity(d, NOM_ROW)).resolves.toBe("done");
  expect(d.render).toHaveBeenCalledTimes(5);
  const firstItem = (d.render as jest.Mock).mock.calls[0][0];
  expect(firstItem.data.cta).toEqual({ label: "", siteLabel: "dlogos.xyz/d/michael-on-joe-rogan-experience" });
  expect((d.upload as jest.Mock).mock.calls.map((c) => c[0])).toEqual([
    "share/guest/jre/michael-saylor-62a357/gd.jpg",
    "share/guest/jre/michael-saylor-62a357/gc.jpg",
    "share/guest/jre/michael-saylor-62a357/gt.jpg",
    "share/guest/jre/michael-saylor-62a357/gr.jpg",
    "share/guest/jre/michael-saylor-62a357/gh.jpg",
  ]);
});

it("skips a hidden nomination without rendering", async () => {
  const d = deps({ loadNomination: jest.fn(async () => ({ ...(await deps().loadNomination!(NOM_ROW)), hidden: true })) });
  await expect(regenEntity(d, NOM_ROW)).resolves.toBe("skipped");
  expect(d.render).not.toHaveBeenCalled();
});

it("prints the domain when the entity has no link", async () => {
  const d = deps({ shareAlias: jest.fn(async () => null) });
  await regenEntity(d, NOM_ROW);
  expect((d.render as jest.Mock).mock.calls[0][0].data.cta ?? null).toBeNull();
});

it("applies the admin's saved overrides", async () => {
  const d = deps({
    loadNomination: jest.fn(async () => ({
      ...(await deps().loadNomination!(NOM_ROW)),
      pageConfig: { share_overrides: { ctaLabel: "Back this" } },
    })),
  });
  await regenEntity(d, NOM_ROW);
  expect((d.render as jest.Mock).mock.calls[0][0].data.cta).toMatchObject({ label: "Back this" });
});
```

(`getGuestShareImagePath` writes `share/guest/<podcastSlug>/<key>/<code>.jpg`, per its docblock in `lib/share-templates/storage.ts`.)

- [ ] **Step 2: Run to see it fail**

Run: `npx jest --testPathPatterns 'scripts/share-cards'`
Expected: FAIL (module not found). If jest's roots exclude `scripts/`, add the file's directory to the run with `--roots`/`--rootDir` only for this run and note it; do not edit `jest.config.js` for it.

- [ ] **Step 3: Implement `regenEntity`**

Create `scripts/share-cards/lib/regenEntity.ts`:

```ts
/**
 * One queued entity: read what the browser mint would read, resolve the admin's
 * overrides and the printed link the same way, draw every stored card for it and
 * upload each to its deterministic path. Pure over injected reads/writes so it is
 * testable without a database, a canvas or storage.
 */
import { applyOverridesToDefaultOpts } from "../../../lib/canvas-share/generate";
import {
  guestCardFromOpts,
  podcastCardFromOpts,
  renderOptionsFromOpts,
  speakerCardFromOpts,
} from "../../../lib/canvas-share/candidates/fromGenerateOpts";
import type { CandidateData } from "../../../lib/canvas-share/candidates/types";
import type { RenderOptions } from "../../../lib/canvas-share/candidates/render";
import { overridesFromPageConfig } from "../../../lib/share-templates/readOverrides";
import { ShareOverridesSchema } from "../../../schemas/admin-ops/shareOverrides";
import type { ShareOverrides } from "../../../lib/share-templates/effectiveImages";
import { getGuestShareImagePath, getPodcastShareImagePath, getSpeakerShareImagePath } from "../../../lib/share-templates/storage";
import { toShareParamCode } from "../../../lib/share-templates/config";
import type { ShareToneId } from "../../../lib/share-templates/types";
import { shareLinkLabel } from "../../../lib/urlAliases/shareLink";

const TONES: ShareToneId[] = ["default", "casual", "thoughtful", "rally", "hype"];

export interface QueueRow {
  id: string;
  entity_type: "nomination" | "podcast" | "speaker";
  podcast_id: string | null;
  profile_id: string | null;
  attempts: number;
}
export interface PodcastRow { id: string; slug: string; name: string; image_url: string | null; page_config?: unknown }
export interface ProfileRow { id: string; slug: string; x_handle: string | null; first_name: string | null; last_name: string | null; username: string | null; image_url: string | null; page_config?: unknown }

export interface RegenDeps {
  loadNomination(row: QueueRow): Promise<{ podcast: PodcastRow; profile: ProfileRow; votes: number; customTitle: string | null; pageConfig: unknown; hidden: boolean } | null>;
  loadPodcast(row: QueueRow): Promise<PodcastRow | null>;
  loadSpeaker(row: QueueRow): Promise<ProfileRow | null>;
  shareAlias(row: QueueRow): Promise<string | null>;
  podcastFacts(podcastId: string): Promise<Record<string, unknown> | null>;
  speakerFacts(identifier: string): Promise<Record<string, unknown> | null>;
  render(item: CandidateData, opts: RenderOptions): Promise<Buffer>;
  upload(path: string, jpeg: Buffer): Promise<void>;
}

function overridesOf(pageConfig: unknown): ShareOverrides | null {
  const raw = overridesFromPageConfig(pageConfig);
  if (!raw) return null;
  const parsed = ShareOverridesSchema.safeParse(raw);
  return parsed.success ? (parsed.data as ShareOverrides) : null;
}

/** The storage key the browser mint files a person under: slug first (d10). */
function personKey(p: ProfileRow): string {
  return (p.slug || p.x_handle || "").replace(/^@/, "").toLowerCase();
}

function personName(p: ProfileRow): string {
  return `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() || p.username || (p.x_handle ?? "").replace(/^@/, "") || p.slug;
}

export async function regenEntity(deps: RegenDeps, row: QueueRow): Promise<"done" | "skipped"> {
  const alias = await deps.shareAlias(row);
  const siteLabel = alias ? shareLinkLabel(alias) : undefined;

  if (row.entity_type === "nomination") {
    const n = await deps.loadNomination(row);
    if (!n || n.hidden) return "skipped";
    const key = personKey(n.profile);
    const opts = {
      ...applyOverridesToDefaultOpts(
        {
          podcastSlug: n.podcast.slug,
          podcastName: n.podcast.name,
          podcastImageUrl: n.podcast.image_url ?? undefined,
          guestName: personName(n.profile),
          guestXHandle: key,
          guestImageUrl: n.profile.image_url ?? undefined,
          voteCount: n.votes,
          customTitle: n.customTitle,
        },
        overridesOf(n.pageConfig),
      ),
      siteLabel,
    };
    for (const tone of TONES) {
      const jpeg = await deps.render(guestCardFromOpts(opts, tone), renderOptionsFromOpts(opts));
      await deps.upload(getGuestShareImagePath(n.podcast.slug, key, toShareParamCode("guest_share", tone)), jpeg);
    }
    return "done";
  }

  if (row.entity_type === "podcast") {
    const p = await deps.loadPodcast(row);
    if (!p) return "skipped";
    const opts = {
      ...applyOverridesToDefaultOpts({ podcastSlug: p.slug, podcastName: p.name, podcastImageUrl: p.image_url ?? undefined, podcastId: p.id }, overridesOf(p.page_config)),
      siteLabel,
    };
    const facts = await deps.podcastFacts(p.id);
    const jpeg = await deps.render(podcastCardFromOpts({ ...opts, ...(facts ?? {}) }), renderOptionsFromOpts(opts));
    await deps.upload(getPodcastShareImagePath(p.slug, toShareParamCode("podcast_share", "default")), jpeg);
    return "done";
  }

  const s = await deps.loadSpeaker(row);
  if (!s) return "skipped";
  const key = personKey(s);
  const opts = {
    ...applyOverridesToDefaultOpts({ guestName: personName(s), guestXHandle: key, guestImageUrl: s.image_url ?? undefined }, overridesOf(s.page_config)),
    siteLabel,
  };
  const facts = await deps.speakerFacts(key);
  const jpeg = await deps.render(speakerCardFromOpts({ ...opts, ...(facts ?? {}) }), renderOptionsFromOpts(opts));
  await deps.upload(getSpeakerShareImagePath(key, toShareParamCode("speaker_share", "default")), jpeg);
  return "done";
}
```

(The template ids are the ones the browser mint already uses in `lib/canvas-share/generate.ts`: `guest_share` for gd..gh, `podcast_share` for pd, `speaker_share` for sd.)

- [ ] **Step 4: The CLI**

Create `scripts/share-cards/regen-queued.ts`:

```ts
/**
 * Drain share_card_regen_queue: re-render each queued entity's stored share
 * cards with the server renderer and upsert them to their seo-images paths.
 * Runs in the deploy workflows after `supabase db push` (the migration fills the
 * queue; admin link changes add to it). Idempotent: an empty queue exits at once.
 *
 *   node_modules/.bin/tsx scripts/share-cards/regen-queued.ts [--dry-run] [--limit=N] [--concurrency=8]
 *
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SUPABASE_URL (same
 * project; bare avatar filenames resolve against it), SHARE_RENDER_APP_BASE (the
 * deployed site, for the board facts and the image proxy).
 */
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { APP_BASE, initNodeRenderer, renderCardJpeg } from "./lib/nodeRender";
import { regenEntity, type PodcastRow, type ProfileRow, type QueueRow, type RegenDeps } from "./lib/regenEntity";
import { loadPodcastCard, loadSpeakerCard } from "../../lib/canvas-share/candidates/boardFacts";

const args = process.argv.slice(2);
const flag = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const DRY = args.includes("--dry-run");
const LIMIT = Number(flag("limit") ?? Infinity);
const CONCURRENCY = Number(flag("concurrency") ?? 8);

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

// boardFacts fetches relative /api/v2/... URLs (it was written for the browser).
const nodeFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  nodeFetch(typeof input === "string" && input.startsWith("/") ? `${APP_BASE}${input}` : input, init)) as typeof fetch;

const PROFILE_COLS = "id, slug, x_handle, first_name, last_name, username, image_url, page_config";
const PODCAST_COLS = "id, slug, name, image_url, page_config";

async function one<T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T | null> {
  const { data, error } = await q;
  if (error) throw error;
  return (data as T) ?? null;
}

const deps: RegenDeps = {
  async loadNomination(row) {
    const [podcast, profile, meta, count] = await Promise.all([
      one<PodcastRow>(db.from("podcasts").select(PODCAST_COLS).eq("id", row.podcast_id!).maybeSingle()),
      one<ProfileRow>(db.from("profiles").select(PROFILE_COLS).eq("id", row.profile_id!).maybeSingle()),
      one<{ custom_title: string | null; page_config: Record<string, unknown> | null }>(
        db.from("podcast_nomination_metadata").select("custom_title, page_config").eq("podcast_id", row.podcast_id!).eq("nominee_profile_id", row.profile_id!).maybeSingle(),
      ),
      db.from("nomination_signatures").select("id", { count: "exact", head: true }).eq("podcast_id", row.podcast_id!).eq("nominee_profile_id", row.profile_id!),
    ]);
    if (!podcast || !profile) return null;
    if (count.error) throw count.error;
    return {
      podcast,
      profile,
      votes: count.count ?? 0,
      customTitle: meta?.custom_title ?? null,
      pageConfig: meta?.page_config ?? null,
      hidden: meta?.page_config?.hidden === true,
    };
  },
  loadPodcast: (row) => one<PodcastRow>(db.from("podcasts").select(PODCAST_COLS).eq("id", row.podcast_id!).maybeSingle()),
  loadSpeaker: (row) => one<ProfileRow>(db.from("profiles").select(PROFILE_COLS).eq("id", row.profile_id!).maybeSingle()),
  async shareAlias(row) {
    let q = db.from("share_link_aliases").select("alias").eq("entity_type", row.entity_type);
    q = row.podcast_id ? q.eq("podcast_id", row.podcast_id) : q.is("podcast_id", null);
    q = row.profile_id ? q.eq("profile_id", row.profile_id) : q.is("profile_id", null);
    return (await one<{ alias: string }>(q.maybeSingle()))?.alias ?? null;
  },
  async podcastFacts(podcastId) {
    try {
      const c = await loadPodcastCard({ id: podcastId, name: "", image: null });
      return { nominationsCount: c.nominationsCount, votesTotal: c.votesTotal, topGuests: c.topGuests };
    } catch {
      return null;
    }
  },
  async speakerFacts(identifier) {
    try {
      const c = await loadSpeakerCard({ id: "", slug: identifier, xHandle: "", name: "", image: null });
      return { showsCount: c.showsCount, votesTotal: c.votesTotal, topShows: c.topShows };
    } catch {
      return null;
    }
  },
  render: (item, opts) => renderCardJpeg(item, opts),
  async upload(path, jpeg) {
    if (DRY) {
      writeFileSync(`/tmp/regen-${path.replace(/\//g, "_")}`, jpeg);
      return;
    }
    const { error } = await db.storage.from("seo-images").upload(path, jpeg, { contentType: "image/jpeg", upsert: true, cacheControl: "3600" });
    if (error) throw new Error(error.message);
  },
};

(async () => {
  initNodeRenderer();
  const { data, error } = await db
    .from("share_card_regen_queue")
    .select("id, entity_type, podcast_id, profile_id, attempts")
    .order("enqueued_at", { ascending: true })
    .limit(Number.isFinite(LIMIT) ? LIMIT : 100_000);
  if (error) throw error;
  const rows = (data ?? []) as QueueRow[];
  console.log(`[regen] ${rows.length} queued${DRY ? " (dry run: renders to /tmp, uploads and dequeues nothing)" : ""}`);

  let i = 0, done = 0, skipped = 0, failed = 0;
  async function worker() {
    while (i < rows.length) {
      const row = rows[i++];
      try {
        const outcome = await regenEntity(deps, row);
        outcome === "done" ? done++ : skipped++;
        if (!DRY) await db.from("share_card_regen_queue").delete().eq("id", row.id);
      } catch (e) {
        failed++;
        const message = (e as Error).message?.slice(0, 500) ?? "unknown";
        console.warn(`[regen] ${row.entity_type} ${row.podcast_id ?? ""}/${row.profile_id ?? ""}: ${message}`);
        if (!DRY) {
          await db.from("share_card_regen_queue").update({ attempts: row.attempts + 1, last_error: message }).eq("id", row.id);
        }
      }
      if ((done + skipped + failed) % 50 === 0) console.log(`[regen] …${done + skipped + failed}/${rows.length}`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`[regen] done ${done}, skipped ${skipped}, failed ${failed}`);
  if (failed) process.exit(1);
})().catch((e) => {
  console.error("[regen] fatal:", e);
  process.exit(1);
});
```

- [ ] **Step 5: Workflows and CI.md**

Append a job to BOTH deploy workflows (staging shown; production uses `PRODUCTION_*` and `https://dlogos.xyz`):

```yaml
  regen-share-cards:
    # Re-renders the stored share cards the migration (or an admin link change)
    # queued, with the server renderer. After `deploy` so the queue and the
    # share_link_aliases view exist. An empty queue exits in seconds.
    needs: deploy
    runs-on: ubuntu-latest
    timeout-minutes: 60
    env:
      SUPABASE_URL: https://${{ secrets.STAGING_PROJECT_ID }}.supabase.co
      NEXT_PUBLIC_SUPABASE_URL: https://${{ secrets.STAGING_PROJECT_ID }}.supabase.co
      SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.STAGING_SUPABASE_SERVICE_ROLE_KEY }}
      SHARE_RENDER_APP_BASE: https://testnet.dlogos.xyz
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - name: Re-render queued share cards
        run: node_modules/.bin/tsx scripts/share-cards/regen-queued.ts --concurrency=8
```

`CI.md`: add the two secrets (`STAGING_SUPABASE_SERVICE_ROLE_KEY`, `PRODUCTION_SUPABASE_SERVICE_ROLE_KEY`: the project's service-role key from Supabase dashboard → Project Settings → API; never printed, g35) and a short paragraph on the `regen-share-cards` job (what fills the queue, re-running via `workflow_dispatch`, a red job means rows kept their `last_error`).

The secrets themselves are set by the dev (outward-facing change); list them in the PR description.

- [ ] **Step 6: Run the tests, dry-run once against staging**

Run: `npx jest --testPathPatterns 'scripts/share-cards'` (PASS).

Dry run against staging only after Task 1's migration is on staging (i.e. after the develop merge). Before that, run it against the PR's preview branch in Task 11.

- [ ] **Step 7: Commit**

```bash
git add scripts/share-cards .github/workflows/deploy-supabase-to-staging.yaml .github/workflows/deploy-supabase-to-production.yaml CI.md
git commit -m "feat(share-cards): the deploy re-renders queued share cards with the server renderer"
```

---

### Task 11: Docs, full gates, preview-branch verification

**Files:**
- Modify: `docs/features/short-links/architecture.md` (Status: Built; fill Feedback from what the build taught)
- Modify: `docs/features/share-cards/architecture.md` (the footer label; the server renderer exists; the old script is gone)
- Modify: `docs/features/admin-hub/architecture.md` (Links panel: chips, toggle, re-render)
- Modify: `docs/tech-debt.md` (entries below)

- [ ] **Step 1: Docs**

- `short-links.md`: Status → "Built (PR #<n>)"; add the deviations from this plan's header under Trade-offs.
- `share-cards.md`: the footer prints the entity's share link (`resolveSiteLabel` + `fitSiteLabel`), and the "a server-side renderer for the candidates register" owed item is now `scripts/share-cards/lib/nodeRender.ts`.
- `tech-debt.md` (2026-09-28): surfaces that still print `dlogos.xyz` because they build cards outside the seam (Spin reveal deck `prototypes/spin/components/useSpinShareCard.ts`, Swipe share sheet, the admin catalog `ShareCardsCatalog.tsx`, social-feed `MomentDraftPanel.tsx`); the anonymous `/api/v2/share-image/upload` overwrite (pre-existing, found while designing this); auto aliases for podcasts and speakers not built.

- [ ] **Step 2: Full local gates**

```bash
npx tsc --noEmit -p .
F=(${(f)"$(git diff --name-only --diff-filter=d origin/develop -- '*.ts' '*.tsx')"}); npx eslint --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to . "${F[@]}"; echo "eslint exit $?"
npx jest 2>&1 | tail -5
NEXT_DIST_DIR=.next-shortlinks npx next build
```
Expected: tsc 0; eslint exit 0; jest failures identical to develop's baseline (capture develop's failing set with the same command in a clean worktree at the merge base, g86 method, and compare the NAMES); `next build` ends with `✓ Generating static pages`. Then `rm -rf .next-shortlinks` (g150).

- [ ] **Step 3: Push, open the PR, request @arnob's migration review**

Only on the dev's go-ahead. PR to `develop`, body lists: the migration (review owed per n13), the two new GitHub secrets, the plan's deviations, and the verification below.

- [ ] **Step 4: Verify on the PR's Supabase preview branch (after @arnob's review)**

```bash
supabase branches get feature/nomination-short-links --project-ref nlwezarmekvpiyifvudk --experimental -o json > "$SCRATCH/branch.json"   # umask 077, never print values (g35)
PGTAP_DB_URL="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["POSTGRES_URL"])' "$SCRATCH/branch.json")" bash scripts/run-pgtap.sh supabase/tests/database/admin-hub/nomination_short_links.test.sql
```
Expected: `1..25` with every line `ok`. Also run `supabase/tests/database/admin-hub/url_aliases.test.sql` and `milestones/milestone_detection.test.sql` (the new trigger shares the table with the milestone trigger) and confirm both still pass.

Then, against the same branch: `SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… NEXT_PUBLIC_SUPABASE_URL=… SHARE_RENDER_APP_BASE=https://testnet.dlogos.xyz node_modules/.bin/tsx scripts/share-cards/regen-queued.ts --dry-run --limit=5`, open the five-tone JPEGs it wrote, and confirm each prints its `dlogos.xyz/d/<alias>` in Author.

- [ ] **Step 5: Browser check on the Vercel preview (built against the preview branch per the j160 recipe)**

Playwright, desktop 1440 and phone 390, against the deployed preview (g115: a dev server cannot catch a minifier or hydration fault):
- A nomination page: tap Copy link in the share section; the clipboard holds `…/d/<alias>` (query kept when present).
- `/d/<alias>?ref=abc` 307s to the nomination page with `?ref=abc`.
- The hub's Links panel shows the Auto and Shared chips; creating a link, then turning it off, re-renders the Share Cards tiles with the new label, then back.
- A first vote on a pair with no votes: the rally step's Copy link gives the new alias.
- Zero page errors (the known `/sw.js` 404 aside).

- [ ] **Step 6: Record state**

claudestate: update t202 with the PR, the verification results and anything still owed (secrets set? arnob review?), and log the build's durable lessons as gotchas.
