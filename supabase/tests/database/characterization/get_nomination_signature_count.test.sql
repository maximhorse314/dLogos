-- Characterization test for get_nomination_signature_count.
-- Source: supabase/migrations/20260116000001_petition_style_nominations.sql:565
-- Returns INTEGER count of nomination_signatures for (podcast, handle).

BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(5);

-- Lex × Elon: 4 signatures
SELECT is(
  get_nomination_signature_count(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
    '@elonmusk'),
  4,
  'Lex × Elon = 4'
);

-- Lex × Sama: 2 signatures
SELECT is(
  get_nomination_signature_count(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
    '@sama'),
  2,
  'Lex × Sama = 2'
);

-- All-In × Tucker: 2 signatures
SELECT is(
  get_nomination_signature_count(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000002'::uuid,
    '@tuckercarlson'),
  2,
  'All-In × Tucker = 2'
);

-- Non-existent (podcast, handle) returns 0
SELECT is(
  get_nomination_signature_count(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000003'::uuid,
    '@elonmusk'),
  0,
  'Tim × Elon (not nominated) = 0'
);

-- Non-existent podcast returns 0
SELECT is(
  get_nomination_signature_count(
    '00000000-0000-0000-0000-000000000000'::uuid,
    '@elonmusk'),
  0,
  'Unknown podcast = 0'
);

SELECT * FROM finish();
ROLLBACK;
