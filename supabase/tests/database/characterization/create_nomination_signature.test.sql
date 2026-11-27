-- Characterization test for create_nomination_signature.
-- Locks in the write path's current behavior: idempotency on (podcast, handle, email),
-- monotonic signature_number, invite_code generation, referrer linkage.
--
-- Latest function definition: supabase/migrations/20260116000001_petition_style_nominations.sql:386
-- Returns: id UUID, invite_code VARCHAR(10), signature_number INTEGER, is_new BOOLEAN.

BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(10);

-- Test 1: New signature on existing nomination returns is_new=true
SELECT ok(
  (SELECT (r).is_new FROM create_nomination_signature(
    p_podcast_id := 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
    p_x_handle   := '@elonmusk',
    p_signer_id  := NULL,
    p_first_name := 'Newbie',
    p_last_name  := 'Signer',
    p_email      := 'newbie@test.dlogos'
  ) AS r),
  'New signer returns is_new=true'
);

-- Test 2: After Test 1's insert, Lex × Elon has 5 rows total
SELECT is(
  (SELECT COUNT(*)::int FROM nomination_signatures
   WHERE podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'
     AND x_handle   = '@elonmusk'),
  5,
  'After insert: Lex × Elon has 5 signatures'
);

-- Test 3: Idempotency — duplicate (podcast, handle, email) returns is_new=false
SELECT ok(
  NOT (SELECT (r).is_new FROM create_nomination_signature(
    p_podcast_id := 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
    p_x_handle   := '@elonmusk',
    p_signer_id  := NULL,
    p_first_name := 'Alice',
    p_last_name  := 'Duplicate',
    p_email      := 'alice@test.dlogos'
  ) AS r),
  'Duplicate (podcast, handle, email) returns is_new=false'
);

-- Test 4: Idempotent call did NOT insert a new row
SELECT is(
  (SELECT COUNT(*)::int FROM nomination_signatures
   WHERE podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'
     AND x_handle   = '@elonmusk'),
  5,
  'Idempotent duplicate did not insert'
);

-- Test 5: invite_code stays unique across all signatures
SELECT is(
  (SELECT COUNT(*)::int FROM nomination_signatures),
  (SELECT COUNT(DISTINCT invite_code)::int FROM nomination_signatures),
  'invite_codes remain unique after new insert'
);

-- Test 6: signature_number values for Lex × Elon are 1..5 (monotonic, no gaps)
SELECT results_eq(
  $$ SELECT signature_number FROM nomination_signatures
     WHERE podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'
       AND x_handle   = '@elonmusk'
     ORDER BY signature_number $$,
  $$ VALUES (1::int), (2), (3), (4), (5) $$,
  'signature_number is 1..N monotonic'
);

-- Test 7: First signature on a brand-new (podcast, handle) starts at signature_number=1
SELECT is(
  (SELECT (r).signature_number FROM create_nomination_signature(
    p_podcast_id := 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003'::uuid,
    p_x_handle   := '@elonmusk',  -- not nominated for Tim yet
    p_signer_id  := NULL,
    p_first_name := 'FirstOnTim',
    p_last_name  := 'Signer',
    p_email      := 'firstontim@test.dlogos'
  ) AS r),
  1,
  'First signature on new (podcast, handle) gets signature_number=1'
);

-- Test 8: signer_id is preserved when provided
SELECT is(
  (SELECT signer_id FROM nomination_signatures
   WHERE email = 'alice@test.dlogos'
     AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'
     AND x_handle   = '@elonmusk'),
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000001'::uuid,
  'signer_id preserved on existing signature'
);

-- Test 9: referrer_code is stored when provided
DO $$
DECLARE r record;
BEGIN
  SELECT * INTO r FROM create_nomination_signature(
    p_podcast_id    := 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
    p_x_handle      := '@sama',
    p_signer_id     := NULL,
    p_first_name    := 'Referred',
    p_last_name     := 'User',
    p_email         := 'referred@test.dlogos',
    p_referrer_code := 'lexelo01'
  );
END $$;
SELECT is(
  (SELECT referrer_code FROM nomination_signatures
   WHERE email = 'referred@test.dlogos'),
  'lexelo01'::varchar,
  'referrer_code stored'
);

-- Test 10: comment text preserved
DO $$
DECLARE r record;
BEGIN
  SELECT * INTO r FROM create_nomination_signature(
    p_podcast_id := 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'::uuid,
    p_x_handle   := '@naval',
    p_signer_id  := NULL,
    p_first_name := 'Commenter',
    p_last_name  := 'Q',
    p_email      := 'commenter@test.dlogos',
    p_comment    := 'Yes please, more philosophy'
  );
END $$;
SELECT is(
  (SELECT comment FROM nomination_signatures WHERE email = 'commenter@test.dlogos'),
  'Yes please, more philosophy',
  'comment text stored'
);

SELECT * FROM finish();
ROLLBACK;
