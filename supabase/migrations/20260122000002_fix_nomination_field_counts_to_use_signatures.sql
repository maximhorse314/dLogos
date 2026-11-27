-- Fix get_nomination_field_counts to query nomination_signatures instead of podcast_nomination_votes
-- The system has migrated from votes to signatures, but this function was still querying the old table

CREATE OR REPLACE FUNCTION get_nomination_field_counts(p_podcast_id UUID)
RETURNS TABLE (field TEXT, nomination_count BIGINT)
LANGUAGE sql STABLE
AS $$
  -- Get total count of distinct nominations (all fields)
  SELECT
    NULL::TEXT as field,
    COUNT(DISTINCT x_handle) as nomination_count
  FROM nomination_signatures
  WHERE podcast_id = p_podcast_id

  UNION ALL

  -- Get count per field category
  SELECT
    ns.field,
    COUNT(DISTINCT ns.x_handle) as nomination_count
  FROM nomination_signatures ns
  WHERE ns.podcast_id = p_podcast_id
    AND ns.field IS NOT NULL
  GROUP BY ns.field
  ORDER BY field NULLS FIRST;
$$;
