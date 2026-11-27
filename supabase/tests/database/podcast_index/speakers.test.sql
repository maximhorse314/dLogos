-- supabase/tests/database/podcast_index/speakers.test.sql
-- The P3 schema: tables, the rules the unique indexes hold, grants and the
-- seeded prompts. Writing speakers, linking a group, claiming an
-- identification, appearances and host suggestions are services/podcastIndex
-- functions, tested on PGlite.
BEGIN;
SELECT plan(12);

SELECT has_table('public', 'episode_speakers', 'episode_speakers exists');
SELECT has_table('public', 'profile_aliases', 'profile_aliases exists');
SELECT has_table('public', 'speaker_identify_queue', 'speaker_identify_queue exists');
SELECT ok(NOT has_table_privilege('anon', 'public.episode_speakers', 'SELECT'), 'anon cannot read episode_speakers');
SELECT ok(NOT has_table_privilege('authenticated', 'public.profile_aliases', 'SELECT'), 'signed-in users cannot read aliases');
SELECT ok(NOT has_table_privilege('anon', 'public.speaker_identify_queue', 'SELECT'), 'anon cannot read the identification queue');

SELECT id AS pod FROM public.podcasts ORDER BY created_at LIMIT 1 \gset
SELECT id AS prof FROM public.profiles ORDER BY created_at LIMIT 1 \gset
INSERT INTO public.episodes (podcast_id, guid, slug, title, date_published)
VALUES (:'pod', 'pgtap-p3-a', 'pgtap-p3-a', 'A', now());
SELECT id AS ep FROM public.episodes WHERE podcast_id = :'pod' AND guid = 'pgtap-p3-a' \gset

INSERT INTO public.episode_speakers (episode_id, podcast_id, label, name, name_norm, name_source, resolution, profile_id)
VALUES (:'ep', :'pod', 'S0', 'Jane Doe', 'jane doe', 'transcript', 'resolved', :'prof');

SELECT throws_ok(
  format($$INSERT INTO public.episode_speakers (episode_id, podcast_id, label, name, name_norm, name_source, resolution)
           VALUES (%L, %L, 'S0', 'Again', 'again', 'transcript', 'unnamed')$$, :'ep', :'pod'),
  '23505', NULL, 'one row per diarized label');
SELECT throws_ok(
  format($$INSERT INTO public.episode_speakers (episode_id, podcast_id, label, name, name_norm, name_source, resolution, profile_id)
           VALUES (%L, %L, 'S9', 'Dup', 'dup', 'transcript', 'resolved', %L)$$, :'ep', :'pod', :'prof'),
  '23505', NULL, 'one profile per episode');

INSERT INTO public.episode_speakers (episode_id, podcast_id, name, name_norm, name_source, resolution)
VALUES (:'ep', :'pod', 'Credit Only', 'credit only', 'title', 'unmatched');
SELECT throws_ok(
  format($$INSERT INTO public.episode_speakers (episode_id, podcast_id, name, name_norm, name_source, resolution)
           VALUES (%L, %L, 'Credit Only', 'credit only', 'description', 'unmatched')$$, :'ep', :'pod'),
  '23505', NULL, 'one row per credited name without a label');

INSERT INTO public.profile_aliases (profile_id, alias, alias_norm, kind, source)
VALUES (:'prof', 'JD', 'jd', 'nickname', 'admin');
SELECT throws_ok(
  format($$INSERT INTO public.profile_aliases (profile_id, alias, alias_norm, kind, source)
           VALUES (%L, 'J.D.', 'jd', 'nickname', 'admin')$$, :'prof'),
  '23505', NULL, 'a global alias is unique per person (NULLS NOT DISTINCT)');

SELECT throws_ok(
  format($$INSERT INTO public.episode_speakers (episode_id, podcast_id, label, name, name_norm, name_source, resolution)
           VALUES (%L, %L, 'S5', 'X', 'x', 'transcript', 'bogus')$$, :'ep', :'pod'),
  '23514', NULL, 'resolution CHECK rejects unknown values');

SELECT is((SELECT count(*)::int FROM public.ai_prompts WHERE is_active AND key IN ('episode.speakers','speakers.resolve_tiebreak','speakers.identify_pick')), 3,
  'the three prompts are seeded');

SELECT * FROM finish();
ROLLBACK;
