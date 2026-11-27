-- Migration: Update get_podcast_list and get_podcast_nomination_votes_count to use nomination_signatures
-- The system migrated from podcast_nomination_votes to nomination_signatures in January 2026,
-- but these two functions were never updated and still query the stale old table.
-- This causes "Trending Podcasts" and vote counts to show as empty/zero.

-- =============================================================================
-- 1. Fix get_podcast_list: replace podcast_nomination_votes -> nomination_signatures
-- =============================================================================

DROP FUNCTION IF EXISTS get_podcast_list(TEXT, INTEGER, INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION get_podcast_list(
  sort_by TEXT DEFAULT 'votes_count',
  period_days INTEGER DEFAULT NULL,
  items_per_page INTEGER DEFAULT 10,
  current_page INTEGER DEFAULT 1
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
  period_start := CASE
    WHEN period_days IS NULL THEN NULL
    ELSE NOW() - (period_days || ' days')::INTERVAL
  END;

  page_offset := (current_page - 1) * items_per_page;
  fetch_limit := items_per_page + page_offset + 100;

  -- Strategy 1: Sort by popularity (spotify_rank, nulls last so all podcasts are included)
  IF sort_by = 'popularity' THEN
    RETURN QUERY
    WITH limited_podcasts AS (
      SELECT p.*
      FROM public.podcasts p
      ORDER BY p.spotify_rank ASC NULLS LAST, p.pi_popularity_score DESC NULLS LAST, p.name ASC
      LIMIT fetch_limit
    ),
    podcast_votes AS (
      SELECT
        ns.podcast_id,
        COUNT(*) as total_votes,
        COUNT(DISTINCT ns.x_handle) as total_nominations,
        COUNT(*) FILTER (WHERE period_start IS NULL OR ns.created_at >= period_start) as period_votes,
        COUNT(DISTINCT ns.x_handle) FILTER (WHERE period_start IS NULL OR ns.created_at >= period_start) as period_nominations
      FROM nomination_signatures ns
      WHERE ns.podcast_id IN (SELECT lp.id FROM limited_podcasts lp)
      GROUP BY ns.podcast_id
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
    ORDER BY lp.spotify_rank ASC NULLS LAST, lp.pi_popularity_score DESC NULLS LAST, COALESCE(pv.total_votes, 0) DESC, lp.name ASC
    LIMIT items_per_page
    OFFSET page_offset;

  -- Strategy 2: Sort by votes_count (all time)
  ELSIF sort_by = 'votes_count' THEN
    RETURN QUERY
    WITH top_voted_podcasts AS (
      SELECT
        ns.podcast_id,
        COUNT(*) as total_votes,
        COUNT(DISTINCT ns.x_handle) as total_nominations
      FROM nomination_signatures ns
      GROUP BY ns.podcast_id
      ORDER BY COUNT(*) DESC
      LIMIT fetch_limit
    ),
    period_votes AS (
      SELECT
        ns.podcast_id,
        COUNT(*) as period_votes,
        COUNT(DISTINCT ns.x_handle) as period_nominations
      FROM nomination_signatures ns
      WHERE period_start IS NOT NULL
        AND ns.created_at >= period_start
        AND ns.podcast_id IN (SELECT tvp.podcast_id FROM top_voted_podcasts tvp)
      GROUP BY ns.podcast_id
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
        ns.podcast_id,
        COUNT(*) as period_votes,
        COUNT(DISTINCT ns.x_handle) as period_nominations
      FROM nomination_signatures ns
      WHERE ns.created_at >= period_start
      GROUP BY ns.podcast_id
      ORDER BY COUNT(*) DESC
      LIMIT fetch_limit
    ),
    total_votes AS (
      SELECT
        ns.podcast_id,
        COUNT(*) as total_votes,
        COUNT(DISTINCT ns.x_handle) as total_nominations
      FROM nomination_signatures ns
      WHERE ns.podcast_id IN (SELECT tpp.podcast_id FROM top_period_podcasts tpp)
      GROUP BY ns.podcast_id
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
        ns.podcast_id,
        COUNT(*) as total_votes,
        COUNT(DISTINCT ns.x_handle) as total_nominations,
        COUNT(*) FILTER (WHERE period_start IS NULL OR ns.created_at >= period_start) as period_votes,
        COUNT(DISTINCT ns.x_handle) FILTER (WHERE period_start IS NULL OR ns.created_at >= period_start) as period_nominations
      FROM nomination_signatures ns
      WHERE ns.podcast_id IN (SELECT lp.id FROM limited_podcasts lp)
      GROUP BY ns.podcast_id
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
        ns.podcast_id,
        COUNT(*) as total_votes,
        COUNT(DISTINCT ns.x_handle) as total_nominations
      FROM nomination_signatures ns
      GROUP BY ns.podcast_id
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

GRANT EXECUTE ON FUNCTION get_podcast_list(TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_list(TEXT, INTEGER, INTEGER, INTEGER) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_list(TEXT, INTEGER, INTEGER, INTEGER) TO service_role;

-- =============================================================================
-- 2. Fix get_podcast_nomination_votes_count: replace podcast_nomination_votes -> nomination_signatures
--    Note: voter_id maps to signer_id in nomination_signatures
-- =============================================================================

DROP FUNCTION IF EXISTS get_podcast_nomination_votes_count(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER);

CREATE OR REPLACE FUNCTION get_podcast_nomination_votes_count(
  p_podcast_id UUID DEFAULT NULL,
  p_x_handle TEXT DEFAULT NULL,
  p_voter_id UUID DEFAULT NULL,
  p_distinct_podcast BOOLEAN DEFAULT TRUE,
  p_distinct_x_handle BOOLEAN DEFAULT TRUE,
  p_distinct_voter BOOLEAN DEFAULT TRUE,
  p_days INTEGER DEFAULT NULL
)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_time_filter TIMESTAMP WITH TIME ZONE;
BEGIN
  IF p_days IS NOT NULL THEN
    IF p_days < 1 THEN
      RAISE EXCEPTION 'p_days must be a positive integer, got: %', p_days;
    END IF;
    v_time_filter := NOW() - (p_days || ' days')::INTERVAL;
  END IF;

  IF (p_distinct_podcast AND p_distinct_x_handle AND p_distinct_voter) OR
     (NOT p_distinct_podcast AND NOT p_distinct_x_handle AND NOT p_distinct_voter) THEN
    RETURN (SELECT COUNT(*) FROM public.nomination_signatures ns
      WHERE (p_podcast_id IS NULL OR ns.podcast_id = p_podcast_id)
        AND (p_x_handle IS NULL OR ns.x_handle = p_x_handle)
        AND (p_voter_id IS NULL OR ns.signer_id = p_voter_id)
        AND (v_time_filter IS NULL OR ns.created_at >= v_time_filter));
  END IF;

  RETURN (
    SELECT COUNT(DISTINCT
      CASE
        WHEN p_distinct_podcast AND p_distinct_x_handle
          THEN ROW(ns.podcast_id, ns.x_handle, NULL)::TEXT
        WHEN p_distinct_podcast AND p_distinct_voter
          THEN ROW(ns.podcast_id, NULL, ns.signer_id)::TEXT
        WHEN p_distinct_x_handle AND p_distinct_voter
          THEN ROW(NULL, ns.x_handle, ns.signer_id)::TEXT
        WHEN p_distinct_podcast
          THEN ROW(ns.podcast_id, NULL, NULL)::TEXT
        WHEN p_distinct_x_handle
          THEN ROW(NULL, ns.x_handle, NULL)::TEXT
        WHEN p_distinct_voter
          THEN ROW(NULL, NULL, ns.signer_id)::TEXT
      END
    )
    FROM public.nomination_signatures ns
    WHERE
      (p_podcast_id IS NULL OR ns.podcast_id = p_podcast_id) AND
      (p_x_handle IS NULL OR ns.x_handle = p_x_handle) AND
      (p_voter_id IS NULL OR ns.signer_id = p_voter_id) AND
      (v_time_filter IS NULL OR ns.created_at >= v_time_filter)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes_count(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes_count(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes_count(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER) TO service_role;
