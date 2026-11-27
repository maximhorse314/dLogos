-- get_nomination_counts_v2 regrouped by nominee_profile_id.
-- Fixture baseline: Lex (200000000001) has elon=4, sama=2, naval=1.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(5);

-- 1. Top row (default sort: votes DESC): total_count=4, slug NOT NULL, x_handle='@elonmusk'
SELECT is(
  (SELECT row(total_count::bigint, slug IS NOT NULL, x_handle)::text
   FROM get_nomination_counts_v2(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'
   )
   ORDER BY total_count DESC NULLS LAST
   LIMIT 1),
  row(4::bigint, true, '@elonmusk')::text,
  'top nominee: total_count=4, slug NOT NULL, x_handle=@elonmusk'
);

-- 2. Lex has 3 distinct nominee rows and total_nominees = 3
SELECT is(
  (SELECT row(count(*)::int, max(total_nominees)::bigint)::text
   FROM get_nomination_counts_v2(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_limit => 100
   )),
  row(3, 3::bigint)::text,
  'Lex: 3 nominee rows and total_nominees = 3'
);

-- 3. Add X-less nominee + 1 signature; assert 4 rows total and one with x_handle IS NULL, total_count=1
INSERT INTO public.profiles (id, first_name, last_name, profile_type, node_type)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-000000000888', 'No', 'Xaccount', 'reserved', 'kol');

INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000888',
   'Fan', 'Two', 'fan2@test.dlogos', 'xles0002', 1);

SELECT is(
  (SELECT row(
     (SELECT count(*)::int
      FROM get_nomination_counts_v2('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', p_limit => 100)),
     EXISTS (
       SELECT 1
       FROM get_nomination_counts_v2('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', p_limit => 100)
       WHERE x_handle IS NULL AND total_count = 1::bigint
     )
   )::text),
  row(4, true)::text,
  'after X-less nominee: 4 rows, one with x_handle IS NULL and total_count=1'
);

-- 4. p_x_handle bare form 'elonmusk' filters to exactly 1 row with total_count=4
SELECT is(
  (SELECT row(count(*)::int, max(total_count)::bigint)::text
   FROM get_nomination_counts_v2(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_x_handle => 'elonmusk'
   )),
  row(1, 4::bigint)::text,
  'p_x_handle bare "elonmusk" filters to 1 row with total_count=4'
);

-- 5. p_nominee_profile_id filter: X-less profile UUID → 1 row, total_count=1
SELECT is(
  (SELECT row(count(*)::int, max(total_count)::bigint)::text
   FROM get_nomination_counts_v2(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_nominee_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000888'
   )),
  row(1, 1::bigint)::text,
  'p_nominee_profile_id filter: 1 row, total_count=1 for X-less profile'
);

SELECT * FROM finish();
ROLLBACK;
