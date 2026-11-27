-- Pipeline tables for episode AI processing (Plan 2): job queue,
-- transcript segments, takeaways, chapters. Entity/claims tables = Plan 3.

BEGIN;

CREATE TABLE IF NOT EXISTS public.episode_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  job_type text NOT NULL CHECK (job_type IN ('transcript','breakdown')),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','running','done','failed')),
  attempts int NOT NULL DEFAULT 0,
  error text,
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  started_at timestamptz,
  finished_at timestamptz
);

-- One live job per (episode, type): allows re-enqueue after done/failed,
-- prevents queue spam from repeated on-demand clicks.
CREATE UNIQUE INDEX IF NOT EXISTS idx_episode_jobs_live
  ON public.episode_jobs (episode_id, job_type)
  WHERE status IN ('queued','running');
CREATE INDEX IF NOT EXISTS idx_episode_jobs_claim
  ON public.episode_jobs (status, created_at) WHERE status = 'queued';

CREATE TABLE IF NOT EXISTS public.episode_transcript_segments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  idx int NOT NULL,
  start_ms int NOT NULL,
  end_ms int,
  speaker text,
  text text NOT NULL,
  UNIQUE (episode_id, idx)
);

CREATE TABLE IF NOT EXISTS public.episode_takeaways (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  text text NOT NULL,
  tags text[],
  position int NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_episode_takeaways_episode
  ON public.episode_takeaways (episode_id, position);

CREATE TABLE IF NOT EXISTS public.episode_chapters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  title text NOT NULL,
  start_ms int NOT NULL,
  position int NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_episode_chapters_episode
  ON public.episode_chapters (episode_id, position);

-- Source URL for Podcasting-2.0 transcripts captured at feed-sync time.
ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS transcript_url text,
  ADD COLUMN IF NOT EXISTS transcript_mime text;

-- Atomic claim for the worker: no raw pg connection needed.
CREATE OR REPLACE FUNCTION public.claim_episode_job(p_job_types text[])
RETURNS SETOF public.episode_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.episode_jobs j
  SET status = 'running',
      attempts = j.attempts + 1,
      started_at = timezone('utc', now())
  WHERE j.id = (
    SELECT id FROM public.episode_jobs
    WHERE status = 'queued' AND job_type = ANY(p_job_types)
    ORDER BY created_at, id
    FOR UPDATE SKIP LOCKED
    LIMIT 1
  )
  RETURNING j.*;
END;
$$;

-- Service-role only: revoke from anon/authenticated.
REVOKE EXECUTE ON FUNCTION public.claim_episode_job(text[]) FROM anon, authenticated, public;
-- REVOKE FROM public strips the implicit grant every role inherits — including
-- service_role, which is the worker's only identity. Re-grant explicitly.
GRANT EXECUTE ON FUNCTION public.claim_episode_job(text[]) TO service_role;

ALTER TABLE public.episode_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.episode_transcript_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.episode_takeaways ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.episode_chapters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "episode_jobs_public_read" ON public.episode_jobs;
CREATE POLICY "episode_jobs_public_read" ON public.episode_jobs
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "episode_segments_public_read" ON public.episode_transcript_segments;
CREATE POLICY "episode_segments_public_read" ON public.episode_transcript_segments
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "episode_takeaways_public_read" ON public.episode_takeaways;
CREATE POLICY "episode_takeaways_public_read" ON public.episode_takeaways
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "episode_chapters_public_read" ON public.episode_chapters;
CREATE POLICY "episode_chapters_public_read" ON public.episode_chapters
  FOR SELECT TO anon, authenticated USING (true);

COMMIT;
