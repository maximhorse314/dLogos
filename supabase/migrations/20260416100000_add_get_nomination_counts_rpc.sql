-- Migration: add get_nomination_counts_v2 RPC
--
-- Background:
--   /api/v2/podcasts/[id]/nominations/index.ts was fetching ALL nomination_signatures
--   rows for a podcast into JavaScript memory and aggregating in-process. PostgREST's
--   default max-rows cap (~1000) silently truncated the result set for large podcasts
--   (e.g. Joe Rogan), causing displayed vote counts to be far too low.
--
-- This function replaces that in-memory aggregation with a proper DB-side GROUP BY,
-- so every podcast — regardless of total signature volume — gets accurate counts.
--
-- The API layer still handles:
--   • Fetching nominee profiles from reserved_profiles
--   • Fetching recent signatures (voter avatars)
--   • Fetching nomination status metadata from podcast_nomination_metadata
--
-- total_nominees (window-counted) gives the API the total number of distinct nominees
-- for pagination without a second round-trip.

CREATE OR REPLACE FUNCTION get_nomination_counts_v2(
  p_podcast_id  UUID,
  p_x_handle    TEXT    DEFAULT NULL,
  p_days        INTEGER DEFAULT NULL,
  p_sort_by     TEXT    DEFAULT 'votes',
  p_sort_desc   BOOLEAN DEFAULT TRUE,
  p_limit       INTEGER DEFAULT 10,
  p_offset      INTEGER DEFAULT 0
)
RETURNS TABLE (
  x_handle        TEXT,
  total_count     BIGINT,
  period_count    BIGINT,
  first_signed_at TIMESTAMPTZ,
  latest_signed_at TIMESTAMPTZ,
  total_nominees  BIGINT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
AS $$
DECLARE
  v_sort_col TEXT;
  v_sort_dir TEXT;
  v_sql      TEXT;
BEGIN
  -- Validate p_sort_by
  IF p_sort_by NOT IN ('votes', 'created_at') THEN
    RAISE EXCEPTION 'p_sort_by must be ''votes'' or ''created_at'', got: %', p_sort_by;
  END IF;

  v_sort_col := CASE WHEN p_sort_by = 'created_at' THEN 'latest_signed_at'
                     ELSE 'total_count' END;
  v_sort_dir := CASE WHEN p_sort_desc THEN 'DESC' ELSE 'ASC' END;

  v_sql := '
    WITH counts AS (
      SELECT
        ns.x_handle,
        COUNT(*)::BIGINT                                                          AS total_count,
        COUNT(*) FILTER (
          WHERE $2 IS NULL
             OR ns.created_at >= NOW() - ($2 || '' days'')::INTERVAL
        )::BIGINT                                                                  AS period_count,
        MIN(ns.created_at)                                                         AS first_signed_at,
        MAX(ns.created_at)                                                         AS latest_signed_at
      FROM nomination_signatures ns
      WHERE
        ns.podcast_id = $1
        AND (
          $3 IS NULL
          OR LOWER(REGEXP_REPLACE(ns.x_handle, ''^@'', ''''))
             = LOWER(REGEXP_REPLACE($3, ''^@'', ''''))
        )
      GROUP BY ns.x_handle
    )
    SELECT
      c.x_handle,
      c.total_count,
      c.period_count,
      c.first_signed_at,
      c.latest_signed_at,
      COUNT(*) OVER ()::BIGINT AS total_nominees
    FROM counts c
    ORDER BY ' || v_sort_col || ' ' || v_sort_dir || ' NULLS LAST,
             total_count DESC NULLS LAST
    LIMIT  $4
    OFFSET $5';

  RETURN QUERY EXECUTE v_sql
    USING p_podcast_id, p_days, p_x_handle, p_limit, p_offset;
END;
$$;

GRANT EXECUTE ON FUNCTION get_nomination_counts_v2(UUID, TEXT, INTEGER, TEXT, BOOLEAN, INTEGER, INTEGER)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION get_nomination_counts_v2(UUID, TEXT, INTEGER, TEXT, BOOLEAN, INTEGER, INTEGER) IS
'DB-side GROUP BY aggregation of nomination_signatures for a podcast. Replaces
in-process JS aggregation in /api/v2/podcasts/[id]/nominations/index.ts which was
capped at PostgREST default max-rows (~1000), causing undercounted vote totals for
popular podcasts. Returns one row per distinct nominee x_handle plus a
total_nominees window count for pagination.';
