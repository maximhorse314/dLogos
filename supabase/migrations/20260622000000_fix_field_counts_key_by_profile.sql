-- Fix get_nomination_field_counts to key on nominee_profile_id, not x_handle.
--
-- Background (BLD-2233):
--   The hero stat "GUEST NOMINATIONS" reads the field === NULL total row of this
--   function. It counted COUNT(DISTINCT x_handle), but x_handle is now nullable
--   (NULL = X-less nominee) and nominee_profile_id is the canonical identity since
--   the profiles-consolidation migration. Any signature with a NULL x_handle was
--   silently dropped from the count, so the stat undercounted vs the leaderboard
--   (which get_nomination_counts_v2 was already regrouped onto nominee_profile_id
--   in 20260610100004). This is the same bug, fixed in the one place it was missed.
--
-- Change (and ONLY this): COUNT(DISTINCT x_handle) -> COUNT(DISTINCT nominee_profile_id)
-- for both the grand total (field NULL) and each per-field bucket. The NULL-field
-- total-row contract the API depends on is preserved.

CREATE OR REPLACE FUNCTION get_nomination_field_counts(p_podcast_id UUID)
RETURNS TABLE (field TEXT, nomination_count BIGINT)
LANGUAGE sql STABLE
AS $$
  -- Grand total: distinct nominees (all fields), keyed on the canonical profile id
  -- so X-less nominees (NULL x_handle) are counted.
  SELECT
    NULL::TEXT as field,
    COUNT(DISTINCT nominee_profile_id) as nomination_count
  FROM nomination_signatures
  WHERE podcast_id = p_podcast_id

  UNION ALL

  -- Distinct nominees per field category.
  SELECT
    ns.field,
    COUNT(DISTINCT ns.nominee_profile_id) as nomination_count
  FROM nomination_signatures ns
  WHERE ns.podcast_id = p_podcast_id
    AND ns.field IS NOT NULL
  GROUP BY ns.field
  ORDER BY field NULLS FIRST;
$$;
