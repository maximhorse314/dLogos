-- Transcript speaker identification: a new 'speakers' worker job type +
-- an audit map on episodes. The worker rewrites generic diarization labels
-- ("Speaker 0") in episode_transcript_segments.speaker to real full names;
-- speaker_map records {label -> name} as applied.
--
-- The CHECK was normalized to a known name by 20260702160000 — widen it.
ALTER TABLE public.episode_jobs DROP CONSTRAINT IF EXISTS episode_jobs_job_type_check;
ALTER TABLE public.episode_jobs
  ADD CONSTRAINT episode_jobs_job_type_check
  CHECK (job_type IN ('transcript', 'breakdown', 'factcheck', 'speakers'));

ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS speaker_map jsonb,
  ADD COLUMN IF NOT EXISTS speakers_identified_at timestamptz;
