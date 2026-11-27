-- P6a U11: one predicate-correct aggregate for the admin pledge metrics cards.
--
-- `get_recent_pledge_totals()` already owns the platform-wide definition of
-- countable pledge money. Extending it keeps the admin count and amount on that
-- same set; a separate COUNT query would be a second definition waiting to drift.
-- The first two columns are preserved for the existing recent-pledges consumer.

DROP FUNCTION IF EXISTS public.get_recent_pledge_totals();

CREATE FUNCTION public.get_recent_pledge_totals()
RETURNS TABLE(
  total_fans BIGINT,
  total_amount_cents BIGINT,
  total_pledges BIGINT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COUNT(DISTINCT backer_id)::bigint AS total_fans,
    COALESCE(SUM(total_amount_cents), 0)::bigint AS total_amount_cents,
    COUNT(*)::bigint AS total_pledges
  FROM public.podcast_pledges
  WHERE public.pledge_counts_publicly(status, conditional_status);
$$;

COMMENT ON FUNCTION public.get_recent_pledge_totals() IS
  'Platform-wide countable pledge totals for public totals and admin metrics. '
  'Amount, distinct fans, and pledge-row count all delegate to '
  'pledge_counts_publicly(); do not add an inline status filter. Deliberately '
  'NOT pledge_on_leaderboard(): these are totals rather than names, so a '
  'declined charge still counts here and only drops off the board.';

REVOKE ALL ON FUNCTION public.get_recent_pledge_totals() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_recent_pledge_totals() TO service_role;
