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
