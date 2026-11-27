-- Migration: get_nominations_momentum / get_nominations_total_count —
-- "All time" support, server-side search, pagination, duration-scaled
-- sparkline, and only-rows-with-votes-in-window filtering.
--
-- BLD-2242 follow-up per product feedback on the shipped KPI dashboard:
--   1. Total Nominations should be scoped to the selected window (was
--      always all-time).
--   2. The by-page table's search should filter the table server-side
--      (replacing the separate ES popover), and should only show
--      nominations that actually got a vote in the selected window.
--   3. An "All time" option (p_window_days = NULL) alongside 1/7/30 days.
--   4. Real pagination (p_offset) — the app fetches limit+1 to derive
--      hasMore without a separate COUNT query.
--   5. The sparkline should scale with the selected window instead of
--      always being a fixed 14 days.
--
-- Drops + recreates both functions with new signatures — CREATE OR REPLACE
-- does not replace a function whose argument list changed (it just adds a
-- second overload), which risks an ambiguous-call error from PostgREST once
-- callers pass a subset of named params matching both signatures.

DROP FUNCTION IF EXISTS get_nominations_momentum(TEXT, INT, INT, UUID, UUID);
DROP FUNCTION IF EXISTS get_nominations_total_count();

CREATE FUNCTION get_nominations_momentum(
  p_mode TEXT DEFAULT 'velocity',
  p_window_days INT DEFAULT 7,       -- NULL = all time (no window filtering)
  p_limit INT DEFAULT 10,
  p_podcast_id UUID DEFAULT NULL,
  p_nominee_profile_id UUID DEFAULT NULL,
  p_search TEXT DEFAULT NULL,        -- ILIKE over nominee/podcast display fields
  p_offset INT DEFAULT 0
)
RETURNS TABLE (
  podcast_id UUID, podcast_name TEXT, podcast_slug TEXT,
  nominee_profile_id UUID, nominee_slug TEXT, x_handle TEXT,
  nominee_name TEXT, nominee_image_url TEXT,
  votes_total BIGINT, votes_window BIGINT, votes_prev_window BIGINT,
  pct_change NUMERIC, first_vote_at TIMESTAMPTZ, last_vote_at TIMESTAMPTZ,
  shared_count BIGINT, sparkline JSONB
)
LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$
#variable_conflict use_column
DECLARE
  w INTERVAL := CASE WHEN p_window_days IS NULL THEN NULL ELSE (p_window_days || ' days')::INTERVAL END;
  -- All-time still gets a bounded, recent-trend sparkline (90d) rather than
  -- one point per day since account inception. Short windows get a floor of
  -- 7 days so a 1-day view isn't a single dot.
  sparkline_days INT := CASE WHEN p_window_days IS NULL THEN 90 ELSE GREATEST(p_window_days, 7) END;
BEGIN
  RETURN QUERY
  WITH agg AS (
    SELECT ns.podcast_id, ns.nominee_profile_id,
      COUNT(*) AS votes_total,
      CASE WHEN p_window_days IS NULL THEN COUNT(*)
           ELSE COUNT(*) FILTER (WHERE ns.created_at >= now() - w) END AS votes_window,
      CASE WHEN p_window_days IS NULL THEN NULL
           ELSE COUNT(*) FILTER (WHERE ns.created_at >= now() - 2*w AND ns.created_at < now() - w) END AS votes_prev_window,
      MIN(ns.created_at) AS first_vote_at,
      MAX(ns.created_at) AS last_vote_at,
      COUNT(*) FILTER (WHERE COALESCE(ns.shared, false)) AS shared_count
    FROM public.nomination_signatures ns
    WHERE (p_podcast_id IS NULL OR ns.podcast_id = p_podcast_id)
      AND (p_nominee_profile_id IS NULL OR ns.nominee_profile_id = p_nominee_profile_id)
    GROUP BY ns.podcast_id, ns.nominee_profile_id
  ),
  spark AS (
    SELECT pairs.podcast_id, pairs.nominee_profile_id,
      jsonb_agg(jsonb_build_object('date', d.day, 'value', COALESCE(c.cnt, 0)) ORDER BY d.day) AS sparkline
    FROM (SELECT generate_series((now()::date - (sparkline_days - 1)), now()::date, '1 day')::date AS day) d
    CROSS JOIN (
      SELECT DISTINCT a.podcast_id, a.nominee_profile_id FROM agg a
    ) pairs
    LEFT JOIN (
      SELECT s2.podcast_id, s2.nominee_profile_id, s2.created_at::date AS day, COUNT(*) AS cnt
      FROM public.nomination_signatures s2
      WHERE s2.created_at >= now() - (sparkline_days || ' days')::interval
      GROUP BY s2.podcast_id, s2.nominee_profile_id, s2.created_at::date
    ) c ON c.podcast_id = pairs.podcast_id
       AND c.nominee_profile_id = pairs.nominee_profile_id
       AND c.day = d.day
    GROUP BY pairs.podcast_id, pairs.nominee_profile_id
  )
  SELECT
    a.podcast_id,
    p.name::TEXT AS podcast_name,
    p.slug::TEXT AS podcast_slug,
    a.nominee_profile_id,
    pr.slug::TEXT AS nominee_slug,
    pr.x_handle::TEXT,
    COALESCE(
      NULLIF(trim(coalesce(pr.first_name, '') || ' ' || coalesce(pr.last_name, '')), ''),
      pr.username,
      pr.slug
    )::TEXT AS nominee_name,
    pr.image_url::TEXT AS nominee_image_url,
    a.votes_total,
    a.votes_window,
    a.votes_prev_window,
    CASE WHEN a.votes_prev_window IS NULL THEN NULL
         ELSE ROUND(((a.votes_window - a.votes_prev_window)::numeric / NULLIF(a.votes_prev_window, 0)) * 100, 1) END AS pct_change,
    a.first_vote_at,
    a.last_vote_at,
    a.shared_count,
    s.sparkline
  FROM agg a
  JOIN public.podcasts p ON p.id = a.podcast_id
  JOIN public.profiles pr ON pr.id = a.nominee_profile_id
  LEFT JOIN spark s ON s.podcast_id = a.podcast_id AND s.nominee_profile_id = a.nominee_profile_id
  WHERE (p_mode <> 'risers' OR a.first_vote_at >= now() - INTERVAL '30 days')
    -- Only nominations that actually got a vote in the selected window —
    -- doesn't apply in all-time mode, where votes_window == votes_total anyway.
    AND (p_window_days IS NULL OR a.votes_window > 0)
    AND (
      p_search IS NULL OR btrim(p_search) = '' OR
      p.name ILIKE '%' || p_search || '%' OR
      pr.first_name ILIKE '%' || p_search || '%' OR
      pr.last_name ILIKE '%' || p_search || '%' OR
      pr.username ILIKE '%' || p_search || '%' OR
      pr.slug ILIKE '%' || p_search || '%' OR
      pr.x_handle ILIKE '%' || p_search || '%'
    )
  ORDER BY
    CASE WHEN p_mode = 'leaders'              THEN a.votes_total  END DESC NULLS LAST,
    CASE WHEN p_mode IN ('velocity','risers') THEN a.votes_window END DESC NULLS LAST,
    CASE WHEN p_mode = 'recent'               THEN a.last_vote_at END DESC NULLS LAST,
    a.votes_total DESC
  LIMIT p_limit OFFSET p_offset;
END; $$;

GRANT EXECUTE ON FUNCTION get_nominations_momentum(TEXT, INT, INT, UUID, UUID, TEXT, INT) TO authenticated, anon, service_role;

COMMENT ON FUNCTION get_nominations_momentum(TEXT, INT, INT, UUID, UUID, TEXT, INT) IS
'Nomination vote momentum from nomination_signatures, grouped by nominee_profile_id. Modes: velocity | risers | leaders | recent. p_window_days NULL = all time. p_search ILIKE-filters nominee/podcast display fields. p_offset paginates (fetch p_limit+1 to derive hasMore). Sparkline spans GREATEST(p_window_days,7) days, or 90 for all-time. Returns DB share count (unused by BLD-2242 — see gotcha g121).';

-- BLD-2242: total distinct (podcast, nominee) pairs with a vote in the
-- selected window (NULL = all time) — the Total Nominations KPI card.
CREATE FUNCTION get_nominations_total_count(p_window_days INT DEFAULT NULL)
RETURNS BIGINT
LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT COUNT(*) FROM (
    SELECT DISTINCT podcast_id, nominee_profile_id
    FROM public.nomination_signatures
    WHERE p_window_days IS NULL OR created_at >= now() - (p_window_days || ' days')::interval
  ) t;
$$;

GRANT EXECUTE ON FUNCTION get_nominations_total_count(INT) TO authenticated, anon, service_role;

COMMENT ON FUNCTION get_nominations_total_count(INT) IS
'Count of distinct (podcast_id, nominee_profile_id) pairs with a vote in the given window — NULL = all time. The Total Nominations KPI.';
