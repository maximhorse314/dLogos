-- Migration: Rename user metrics columns for consistency
-- Changes:
--   - total_pledge_amount -> pledge_amount
--   - total_votes_count -> votes_count
--   - total_podcasts_count -> podcasts_count
--   - Remove weekly_votes_count (no longer used)

--------------------------------------------------------------------------------
-- FUNCTION: get_user_activity_metrics (updated column names)
--------------------------------------------------------------------------------

-- Drop existing function to allow signature change
DROP FUNCTION IF EXISTS get_user_activity_metrics(TEXT[]);

CREATE OR REPLACE FUNCTION get_user_activity_metrics(
  p_x_handles TEXT[]
)
RETURNS TABLE (
  x_handle TEXT,
  pledge_amount NUMERIC,
  podcasts_count BIGINT,
  votes_count BIGINT
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    handles.x_handle,
    COALESCE(petition_metrics.pledge_amt, 0)::NUMERIC as pledge_amount,
    COALESCE(podcast_metrics.podcasts_cnt, 0) as podcasts_count,
    COALESCE(podcast_metrics.votes_cnt, 0) as votes_count
  FROM 
    unnest(p_x_handles) WITH ORDINALITY AS handles(x_handle, ord)
  LEFT JOIN LATERAL (
    -- Get petition-related metrics for this user
    SELECT 
      SUM(pet.current_amount) as pledge_amt
    FROM petitions pet
    INNER JOIN petition_speakers ps ON pet.id = ps.petition_id
    WHERE ps.x_handle = handles.x_handle
      AND pet.deleted_at IS NULL
  ) petition_metrics ON true
  LEFT JOIN LATERAL (
    -- Get podcast-related metrics for this user
    SELECT 
      COUNT(DISTINCT pnv.podcast_id) as podcasts_cnt,
      COUNT(*) as votes_cnt
    FROM podcast_nomination_votes pnv
    WHERE pnv.x_handle = handles.x_handle
  ) podcast_metrics ON true
  ORDER BY handles.ord;
END;
$$;

COMMENT ON FUNCTION get_user_activity_metrics(TEXT[]) IS 
'Returns aggregated activity metrics for users by their X handles.
Returns pledge_amount, podcasts_count, and votes_count for each x_handle.
Preserves input order using WITH ORDINALITY.';

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION get_user_activity_metrics(TEXT[]) TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_activity_metrics(TEXT[]) TO service_role;
GRANT EXECUTE ON FUNCTION get_user_activity_metrics(TEXT[]) TO anon;

