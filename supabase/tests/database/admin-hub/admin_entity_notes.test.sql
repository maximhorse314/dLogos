BEGIN;
SELECT plan(9);

SELECT has_table('public', 'admin_entity_notes', 'table exists');
SELECT has_column('public', 'admin_entity_notes', 'entity_type', 'entity_type');
SELECT has_column('public', 'admin_entity_notes', 'author_email', 'author_email');
SELECT col_not_null('public', 'admin_entity_notes', 'body', 'body not null');

-- Fixture rows the seed carries.
SELECT id AS podcast_id FROM public.podcasts ORDER BY created_at LIMIT 1 \gset
SELECT id AS profile_id FROM public.profiles WHERE profile_type = 'reserved' ORDER BY created_at LIMIT 1 \gset

-- typed refs: a podcast note carries podcast_id only
SELECT lives_ok(
  format($$INSERT INTO public.admin_entity_notes (entity_type, podcast_id, body, author_email) VALUES ('podcast', %L, 'ok', 'a@dlogos.xyz')$$, :'podcast_id'),
  'podcast note inserts');
SELECT throws_ok(
  format($$INSERT INTO public.admin_entity_notes (entity_type, podcast_id, profile_id, body, author_email) VALUES ('podcast', %L, %L, 'x', 'a@dlogos.xyz')$$, :'podcast_id', :'profile_id'),
  '23514', NULL, 'podcast note with a profile_id is rejected by the CHECK');
SELECT throws_ok(
  format($$INSERT INTO public.admin_entity_notes (entity_type, profile_id, body, author_email) VALUES ('nomination', %L, 'x', 'a@dlogos.xyz')$$, :'profile_id'),
  '23514', NULL, 'nomination note needs both refs');

-- append-only: UPDATE and DELETE raise even for the owner role
SELECT throws_ok(
  $$UPDATE public.admin_entity_notes SET body = 'edited'$$,
  'P0001', NULL, 'update raises');
SELECT throws_ok(
  $$DELETE FROM public.admin_entity_notes$$,
  'P0001', NULL, 'delete raises');

SELECT * FROM finish();
ROLLBACK;
