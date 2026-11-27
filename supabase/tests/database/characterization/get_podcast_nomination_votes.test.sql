-- Characterization test for get_podcast_nomination_votes.
-- Locks in current behavior so Phase 6's _v2 must produce identical output.
--
-- Latest function definition: supabase/migrations/20260303000002_dynamic_field_taxonomy.sql:18
-- Reads from public.nomination_signatures (canonical votes source per docs/features/database/playbook.md).
-- RETURNS TABLE (podcast_id, x_handle, voter_id, votes_count, first_vote_at,
--                podcast JSONB, nominee JSONB, voter JSONB, votes JSONB).

BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(8);

-- Test 1: Lex returns 3 nominees aggregated by (podcast, x_handle), counts correct.
-- Group by (podcast, x_handle) only (voter=false) to aggregate to nominee level.
SELECT results_eq(
  $$ SELECT x_handle::text, votes_count::int
     FROM get_podcast_nomination_votes(
       p_podcast_id := 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
       p_group_by_voter := FALSE,
       p_include_podcast := FALSE,
       p_include_nominee := FALSE,
       p_include_voter := FALSE,
       p_include_votes := FALSE
     )
     ORDER BY votes_count DESC, x_handle $$,
  $$ VALUES ('@elonmusk', 4), ('@sama', 2), ('@naval', 1) $$,
  'Lex returns 3 nominees with vote counts 4/2/1'
);

-- Test 2: Filter by x_handle returns single row.
SELECT results_eq(
  $$ SELECT x_handle::text, votes_count::int
     FROM get_podcast_nomination_votes(
       p_podcast_id := 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
       p_x_handle := '@elonmusk',
       p_group_by_voter := FALSE,
       p_include_podcast := FALSE,
       p_include_nominee := FALSE,
       p_include_voter := FALSE,
       p_include_votes := FALSE
     ) $$,
  $$ VALUES ('@elonmusk', 4) $$,
  'Filter by x_handle returns matching nominee only'
);

-- Test 3: Non-existent podcast returns empty.
SELECT is_empty(
  $$ SELECT 1 FROM get_podcast_nomination_votes(
       p_podcast_id := '00000000-0000-0000-0000-000000000000'::uuid,
       p_group_by_voter := FALSE,
       p_include_podcast := FALSE,
       p_include_nominee := FALSE,
       p_include_voter := FALSE,
       p_include_votes := FALSE
     ) $$,
  'Non-existent podcast returns no rows'
);

-- Test 4: All-In returns Tucker × 2.
SELECT results_eq(
  $$ SELECT x_handle::text, votes_count::int
     FROM get_podcast_nomination_votes(
       p_podcast_id := 'aaaaaaaa-aaaa-aaaa-aaaa-200000000002'::uuid,
       p_group_by_voter := FALSE,
       p_include_podcast := FALSE,
       p_include_nominee := FALSE,
       p_include_voter := FALSE,
       p_include_votes := FALSE
     ) $$,
  $$ VALUES ('@tuckercarlson', 2) $$,
  'All-In returns Tucker × 2'
);

-- Test 5: Lex row count is exactly 3.
SELECT is(
  (SELECT COUNT(*)::int FROM get_podcast_nomination_votes(
     p_podcast_id := 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
     p_group_by_voter := FALSE,
     p_include_podcast := FALSE,
     p_include_nominee := FALSE,
     p_include_voter := FALSE,
     p_include_votes := FALSE
   )),
  3,
  'Lex returns exactly 3 nominee rows'
);

-- Test 6: Sum of votes across Lex = 7 (4 + 2 + 1).
SELECT is(
  (SELECT SUM(votes_count)::int FROM get_podcast_nomination_votes(
     p_podcast_id := 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
     p_group_by_voter := FALSE,
     p_include_podcast := FALSE,
     p_include_nominee := FALSE,
     p_include_voter := FALSE,
     p_include_votes := FALSE
   )),
  7,
  'Lex total votes = 4 + 2 + 1 = 7'
);

-- Test 7: nominee JSONB includes x_handle (back-compat field that v2 must preserve).
SELECT is(
  (SELECT nominee->>'x_handle' FROM get_podcast_nomination_votes(
     p_podcast_id := 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
     p_x_handle := '@elonmusk',
     p_group_by_voter := FALSE,
     p_include_nominee := TRUE,
     p_include_podcast := FALSE,
     p_include_voter := FALSE,
     p_include_votes := FALSE
   ) LIMIT 1),
  '@elonmusk',
  'nominee JSONB carries x_handle (back-compat)'
);

-- Test 8: nominee JSONB carries first_name/last_name from profiles (consolidated identity table).
SELECT is(
  (SELECT nominee->>'first_name' FROM get_podcast_nomination_votes(
     p_podcast_id := 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
     p_x_handle := '@elonmusk',
     p_group_by_voter := FALSE,
     p_include_nominee := TRUE,
     p_include_podcast := FALSE,
     p_include_voter := FALSE,
     p_include_votes := FALSE
   ) LIMIT 1),
  'Elon',
  'nominee JSONB sourced from profiles first_name (consolidated identity table)'
);

SELECT * FROM finish();
ROLLBACK;
