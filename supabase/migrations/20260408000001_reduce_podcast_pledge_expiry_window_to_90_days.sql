-- ============================================================================
-- Reduce split podcast pledge expiry window for newly created pledges
-- ============================================================================

CREATE OR REPLACE FUNCTION public.default_podcast_pledge_expires_at()
RETURNS TIMESTAMPTZ
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOW() + INTERVAL '90 days';
$$;

REVOKE ALL ON FUNCTION public.default_podcast_pledge_expires_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.default_podcast_pledge_expires_at() TO service_role;
