-- Update get_enriched_podcast_data function to include seo_image_url
DROP FUNCTION IF EXISTS get_enriched_podcast_data;
CREATE OR REPLACE FUNCTION get_enriched_podcast_data(p_podcast_ids UUID[], nomination_limit INTEGER DEFAULT NULL)
RETURNS TABLE (
  id UUID,
  name TEXT,
  slug TEXT,
  description TEXT,
  categories TEXT[],
  image_url TEXT,
  seo_image_url TEXT,
  total_episodes_count INTEGER,
  itunes_id INTEGER,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  website_url TEXT,
  author JSON,
  feed_url TEXT,
  original_feed_url TEXT,
  link TEXT,
  language TEXT,
  host TEXT,
  owner JSON,
  feed_last_updated_time INTEGER,
  last_http_status INTEGER,
  is_dead BOOLEAN,
  content_type TEXT,
  newest_episode_pub_at TIMESTAMP WITH TIME ZONE,
  oldest_episode_pub_at TIMESTAMP WITH TIME ZONE,
  pi_popularity_score INTEGER,
  pi_priority_score INTEGER,
  pi_update_frequency INTEGER,
  pi_chash TEXT,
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
      pod.categories,
      pod.image_url,
      pod.seo_image_url,
      pod.total_episodes_count,
      pod.itunes_id,
      pod.created_at,
      pod.updated_at,
      pod.website_url,
      pod.author,
      pod.feed_url,
      pod.original_feed_url,
      pod.link,
      pod.language,
      pod.host,
      pod.owner,
      pod.feed_last_updated_time,
      pod.last_http_status,
      pod.is_dead,
      pod.content_type,
      pod.newest_episode_pub_at,
      pod.oldest_episode_pub_at,
      pod.pi_popularity_score,
      pod.pi_priority_score,
      pod.pi_update_frequency,
      pod.pi_chash,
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
    pd.categories AS categories,
    pd.image_url AS image_url,
    pd.seo_image_url AS seo_image_url,
    pd.total_episodes_count AS total_episodes_count,
    pd.itunes_id AS itunes_id,
    pd.created_at AS created_at,
    pd.updated_at AS updated_at,
    pd.website_url AS website_url,
    pd.author AS author,
    pd.feed_url AS feed_url,
    pd.original_feed_url AS original_feed_url,
    pd.link AS link,
    pd.language AS language,
    pd.host AS host,
    pd.owner AS owner,
    pd.feed_last_updated_time AS feed_last_updated_time,
    pd.last_http_status AS last_http_status,
    pd.is_dead AS is_dead,
    pd.content_type AS content_type,
    pd.newest_episode_pub_at AS newest_episode_pub_at,
    pd.oldest_episode_pub_at AS oldest_episode_pub_at,
    pd.pi_popularity_score AS pi_popularity_score,
    pd.pi_priority_score AS pi_priority_score,
    pd.pi_update_frequency AS pi_update_frequency,
    pd.pi_chash AS pi_chash,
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