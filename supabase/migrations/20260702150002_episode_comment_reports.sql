-- Fan-submitted reports on episode comments. Read by admins only
-- (service-role; no public policies), deduped per reporter.
CREATE TABLE IF NOT EXISTS public.episode_comment_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id uuid NOT NULL REFERENCES public.episode_comments(id) ON DELETE CASCADE,
  reporter_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (comment_id, reporter_profile_id)
);

CREATE INDEX IF NOT EXISTS idx_episode_comment_reports_comment ON public.episode_comment_reports(comment_id);

ALTER TABLE public.episode_comment_reports ENABLE ROW LEVEL SECURITY;
-- Writes/reads: service_role only (no public policies).
