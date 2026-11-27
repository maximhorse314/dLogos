-- Create function to get nomination counts by field for a podcast
-- Returns total count (field = NULL) plus count per field category

CREATE OR REPLACE FUNCTION get_nomination_field_counts(p_podcast_id UUID)
RETURNS TABLE (field TEXT, nomination_count BIGINT)
LANGUAGE sql STABLE
AS $$
  -- Get total count of distinct nominations (all fields)
  SELECT
    NULL::TEXT as field,
    COUNT(DISTINCT x_handle) as nomination_count
  FROM podcast_nomination_votes
  WHERE podcast_id = p_podcast_id

  UNION ALL

  -- Get count per field category
  SELECT
    pnv.field,
    COUNT(DISTINCT pnv.x_handle) as nomination_count
  FROM podcast_nomination_votes pnv
  WHERE pnv.podcast_id = p_podcast_id
    AND pnv.field IS NOT NULL
  GROUP BY pnv.field
  ORDER BY field NULLS FIRST;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION get_nomination_field_counts(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION get_nomination_field_counts(UUID) TO anon;
