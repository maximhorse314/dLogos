-- Migration: regroup get_nomination_counts_v2 by nominee_profile_id
--
-- Background:
--   The original function grouped by ns.x_handle, which excluded X-less nominees
--   (x_handle is now nullable; nominee_profile_id NOT NULL is the canonical identity
--   since the profiles-consolidation migration). This update groups by
--   ns.nominee_profile_id instead, then JOINs profiles to output slug + x_handle.
--
-- Semantic changes (and ONLY these):
--   - GROUP BY ns.nominee_profile_id instead of ns.x_handle
--   - JOIN profiles p ON p.id = c.nominee_profile_id for slug/x_handle output
--   - RETURNS TABLE gains nominee_profile_id UUID and slug TEXT columns
--   - x_handle output is now NULL for X-less nominees (profile has no x_handle)
--   - New p_nominee_profile_id filter parameter (back-compat: DEFAULT NULL)
--   - p_x_handle filter now normalises via profiles join (tolerates bare or @-form)
--
-- All other semantics preserved exactly:
--   - Same sort implementation (dynamic SQL with EXECUTE format + v_sort_col/v_sort_dir)
--   - Same p_sort_by / p_sort_desc semantics ('votes' → total_count, 'created_at' → latest_signed_at)
--   - Same period_count FILTER logic
--   - Same total_nominees window COUNT(*) OVER ()
--   - Same BIGINT types for all count/windowing columns

-- Drop the original signature first (return type changes → must drop, not replace)
DROP FUNCTION IF EXISTS get_nomination_counts_v2(UUID, TEXT, INTEGER, TEXT, BOOLEAN, INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION get_nomination_counts_v2(
  p_podcast_id          UUID,
  p_x_handle            TEXT    DEFAULT NULL,
  p_days                INTEGER DEFAULT NULL,
  p_sort_by             TEXT    DEFAULT 'votes',
  p_sort_desc           BOOLEAN DEFAULT TRUE,
  p_limit               INTEGER DEFAULT 10,
  p_offset              INTEGER DEFAULT 0,
  p_nominee_profile_id  UUID    DEFAULT NULL
)
RETURNS TABLE (
  nominee_profile_id  UUID,
  slug                TEXT,
  x_handle            TEXT,
  total_count         BIGINT,
  period_count        BIGINT,
  first_signed_at     TIMESTAMPTZ,
  latest_signed_at    TIMESTAMPTZ,
  total_nominees      BIGINT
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
        ns.nominee_profile_id,
        COUNT(*)::BIGINT                                                          AS total_count,
        COUNT(*) FILTER (
          WHERE $2 IS NULL
             OR ns.created_at >= NOW() - ($2 || '' days'')::INTERVAL
        )::BIGINT                                                                  AS period_count,
        MIN(ns.created_at)                                                         AS first_signed_at,
        MAX(ns.created_at)                                                         AS latest_signed_at
      FROM nomination_signatures ns
      JOIN profiles p ON p.id = ns.nominee_profile_id
      WHERE
        ns.podcast_id = $1
        AND (
          $3 IS NULL
          OR p.x_handle = ''@'' || lower(regexp_replace($3, ''^@'', ''''))
        )
        AND (
          $6 IS NULL
          OR ns.nominee_profile_id = $6
        )
      GROUP BY ns.nominee_profile_id
    )
    SELECT
      c.nominee_profile_id,
      p2.slug::TEXT,
      p2.x_handle::TEXT,
      c.total_count,
      c.period_count,
      c.first_signed_at,
      c.latest_signed_at,
      COUNT(*) OVER ()::BIGINT AS total_nominees
    FROM counts c
    JOIN profiles p2 ON p2.id = c.nominee_profile_id
    ORDER BY ' || v_sort_col || ' ' || v_sort_dir || ' NULLS LAST,
             total_count DESC NULLS LAST
    LIMIT  $4
    OFFSET $5';

  RETURN QUERY EXECUTE v_sql
    USING p_podcast_id, p_days, p_x_handle, p_limit, p_offset, p_nominee_profile_id;
END;
$$;

GRANT EXECUTE ON FUNCTION get_nomination_counts_v2(UUID, TEXT, INTEGER, TEXT, BOOLEAN, INTEGER, INTEGER, UUID)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION get_nomination_counts_v2(UUID, TEXT, INTEGER, TEXT, BOOLEAN, INTEGER, INTEGER, UUID) IS
'DB-side GROUP BY aggregation of nomination_signatures, regrouped by nominee_profile_id
(previously grouped by x_handle, which excluded X-less nominees). JOINs profiles to
output slug + x_handle. x_handle output is NULL for nominees with no X account.

Replaces in-process JS aggregation in /api/v2/podcasts/[id]/nominations/index.ts which
was capped at PostgREST default max-rows (~1000), causing undercounted vote totals for
popular podcasts. Returns one row per distinct nominee profile plus a total_nominees
window count for pagination.

New p_nominee_profile_id parameter (DEFAULT NULL) allows filtering by a specific
profile UUID. p_x_handle filter tolerates bare or @-prefixed input.';
