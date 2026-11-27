-- Migration: get_user_list v2 (general-purpose nominations PR 2)
--
-- 1. Vote source switches podcast_nomination_votes (legacy, FROZEN since the
--    2026-01 signature cutover — counts were stale) -> nomination_signatures.
--    Same latent-bug fix as get_kol_activity_feed in 20260610100007.
-- 2. Grouped by nominee_profile_id: X-less speakers rank; handle collisions
--    impossible. Profile joined by id.
-- 3. Output: same 12 columns + id uuid, slug text appended last (additive).
--    x_handle is now nullable in the output.
--
-- ============================================================================
-- get_user_list
--    No trigger. STABLE RPC.
--    GRANTs: anon, authenticated, service_role (EXECUTE)
-- ============================================================================

DROP FUNCTION IF EXISTS public.get_user_list(text, integer, integer, integer);

CREATE OR REPLACE FUNCTION public.get_user_list(
  sort_by text DEFAULT 'votes_count'::text,
  period_days integer DEFAULT NULL::integer,
  items_per_page integer DEFAULT 10,
  current_page integer DEFAULT 1
)
RETURNS TABLE(
  x_handle character varying,
  first_name character varying,
  last_name character varying,
  image_url text,
  bio text,
  created_at timestamp with time zone,
  x_follower_count integer,
  pledge_amount numeric,
  podcasts_count bigint,
  votes_count bigint,
  votes_count_period bigint,
  latest_nomination_date timestamp with time zone,
  id uuid,
  slug text
)
LANGUAGE plpgsql
STABLE
AS $function$
DECLARE
  period_start TIMESTAMPTZ;
BEGIN
  -- Calculate period start time (NULL means all time)
  period_start := CASE
    WHEN period_days IS NULL THEN NULL
    ELSE NOW() - (period_days || ' days')::INTERVAL
  END;

  RETURN QUERY
  WITH
  -- Total votes aggregation (all time)
  total_votes_agg AS (
    SELECT
      ns.nominee_profile_id,
      COUNT(*) AS total_votes,
      COUNT(DISTINCT ns.podcast_id) AS total_podcasts,
      MAX(ns.created_at) AS latest_nomination_date
    FROM nomination_signatures ns
    GROUP BY ns.nominee_profile_id
  ),
  -- Period votes aggregation (only runs when period_start is set, uses composite index)
  -- When period_start IS NULL, this CTE returns 0 rows and we use total values instead
  period_votes_agg AS (
    SELECT
      ns.nominee_profile_id,
      COUNT(*) AS period_votes
    FROM nomination_signatures ns
    WHERE period_start IS NOT NULL AND ns.created_at >= period_start
    GROUP BY ns.nominee_profile_id
  ),
  user_profiles AS (
    -- Get profile information from profiles, joined by id (profile-keyed,
    -- not handle-keyed: X-less speakers rank and handle collisions are impossible).
    SELECT
      p.id AS profile_id,
      p.slug AS profile_slug,
      p.x_handle,
      tv.total_votes,
      tv.total_podcasts,
      tv.latest_nomination_date,
      -- If period_start is NULL, use total votes; otherwise use period votes
      CASE
        WHEN period_start IS NULL THEN tv.total_votes
        ELSE COALESCE(pv.period_votes, 0)
      END AS period_votes,
      p.first_name::VARCHAR AS first_name,
      p.last_name::VARCHAR AS last_name,
      p.image_url,
      p.bio,
      p.created_at,
      COALESCE(p.x_follower_count, 0) AS x_follower_count
    FROM total_votes_agg tv
    JOIN profiles p ON p.id = tv.nominee_profile_id
    LEFT JOIN period_votes_agg pv ON pv.nominee_profile_id = tv.nominee_profile_id
  ),
  user_metrics AS (
    -- Add petition pledge amounts
    SELECT
      up.*,
      COALESCE(petition_metrics.pledge_amt, 0)::NUMERIC AS pledge_amount
    FROM user_profiles up
    LEFT JOIN LATERAL (
      -- petition_speakers is handle-keyed; X-less speakers simply get 0.
      SELECT SUM(pet.current_amount) AS pledge_amt
      FROM petitions pet
      INNER JOIN petition_speakers ps ON pet.id = ps.petition_id
      WHERE up.x_handle IS NOT NULL
        AND ps.x_handle = up.x_handle
        AND pet.deleted_at IS NULL
    ) petition_metrics ON true
  )
  -- Final selection with dynamic sorting
  SELECT
    um.x_handle::VARCHAR,
    um.first_name::VARCHAR,
    um.last_name::VARCHAR,
    um.image_url,
    um.bio,
    um.created_at,
    um.x_follower_count,
    um.pledge_amount,
    um.total_podcasts::BIGINT AS podcasts_count,
    um.total_votes::BIGINT AS votes_count,
    um.period_votes::BIGINT AS votes_count_period,
    um.latest_nomination_date,
    um.profile_id AS id,
    um.profile_slug AS slug
  FROM user_metrics um
  ORDER BY
    CASE
      WHEN sort_by = 'votes_count' THEN um.total_votes::NUMERIC
      WHEN sort_by = 'votes_count_period' THEN um.period_votes::NUMERIC
      WHEN sort_by = 'popularity' THEN um.x_follower_count::NUMERIC
      ELSE 0
    END DESC,
    -- Secondary sort by total votes for consistent ordering
    um.total_votes DESC,
    um.profile_slug ASC
  LIMIT items_per_page
  OFFSET (current_page - 1) * items_per_page;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_user_list(text, integer, integer, integer) TO anon, authenticated, service_role;
