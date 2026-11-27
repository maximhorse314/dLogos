-- get_nomination_pledged_profile_ids: answers "which of these ALREADY-LOADED
-- signer ids also pledged to this nomination" for exactly the page of rows a
-- caller has in hand -- mirrors get_nomination_boosted_profile_ids
-- (20260918100000) exactly, same reasoning, applied to pledges.
--
-- BUG THIS FIXES. The sticky supporters rail used to answer "did this
-- specific person pledge, and how much" by scanning FULL_BOARD_LIMIT rows of
-- get_nomination_pledge_leaderboard -- a list ranked and truncated by AMOUNT.
-- A backer who pledged the floor, with more than the limit's worth of people
-- ahead of them, was absent from that array, so the rail rendered them as a
-- plain voter with no pledge -- while the total above still counted their
-- money. Reported 2026-08-19. Never a rank problem, always a membership
-- problem: the rail needs "did THIS ID pledge", never "who is in the top N".
--
-- FIX: a per-row point lookup, called with exactly the signer ids on the
-- page, correct regardless of where that backer would rank. Does NOT touch
-- get_nomination_pledge_leaderboard at all -- that function stays exactly as
-- shipped (payment-critical, and this doesn't need to go near it).
--
-- MEMBERSHIP IS pledge_on_leaderboard, not pledge_counts_publicly, and that
-- is a privacy choice, not an oversight. The rail already shows this person's
-- real name (they signed/voted under it) -- attaching a pledge amount next to
-- a name they already show under would out a pledge they chose to keep
-- private. pledge_on_leaderboard is the same predicate the leaderboard uses
-- to decide who may be named, so a private backer contributes zero rows here
-- exactly as they contribute zero rows there.
--
-- Self-gates on pledge_enabled, DEFAULT FALSE (pledging is opt-in, unlike
-- boosting) -- see get_nomination_page_pledging (20260917110000), which reads
-- the identical field the identical way.
CREATE OR REPLACE FUNCTION public.get_nomination_pledged_profile_ids(
  p_podcast_id         UUID,
  p_nominee_profile_id UUID,
  p_profile_ids        UUID[]
)
RETURNS TABLE (
  profile_id    UUID,
  amount_cents  BIGINT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_pledge_enabled BOOLEAN;
BEGIN
  IF p_profile_ids IS NULL OR array_length(p_profile_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE((page_config->>'pledge_enabled')::boolean, FALSE)
    INTO v_pledge_enabled
  FROM public.podcasts
  WHERE id = p_podcast_id;

  IF NOT COALESCE(v_pledge_enabled, FALSE) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT pp.backer_id AS profile_id, SUM(pp.total_amount_cents)::BIGINT AS amount_cents
  FROM public.podcast_pledges pp
  WHERE pp.podcast_id = p_podcast_id
    AND pp.nominee_profile_id = p_nominee_profile_id
    AND pp.backer_id = ANY(p_profile_ids)
    AND public.pledge_on_leaderboard(pp.status, pp.conditional_status, pp.is_public)
  GROUP BY pp.backer_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_pledged_profile_ids(UUID, UUID, UUID[])
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_nomination_pledged_profile_ids(UUID, UUID, UUID[]) IS
'Given a page of already-loaded signer ids, returns which of them have a named
(pledge_on_leaderboard) pledge on this (podcast, nominee) and their summed
total_amount_cents. Bounded to whatever the caller passes -- never a separate
capped list to intersect in JS. Self-gates on
podcasts.page_config->>''pledge_enabled'' (default FALSE); returns no rows at
all when pledging is off. Uses pledge_on_leaderboard rather than
pledge_counts_publicly deliberately: a private backer must not have an amount
attached to a name this function''s callers already display. Used by
get_nomination_page_sections (signatures/featured_signatures) and the
/nominations/[xHandle]/signatures REST route to set each row''s
pledged/pledge_amount_cents.';
