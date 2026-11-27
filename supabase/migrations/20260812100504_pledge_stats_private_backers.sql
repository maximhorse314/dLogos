-- ============================================================================
-- Pledging P5 (C1 residual): the stats RPC reports how many backers chose privacy.
--
-- THE SENTENCE WAS STILL MISATTRIBUTING, from a population mismatch rather than
-- from truncation. Round 1 fixed the board's count so it survives `p_limit`; the
-- surface then computed
--
--     "N more backers are not shown by choice" = unique_backers - named_backer_count
--
-- which subtracts two DIFFERENTLY DEFINED populations:
--
--   * `unique_backers` counts distinct backers over pledge_counts_publicly --
--     which INCLUDES `(confirmed, failed)`, a named backer whose charge declined;
--   * `named_backer_count` counts board rows over pledge_on_leaderboard -- which
--     EXCLUDES `failed`, and which lists each null-backer pledge separately.
--
-- So a named backer whose charge declined inflated the figure by one and was
-- described as having chosen privacy, and a deleted account's pledge skewed it the
-- other way. This project's own F4 suite asserts that one-state difference between
-- the two predicates; the subtraction ignored it.
--
-- THE FIX IS TO MEASURE THE POPULATION THE SENTENCE DESCRIBES. `private_backer_count`
-- counts distinct backers among COUNTABLE pledges that carry `is_public = false` --
-- people who chose not to be named, and nobody else. The surface reads it directly
-- instead of subtracting, so no other reason for being off the board can leak into a
-- sentence about privacy.
--
-- WHY HERE AND NOT ON THE LEADERBOARD RPC: this figure is needed exactly when the
-- board is EMPTY (every backer private), and a board RPC returns no rows in that
-- case, so a window count on it cannot carry the number. The stats RPC always
-- returns exactly one row.
--
-- DELIBERATE LIMIT, and the reason the remainder is omitted rather than described:
-- `COUNT(DISTINCT backer_id)` ignores NULLs, so a private pledge whose account was
-- deleted is in NEITHER count. That is the same shape `unique_backers` already has,
-- which keeps the two directly comparable, and it means such a pledge is simply not
-- attributed to anyone -- which is the honest handling. The alternative, counting it
-- as "a backer who chose privacy", would be a claim about a person we can no longer
-- identify.
--
-- DROP-then-CREATE because adding a column changes the return type, and this
-- function's signature is otherwise unchanged so its existing callers are unaffected.
-- ============================================================================

DROP FUNCTION IF EXISTS public.get_public_podcast_pledge_stats(UUID, UUID, TEXT);

CREATE FUNCTION public.get_public_podcast_pledge_stats(
  p_podcast_id UUID,
  p_nominee_profile_id UUID DEFAULT NULL,
  p_x_handle TEXT DEFAULT NULL
)
RETURNS TABLE(
  total_amount_cents BIGINT,
  pledge_count BIGINT,
  unique_backers BIGINT,
  private_backer_count BIGINT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(SUM(pp.total_amount_cents), 0)::bigint AS total_amount_cents,
    COUNT(*)::bigint AS pledge_count,
    COUNT(DISTINCT pp.backer_id)::bigint AS unique_backers,
    -- The privacy figure, measured rather than inferred. Same COUNT(DISTINCT backer_id)
    -- shape as unique_backers above, so the two are comparable and a deleted account is
    -- outside both.
    COUNT(DISTINCT pp.backer_id) FILTER (WHERE pp.is_public IS FALSE)::bigint
      AS private_backer_count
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
        -- nominee_profile_id in lockstep on every write.
        WHEN p_x_handle IS NOT NULL THEN (
          pp.nominee_profile_id IN (
            SELECT pr.id FROM public.profiles pr WHERE pr.x_handle = p_x_handle
          )
          OR pp.x_handle = p_x_handle
        )
        -- Neither: podcast-wide, including every nominee. The route in front of this
        -- refuses such a request (S9), so this arm is reachable only by a direct
        -- service-role call.
        ELSE TRUE
      END
    );
$$;

COMMENT ON FUNCTION public.get_public_podcast_pledge_stats(UUID, UUID, TEXT) IS
  'Public pledge totals for a podcast, optionally narrowed to one nominee. Prefer '
  'p_nominee_profile_id: it is the nominee identity and it works for an X-less '
  'nominee, which p_x_handle cannot. Counting is delegated to '
  'pledge_counts_publicly(). Do not add a status filter here. '
  'private_backer_count is how many of those backers chose NOT to be named, '
  'measured directly: a surface must never derive that figure by subtracting the '
  'leaderboard''s size from unique_backers, because the two predicates differ over '
  '(confirmed, failed) and over null-backer rows, and the difference would be '
  'reported to a fan as somebody choosing privacy.';

REVOKE ALL ON FUNCTION public.get_public_podcast_pledge_stats(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_podcast_pledge_stats(UUID, UUID, TEXT) TO service_role;
