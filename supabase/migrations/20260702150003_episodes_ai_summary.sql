-- AI-generated "episode in 30 seconds" summary, written by the worker's
-- breakdown job. Distinct from the RSS-provided episodes.description.
ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS ai_summary text,
  ADD COLUMN IF NOT EXISTS ai_summary_generated_at timestamptz;
