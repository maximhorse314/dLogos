-- tg_sync_topic_speaker_profile trigger: all quadrants + X-less speakers + CHECK.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(8);

-- ─── 1. Fixture integrity ────────────────────────────────────────────────────
-- After the migration backfill, every topic row with speaker_x_handle set must
-- have a speaker_profile_id. (Podcast-level topics with both NULL are fine.)
SELECT is(
  (SELECT count(*)::int
   FROM public.topics
   WHERE speaker_x_handle IS NOT NULL AND speaker_profile_id IS NULL),
  0,
  'every fixture topic with a speaker handle got speaker_profile_id from backfill'
);

-- ─── 2. Podcast-level topic (both NULL) ──────────────────────────────────────
SELECT lives_ok(
  $$ INSERT INTO public.topics
       (podcast_id, type, title, creator_id)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'question', 'Podcast-level topic no speaker',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000001') $$,
  'podcast-level topic (both handle and profile_id NULL) inserts without error'
);

-- ─── 3. Handle-only → profile auto-created (reserved) ───────────────────────
INSERT INTO public.topics
  (podcast_id, speaker_x_handle, type, title, creator_id)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
   '@BrandNewTopicGuy', 'question', 'Handle-only topic', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000001');

SELECT is(
  (SELECT p.profile_type::text
   FROM public.topics t
   JOIN public.profiles p ON t.speaker_profile_id = p.id
   WHERE t.title = 'Handle-only topic'),
  'reserved',
  'handle-only insert auto-created a reserved speaker profile'
);

-- ─── 4. Handle normalization (bare/mixed-case → @lowercase) ─────────────────
INSERT INTO public.topics
  (podcast_id, speaker_x_handle, type, title, creator_id)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
   'bareHandle', 'statement', 'Bare handle topic', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000001');

SELECT is(
  (SELECT speaker_x_handle FROM public.topics WHERE title = 'Bare handle topic'),
  '@barehandle',
  'trigger normalizes bare/mixed-case handle to @lowercase'
);

-- ─── 5. FK-only → speaker_x_handle derived from profile ─────────────────────
INSERT INTO public.topics
  (podcast_id, speaker_profile_id, type, title, creator_id)
SELECT
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  p.id,
  'question',
  'FK-only topic',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000001'
FROM public.profiles p WHERE p.x_handle = '@sama';

SELECT is(
  (SELECT speaker_x_handle FROM public.topics WHERE title = 'FK-only topic'),
  '@sama',
  'FK-only insert derives speaker_x_handle from the profile'
);

-- ─── 6. X-less speaker → speaker_x_handle stays NULL ────────────────────────
-- Create a reserved profile with no X account (x_handle IS NULL).
INSERT INTO public.profiles (id, first_name, last_name, profile_type, node_type)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-000000000888', 'No', 'Xaccount', 'reserved', 'kol');

SELECT lives_ok(
  $$ INSERT INTO public.topics
       (podcast_id, speaker_profile_id, type, title, creator_id)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000888',
        'question', 'X-less speaker topic',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000001') $$,
  'FK-only topic with X-less speaker inserts without error (x_handle stays NULL)'
);

-- ─── 7. Mismatch → P0001 ─────────────────────────────────────────────────────
SELECT throws_ok(
  $$ INSERT INTO public.topics
       (podcast_id, speaker_x_handle, speaker_profile_id, type, title, creator_id)
     SELECT
       'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
       '@elonmusk',
       p.id,
       'question',
       'Mismatch topic',
       'aaaaaaaa-aaaa-aaaa-aaaa-000000000001'
     FROM public.profiles p WHERE p.x_handle = '@sama' $$,
  'P0001', NULL,
  'speaker_x_handle / speaker_profile_id mismatch raises P0001'
);

-- ─── 8. CHECK constraint exists ──────────────────────────────────────────────
SELECT is(
  (SELECT count(*)::int
   FROM pg_constraint
   WHERE conname = 'chk_topics_speaker_x_handle_at_lower'
     AND conrelid = 'public.topics'::regclass),
  1,
  'chk_topics_speaker_x_handle_at_lower constraint exists on topics'
);

SELECT * FROM finish();
ROLLBACK;
