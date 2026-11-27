-- Migration: Fix trending nominations to show ALL nominations
-- Previously, when p_days was specified, nominations with 0 votes in the period were excluded.
-- This change ensures ALL nominations are returned, but sorted by votes within the period.
--
-- Changes:
-- 1. Add votes_count_period to return type (votes within the specified time period)
-- 2. Remove the time filter from WHERE clause
-- 3. Sort by votes_count_period (then total votes) when p_days is specified

--------------------------------------------------------------------------------
-- FUNCTION: get_podcast_nomination_votes (updated to show all nominations)
--------------------------------------------------------------------------------

-- Drop existing function (return type is changing)
DROP FUNCTION IF EXISTS get_podcast_nomination_votes(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT);

-- Recreate get_podcast_nomination_votes with votes_count_period
-- When p_days is specified:
--   - ALL nominations are returned (not filtered by time)
--   - votes_count_period shows votes within the time period
--   - Results are sorted by votes_count_period DESC (then total votes DESC)
CREATE OR REPLACE FUNCTION get_podcast_nomination_votes(
  p_podcast_id UUID DEFAULT NULL,
  p_x_handle TEXT DEFAULT NULL,
  p_voter_id UUID DEFAULT NULL,
  p_group_by_podcast BOOLEAN DEFAULT TRUE,
  p_group_by_x_handle BOOLEAN DEFAULT TRUE,
  p_group_by_voter BOOLEAN DEFAULT TRUE,
  p_nominations_page INTEGER DEFAULT 1,
  p_nominations_per_page INTEGER DEFAULT 10,
  p_votes_page INTEGER DEFAULT 1,
  p_votes_per_page INTEGER DEFAULT 10,
  p_include_podcast BOOLEAN DEFAULT TRUE,
  p_include_nominee BOOLEAN DEFAULT TRUE,
  p_include_voter BOOLEAN DEFAULT TRUE,
  p_include_votes BOOLEAN DEFAULT TRUE,
  p_include_votes_podcast BOOLEAN DEFAULT TRUE,
  p_include_votes_nominee BOOLEAN DEFAULT TRUE,
  p_include_votes_voter BOOLEAN DEFAULT TRUE,
  p_days INTEGER DEFAULT NULL,  -- Optional: calculate votes_count_period within last N days
  p_sort_votes_desc BOOLEAN DEFAULT TRUE,  -- Sort direction for votes: TRUE = DESC (default), FALSE = ASC
  p_sort_by TEXT DEFAULT 'votes'  -- Sort field: 'votes' (default) or 'created_at'
)
RETURNS TABLE (
  podcast_id UUID,
  x_handle TEXT,
  voter_id UUID,
  votes_count BIGINT,
  votes_count_period BIGINT,  -- NEW: votes within the specified time period
  first_vote_at TIMESTAMPTZ,
  -- conditional details
  podcast JSONB,
  nominee JSONB,
  voter JSONB,
  votes JSONB
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_nominations_offset INTEGER;
  v_votes_offset INTEGER;
  v_group_by_clause TEXT;
  v_query TEXT;
  v_time_filter TIMESTAMP WITH TIME ZONE;
  v_sort_clause TEXT;
BEGIN
  -- Validate p_sort_by parameter
  IF p_sort_by NOT IN ('votes', 'created_at') THEN
    RAISE EXCEPTION 'p_sort_by must be either ''votes'' or ''created_at'', got: %', p_sort_by;
  END IF;

  -- Calculate time filter if p_days is provided (must be positive)
  IF p_days IS NOT NULL THEN
    IF p_days < 1 THEN
      RAISE EXCEPTION 'p_days must be a positive integer, got: %', p_days;
    END IF;
    v_time_filter := NOW() - (p_days || ' days')::INTERVAL;
  END IF;

  -- Determine sort clause based on p_sort_by and p_days
  IF p_sort_by = 'created_at' THEN
    -- Sort by earliest vote timestamp (newest first for "New" filter)
    v_sort_clause := 'first_vote_at DESC';
  ELSIF p_days IS NOT NULL THEN
    -- When p_days is specified, sort by period votes first, then total votes
    v_sort_clause := 'votes_count_period ' || CASE WHEN p_sort_votes_desc THEN 'DESC' ELSE 'ASC' END ||
                     ', votes_count ' || CASE WHEN p_sort_votes_desc THEN 'DESC' ELSE 'ASC' END;
  ELSE
    -- Sort by total votes count (default)
    v_sort_clause := 'votes_count ' || CASE WHEN p_sort_votes_desc THEN 'DESC' ELSE 'ASC' END;
  END IF;

  -- Calculate offset for nominations pagination
  v_nominations_offset := (p_nominations_page - 1) * p_nominations_per_page;

  -- Calculate offset for votes pagination
  v_votes_offset := (p_votes_page - 1) * p_votes_per_page;

  -- Build dynamic GROUP BY clause
  v_group_by_clause := '';
  IF p_group_by_podcast THEN
    v_group_by_clause := 'pnv.podcast_id';
  END IF;
  IF p_group_by_x_handle THEN
    IF v_group_by_clause != '' THEN
      v_group_by_clause := v_group_by_clause || ', ';
    END IF;
    v_group_by_clause := v_group_by_clause || 'pnv.x_handle';
  END IF;
  IF p_group_by_voter THEN
    IF v_group_by_clause != '' THEN
      v_group_by_clause := v_group_by_clause || ', ';
    END IF;
    v_group_by_clause := v_group_by_clause || 'pnv.voter_id';
  END IF;

  -- If no grouping specified, count all as one aggregate
  IF v_group_by_clause = '' THEN
    v_group_by_clause := '1'; -- GROUP BY constant for total aggregate
  END IF;

  -- Return aggregated nominations with vote counts
  -- NOTE: No time filter in WHERE clause - all nominations are returned
  -- votes_count_period is calculated using FILTER for the time period
  RETURN QUERY
  EXECUTE format($sql$
    SELECT
      nom.podcast_id,
      nom.x_handle,
      nom.voter_id,
      nom.votes_count,
      nom.votes_count_period,
      nom.first_vote_at,
      CASE
        WHEN $1 THEN
          jsonb_build_object(
            'id', pod.id,
            'name', pod.name,
            'slug', pod.slug,
            'image_url', pod.image_url,
            'description', pod.description
          )
        ELSE NULL
      END AS podcast,
      CASE
        WHEN $2 THEN
          jsonb_build_object(
            'first_name', rp.first_name,
            'last_name', rp.last_name,
            'x_handle', rp.x_handle,
            'bio', rp.bio,
            'image_url', rp.image_url
          )
        ELSE NULL
      END AS nominee,
      CASE
        WHEN $3 THEN
          jsonb_build_object(
            'id', p.id,
            'first_name', p.first_name,
            'last_name', p.last_name,
            'x_handle', p.x_handle,
            'bio', p.bio,
            'image_url', p.image_url,
            'email', p.email
          )
        ELSE NULL
      END AS voter,
      CASE
        WHEN $4 THEN
          (
            SELECT jsonb_agg(voter_data)
            FROM (
              SELECT * FROM get_podcast_votes(
                nom.podcast_id,
                nom.x_handle,
                nom.voter_id,
                $5,
                $6,
                $7,
                $8,
                $9
              )
            ) AS voter_data
          )
        ELSE NULL
      END AS votes
    FROM (
      SELECT
        %s AS podcast_id,
        %s AS x_handle,
        %s AS voter_id,
        COUNT(*) AS votes_count,
        COUNT(*) FILTER (WHERE $15 IS NULL OR pnv.created_at >= $15) AS votes_count_period,
        MIN(pnv.created_at) AS first_vote_at
      FROM public.podcast_nomination_votes pnv
      WHERE
        ($10 IS NULL OR pnv.podcast_id = $10) AND
        ($11 IS NULL OR pnv.x_handle = $11) AND
        ($12 IS NULL OR pnv.voter_id = $12)
      GROUP BY %s
      ORDER BY %s
      LIMIT $13
      OFFSET $14
    ) nom
    LEFT JOIN public.reserved_profiles rp ON rp.x_handle = nom.x_handle
    LEFT JOIN public.podcasts pod ON pod.id = nom.podcast_id
    LEFT JOIN public.profiles p ON p.id = nom.voter_id
    -- The outer ORDER BY ensures the final result maintains the correct order
    ORDER BY %s
  $sql$,
    -- SELECT clause for podcast_id
    CASE WHEN p_group_by_podcast THEN 'pnv.podcast_id' ELSE 'NULL::uuid' END,
    -- SELECT clause for x_handle
    CASE WHEN p_group_by_x_handle THEN 'pnv.x_handle' ELSE 'NULL::text' END,
    -- SELECT clause for voter_id
    CASE WHEN p_group_by_voter THEN 'pnv.voter_id' ELSE 'NULL::uuid' END,
    -- GROUP BY clause
    v_group_by_clause,
    -- ORDER BY clause (inner)
    v_sort_clause,
    -- ORDER BY clause (outer)
    v_sort_clause
  )
  USING
    p_include_podcast,           -- $1
    p_include_nominee,           -- $2
    p_include_voter,             -- $3
    p_include_votes,             -- $4
    p_votes_page,                -- $5
    p_votes_per_page,            -- $6
    p_include_votes_podcast,     -- $7
    p_include_votes_nominee,     -- $8
    p_include_votes_voter,       -- $9
    p_podcast_id,                -- $10
    p_x_handle,                  -- $11
    p_voter_id,                  -- $12
    p_nominations_per_page,      -- $13
    v_nominations_offset,        -- $14
    v_time_filter;               -- $15
END;
$$;

-- Grant execute permissions for get_podcast_nomination_votes
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT) TO service_role;
