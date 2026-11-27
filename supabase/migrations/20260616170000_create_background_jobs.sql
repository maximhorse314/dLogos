CREATE TABLE IF NOT EXISTS public.background_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  status text NOT NULL DEFAULT 'queued',  -- queued | running | succeeded | failed
  dedupe_key text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  result jsonb,
  error text,
  stats jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  started_at timestamptz,
  finished_at timestamptz
);

-- At most one ACTIVE job per (type, dedupe_key) — durable request dedup.
CREATE UNIQUE INDEX IF NOT EXISTS idx_background_jobs_active_dedupe
  ON public.background_jobs (type, dedupe_key)
  WHERE status IN ('queued', 'running');

CREATE INDEX IF NOT EXISTS idx_background_jobs_type_status
  ON public.background_jobs (type, status);
CREATE INDEX IF NOT EXISTS idx_background_jobs_created_at
  ON public.background_jobs (created_at DESC);

REVOKE ALL ON public.background_jobs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.background_jobs TO service_role;
