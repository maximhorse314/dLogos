-- Migration: Fix get_podcast_list popularity sort pagination
-- Problem: The popularity sort strategy excluded podcasts without spotify_rank,
-- causing "load more" pagination to return empty results when all ranked podcasts
-- were already shown on page 1.
-- Fix: Include ALL podcasts, sorting those with spotify_rank first (NULLS LAST).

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
    ORDER BY lp.spotify_rank ASC NULLS LAST, lp.pi_popularity_score DESC NULLS LAST, COALESCE(pv.total_votes, 0) DESC, lp.name ASC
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

GRANT EXECUTE ON FUNCTION get_podcast_list(TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_list(TEXT, INTEGER, INTEGER, INTEGER) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_list(TEXT, INTEGER, INTEGER, INTEGER) TO service_role;
