-- Update get_enriched_podcast_data function to include comment counts
-- This adds two new fields:
-- 1. nomination_comments_count: count of nominations with why_nominated
-- 2. vote_comments_count: count of votes with comment

DROP FUNCTION IF EXISTS get_enriched_podcast_data;
CREATE OR REPLACE FUNCTION get_enriched_podcast_data(p_podcast_ids UUID[], nomination_limit INTEGER DEFAULT NULL)
RETURNS TABLE (
  id UUID,
  name TEXT,
  slug TEXT,
  description TEXT,
  genres TEXT[],
  image_url TEXT,
  total_episodes_count INTEGER,
  itunes_id INTEGER,
  popularity_rank INTEGER,
  hash TEXT,
  children_hash TEXT,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  rss_url TEXT,
  author JSON,
  top_nominees JSONB,
  followers_count BIGINT,
  nomination_comments_count BIGINT,
  vote_comments_count BIGINT
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  WITH input_order AS (
    SELECT t.id, ordinality as input_position
    FROM unnest(p_podcast_ids) WITH ORDINALITY AS t(id, ordinality)
  ),
  podcast_data AS (
    SELECT 
      pod.id,
      pod.name,
      pod.slug,
      pod.description,
      pod.genres,
      pod.image_url,
      pod.total_episodes_count,
      pod.itunes_id,
      pod.popularity_rank,
      pod.hash,
      pod.children_hash,
      pod.created_at,
      pod.updated_at,
      pod.rss_url,
      pod.author,
      io.input_position
    FROM public.podcasts pod
    INNER JOIN input_order io ON pod.id = io.id
  ),
  nominees_data AS (
    SELECT 
      pd.id,
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'id', n.id,
            'podcast_id', n.podcast_id,
            'nominator_id', n.nominator_id,
            'x_handle', n.x_handle,
            'why_nominated', n.why_nominated,
            'status', n.status,
            'created_at', n.created_at,
            'updated_at', n.updated_at,
            'vote_count', n.vote_count,
            'nominee_profile', n.nominee_profile,
            'nominator_profile', n.nominator_profile,
            'votes', n.votes
          )
          ORDER BY n.vote_count DESC, n.created_at DESC
        ) FILTER (WHERE n.id IS NOT NULL),
        '[]'::jsonb
      ) AS top_nominees
    FROM podcast_data pd
    LEFT JOIN LATERAL (
      SELECT * FROM get_podcast_nominations_by_p_id(pd.id, nomination_limit)
    ) n ON true
    GROUP BY pd.id
  ),
  followers_data AS (
    SELECT 
      pd.id,
      get_podcast_followers_count(pd.id) AS followers_count
    FROM podcast_data pd
  ),
  nomination_comments_data AS (
    SELECT 
      pd.id,
      COUNT(pn.id) AS nomination_comments_count
    FROM podcast_data pd
    LEFT JOIN public.podcast_nomination pn ON pd.id = pn.podcast_id 
      AND pn.why_nominated IS NOT NULL 
      AND TRIM(pn.why_nominated) != ''
    GROUP BY pd.id
  ),
  vote_comments_data AS (
    SELECT 
      pd.id,
      COUNT(pnv.id) AS vote_comments_count
    FROM podcast_data pd
    LEFT JOIN public.podcast_nomination pn ON pd.id = pn.podcast_id
    LEFT JOIN public.podcast_nomination_votes pnv ON pn.id = pnv.nomination_id
      AND pnv.comment IS NOT NULL 
      AND TRIM(pnv.comment) != ''
    GROUP BY pd.id
  )
  SELECT 
    pd.id AS id,
    pd.name AS name,
    pd.slug AS slug,
    pd.description AS description,
    pd.genres AS genres,
    pd.image_url AS image_url,
    pd.total_episodes_count AS total_episodes_count,
    pd.itunes_id AS itunes_id,
    pd.popularity_rank AS popularity_rank,
    pd.hash AS hash,
    pd.children_hash AS children_hash,
    pd.created_at AS created_at,
    pd.updated_at AS updated_at,
    pd.rss_url AS rss_url,
    pd.author AS author,
    nd.top_nominees AS top_nominees,
    fd.followers_count AS followers_count,
    ncd.nomination_comments_count AS nomination_comments_count,
    vcd.vote_comments_count AS vote_comments_count
  FROM podcast_data pd
  LEFT JOIN nominees_data nd ON pd.id = nd.id
  LEFT JOIN followers_data fd ON pd.id = fd.id
  LEFT JOIN nomination_comments_data ncd ON pd.id = ncd.id
  LEFT JOIN vote_comments_data vcd ON pd.id = vcd.id
  ORDER BY pd.input_position;
END;
$$;
