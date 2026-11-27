-- ============================================================================
-- Split podcast pledges follow-up: DB-backed expiry defaults
-- ============================================================================

CREATE OR REPLACE FUNCTION public.default_podcast_pledge_expires_at()
RETURNS TIMESTAMPTZ
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOW() + INTERVAL '180 days';
$$;

REVOKE ALL ON FUNCTION public.default_podcast_pledge_expires_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.default_podcast_pledge_expires_at() TO service_role;

ALTER TABLE public.podcast_pledges
  ALTER COLUMN expires_at SET DEFAULT public.default_podcast_pledge_expires_at();
