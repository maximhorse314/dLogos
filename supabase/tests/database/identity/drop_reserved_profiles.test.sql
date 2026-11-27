-- reserved_profiles DROP + legacy-unique retirement tests.
-- Verifies post-drop invariants after 20260610100016.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(4);

-- 1. reserved_profiles table is gone
SELECT ok(
  to_regclass('public.reserved_profiles') IS NULL,
  'reserved_profiles table is gone'
);

-- 2. Legacy x_handle-based unique is retired
SELECT is(
  (SELECT count(*)::int
   FROM   pg_constraint
   WHERE  conname = 'nomination_signatures_podcast_handle_email_unique'),
  0,
  'legacy podcast_handle_email unique is retired'
);

-- 3. Nominee-profile-based unique is still present
SELECT is(
  (SELECT count(*)::int
   FROM   pg_constraint
   WHERE  conname = 'nomination_signatures_podcast_nominee_email_unique'),
  1,
  'nominee_profile_id unique constraint is still present'
);

-- 4. Duplicate (podcast, nominee_profile_id, email) is still rejected after the
--    legacy unique was dropped. Self-contained setup: an X-less reserved
--    profile plus its first signature, then the duplicate must throw.
INSERT INTO public.profiles (id, first_name, last_name, profile_type, node_type)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-000000000777', 'No', 'Xaccount', 'reserved', 'kol');
INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000777',
   'Fan', 'One', 'fan1@test.dlogos', 'dupl0000', 1);
SELECT throws_ok(
  $$ INSERT INTO public.nomination_signatures
       (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000777',
        'Dup', 'Fan', 'fan1@test.dlogos', 'dupl0001', 2) $$,
  '23505', NULL,
  'duplicate (podcast, nominee, email) still rejected after legacy unique drop'
);

SELECT * FROM finish();
ROLLBACK;
