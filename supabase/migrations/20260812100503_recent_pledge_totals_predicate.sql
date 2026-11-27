-- ============================================================================
-- Pledging P5 (F4): the last inline public-money filter moves onto the predicate.
--
-- `pages/api/v2/recent-pledges.ts` now reads its ROWS through
-- get_recent_public_pledges(), which calls pledge_on_leaderboard(). Three lines
-- below that call it reads its TOTALS through get_recent_pledge_totals(), whose
-- body was still `WHERE status = 'confirmed'` -- a SECOND and WIDER definition of
-- which pledges count as public money, in the same response as the first.
--
-- That is exactly what pledge_counts_publicly's comment forbids ("Do not
-- re-implement this as a status filter in a query; call it"), and 20260812100102
-- said so at the time: it left this RPC on the inline filter because the
-- predicate did not exist yet and deferred the move to "the surface work that
-- decides whether this RPC survives at all". This is that work.
--
-- WHAT CHANGES, and it is a real behavioural change rather than a tidy-up.
-- `status = 'confirmed'` admits every conditional_status, including the ones the
-- predicate deliberately excludes:
--
--   (confirmed, none)      legacy send-now rows. NOT counted: P0 pledging is
--                          conditional-only per D1, and a row with no
--                          conditional leg is not a pledge in that model.
--   (confirmed, expired)   the window lapsed.
--   (confirmed, canceled)  the backer revoked.
--   (confirmed, refunded)  the money went back.
--
-- So the old totals counted revoked, expired and refunded pledges as live public
-- money. Both halves of the recent-pledges response now answer from one
-- definition, which is the property that stops a page's own two numbers
-- disagreeing.
--
-- WHY NOT `pledge_on_leaderboard` HERE. These are TOTALS, not names. A declined
-- charge (confirmed, failed) still counts toward committed money -- the backer
-- has not withdrawn -- and only drops off the board, where naming someone under
-- a charge that did not go through would be a claim about them. The rows and the
-- totals in this response therefore call DIFFERENT predicates on purpose, and
-- that difference is the one documented distinction between the two.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_recent_pledge_totals()
RETURNS TABLE(total_fans BIGINT, total_amount_cents BIGINT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COUNT(DISTINCT backer_id)::bigint AS total_fans,
    COALESCE(SUM(total_amount_cents), 0)::bigint AS total_amount_cents
  FROM public.podcast_pledges
  WHERE public.pledge_counts_publicly(status, conditional_status);
$$;

COMMENT ON FUNCTION public.get_recent_pledge_totals() IS
  'Platform-wide public pledge totals. Counting is delegated to '
  'pledge_counts_publicly() -- do not add a status filter here. It used to inline '
  'status = confirmed, which counted revoked, expired, refunded and legacy '
  'send-now pledges as live public money, and put a WIDER definition three lines '
  'from the narrower one in the same API response. Deliberately NOT '
  'pledge_on_leaderboard(): these are totals rather than names, so a declined '
  'charge still counts here and only drops off the board.';

REVOKE ALL ON FUNCTION public.get_recent_pledge_totals() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_recent_pledge_totals() TO service_role;
