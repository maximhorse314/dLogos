BEGIN;
SELECT plan(12);
SELECT has_function('public', 'get_admin_seeding_status', ARRAY['text','uuid','uuid'], 'rpc exists');

SELECT id AS podcast_id FROM public.podcasts ORDER BY created_at LIMIT 1 \gset
-- an X-less nominee: no handle at all
INSERT INTO public.profiles (id, first_name, last_name, slug, profile_type, x_handle)
VALUES ('11111111-1111-1111-1111-111111111111', 'Xless', 'Nominee', 'xless-nominee-test', 'reserved', NULL);
INSERT INTO public.podcast_nomination_metadata (podcast_id, nominee_profile_id, why_this_matters)
VALUES (:'podcast_id', '11111111-1111-1111-1111-111111111111', 'because');

SELECT is(
  (SELECT count(*) FROM public.get_admin_seeding_status('nomination', :'podcast_id', '11111111-1111-1111-1111-111111111111')),
  9::bigint, 'nomination returns the 9 tracker sections');
SELECT is(
  (SELECT seeded FROM public.get_admin_seeding_status('nomination', :'podcast_id', '11111111-1111-1111-1111-111111111111') WHERE section_id = 'why_this_matters'),
  true, 'X-less nominee: why_this_matters seeded');
SELECT is(
  (SELECT seeded FROM public.get_admin_seeding_status('nomination', :'podcast_id', '11111111-1111-1111-1111-111111111111') WHERE section_id = 'catalysts'),
  false, 'X-less nominee: catalysts not seeded');
SELECT is(
  (SELECT count(*) FROM public.get_admin_seeding_status('podcast', :'podcast_id', NULL)),
  11::bigint, 'podcast returns the 11 tracker sections');
SELECT is(
  (SELECT count(*) FROM public.get_admin_seeding_status('speaker', NULL, '11111111-1111-1111-1111-111111111111')),
  4::bigint, 'speaker returns the 4 tracker sections');
SELECT throws_ok(
  $$SELECT * FROM public.get_admin_seeding_status('bogus', NULL, NULL)$$, 'P0001', NULL, 'unknown kind raises');
SELECT is(
  (SELECT bool_and(section_id IN ('why_this_matters','tags','topics','comments','what_people_are_saying','updates','catalysts','custom_share_templates','sponsor'))
     FROM public.get_admin_seeding_status('nomination', :'podcast_id', '11111111-1111-1111-1111-111111111111')),
  true, 'nomination section ids match the tracker');

-- last_seeded_at is gated on the row's own flag: a parent-backed section that is NOT
-- seeded must not report the parent row's updated_at as a seeding time.
SELECT is(
  (SELECT last_seeded_at FROM public.get_admin_seeding_status('nomination', :'podcast_id', '11111111-1111-1111-1111-111111111111') WHERE section_id = 'tags'),
  NULL::timestamptz, 'unseeded parent-backed section reports no last_seeded_at');
SELECT ok(
  (SELECT last_seeded_at FROM public.get_admin_seeding_status('nomination', :'podcast_id', '11111111-1111-1111-1111-111111111111') WHERE section_id = 'why_this_matters') IS NOT NULL,
  'a seeded parent-backed section still reports its last_seeded_at');

-- what_people_are_saying mirrors the overview (20260804120000): comments ON the WPAS
-- topic UNION ALL nomination-scoped embedded media. The bare topic is not content.
INSERT INTO public.topics (type, title, podcast_id, speaker_profile_id, creator_id)
VALUES ('statement', 'What people are saying', :'podcast_id', '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111');
SELECT is(
  (SELECT seeded FROM public.get_admin_seeding_status('nomination', :'podcast_id', '11111111-1111-1111-1111-111111111111') WHERE section_id = 'what_people_are_saying'),
  false, 'an empty what-people-are-saying topic is not seeded');

INSERT INTO public.podcast_embedded_media (podcast_id, nominee_profile_id, asset_url, show_on_nomination)
VALUES (:'podcast_id', '11111111-1111-1111-1111-111111111111', 'https://x/wpas.mp4', true);
SELECT is(
  (SELECT seeded FROM public.get_admin_seeding_status('nomination', :'podcast_id', '11111111-1111-1111-1111-111111111111') WHERE section_id = 'what_people_are_saying'),
  true, 'nomination-scoped embedded media alone seeds what-people-are-saying (X-less nominee)');

SELECT * FROM finish();
ROLLBACK;
