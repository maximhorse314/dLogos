-- Migration: Add sort_by parameter to support sorting by created_at
-- This enables the "New" filter on the explore page to show newest items first
--
-- Changes:
-- 1. get_podcast_nomination_votes: Add p_sort_by parameter ('votes' | 'created_at')
-- 2. get_podcast_list: Add 'created_at' option to sort_by parameter

--------------------------------------------------------------------------------
-- FUNCTION: get_podcast_nomination_votes (updated with p_sort_by parameter)
--------------------------------------------------------------------------------

-- Drop existing function (signature is changing)
DROP FUNCTION IF EXISTS get_podcast_nomination_votes(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN);

-- Recreate get_podcast_nomination_votes with new sort_by parameter
-- Sort options:
--   p_sort_by = 'votes' (default): ORDER BY votes_count (uses p_sort_votes_desc for direction)
--   p_sort_by = 'created_at': ORDER BY earliest created_at DESC (newest first)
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
  p_days INTEGER DEFAULT NULL,  -- Optional: filter by created_at within last N days
  p_sort_votes_desc BOOLEAN DEFAULT TRUE,  -- Sort direction for votes: TRUE = DESC (default), FALSE = ASC
  p_sort_by TEXT DEFAULT 'votes'  -- Sort field: 'votes' (default) or 'created_at'
)
RETURNS TABLE (
  podcast_id UUID,
  x_handle TEXT,
  voter_id UUID,
  votes_count BIGINT,
  first_vote_at TIMESTAMPTZ,  -- New: earliest vote timestamp for this group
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

  -- Determine sort clause based on p_sort_by
  IF p_sort_by = 'created_at' THEN
    -- Sort by earliest vote timestamp (newest first for "New" filter)
    v_sort_clause := 'first_vote_at DESC';
  ELSE
    -- Sort by votes count (default)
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
  RETURN QUERY
  EXECUTE format($sql$
    SELECT
      nom.podcast_id,
      nom.x_handle,
      nom.voter_id,
      nom.votes_count,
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
        MIN(pnv.created_at) AS first_vote_at
      FROM public.podcast_nomination_votes pnv
      WHERE
        ($10 IS NULL OR pnv.podcast_id = $10) AND
        ($11 IS NULL OR pnv.x_handle = $11) AND
        ($12 IS NULL OR pnv.voter_id = $12) AND
        ($15 IS NULL OR pnv.created_at >= $15)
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

--------------------------------------------------------------------------------
-- FUNCTION: get_podcast_list (updated with 'created_at' sort option)
--------------------------------------------------------------------------------

-- Drop existing function (adding new sort_by option)
DROP FUNCTION IF EXISTS get_podcast_list(TEXT, INTEGER, INTEGER, INTEGER);

-- Recreate get_podcast_list with 'created_at' sort option
-- Sort options:
--   'votes_count': All-time vote count (default)
--   'votes_count_period': Votes within time period
--   'popularity': Spotify rank
--   'created_at': Podcast creation date (newest first)
CREATE OR REPLACE FUNCTION get_podcast_list(
  sort_by TEXT DEFAULT 'votes_count',    -- Sort criteria: 'votes_count', 'votes_count_period', 'popularity', 'created_at'
  period_days INTEGER DEFAULT NULL,       -- Period in days for votes_count_period (NULL = all time)
  items_per_page INTEGER DEFAULT 10,      -- Number of items per page
  current_page INTEGER DEFAULT 1          -- Current page number (1-based)
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  slug TEXT,
  description TEXT,
  categories TEXT[],
  image_url TEXT,
  total_episodes_count INTEGER,
  itunes_id INTEGER,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  website_url TEXT,
  spotify_rank INTEGER,
  pi_popularity_score INTEGER,
  votes_count BIGINT,
  nominations_count BIGINT,
  followers_count BIGINT,
  votes_count_period BIGINT,
  nominations_count_period BIGINT
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  period_start TIMESTAMPTZ;
  page_offset INTEGER;
  fetch_limit INTEGER;
BEGIN
  -- Calculate period start time (NULL means all time)
  period_start := CASE
    WHEN period_days IS NULL THEN NULL
    ELSE NOW() - (period_days || ' days')::INTERVAL
  END;

  page_offset := (current_page - 1) * items_per_page;
  fetch_limit := items_per_page + page_offset + 100;

  -- Strategy 1: Sort by popularity (spotify_rank)
  IF sort_by = 'popularity' THEN
    RETURN QUERY
    WITH limited_podcasts AS (
      SELECT p.*
      FROM public.podcasts p
      WHERE p.spotify_rank IS NOT NULL
      ORDER BY p.spotify_rank ASC
      LIMIT fetch_limit
    ),
    podcast_votes AS (
      SELECT
        pnv.podcast_id,
        COUNT(*) as total_votes,
        COUNT(DISTINCT pnv.x_handle) as total_nominations,
        COUNT(*) FILTER (WHERE period_start IS NULL OR pnv.created_at >= period_start) as period_votes,
        COUNT(DISTINCT pnv.x_handle) FILTER (WHERE period_start IS NULL OR pnv.created_at >= period_start) as period_nominations
      FROM podcast_nomination_votes pnv
      WHERE pnv.podcast_id IN (SELECT lp.id FROM limited_podcasts lp)
      GROUP BY pnv.podcast_id
    ),
    podcast_followers AS (
      SELECT pf.podcast_id, COUNT(*) as follower_count
      FROM podcast_favorites pf
      WHERE pf.podcast_id IN (SELECT lp.id FROM limited_podcasts lp)
      GROUP BY pf.podcast_id
    )
    SELECT
      lp.id,
      lp.name,
      lp.slug,
      lp.description,
      lp.categories,
      lp.image_url,
      lp.total_episodes_count,
      lp.itunes_id,
      lp.created_at,
      lp.updated_at,
      lp.website_url,
      lp.spotify_rank,
      lp.pi_popularity_score,
      COALESCE(pv.total_votes, 0)::BIGINT,
      COALESCE(pv.total_nominations, 0)::BIGINT,
      COALESCE(pfo.follower_count, 0)::BIGINT,
      COALESCE(pv.period_votes, 0)::BIGINT,
      COALESCE(pv.period_nominations, 0)::BIGINT
    FROM limited_podcasts lp
    LEFT JOIN podcast_votes pv ON lp.id = pv.podcast_id
    LEFT JOIN podcast_followers pfo ON lp.id = pfo.podcast_id
    ORDER BY lp.spotify_rank ASC, COALESCE(pv.total_votes, 0) DESC, lp.name ASC
    LIMIT items_per_page
    OFFSET page_offset;

  -- Strategy 2: Sort by votes_count (all time)
  ELSIF sort_by = 'votes_count' THEN
    RETURN QUERY
    WITH top_voted_podcasts AS (
      SELECT
        pnv.podcast_id,
        COUNT(*) as total_votes,
        COUNT(DISTINCT pnv.x_handle) as total_nominations
      FROM podcast_nomination_votes pnv
      GROUP BY pnv.podcast_id
      ORDER BY COUNT(*) DESC
      LIMIT fetch_limit
    ),
    period_votes AS (
      SELECT
        pnv.podcast_id,
        COUNT(*) as period_votes,
        COUNT(DISTINCT pnv.x_handle) as period_nominations
      FROM podcast_nomination_votes pnv
      WHERE period_start IS NOT NULL
        AND pnv.created_at >= period_start
        AND pnv.podcast_id IN (SELECT tvp.podcast_id FROM top_voted_podcasts tvp)
      GROUP BY pnv.podcast_id
    ),
    podcast_followers AS (
      SELECT pf.podcast_id, COUNT(*) as follower_count
      FROM podcast_favorites pf
      WHERE pf.podcast_id IN (SELECT tvp.podcast_id FROM top_voted_podcasts tvp)
      GROUP BY pf.podcast_id
    )
    SELECT
      p.id,
      p.name,
      p.slug,
      p.description,
      p.categories,
      p.image_url,
      p.total_episodes_count,
      p.itunes_id,
      p.created_at,
      p.updated_at,
      p.website_url,
      p.spotify_rank,
      p.pi_popularity_score,
      tvp.total_votes::BIGINT,
      tvp.total_nominations::BIGINT,
      COALESCE(pfo.follower_count, 0)::BIGINT,
      CASE
        WHEN period_start IS NULL THEN tvp.total_votes
        ELSE COALESCE(pv.period_votes, 0)
      END::BIGINT,
      CASE
        WHEN period_start IS NULL THEN tvp.total_nominations
        ELSE COALESCE(pv.period_nominations, 0)
      END::BIGINT
    FROM top_voted_podcasts tvp
    INNER JOIN public.podcasts p ON p.id = tvp.podcast_id
    LEFT JOIN period_votes pv ON tvp.podcast_id = pv.podcast_id
    LEFT JOIN podcast_followers pfo ON tvp.podcast_id = pfo.podcast_id
    ORDER BY tvp.total_votes DESC, p.spotify_rank ASC NULLS LAST, p.name ASC
    LIMIT items_per_page
    OFFSET page_offset;

  -- Strategy 3: Sort by votes_count_period (within time period)
  ELSIF sort_by = 'votes_count_period' AND period_start IS NOT NULL THEN
    RETURN QUERY
    WITH top_period_podcasts AS (
      SELECT
        pnv.podcast_id,
        COUNT(*) as period_votes,
        COUNT(DISTINCT pnv.x_handle) as period_nominations
      FROM podcast_nomination_votes pnv
      WHERE pnv.created_at >= period_start
      GROUP BY pnv.podcast_id
      ORDER BY COUNT(*) DESC
      LIMIT fetch_limit
    ),
    total_votes AS (
      SELECT
        pnv.podcast_id,
        COUNT(*) as total_votes,
        COUNT(DISTINCT pnv.x_handle) as total_nominations
      FROM podcast_nomination_votes pnv
      WHERE pnv.podcast_id IN (SELECT tpp.podcast_id FROM top_period_podcasts tpp)
      GROUP BY pnv.podcast_id
    ),
    podcast_followers AS (
      SELECT pf.podcast_id, COUNT(*) as follower_count
      FROM podcast_favorites pf
      WHERE pf.podcast_id IN (SELECT tpp.podcast_id FROM top_period_podcasts tpp)
      GROUP BY pf.podcast_id
    )
    SELECT
      p.id,
      p.name,
      p.slug,
      p.description,
      p.categories,
      p.image_url,
      p.total_episodes_count,
      p.itunes_id,
      p.created_at,
      p.updated_at,
      p.website_url,
      p.spotify_rank,
      p.pi_popularity_score,
      COALESCE(tv.total_votes, 0)::BIGINT,
      COALESCE(tv.total_nominations, 0)::BIGINT,
      COALESCE(pfo.follower_count, 0)::BIGINT,
      tpp.period_votes::BIGINT,
      tpp.period_nominations::BIGINT
    FROM top_period_podcasts tpp
    INNER JOIN public.podcasts p ON p.id = tpp.podcast_id
    LEFT JOIN total_votes tv ON tpp.podcast_id = tv.podcast_id
    LEFT JOIN podcast_followers pfo ON tpp.podcast_id = pfo.podcast_id
    ORDER BY tpp.period_votes DESC, COALESCE(tv.total_votes, 0) DESC, p.spotify_rank ASC NULLS LAST, p.name ASC
    LIMIT items_per_page
    OFFSET page_offset;

  -- Strategy 4: Sort by created_at (newest podcasts first)
  ELSIF sort_by = 'created_at' THEN
    RETURN QUERY
    WITH limited_podcasts AS (
      SELECT p.*
      FROM public.podcasts p
      ORDER BY p.created_at DESC
      LIMIT fetch_limit
    ),
    podcast_votes AS (
      SELECT
        pnv.podcast_id,
        COUNT(*) as total_votes,
        COUNT(DISTINCT pnv.x_handle) as total_nominations,
        COUNT(*) FILTER (WHERE period_start IS NULL OR pnv.created_at >= period_start) as period_votes,
        COUNT(DISTINCT pnv.x_handle) FILTER (WHERE period_start IS NULL OR pnv.created_at >= period_start) as period_nominations
      FROM podcast_nomination_votes pnv
      WHERE pnv.podcast_id IN (SELECT lp.id FROM limited_podcasts lp)
      GROUP BY pnv.podcast_id
    ),
    podcast_followers AS (
      SELECT pf.podcast_id, COUNT(*) as follower_count
      FROM podcast_favorites pf
      WHERE pf.podcast_id IN (SELECT lp.id FROM limited_podcasts lp)
      GROUP BY pf.podcast_id
    )
    SELECT
      lp.id,
      lp.name,
      lp.slug,
      lp.description,
      lp.categories,
      lp.image_url,
      lp.total_episodes_count,
      lp.itunes_id,
      lp.created_at,
      lp.updated_at,
      lp.website_url,
      lp.spotify_rank,
      lp.pi_popularity_score,
      COALESCE(pv.total_votes, 0)::BIGINT,
      COALESCE(pv.total_nominations, 0)::BIGINT,
      COALESCE(pfo.follower_count, 0)::BIGINT,
      COALESCE(pv.period_votes, 0)::BIGINT,
      COALESCE(pv.period_nominations, 0)::BIGINT
    FROM limited_podcasts lp
    LEFT JOIN podcast_votes pv ON lp.id = pv.podcast_id
    LEFT JOIN podcast_followers pfo ON lp.id = pfo.podcast_id
    ORDER BY lp.created_at DESC, COALESCE(pv.total_votes, 0) DESC, lp.name ASC
    LIMIT items_per_page
    OFFSET page_offset;

  -- Fallback: Default to votes_count if invalid sort_by or period issue
  ELSE
    RETURN QUERY
    WITH top_voted_podcasts AS (
      SELECT
        pnv.podcast_id,
        COUNT(*) as total_votes,
        COUNT(DISTINCT pnv.x_handle) as total_nominations
      FROM podcast_nomination_votes pnv
      GROUP BY pnv.podcast_id
      ORDER BY COUNT(*) DESC
      LIMIT fetch_limit
    ),
    podcast_followers AS (
      SELECT pf.podcast_id, COUNT(*) as follower_count
      FROM podcast_favorites pf
      WHERE pf.podcast_id IN (SELECT tvp.podcast_id FROM top_voted_podcasts tvp)
      GROUP BY pf.podcast_id
    )
    SELECT
      p.id,
      p.name,
      p.slug,
      p.description,
      p.categories,
      p.image_url,
      p.total_episodes_count,
      p.itunes_id,
      p.created_at,
      p.updated_at,
      p.website_url,
      p.spotify_rank,
      p.pi_popularity_score,
      tvp.total_votes::BIGINT,
      tvp.total_nominations::BIGINT,
      COALESCE(pfo.follower_count, 0)::BIGINT,
      tvp.total_votes::BIGINT,
      tvp.total_nominations::BIGINT
    FROM top_voted_podcasts tvp
    INNER JOIN public.podcasts p ON p.id = tvp.podcast_id
    LEFT JOIN podcast_followers pfo ON tvp.podcast_id = pfo.podcast_id
    ORDER BY tvp.total_votes DESC, p.spotify_rank ASC NULLS LAST, p.name ASC
    LIMIT items_per_page
    OFFSET page_offset;
  END IF;
END;
$$;

-- Grant execute permissions for get_podcast_list
GRANT EXECUTE ON FUNCTION get_podcast_list(TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_list(TEXT, INTEGER, INTEGER, INTEGER) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_list(TEXT, INTEGER, INTEGER, INTEGER) TO service_role;
