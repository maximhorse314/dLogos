-- ============================================================================
-- Pledging P1: the public stats RPC is keyed on the nominee's profile id.
--
-- x_handle is an optional, derived attribute of a nominee (a nominee with no X
-- account has none -- see the column comment added in 20260610100008), so a
-- handle-keyed stats RPC simply cannot answer "how much is pledged toward this
-- nominee" for an X-less guest. nominee_profile_id is the identity.
--
-- p_x_handle stays as a second, defaulted parameter so the existing caller
-- (pages/api/v2/podcasts/[id]/pledge-stats.ts, which passes
-- { p_podcast_id, p_x_handle }) keeps working unchanged through the rekey:
-- PostgREST resolves a call by the argument names supplied and fills the rest
-- from their defaults.
--
-- Counting now goes through pledge_counts_publicly() rather than an inline
-- `status = 'confirmed'`. That is the point of the predicate: this RPC and every
-- other public surface answer "does it count" from one place. Note the
-- behavioural consequence, which is intended -- legacy (confirmed, none)
-- send-now rows stop being counted here, because P0 pledging is conditional-only
-- per D1 and a row with no conditional leg is not a pledge in that model.
-- ============================================================================

DROP FUNCTION IF EXISTS public.get_public_podcast_pledge_stats(UUID, TEXT);

CREATE FUNCTION public.get_public_podcast_pledge_stats(
  p_podcast_id UUID,
  p_nominee_profile_id UUID DEFAULT NULL,
  p_x_handle TEXT DEFAULT NULL
)
RETURNS TABLE(total_amount_cents BIGINT, pledge_count BIGINT, unique_backers BIGINT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(SUM(pp.total_amount_cents), 0)::bigint AS total_amount_cents,
    COUNT(*)::bigint AS pledge_count,
    COUNT(DISTINCT pp.backer_id)::bigint AS unique_backers
  FROM public.podcast_pledges pp
  WHERE pp.podcast_id = p_podcast_id
    AND public.pledge_counts_publicly(pp.status, pp.conditional_status)
    AND (
      CASE
        -- Identity wins whenever we have it.
        WHEN p_nominee_profile_id IS NOT NULL THEN
          pp.nominee_profile_id = p_nominee_profile_id
        -- Handle only: resolve it to profile ids. The direct comparison against
        -- the legacy x_handle column is purely defensive, not load-bearing:
        -- tg_sync_pledge_nominee_profile (20260610100008) keeps x_handle and
        -- nominee_profile_id in lockstep on every write, and that migration's
        -- backfill verified no row held a handle with a NULL nominee_profile_id.
        -- It costs nothing, and it means a row somehow outside that invariant is
        -- still counted rather than silently dropped from a money total.
        WHEN p_x_handle IS NOT NULL THEN (
          pp.nominee_profile_id IN (
            SELECT pr.id FROM public.profiles pr WHERE pr.x_handle = p_x_handle
          )
          OR pp.x_handle = p_x_handle
        )
        -- Neither: podcast-wide, including every nominee. Same as before.
        ELSE TRUE
      END
    );
$$;

COMMENT ON FUNCTION public.get_public_podcast_pledge_stats(UUID, UUID, TEXT) IS
  'Public pledge totals for a podcast, optionally narrowed to one nominee. '
  'Prefer p_nominee_profile_id: it is the nominee identity and it works for an '
  'X-less nominee, which p_x_handle cannot. p_x_handle is retained for existing '
  'callers and resolves through profiles. Counting is delegated to '
  'pledge_counts_publicly(). Do not add a status filter here.';

REVOKE ALL ON FUNCTION public.get_public_podcast_pledge_stats(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_podcast_pledge_stats(UUID, UUID, TEXT) TO service_role;
