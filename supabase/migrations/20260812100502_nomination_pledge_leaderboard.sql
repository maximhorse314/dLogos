-- ============================================================================
-- Pledging P5 (S4): the ranked pledger leaderboard, and the consumer
-- `pledge_on_leaderboard` was written for.
--
-- `pledge_on_leaderboard(status, conditional_status, is_public)` shipped in
-- 20260812100103 with grants, a pgTAP suite, and ZERO callers. Its own comment
-- ends "Do not re-implement this as a status filter in a query; call it." These
-- two functions are the callers. Nothing here restates its membership.
--
-- WHY IT IS NOT `pledge_counts_publicly`. The leaderboard set is that set MINUS
-- `failed`, and minus anyone who did not choose to be named. A total is a
-- statement about committed money; a leaderboard NAMES A PERSON, and naming
-- someone under a charge that did not go through is a claim about them we
-- cannot stand behind.
--
-- THREE FACTS THE JOIN HAS TO HANDLE, none of them optional:
--
--  1. The pledger column is `backer_id`, nullable, `ON DELETE SET NULL`. There
--     is no `profile_id` on podcast_pledges. A deleted account leaves the
--     pledge intact with a null backer, so display falls back through
--     profiles -> the `customer_name` snapshot -> a generic label. Rows with a
--     null backer are grouped PER PLEDGE (`pledge:<id>`), never merged: two
--     orphans are two different people and summing them would invent a backer.
--
--  2. Founder identity is COMPUTED, not stored, and it is computed over every
--     slot-occupying pledge -- including the anonymous ones. If the genuinely
--     first backer chose not to be named, NO row is marked `is_founder`, and
--     that is the honest answer: we cannot name them and we will not promote
--     the second arrival to "first backer". One founder, so the section says
--     "first backer" rather than advertising a cohort (P5-R5 cut the
--     founding-spots counter for exactly this reason).
--
--  3. Aggregation is PER BACKER (sum of amounts, earliest pledge as the
--     timestamp), and the arithmetic is DEFENSIVE rather than load-bearing.
--     Verified on a local cluster: the board set is a strict SUBSET of the slot
--     set (every conditional_status pledge_on_leaderboard admits is also one
--     pledge_counts_publicly admits), and 20260812100501's survey refuses to
--     build the slot index while any (backer, podcast, nominee) group holds two
--     slot-occupying pledges. So once that index exists, GROUP BY yields exactly
--     one row per backer and the SUM sums one value. It stays a GROUP BY because
--     the alternative -- a bare SELECT that silently lists one person twice --
--     is the failure mode if that index is ever dropped, or if
--     `pledge_counts_publicly` is narrowed so the subset relation stops holding.
--     A revoke-plus-new history (P5-R3's path) is exactly that shape: the
--     revoked row leaves the board, the new one joins it, and the person must
--     appear once with the live amount, not twice.
--
-- RANKING, from round 8's tested `potLogic.ts::insertPledge`: amount
-- DESCENDING, ties to the EARLIER pledge -- you do not displace someone by
-- matching them. ROW_NUMBER, not RANK: the prototype's rule is a position in a
-- sorted board, so two equal amounts are #1 and #2 with the earlier first, and
-- `backer_key` is the final tiebreak so the order is stable across calls
-- instead of drifting with the planner.
--
-- plpgsql, NOT sql, for one reason: a nominee-less call must RAISE rather than
-- return a show-wide board. That is the S9 defect in its sibling
-- `get_public_podcast_pledge_stats`, whose `ELSE TRUE` reported the whole
-- show's total as one guest's, and a leaderboard has no show-wide meaning at
-- all. Silence would be worse here than an error: an empty board reads as
-- "nobody has pledged". 22023 is the standard invalid_parameter_value; P5 mints
-- no new SQLSTATE.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_nomination_pledge_leaderboard(
  p_podcast_id UUID,
  p_nominee_profile_id UUID DEFAULT NULL,
  p_x_handle TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 10
)
RETURNS TABLE(
  rank INTEGER,
  backer_id UUID,
  display_name TEXT,
  avatar_url TEXT,
  total_amount_cents BIGINT,
  first_pledged_at TIMESTAMPTZ,
  is_founder BOOLEAN,
  named_backer_total BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit INTEGER := LEAST(GREATEST(COALESCE(p_limit, 10), 1), 100);
BEGIN
  IF p_podcast_id IS NULL THEN
    RAISE EXCEPTION 'get_nomination_pledge_leaderboard requires p_podcast_id'
      USING ERRCODE = '22023';
  END IF;

  -- A leaderboard is per NOMINATION. Refusing here rather than falling through
  -- to every nominee on the show is the whole reason this is plpgsql.
  IF p_nominee_profile_id IS NULL AND p_x_handle IS NULL THEN
    RAISE EXCEPTION 'get_nomination_pledge_leaderboard requires a nominee identity (p_nominee_profile_id, or p_x_handle for legacy callers)'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH scoped AS (
    SELECT
      pp.id,
      pp.backer_id,
      pp.total_amount_cents,
      pp.created_at,
      pp.customer_name,
      pp.status,
      pp.conditional_status,
      pp.is_public
    FROM public.podcast_pledges pp
    WHERE pp.podcast_id = p_podcast_id
      AND (
        CASE
          -- Identity wins whenever we have it; p_x_handle is the compat arm,
          -- mirroring get_public_podcast_pledge_stats's 3-arg profile-first
          -- shape. The direct x_handle comparison is defensive only:
          -- tg_sync_pledge_nominee_profile keeps the two columns in lockstep.
          WHEN p_nominee_profile_id IS NOT NULL THEN
            pp.nominee_profile_id = p_nominee_profile_id
          ELSE (
            pp.nominee_profile_id IN (
              SELECT pr.id FROM public.profiles pr WHERE pr.x_handle = p_x_handle
            )
            OR pp.x_handle = p_x_handle
          )
        END
      )
  ),
  -- The founding pledge, over every pledge that COUNTS -- named or not. See
  -- fact 2 above: if this timestamp belongs to an anonymous pledge, no row on
  -- the board matches it and nobody is crowned.
  first_counted AS (
    SELECT MIN(s.created_at) AS at
    FROM scoped s
    WHERE public.pledge_counts_publicly(s.status, s.conditional_status)
  ),
  board AS (
    SELECT
      s.backer_id AS grp_backer_id,
      COALESCE(s.backer_id::text, 'pledge:' || s.id::text) AS backer_key,
      SUM(s.total_amount_cents)::bigint AS total_cents,
      MIN(s.created_at) AS earliest_at,
      -- The name as it stood on the EARLIEST of this backer's pledges, so a
      -- later row's snapshot cannot rewrite who the board says pledged first.
      (ARRAY_AGG(s.customer_name ORDER BY s.created_at ASC))[1] AS snapshot_name
    FROM scoped s
    WHERE public.pledge_on_leaderboard(s.status, s.conditional_status, s.is_public)
    GROUP BY 1, 2
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY b.total_cents DESC, b.earliest_at ASC, b.backer_key ASC
    )::integer AS rank,
    b.grp_backer_id AS backer_id,
    COALESCE(
      NULLIF(TRIM(CONCAT_WS(' ', pr.first_name, pr.last_name)), ''),
      NULLIF(TRIM(pr.username), ''),
      -- The snapshot is only usable as a name when it is not an email address.
      -- customer_name is populated from the Stripe customer and has carried an
      -- address before now; publishing one would leak contact detail the backer
      -- never chose to show.
      CASE WHEN b.snapshot_name IS NOT NULL AND POSITION('@' IN b.snapshot_name) = 0
        THEN NULLIF(TRIM(b.snapshot_name), '')
      END,
      'A backer'
    ) AS display_name,
    -- RAW profiles.image_url. Every caller must resolve it through
    -- getAvatarImageUrl BEFORE getProxiedImageUrl: the column frequently holds
    -- a bare filename, and proxying that directly renders the podcast
    -- placeholder on a person's face (g66/g67).
    pr.image_url AS avatar_url,
    b.total_cents AS total_amount_cents,
    b.earliest_at AS first_pledged_at,
    (b.earliest_at = (SELECT at FROM first_counted)) AS is_founder,
    -- HOW MANY BACKERS THIS BOARD CAN NAME IN TOTAL, not how many rows come back.
    --
    -- A window function is evaluated before LIMIT, so this is the size of the whole
    -- board. It is here rather than derived by the caller because
    -- `entries.length` after a LIMIT is a DIFFERENT NUMBER, and the surface subtracts
    -- it from `unique_backers` to say how many backers chose privacy: at the
    -- section's default limit of 5, a board of 8 named plus 2 anonymous backers
    -- would have reported "5 more backers are not shown by choice", publishing
    -- three people who chose to BE NAMED as having chosen the opposite.
    COUNT(*) OVER ()::bigint AS named_backer_total
  FROM board b
  LEFT JOIN public.profiles pr ON pr.id = b.grp_backer_id
  ORDER BY b.total_cents DESC, b.earliest_at ASC, b.backer_key ASC
  LIMIT v_limit;
END;
$$;

COMMENT ON FUNCTION public.get_nomination_pledge_leaderboard(UUID, UUID, TEXT, INTEGER) IS
  'S4: the ranked pledger board for ONE nomination. Calls '
  'pledge_on_leaderboard() for membership -- do not add a status filter here. '
  'Amount descending, ties to the earlier pledge, aggregated per backer with '
  'null-backer rows kept separate. is_founder is computed over every '
  'slot-occupying pledge including anonymous ones, so an unnamed first backer '
  'means nobody is crowned. Every row carries named_backer_total, the size of the '
  'WHOLE board before p_limit: a caller that counted the returned rows instead '
  'would understate how many backers can be named and overstate how many chose '
  'privacy. RAISES 22023 rather than returning a show-wide board when no nominee '
  'is identified.';

-- ----------------------------------------------------------------------------
-- The global rotator's read, repointed onto the same predicate.
--
-- `GET /api/v2/recent-pledges` filtered with an inline `.eq("status",
-- "confirmed")`, which is precisely what pledge_on_leaderboard's comment
-- forbids, and it had two consequences on a PUBLIC route: it listed people
-- under (confirmed, failed) charges, and it listed pledges whose backer chose
-- NOT to be named -- masking the name to "Anonymous" while still publishing the
-- amount and the timestamp. Masking a name is not the same as honouring
-- is_public; the predicate's answer is to exclude the row.
--
-- PostgREST cannot use a scalar-argument function as a filter on a table
-- select, so the route could not call the predicate without re-implementing it.
-- This function is the seam that lets it delegate instead. Deliberately still
-- global and deliberately NOT ranked: it feeds a recency ticker, and the
-- nomination-scoped board above is what any per-nomination surface reads.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_recent_public_pledges(
  p_limit INTEGER DEFAULT 10
)
RETURNS TABLE(
  display_name TEXT,
  amount_cents BIGINT,
  created_at TIMESTAMPTZ,
  recipient_organization_name TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(
      CASE WHEN pp.customer_name IS NOT NULL AND POSITION('@' IN pp.customer_name) = 0
        THEN NULLIF(TRIM(pp.customer_name), '')
      END,
      'A backer'
    ) AS display_name,
    pp.total_amount_cents::bigint AS amount_cents,
    pp.created_at,
    pp.recipient_organization_name_snapshot AS recipient_organization_name
  FROM public.podcast_pledges pp
  WHERE public.pledge_on_leaderboard(pp.status, pp.conditional_status, pp.is_public)
  ORDER BY pp.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 50);
$$;

COMMENT ON FUNCTION public.get_recent_public_pledges(INTEGER) IS
  'Recent pledges whose backer chose to be named, newest first. Membership is '
  'pledge_on_leaderboard() -- the route that reads this used to inline '
  'status = confirmed, which listed people under failed charges and published '
  'the amount of pledges marked not-public. Global by design; per-nomination '
  'surfaces read get_nomination_pledge_leaderboard instead.';

REVOKE ALL ON FUNCTION public.get_nomination_pledge_leaderboard(UUID, UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_recent_public_pledges(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_nomination_pledge_leaderboard(UUID, UUID, TEXT, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_recent_public_pledges(INTEGER) TO service_role;
