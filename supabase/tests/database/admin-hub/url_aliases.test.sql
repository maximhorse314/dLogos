BEGIN;
SELECT plan(14);

SELECT has_table('public', 'url_aliases', 'table exists');
SELECT has_column('public', 'url_aliases', 'alias', 'alias');
SELECT has_column('public', 'url_aliases', 'disabled', 'disabled');
SELECT has_column('public', 'url_aliases', 'created_by', 'created_by');
SELECT col_not_null('public', 'url_aliases', 'entity_type', 'entity_type not null');

-- Fixture rows the seed carries.
SELECT id AS podcast_id FROM public.podcasts ORDER BY created_at LIMIT 1 \gset
SELECT id AS profile_id FROM public.profiles WHERE profile_type = 'reserved' ORDER BY created_at LIMIT 1 \gset

SELECT lives_ok(
  format($$INSERT INTO public.url_aliases (alias, entity_type, podcast_id) VALUES ('jre', 'podcast', %L)$$, :'podcast_id'),
  'podcast alias inserts');

-- typed refs: each kind carries exactly its own pair
SELECT throws_ok(
  format($$INSERT INTO public.url_aliases (alias, entity_type, podcast_id, profile_id) VALUES ('jre-two', 'podcast', %L, %L)$$, :'podcast_id', :'profile_id'),
  '23514', NULL, 'podcast alias with a profile_id is rejected by the CHECK');
SELECT throws_ok(
  format($$INSERT INTO public.url_aliases (alias, entity_type, profile_id) VALUES ('pair', 'nomination', %L)$$, :'profile_id'),
  '23514', NULL, 'nomination alias needs both refs');

-- the alias itself: shape and length are the table's business, not only zod's
SELECT throws_ok(
  format($$INSERT INTO public.url_aliases (alias, entity_type, podcast_id) VALUES ('JRE', 'podcast', %L)$$, :'podcast_id'),
  '23514', NULL, 'uppercase alias is rejected');
SELECT throws_ok(
  format($$INSERT INTO public.url_aliases (alias, entity_type, podcast_id) VALUES ('a-', 'podcast', %L)$$, :'podcast_id'),
  '23514', NULL, 'trailing hyphen is rejected');
SELECT throws_ok(
  format($$INSERT INTO public.url_aliases (alias, entity_type, podcast_id) VALUES ('ab', 'podcast', %L)$$, :'podcast_id'),
  '23514', NULL, 'two characters is under the floor');

-- one alias, one link: the collision check the hub runs is backed by the table
SELECT throws_ok(
  format($$INSERT INTO public.url_aliases (alias, entity_type, profile_id) VALUES ('jre', 'speaker', %L)$$, :'profile_id'),
  '23505', NULL, 'the same alias cannot point at a second page');

-- Service-role only. The mapping is every short link we have ever handed out,
-- and nothing in the browser reads it.
SELECT ok(
  NOT has_table_privilege('anon', 'public.url_aliases', 'SELECT'),
  'anon cannot read url_aliases');
SELECT ok(
  has_table_privilege('service_role', 'public.url_aliases', 'SELECT'),
  'service_role can read url_aliases');

SELECT * FROM finish();
ROLLBACK;
