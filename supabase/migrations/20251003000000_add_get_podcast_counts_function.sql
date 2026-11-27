-- Migration: Add get_podcast_counts function
-- Description: Creates a function to efficiently retrieve nominations_count and votes_count for multiple podcasts
-- Date: 2025-10-03

/*
Function: get_podcast_counts
Description: Retrieves the count of nominations and votes for multiple podcasts efficiently
Input: 
  p_podcast_ids (UUID[]) - Array of podcast IDs to get counts for
Output: Table with podcast_id, nominations_count, and votes_count

Example Input:
  p_podcast_ids: ['a1b2c3d4-e5f6-7890-abcd-ef1234567890', 'b2c3d4e5-f6g7-8901-bcde-f23456789012']

Example Output:
[
  {
    podcast_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    nominations_count: 10,
    votes_count: 45
  },
  {
    podcast_id: 'b2c3d4e5-f6g7-8901-bcde-f23456789012',
    nominations_count: 8,
    votes_count: 32
  }
]

Usage: Called by the /api/v2/podcasts/counts endpoint to enrich podcast search results
       with nomination and vote counts in the background
*/
CREATE OR REPLACE FUNCTION get_podcast_counts(p_podcast_ids UUID[])
RETURNS TABLE (
  podcast_id UUID,
  nominations_count BIGINT,
  votes_count BIGINT
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  WITH nomination_counts AS (
    SELECT 
      pn.podcast_id,
      COUNT(pn.id) AS nominations_count
    FROM public.podcast_nomination pn
    WHERE pn.podcast_id = ANY(p_podcast_ids)
    GROUP BY pn.podcast_id
  ),
  vote_counts AS (
    SELECT 
      pn.podcast_id,
      COUNT(pnv.id) AS votes_count
    FROM public.podcast_nomination pn
    LEFT JOIN public.podcast_nomination_votes pnv ON pnv.nomination_id = pn.id
    WHERE pn.podcast_id = ANY(p_podcast_ids)
    GROUP BY pn.podcast_id
  )
  SELECT 
    podcast_ids.id AS podcast_id,
    COALESCE(nc.nominations_count, 0) AS nominations_count,
    COALESCE(vc.votes_count, 0) AS votes_count
  FROM unnest(p_podcast_ids) AS podcast_ids(id)
  LEFT JOIN nomination_counts nc ON nc.podcast_id = podcast_ids.id
  LEFT JOIN vote_counts vc ON vc.podcast_id = podcast_ids.id
  ORDER BY podcast_ids.id;
END;
$$;

-- Add comment to the function
COMMENT ON FUNCTION get_podcast_counts(UUID[]) IS 'Efficiently retrieves nominations_count and votes_count for multiple podcasts. Used for enriching podcast search results.';

