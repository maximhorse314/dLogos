-- sync_nominee_profile trigger: all four quadrants + X-less nominees + dedupe.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(9);

SELECT is(
  (SELECT count(*)::int FROM public.nomination_signatures WHERE nominee_profile_id IS NULL),
  0,
  'every fixture signature got nominee_profile_id from the trigger'
);

SELECT is(
  (SELECT profile_type::text FROM public.profiles WHERE x_handle = '@elonmusk'),
  'reserved',
  'handle-only insert auto-created a reserved profile'
);

INSERT INTO public.nomination_signatures
  (podcast_id, x_handle, first_name, last_name, email, invite_code, signature_number)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', '@ElonMusk', 'Norm', 'Alize', 'norm@test.dlogos', 'norm0001', 1);
SELECT is(
  (SELECT x_handle FROM public.nomination_signatures WHERE email = 'norm@test.dlogos'),
  '@elonmusk',
  'trigger normalizes x_handle to @lowercase'
);
SELECT is(
  (SELECT count(*)::int FROM public.profiles WHERE x_handle = '@elonmusk'),
  1,
  'normalized variant resolved to the SAME profile (no duplicate)'
);

INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003', p.id, 'Fk', 'Only', 'fkonly@test.dlogos', 'fkon0001', 1
FROM public.profiles p WHERE p.x_handle = '@sama';
SELECT is(
  (SELECT x_handle FROM public.nomination_signatures WHERE email = 'fkonly@test.dlogos'),
  '@sama',
  'FK-only insert derives x_handle from the profile'
);

INSERT INTO public.profiles (id, first_name, last_name, profile_type, node_type)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-000000000777', 'No', 'Xaccount', 'reserved', 'kol');
INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000777',
   'Fan', 'One', 'fan1@test.dlogos', 'xles0001', 1);
SELECT ok(
  (SELECT x_handle FROM public.nomination_signatures WHERE email = 'fan1@test.dlogos') IS NULL,
  'X-less nominee signature stores NULL x_handle'
);

SELECT throws_ok(
  $$ INSERT INTO public.nomination_signatures
       (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000777',
        'Fan', 'One', 'fan1@test.dlogos', 'xles0002', 2) $$,
  '23505', NULL,
  'duplicate (podcast, nominee, email) rejected for X-less nominees'
);

SELECT throws_ok(
  $$ INSERT INTO public.nomination_signatures
       (podcast_id, x_handle, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
     SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003', '@elonmusk', p.id, 'Mis', 'Match', 'mm@test.dlogos', 'mism0001', 1
     FROM public.profiles p WHERE p.x_handle = '@sama' $$,
  'P0001', NULL,
  'x_handle/nominee_profile_id mismatch raises'
);

SELECT throws_ok(
  $$ INSERT INTO public.nomination_signatures
       (podcast_id, first_name, last_name, email, invite_code, signature_number)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'No', 'Nominee', 'nn@test.dlogos', 'none0001', 1) $$,
  'P0001', NULL,
  'signature without any nominee identity raises'
);

SELECT * FROM finish();
ROLLBACK;
