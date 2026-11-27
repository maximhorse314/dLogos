-- Characterization test for get_nomination_signer_stats.
-- Source: supabase/migrations/20260116000001_petition_style_nominations.sql:485
-- Returns the returning-signer stats: their signature_number, total signatures,
-- signatures_since_you, invite_code, share_views, next_milestone, etc.

BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(7);

-- Test 1: Alice signed Lex × Elon first (signature_number=1). 4 total signatures.
SELECT is(
  (SELECT signature_number FROM get_nomination_signer_stats(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
    '@elonmusk',
    'alice@test.dlogos'::varchar)),
  1,
  'Alice is signature #1 for Lex × Elon'
);

-- Test 2: total_signatures = 4
SELECT is(
  (SELECT total_signatures FROM get_nomination_signer_stats(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
    '@elonmusk',
    'alice@test.dlogos'::varchar)),
  4,
  'Total signatures for Lex × Elon is 4'
);

-- Test 3: signatures_since_you uses strict > on created_at.
-- Fixture inserts all 4 rows in one statement so their created_at is identical
-- (transaction-start clock), and strict > yields 0. Characterizes the real
-- contract: "signatures inserted *after* you" — simultaneous rows don't count.
-- In production, real time gaps make this work as users expect.
SELECT is(
  (SELECT signatures_since_you FROM get_nomination_signer_stats(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
    '@elonmusk',
    'alice@test.dlogos'::varchar)),
  0,
  'signatures_since_you = 0 when all inserts share created_at (strict > semantics)'
);

-- Test 4: invite_code = 'lexelo01' from fixture
SELECT is(
  (SELECT invite_code FROM get_nomination_signer_stats(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
    '@elonmusk',
    'alice@test.dlogos'::varchar))::text,
  'lexelo01',
  'Alice''s invite_code is lexelo01'
);

-- Test 5: next_milestone = 100 (total is 4, first milestone is 100)
SELECT is(
  (SELECT next_milestone FROM get_nomination_signer_stats(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
    '@elonmusk',
    'alice@test.dlogos'::varchar)),
  100,
  'Next milestone is 100'
);

-- Test 6: signatures_to_milestone = 100 - 4 = 96
SELECT is(
  (SELECT signatures_to_milestone FROM get_nomination_signer_stats(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
    '@elonmusk',
    'alice@test.dlogos'::varchar)),
  96,
  'signatures_to_milestone = 96 (100 - 4)'
);

-- Test 7: Unknown email returns empty result set
SELECT is_empty(
  $$ SELECT * FROM get_nomination_signer_stats(
       'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
       '@elonmusk',
       'nonexistent@test.dlogos'::varchar) $$,
  'Unknown email returns no rows'
);

SELECT * FROM finish();
ROLLBACK;
