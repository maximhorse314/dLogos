-- supabase/migrations/20261028110000_podcast_index_transcription.sql
-- ============================================================================
-- Podcast index P2 (docs/features/podcast-index/architecture.md): job priority
-- and backoff, transcript versioning, the spend ledger, the raw-transcript
-- bucket, and the settings' transcription section (shipped OFF).
--
-- Tables and columns only. ops-runner claims jobs, replaces transcripts and
-- sums spend in services/podcastIndex (Drizzle transactions), not through new
-- RPCs. The one function touched already exists: claim_episode_job, which the
-- worker still calls, now honours priority and available_at with the same
-- signature. The existing idx_episode_jobs_claim (queued rows only) still
-- serves that claim; no index is added.
-- ============================================================================
BEGIN;

-- 1. episode_jobs: priority + backoff.
ALTER TABLE public.episode_jobs
  ADD COLUMN IF NOT EXISTS priority smallint NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS available_at timestamptz NOT NULL DEFAULT now();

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
    WHERE status = 'queued'
      AND job_type = ANY(p_job_types)
      AND available_at <= now()
    ORDER BY priority DESC, available_at, created_at, id
    FOR UPDATE SKIP LOCKED
    LIMIT 1
  )
  RETURNING j.*;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_episode_job(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_episode_job(text[]) TO service_role;

-- 2. episodes: transcript versioning (only the columns P2 writes; later phases add theirs).
ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS transcript_version integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS transcript_vendor text,
  ADD COLUMN IF NOT EXISTS transcript_hash text,
  ADD COLUMN IF NOT EXISTS transcript_raw_path text,
  ADD COLUMN IF NOT EXISTS transcribed_at timestamptz,
  ADD COLUMN IF NOT EXISTS pipeline_failure text;
COMMENT ON COLUMN public.episodes.pipeline_failure IS
  'Last pipeline failure code (download_failed, no_audio, vendor_failed, budget_exhausted, ...). Cleared when a transcript is written.';

-- 3. segments: the raw diarization label; `speaker` keeps the display name.
ALTER TABLE public.episode_transcript_segments
  ADD COLUMN IF NOT EXISTS speaker_label text;

-- 4. pipeline_spend: what we paid, per episode and lane. One row per paid
-- call, so a day's sum reads a few hundred rows at most. `day` is the UTC day,
-- written by the service: no default, because drizzle-kit pull truncates the
-- expression `(now() AT TIME ZONE 'utc')::date` and the broken default would
-- break demo mode's generated PGlite DDL.
CREATE TABLE IF NOT EXISTS public.pipeline_spend (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  day date NOT NULL,
  lane text NOT NULL CHECK (lane IN ('realtime', 'on_demand', 'backfill')),
  vendor text NOT NULL,
  operation text NOT NULL,
  units numeric NOT NULL,
  unit text NOT NULL,
  cost_usd numeric(10,4) NOT NULL,
  episode_id uuid REFERENCES public.episodes(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.pipeline_spend ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pipeline_spend FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.pipeline_spend TO service_role;

-- 5. Private bucket for the vendor's raw output ({podcast_id}/{episode_id}/v{n}.json.gz).
INSERT INTO storage.buckets (id, name, public)
VALUES ('episode-transcripts', 'episode-transcripts', false)
ON CONFLICT (id) DO NOTHING;

-- 6. Settings: add the transcription section, OFF. Never overwrites an edited row.
UPDATE public.app_configs
SET value = (value::jsonb || jsonb_build_object('transcription', jsonb_build_object(
  'enabled', false,
  'vendor', 'deepgram',
  'model', 'nova-3',
  'keyterms', true,
  'concurrency', 4,
  'dailyBudgetUsd', 16,
  'onDemandDailyBudgetUsd', 10,
  'backfillEnabled', false,
  'backfillDailyBudgetUsd', 120,
  'ratesUsdPerMin', jsonb_build_object('deepgram', 0.0043, 'deepgramKeyterms', 0.0013)
)))::text
WHERE key = 'podcast_index_settings' AND NOT (value::jsonb ? 'transcription');

ANALYZE public.episode_jobs;

COMMIT;
