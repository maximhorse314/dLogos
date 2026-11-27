-- Migration: get_nominations_momentum — vote momentum from nomination_signatures
-- Grouped by nominee_profile_id (canonical identity post profiles-consolidation;
-- x_handle is nullable). Modes: 'velocity' (recent), 'risers' (new+fast), 'leaders'.
-- Returns podcast + nominee display fields, windowed vote counts, pct change,
-- a 14-day sparkline, and the DB share count (nomination_signatures.shared).
--
-- Verified column names (do not change without re-checking migrations):
--   podcasts.name  (not title) — defined in 20250603190841_create_podcasts.sql
--   podcasts.slug              — defined in 20250603190841_create_podcasts.sql
--   profiles.first_name        — defined in 20250320224025_remote_schema.sql
--   profiles.last_name         — defined in 20250320224025_remote_schema.sql
--   profiles.username          — defined in 20250601000011_add_public_profile_fields.sql
--   profiles.slug              — defined in 20260610100001_profiles_slug_and_type.sql
--   profiles.x_handle          — defined in 20250320224025_remote_schema.sql
--   profiles.image_url         — defined in 20250320224025_remote_schema.sql
--   nomination_signatures.nominee_profile_id (NOT NULL) — 20260610100003
--   nomination_signatures.shared (BOOLEAN)              — 20260116000001

DROP FUNCTION IF EXISTS get_nominations_momentum(TEXT, INT, INT);

CREATE OR REPLACE FUNCTION get_nominations_momentum(
  p_mode TEXT DEFAULT 'velocity',
  p_window_days INT DEFAULT 7,
  p_limit INT DEFAULT 10
)
RETURNS TABLE (
  podcast_id UUID, podcast_name TEXT, podcast_slug TEXT,
  nominee_profile_id UUID, nominee_slug TEXT, x_handle TEXT,
  nominee_name TEXT, nominee_image_url TEXT,
  votes_total BIGINT, votes_window BIGINT, votes_prev_window BIGINT,
  pct_change NUMERIC, first_vote_at TIMESTAMPTZ, shared_count BIGINT, sparkline JSONB
)
LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$
DECLARE w INTERVAL := (p_window_days || ' days')::INTERVAL;
BEGIN
  RETURN QUERY
  WITH agg AS (
    SELECT ns.podcast_id, ns.nominee_profile_id,
      COUNT(*) AS votes_total,
      COUNT(*) FILTER (WHERE ns.created_at >= now() - w) AS votes_window,
      COUNT(*) FILTER (WHERE ns.created_at >= now() - 2*w AND ns.created_at < now() - w) AS votes_prev_window,
      MIN(ns.created_at) AS first_vote_at,
      COUNT(*) FILTER (WHERE COALESCE(ns.shared, false)) AS shared_count
    FROM public.nomination_signatures ns
    GROUP BY ns.podcast_id, ns.nominee_profile_id
  ),
  spark AS (
    SELECT ns.podcast_id, ns.nominee_profile_id,
      jsonb_agg(jsonb_build_object('date', d.day, 'value', COALESCE(c.cnt, 0)) ORDER BY d.day) AS sparkline
    FROM (SELECT generate_series((now()::date - 13), now()::date, '1 day')::date AS day) d
    CROSS JOIN (SELECT DISTINCT podcast_id, nominee_profile_id FROM public.nomination_signatures) ns
    LEFT JOIN (
      SELECT podcast_id, nominee_profile_id, created_at::date AS day, COUNT(*) cnt
      FROM public.nomination_signatures WHERE created_at >= now() - INTERVAL '14 days'
      GROUP BY podcast_id, nominee_profile_id, created_at::date
    ) c ON c.podcast_id = ns.podcast_id AND c.nominee_profile_id = ns.nominee_profile_id AND c.day = d.day
    GROUP BY ns.podcast_id, ns.nominee_profile_id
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
    ROUND(((a.votes_window - a.votes_prev_window)::numeric / NULLIF(a.votes_prev_window, 0)) * 100, 1) AS pct_change,
    a.first_vote_at,
    a.shared_count,
    s.sparkline
  FROM agg a
  JOIN public.podcasts p ON p.id = a.podcast_id
  JOIN public.profiles pr ON pr.id = a.nominee_profile_id
  LEFT JOIN spark s ON s.podcast_id = a.podcast_id AND s.nominee_profile_id = a.nominee_profile_id
  WHERE (p_mode <> 'risers' OR a.first_vote_at >= now() - INTERVAL '30 days')
  ORDER BY
    CASE WHEN p_mode = 'leaders'              THEN a.votes_total  END DESC NULLS LAST,
    CASE WHEN p_mode IN ('velocity','risers') THEN a.votes_window END DESC NULLS LAST,
    a.votes_total DESC
  LIMIT p_limit;
END; $$;

GRANT EXECUTE ON FUNCTION get_nominations_momentum(TEXT, INT, INT) TO authenticated, anon, service_role;

COMMENT ON FUNCTION get_nominations_momentum(TEXT, INT, INT) IS
'Nomination vote momentum from nomination_signatures, grouped by nominee_profile_id (canonical identity). Modes: velocity | risers | leaders. Returns podcast + nominee display, windowed counts, pct_change, 14-day sparkline, and DB share count.';
