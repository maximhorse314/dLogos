-- nomination_children_profile.test.sql
-- pgTAP coverage for 20260610100010_nomination_children_nominee_profile.sql.
--
-- Tests:
--   1.  Fixture catalysts all linked (zero orphans after backfill)
--   2.  Fixture metadata all linked (zero orphans after backfill)
--   3.  catalysts: handle-only insert → auto-creates reserved profile
--   4.  metadata: FK-only insert → derives x_handle from profile
--   5.  nomination_shares: normalization — bare/mixed-case → @lowercase
--   6.  nomination_shares: dedupe UNIQUE constraint exists
--   7.  podcast_nomination_research: canonical CHECK exists
--   8.  nomination_videos: handle-only insert → linked (trigger fires on this table)
--   9.  podcast_embedded_media: both-NULL insert lives_ok (x_handle nullable)
--   10. Generic trigger mismatch raises P0001 on nomination_catalysts

BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(13);

-- ─── 1. Fixture integrity — catalysts all linked ─────────────────────────────
-- Every catalyst row seeded by _load.sql must have nominee_profile_id (backfill).
SELECT is(
  (SELECT count(*)::int
   FROM public.nomination_catalysts
   WHERE x_handle IS NOT NULL AND nominee_profile_id IS NULL),
  0,
  'every fixture catalyst row with a nominee handle got nominee_profile_id from backfill'
);

-- ─── 2. Fixture integrity — metadata all linked ──────────────────────────────
SELECT is(
  (SELECT count(*)::int
   FROM public.podcast_nomination_metadata
   WHERE x_handle IS NOT NULL AND nominee_profile_id IS NULL),
  0,
  'every fixture metadata row with a nominee handle got nominee_profile_id from backfill'
);

-- ─── 3. catalysts: handle-only insert → auto-creates reserved profile ────────
-- Insert a new catalyst using a brand-new x_handle (not in profiles fixture).
INSERT INTO public.nomination_catalysts
  (podcast_id, x_handle, name, descriptor)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
   '@BrandNewCatalystGuy', 'Brand New Person', 'Test descriptor');

SELECT is(
  (SELECT p.profile_type::text
   FROM public.nomination_catalysts nc
   JOIN public.profiles p ON nc.nominee_profile_id = p.id
   WHERE nc.x_handle = '@brandnewcatalystguy'),
  'reserved',
  'catalyst handle-only insert auto-created a reserved nominee profile'
);

-- ─── 4. metadata: FK-only insert → derives x_handle from profile ─────────────
-- Insert using only nominee_profile_id (no x_handle); trigger derives it.
INSERT INTO public.podcast_nomination_metadata
  (podcast_id, nominee_profile_id, page_views_count)
SELECT
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000002',
  p.id,
  42
FROM public.profiles p WHERE p.x_handle = '@elonmusk';

SELECT is(
  (SELECT pnm.x_handle
   FROM public.podcast_nomination_metadata pnm
   JOIN public.profiles p ON pnm.nominee_profile_id = p.id
   WHERE p.x_handle = '@elonmusk' AND pnm.podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000002'),
  '@elonmusk',
  'metadata FK-only insert derives x_handle from the nominee profile'
);

-- ─── 5. nomination_shares: normalization — bare/mixed-case → @lowercase ─────
-- Insert with mixed-case x_handle; trigger should canonicalize.
INSERT INTO public.nomination_shares
  (podcast_id, x_handle, sharer_id, platform)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
   '@SamaUPPERCASE',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
   'x');

SELECT is(
  (SELECT x_handle
   FROM public.nomination_shares
   WHERE sharer_id = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000001'
     AND platform = 'x'
     AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
  '@samauppercase',
  'nomination_shares trigger normalizes mixed-case x_handle to @lowercase'
);

-- ─── 6. nomination_shares: dedupe UNIQUE constraint exists ───────────────────
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    WHERE t.relname = 'nomination_shares'
      AND c.contype = 'u'
      AND c.conname = 'nomination_shares_podcast_id_x_handle_sharer_id_platform_key'
  ),
  'nomination_shares has the UNIQUE constraint on (podcast_id, x_handle, sharer_id, platform)'
);

-- ─── 7. podcast_nomination_research: canonical CHECK exists ──────────────────
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    WHERE t.relname = 'podcast_nomination_research'
      AND c.contype = 'c'
      AND c.conname = 'chk_podcast_nomination_research_x_handle_at_lower'
  ),
  'podcast_nomination_research has the x_handle @lowercase canonical CHECK'
);

-- ─── 8. nomination_videos: handle-only insert → auto-linked ─────────────────
-- nomination_videos requires: podcast_id NOT NULL, x_handle NOT NULL.
-- Optional nullable columns: signature_id, mux_upload_id, etc. — omit them.
INSERT INTO public.nomination_videos
  (podcast_id, x_handle)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@naval');

SELECT is(
  (SELECT p.x_handle
   FROM public.nomination_videos nv
   JOIN public.profiles p ON nv.nominee_profile_id = p.id
   WHERE nv.x_handle = '@naval'
     AND nv.podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
  '@naval',
  'nomination_videos handle-only insert links to the existing naval profile'
);

-- ─── 9. podcast_embedded_media: podcast-level (x_handle NULL) lives_ok ───────
-- podcast_embedded_media.x_handle is nullable; a podcast-level media row has
-- podcast_id set but no x_handle or nominee_profile_id (both NULL = valid).
-- The CHECK `podcast_embedded_media_requires_podcast_or_handle` requires at
-- least podcast_id or x_handle, so we set podcast_id.
-- Required NOT NULL columns: asset_url, order, status, show_on_podcast,
-- show_on_speaker, show_on_nomination, asset_type.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_embedded_media
       (podcast_id, asset_url, "order", status, show_on_podcast, show_on_speaker,
        show_on_nomination, asset_type)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'https://example.com/media.mp4', 0, 'approved',
        true, false, false, 'media') $$,
  'podcast_embedded_media with x_handle and nominee_profile_id NULL (podcast-level) inserts without error'
);

-- ─── 10. Generic trigger mismatch raises P0001 on nomination_catalysts ────────
SELECT throws_ok(
  $$ INSERT INTO public.nomination_catalysts
       (podcast_id, x_handle, nominee_profile_id, name)
     SELECT
       'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
       '@elonmusk',
       p.id,
       'Mismatch Catalyst'
     FROM public.profiles p WHERE p.x_handle = '@sama' $$,
  'P0001',
  NULL,
  'nomination_catalysts trigger raises P0001 when x_handle/nominee_profile_id mismatch'
);

-- ─── 11. reparent_nominee_content moves catalysts + signature ────────────────
-- Profile A gets the handle; profile B is the survivor.
-- Step ordering mirrors the merge flow: give B the handle first (so the
-- consistency trigger on nomination_catalysts can verify x_handle matches the
-- profile it points at), then call reparent_nominee_content(A → B).
DO $$
DECLARE
  v_a UUID := gen_random_uuid();
  v_b UUID := gen_random_uuid();
BEGIN
  -- A: handle-holder (will be vacated)
  INSERT INTO public.profiles (id, x_handle, profile_type, node_type)
  VALUES (v_a, '@reparent_test_a', 'reserved', 'kol');

  -- B: survivor (has email but no handle yet — mirrors pre-merge state)
  INSERT INTO public.profiles (id, profile_type, node_type, email)
  VALUES (v_b, 'user', 'kol', 'reparent-test-b@example.com');

  -- Catalyst row on A
  INSERT INTO public.nomination_catalysts (podcast_id, x_handle, nominee_profile_id, name, descriptor)
  VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@reparent_test_a', v_a, 'Reparent Catalyst', 'test');

  -- Signature row on A (include required NOT NULL columns)
  INSERT INTO public.nomination_signatures
    (podcast_id, x_handle, nominee_profile_id, first_name, last_name, email, invite_code)
  VALUES
    ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@reparent_test_a', v_a,
     'Reparent', 'Signer', 'reparent-signer@example.com', 'rprtsign');

  -- Free handle on A (mirrors step 1 of merge flow)
  UPDATE public.profiles SET x_handle = NULL, username = NULL WHERE id = v_a;

  -- Give B the handle (mirrors step 2 — consistency trigger now expects B)
  UPDATE public.profiles SET x_handle = '@reparent_test_a' WHERE id = v_b;

  -- Reparent everything
  PERFORM public.reparent_nominee_content(v_a, v_b);

  -- Store ids for assertions outside DO block via temp table
  CREATE TEMP TABLE _reparent_test (from_id UUID, to_id UUID) ON COMMIT DROP;
  INSERT INTO _reparent_test VALUES (v_a, v_b);
END $$;

SELECT is(
  (SELECT count(*)::int
   FROM public.nomination_catalysts nc
   JOIN _reparent_test rt ON nc.nominee_profile_id = rt.to_id
   WHERE nc.x_handle = '@reparent_test_a'),
  1,
  'reparent_nominee_content moves nomination_catalysts row to the survivor profile'
);

SELECT is(
  (SELECT count(*)::int
   FROM public.nomination_signatures ns
   JOIN _reparent_test rt ON ns.nominee_profile_id = rt.to_id
   WHERE ns.x_handle = '@reparent_test_a'),
  1,
  'reparent_nominee_content moves nomination_signatures row to the survivor profile'
);

-- ─── 12. After reparent, DELETE of the vacated profile lives_ok ───────────────
SELECT lives_ok(
  $$ DELETE FROM public.profiles WHERE id = (SELECT from_id FROM _reparent_test) $$,
  'DELETE of vacated profile succeeds after reparent_nominee_content (no RESTRICT violation)'
);

SELECT * FROM finish();
ROLLBACK;
