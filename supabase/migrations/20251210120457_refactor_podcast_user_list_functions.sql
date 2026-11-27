-- Migration: Add get_podcast_list and get_user_list functions with votes and popularity sorting support
-- These functions retrieve podcasts/users with pagination and sorting options
-- Optimized for large tables (2.8M+ rows) using strategy-based query execution

--------------------------------------------------------------------------------
-- FUNCTION: get_podcast_list (optimized)
--------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION get_podcast_list(
  sort_by TEXT DEFAULT 'votes_count',    -- Sort criteria: 'votes_count', 'votes_count_period', 'popularity'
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
  -- Fetch extra rows to handle edge cases with sparse data
  fetch_limit INTEGER;
BEGIN
  -- Calculate period start time (NULL means all time)
  period_start := CASE 
    WHEN period_days IS NULL THEN NULL
    ELSE NOW() - (period_days || ' days')::INTERVAL
  END;
  
  page_offset := (current_page - 1) * items_per_page;
  -- Fetch more than needed to ensure we have enough after filtering
  fetch_limit := items_per_page + page_offset + 100;

  -- Strategy 1: Sort by popularity (spotify_rank)
  -- First limit podcasts by spotify_rank, then compute metrics only for those
  IF sort_by = 'popularity' THEN
    RETURN QUERY
    WITH limited_podcasts AS (
      -- Get only the podcasts we need, already sorted by spotify_rank
      SELECT p.*
      FROM public.podcasts p
      WHERE p.spotify_rank IS NOT NULL
      ORDER BY p.spotify_rank ASC
      LIMIT fetch_limit
    ),
    podcast_votes AS (
      -- Compute votes only for limited podcasts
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
  -- Get top podcast_ids by vote count first, then fetch podcast details
  ELSIF sort_by = 'votes_count' THEN
    RETURN QUERY
    WITH top_voted_podcasts AS (
      -- Get podcast_ids with highest vote counts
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
      -- Compute period votes only for top podcasts (if period specified)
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
  -- Get top podcast_ids by period vote count first
  ELSIF sort_by = 'votes_count_period' AND period_start IS NOT NULL THEN
    RETURN QUERY
    WITH top_period_podcasts AS (
      -- Get podcast_ids with highest vote counts in the period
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
      -- Compute total votes for top period podcasts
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

  ELSE
    -- Fallback strategy (same as votes_count)
    -- Triggered when:
    --   1. sort_by = 'votes_count_period' but period_days is NULL
    --   2. sort_by has an unrecognized value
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

COMMENT ON FUNCTION get_podcast_list(TEXT, INTEGER, INTEGER, INTEGER) IS 
'Retrieves podcasts with pagination and sorting options. OPTIMIZED for large tables (2.8M+ rows).

Key optimization: Uses different query strategies based on sort_by to limit data EARLY:
- popularity: First limits by spotify_rank, then computes metrics for only those podcasts
- votes_count: First gets top podcast_ids from votes table, then fetches podcast details
- votes_count_period: Same as votes_count but filtered by period

This avoids scanning the entire 2.8M row podcasts table.

Parameters:
- sort_by: "votes_count" (all time), "votes_count_period" (within period), "popularity" (spotify_rank)
- period_days: Time window for period-based sorting (NULL = all time)
- items_per_page: Page size
- current_page: 1-based page number';

--------------------------------------------------------------------------------
-- FUNCTION: get_user_list
--------------------------------------------------------------------------------

-- Drop existing function first because signature is changing
DROP FUNCTION IF EXISTS get_user_list(text, integer, integer);

CREATE OR REPLACE FUNCTION get_user_list(
  sort_by TEXT DEFAULT 'votes_count',     -- Sort criteria: 'votes_count', 'votes_count_period', 'popularity' (x_follower_count)
  period_days INTEGER DEFAULT NULL,        -- Period in days for votes_count_period (NULL = all time)
  items_per_page INTEGER DEFAULT 10,       -- Number of items per page
  current_page INTEGER DEFAULT 1           -- Current page number (1-based)
)
RETURNS TABLE (
  x_handle VARCHAR,
  first_name VARCHAR,
  last_name VARCHAR,
  image_url TEXT,
  bio TEXT,
  created_at TIMESTAMPTZ,
  x_follower_count INTEGER,
  pledge_amount NUMERIC,
  podcasts_count BIGINT,
  votes_count BIGINT,
  votes_count_period BIGINT,
  latest_nomination_date TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
AS $$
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
      pnv.x_handle,
      COUNT(*) as total_votes,
      COUNT(DISTINCT pnv.podcast_id) as total_podcasts,
      MAX(pnv.created_at) as latest_nomination_date
    FROM podcast_nomination_votes pnv
    GROUP BY pnv.x_handle
  ),
  -- Period votes aggregation (only runs when period_start is set, uses composite index)
  -- When period_start IS NULL, this CTE returns 0 rows and we use total values instead
  period_votes_agg AS (
    SELECT 
      pnv.x_handle,
      COUNT(*) as period_votes
    FROM podcast_nomination_votes pnv
    WHERE period_start IS NOT NULL AND pnv.created_at >= period_start
    GROUP BY pnv.x_handle
  ),
  user_profiles AS (
    -- Get profile information with priority: profiles table > reserved_profiles table
    SELECT 
      tv.x_handle,
      tv.total_votes,
      tv.total_podcasts,
      tv.latest_nomination_date,
      -- If period_start is NULL, use total votes; otherwise use period votes
      CASE 
        WHEN period_start IS NULL THEN tv.total_votes
        ELSE COALESCE(pv.period_votes, 0)
      END as period_votes,
      -- Use profiles data if available, otherwise fall back to reserved_profiles
      COALESCE(p.first_name, rp.first_name)::VARCHAR as first_name,
      COALESCE(p.last_name, rp.last_name)::VARCHAR as last_name,
      COALESCE(p.image_url, rp.image_url) as image_url,
      COALESCE(p.bio, rp.bio) as bio,
      p.created_at,
      COALESCE(rp.x_follower_count, 0) as x_follower_count
    FROM total_votes_agg tv
    LEFT JOIN period_votes_agg pv ON pv.x_handle = tv.x_handle
    LEFT JOIN profiles p ON p.x_handle = tv.x_handle
    LEFT JOIN reserved_profiles rp ON rp.x_handle = tv.x_handle
    -- Ensure we have at least basic profile data from either source
    WHERE (p.x_handle IS NOT NULL OR rp.x_handle IS NOT NULL)
  ),
  user_metrics AS (
    -- Add petition pledge amounts
    SELECT 
      up.*,
      COALESCE(petition_metrics.pledge_amt, 0)::NUMERIC as pledge_amount
    FROM user_profiles up
    LEFT JOIN LATERAL (
      -- Get petition-related metrics for this user
      SELECT 
        SUM(pet.current_amount) as pledge_amt
      FROM petitions pet
      INNER JOIN petition_speakers ps ON pet.id = ps.petition_id
      WHERE ps.x_handle = up.x_handle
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
    um.total_podcasts::BIGINT as podcasts_count,
    um.total_votes::BIGINT as votes_count,
    um.period_votes::BIGINT as votes_count_period,
    um.latest_nomination_date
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
    um.x_handle ASC
  LIMIT items_per_page
  OFFSET (current_page - 1) * items_per_page;
END;
$$;

COMMENT ON FUNCTION get_user_list(TEXT, INTEGER, INTEGER, INTEGER) IS 
'Retrieves nominated users (KOLs) with pagination and sorting options.
Supports sorting by votes_count (all time), votes_count_period (within period_days), or popularity (x_follower_count).
Returns user details along with aggregated vote and podcast nomination counts.
period_days parameter controls the time window for votes_count_period (NULL = all time).
Optimized with separate CTEs for total and period aggregations.';

--------------------------------------------------------------------------------
-- INDEXES
--------------------------------------------------------------------------------

-- Composite index for podcast vote aggregation with date filtering
CREATE INDEX IF NOT EXISTS idx_podcast_nomination_votes_podcast_id_created 
ON public.podcast_nomination_votes USING btree (podcast_id, created_at DESC);

COMMENT ON INDEX idx_podcast_nomination_votes_podcast_id_created IS 
'Composite index to optimize podcast vote aggregation queries with date range filtering in get_podcast_list function';

-- Composite index for user vote aggregation with date filtering
CREATE INDEX IF NOT EXISTS idx_podcast_nomination_votes_x_handle_created 
ON public.podcast_nomination_votes USING btree (x_handle, created_at DESC);

COMMENT ON INDEX idx_podcast_nomination_votes_x_handle_created IS 
'Composite index to optimize user vote aggregation queries with date range filtering in get_user_list function';
