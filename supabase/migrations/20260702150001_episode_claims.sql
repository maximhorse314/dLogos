-- AI fact-check output for an episode (factcheck worker job).
-- Verdicts mirror the prototype: verified / context (needs context) / disputed.
CREATE TABLE IF NOT EXISTS public.episode_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  claim text NOT NULL,
  verdict text NOT NULL CHECK (verdict IN ('verified', 'context', 'disputed')),
  explanation text NOT NULL,
  source_name text,
  source_url text,
  start_ms integer,
  position integer NOT NULL DEFAULT 0,
  model text NOT NULL DEFAULT 'deepseek-chat',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_episode_claims_episode ON public.episode_claims(episode_id, position);

ALTER TABLE public.episode_claims ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "episode_claims_public_read" ON public.episode_claims;
CREATE POLICY "episode_claims_public_read" ON public.episode_claims FOR SELECT USING (true);
-- Writes: service_role only (no insert/update policies).
