-- supabase/tests/database/podcast_index/transcription.test.sql
-- The P2 schema and the worker's claim (claim_episode_job, which the worker
-- still calls). Transcript replace and spend sums are services/podcastIndex
-- functions, tested on PGlite.
BEGIN;
SELECT plan(10);

SELECT has_column('public', 'episode_jobs', 'priority', 'episode_jobs.priority exists');
SELECT has_column('public', 'episode_jobs', 'available_at', 'episode_jobs.available_at exists');
SELECT has_column('public', 'episode_transcript_segments', 'speaker_label', 'segments carry the raw diarization label');
SELECT has_column('public', 'episodes', 'transcript_version', 'episodes.transcript_version exists');
SELECT has_table('public', 'pipeline_spend', 'pipeline_spend exists');

SELECT id AS pod FROM public.podcasts ORDER BY created_at LIMIT 1 \gset
INSERT INTO public.episodes (podcast_id, guid, slug, title)
VALUES (:'pod', 'pgtap-p2-a', 'pgtap-p2-a', 'A'), (:'pod', 'pgtap-p2-b', 'pgtap-p2-b', 'B');
SELECT id AS ep_a FROM public.episodes WHERE podcast_id = :'pod' AND guid = 'pgtap-p2-a' \gset
SELECT id AS ep_b FROM public.episodes WHERE podcast_id = :'pod' AND guid = 'pgtap-p2-b' \gset

-- Claim order: isolate from any queued rows the branch already has.
UPDATE public.episode_jobs SET status = 'done' WHERE status = 'queued';
INSERT INTO public.episode_jobs (episode_id, job_type, priority)
VALUES (:'ep_a', 'breakdown', 10), (:'ep_b', 'breakdown', 100);
SELECT is(
  (SELECT episode_id FROM public.claim_episode_job(ARRAY['breakdown'])),
  :'ep_b'::uuid, 'the worker claims the higher priority job first');
UPDATE public.episode_jobs SET available_at = now() + interval '1 hour'
WHERE episode_id = :'ep_a' AND status = 'queued';
SELECT is(
  (SELECT count(*)::int FROM public.claim_episode_job(ARRAY['breakdown'])),
  0, 'a job whose available_at is in the future is not claimed');

SELECT is((SELECT public FROM storage.buckets WHERE id = 'episode-transcripts'), false, 'the raw transcript bucket is private');
SELECT ok(NOT has_table_privilege('anon', 'public.pipeline_spend', 'SELECT'), 'anon cannot read pipeline_spend');
SELECT is(
  (SELECT value::jsonb -> 'transcription' ->> 'enabled' FROM public.app_configs WHERE key = 'podcast_index_settings'),
  'false', 'transcription ships disabled');

SELECT * FROM finish();
ROLLBACK;
