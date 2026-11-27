-- Function: get_podcast_nominations_count
-- Description: Gets the total count of podcast nominations
-- Input: Optional filters (podcast_id, nominator_id, status)
-- Output: Total count as BIGINT
CREATE OR REPLACE FUNCTION get_podcast_nominations_count(
  p_podcast_id UUID DEFAULT NULL,
  p_nominator_id UUID DEFAULT NULL,
  p_status TEXT DEFAULT NULL
)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  RETURN (
    SELECT COUNT(*)
    FROM public.podcast_nomination pn
    WHERE 
      (p_podcast_id IS NULL OR pn.podcast_id = p_podcast_id) AND
      (p_nominator_id IS NULL OR pn.nominator_id = p_nominator_id) AND
      (p_status IS NULL OR pn.status = p_status)
  );
END;
$$;

-- Function: get_podcast_votes_count
-- Description: Gets the total count of podcast nomination votes
-- Input: Optional filters (podcast_id, nomination_id, voter_id, source)
-- Output: Total count as BIGINT
CREATE OR REPLACE FUNCTION get_podcast_votes_count(
  p_podcast_id UUID DEFAULT NULL,
  p_nomination_id UUID DEFAULT NULL,
  p_voter_id UUID DEFAULT NULL,
  p_source TEXT DEFAULT NULL
)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  RETURN (
    SELECT COUNT(*)
    FROM public.podcast_nomination_votes pnv
    LEFT JOIN public.podcast_nomination pn ON pnv.nomination_id = pn.id
    WHERE 
      (p_podcast_id IS NULL OR pn.podcast_id = p_podcast_id) AND
      (p_nomination_id IS NULL OR pnv.nomination_id = p_nomination_id) AND
      (p_voter_id IS NULL OR pnv.voter_id = p_voter_id) AND
      (p_source IS NULL OR pnv.source = p_source)
  );
END;
$$;

-- Grant execute permissions to authenticated users
GRANT EXECUTE ON FUNCTION get_podcast_nominations_count(UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_votes_count(UUID, UUID, UUID, TEXT) TO authenticated;

-- Grant execute permissions to anonymous users for public access
GRANT EXECUTE ON FUNCTION get_podcast_nominations_count(UUID, UUID, TEXT) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_votes_count(UUID, UUID, UUID, TEXT) TO anon;

-- Function: get_podcast_engagement_metrics
-- Description: Gets comprehensive engagement metrics for multiple podcasts including followers, nominations, and votes count
-- Input: p_podcast_ids (UUID[]) - Array of podcast IDs to get metrics for
-- Output: JSON array with objects containing podcast_id and metrics (followers_count, nominations_count, votes_count)
CREATE OR REPLACE FUNCTION get_podcast_engagement_metrics(p_podcast_ids UUID[])
RETURNS JSON
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  result JSON;
BEGIN
  -- Get metrics for all podcast IDs using existing functions
  SELECT json_agg(
    json_build_object(
      'podcast_id', podcast_id,
      'followers_count', COALESCE(followers_count, 0),
      'nominations_count', COALESCE(nominations_count, 0),
      'votes_count', COALESCE(votes_count, 0)
    )
  ) INTO result
  FROM (
    SELECT 
      podcast_id,
      -- Use existing function to get followers count
      get_podcast_followers_count(podcast_id) AS followers_count,
      -- Use existing function to get nominations count
      get_podcast_nominations_count(podcast_id) AS nominations_count,
      -- Use existing function to get votes count
      get_podcast_votes_count(podcast_id) AS votes_count
    FROM unnest(p_podcast_ids) AS podcast_id
  ) metrics;
  
  RETURN COALESCE(result, '[]'::json);
END;
$$;

-- Grant execute permissions to authenticated users
GRANT EXECUTE ON FUNCTION get_podcast_engagement_metrics(UUID[]) TO authenticated;

-- Grant execute permissions to anonymous users for public access
GRANT EXECUTE ON FUNCTION get_podcast_engagement_metrics(UUID[]) TO anon;
