-- assert_x_handle_shape trigger: slug-shaped handles are rejected loudly
-- instead of auto-creating bogus reserved profiles; real handles and
-- profile-FK writes are unaffected.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(7);

-- Slug-shaped handle on nomination_signatures → rejected (no silent profile mint).
SELECT throws_ok(
  $$ INSERT INTO public.nomination_signatures
       (podcast_id, x_handle, first_name, last_name, email, invite_code, signature_number)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'elon-musk-bd8ff6',
        'Slug', 'Leak', 'slugleak@test.dlogos', 'slug0001', 1) $$,
  '23514',
  'nomination_signatures.x_handle: ''elon-musk-bd8ff6'' is not a valid X handle (did a profile slug leak into a handle field?)',
  'signatures: slug-shaped x_handle is rejected'
);

-- Same guard on topics (different column name, TG_ARGV-driven).
SELECT throws_ok(
  $$ INSERT INTO public.topics (type, title, podcast_id, speaker_x_handle, creator_id)
     SELECT 'statement', 'leak test', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
            'michael-saylor-62a357', p.id
     FROM public.profiles p WHERE p.email = 'alice@test.dlogos' $$,
  '23514',
  'topics.speaker_x_handle: ''michael-saylor-62a357'' is not a valid X handle (did a profile slug leak into a handle field?)',
  'topics: slug-shaped speaker_x_handle is rejected'
);

-- Same guard on the content children (metadata stands in for all seven).
SELECT throws_ok(
  $$ INSERT INTO public.podcast_nomination_metadata (podcast_id, x_handle, page_views_count)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', '@joe-gebbia-962ff3', 1) $$,
  '23514',
  'podcast_nomination_metadata.x_handle: ''@joe-gebbia-962ff3'' is not a valid X handle (did a profile slug leak into a handle field?)',
  'metadata: slug-shaped x_handle is rejected'
);

-- No bogus profile was created by any of the rejected writes.
SELECT is(
  (SELECT count(*)::int FROM public.profiles WHERE x_handle LIKE '%-%'),
  0,
  'rejected writes minted no slug-handled profiles'
);

-- Real (never-seen) handle still auto-creates a reserved profile.
SELECT lives_ok(
  $$ INSERT INTO public.nomination_signatures
       (podcast_id, x_handle, first_name, last_name, email, invite_code, signature_number)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', '@BrandNewHandle42',
        'New', 'Handle', 'newhandle@test.dlogos', 'newh0001', 1) $$,
  'legit handle insert still works'
);
SELECT is(
  (SELECT profile_type::text FROM public.profiles WHERE x_handle = '@brandnewhandle42'),
  'reserved',
  'legit unknown handle still auto-creates a reserved profile'
);

-- Profile-FK write for an X-less nominee is untouched by the guard.
INSERT INTO public.profiles (id, first_name, last_name, profile_type, node_type)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-000000000888', 'No', 'Xaccount', 'reserved', 'kol');
SELECT lives_ok(
  $$ INSERT INTO public.nomination_signatures
       (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000888',
        'Fan', 'One', 'xlessfan@test.dlogos', 'xles0002', 1) $$,
  'X-less FK-only signature insert is unaffected by the guard'
);

SELECT * FROM finish();
ROLLBACK;
