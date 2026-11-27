-- Profile-keyed reads for X-less nominees (general-purpose nominations PR 1).
-- Two X-less reserved profiles are nominated on Lex's podcast; the RPCs must
-- filter by nominee_profile_id, keep them as SEPARATE grouped rows, join the
-- nominee JSONB via the FK (not the handle), and not fan votes out.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(8);

-- Fixture: two X-less nominees, one signature each, on Lex's podcast.
INSERT INTO public.profiles (id, first_name, last_name, profile_type, node_type)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-000000000771', 'Ada', 'Historian', 'reserved', 'kol'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-000000000772', 'Grace', 'Archivist', 'reserved', 'kol');

INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000771',
   'Fan', 'One', 'xless-fan1@test.dlogos', 'xlpr1001', 1),
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000772',
   'Fan', 'Two', 'xless-fan2@test.dlogos', 'xlpr1002', 1);

-- 1. Filter by p_nominee_profile_id returns exactly that nominee's row.
SELECT is(
  (SELECT count(*)::int FROM get_podcast_nomination_votes(
     p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_group_by_voter => false,
     p_nominee_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000771')),
  1,
  'p_nominee_profile_id filters to one grouped row');

-- 2. That row's nominee JSONB is joined via the FK: slug present, x_handle NULL.
SELECT is(
  (SELECT row((nominee->>'slug') IS NOT NULL, nominee->>'x_handle' IS NULL,
              nominee->>'first_name')::text
   FROM get_podcast_nomination_votes(
     p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_group_by_voter => false,
     p_nominee_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000771')),
  row(true, true, 'Ada')::text,
  'X-less nominee JSONB resolves via FK join');

-- 3. No NULL-group collapse: podcast-wide grouping yields 2 distinct X-less rows.
SELECT is(
  (SELECT count(*)::int FROM get_podcast_nomination_votes(
     p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_group_by_voter => false,
     p_nominations_per_page => 100)
   WHERE x_handle IS NULL),
  2,
  'two X-less nominees stay separate grouped rows');

-- 4. Votes JSONB does not fan out for an X-less nominee (1 signature -> 1 vote).
SELECT is(
  (SELECT jsonb_array_length(votes) FROM get_podcast_nomination_votes(
     p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_group_by_voter => false,
     p_nominee_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000771',
     p_include_votes => true)),
  1,
  'nested get_podcast_votes is scoped by nominee_profile_id');

-- 5. get_podcast_votes direct: p_nominee_profile_id filter works standalone.
SELECT is(
  (SELECT count(*)::int FROM get_podcast_votes(
     p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_nominee_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000772')),
  1,
  'get_podcast_votes filters by nominee_profile_id');

-- 6. Characterization guard: handle-keyed call still returns elon with 4 votes.
SELECT is(
  (SELECT votes_count FROM get_podcast_nomination_votes(
     p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_x_handle => '@elonmusk',
     p_group_by_voter => false)),
  4::bigint,
  'legacy p_x_handle path unchanged');

-- 7. get_topics_with_stats: p_speaker_profile_id filter (no topics seeded -> 0 rows, not error).
SELECT is(
  (SELECT count(*)::int FROM get_topics_with_stats(
     p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_speaker_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000771')),
  0,
  'topics RPC accepts p_speaker_profile_id');

-- 8. shares/page-views RPCs accept the profile-id param (0 baselines, not errors).
SELECT is(
  (SELECT row(
     get_nomination_shares_count(
       p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
       p_nominee_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000771'),
     get_nomination_page_views(
       p_podcast_id => 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
       p_x_handle => NULL,
       p_nominee_profile_id => 'aaaaaaaa-aaaa-aaaa-aaaa-000000000771'))::text),
  row(0::bigint, 0::bigint)::text,
  'shares + page views RPCs accept p_nominee_profile_id');

SELECT * FROM finish();
ROLLBACK;
