-- Migration: get_nominations_momentum — add 'recent' mode + podcast/nominee filters
--
-- BLD-2242 (Product KPI dashboard): the new admin KPI table sorts by "most
-- recently voted", which the RPC couldn't do (it only tracked first_vote_at,
-- the EARLIEST vote). Adds last_vote_at (MAX(created_at)) and a 'recent' mode
-- ordering by it. Also adds optional exact-match filters so the admin table's
-- podcast/guest filter dropdowns can narrow server-side instead of paginating
-- through everything client-side.
--
-- Does NOT touch nomination_shares or shared_count — that's tracked
-- separately (see project gotcha g121); shares for BLD-2242 are sourced from
-- PostHog instead. New params are appended with defaults, called by name
-- everywhere in the app, so this is backward compatible.

CREATE OR REPLACE FUNCTION get_nominations_momentum(
  p_mode TEXT DEFAULT 'velocity',
  p_window_days INT DEFAULT 7,
  p_limit INT DEFAULT 10,
  p_podcast_id UUID DEFAULT NULL,
  p_nominee_profile_id UUID DEFAULT NULL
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
DECLARE w INTERVAL := (p_window_days || ' days')::INTERVAL;
BEGIN
  RETURN QUERY
  WITH agg AS (
    SELECT ns.podcast_id, ns.nominee_profile_id,
      COUNT(*) AS votes_total,
      COUNT(*) FILTER (WHERE ns.created_at >= now() - w) AS votes_window,
      COUNT(*) FILTER (WHERE ns.created_at >= now() - 2*w AND ns.created_at < now() - w) AS votes_prev_window,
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
    FROM (SELECT generate_series((now()::date - 13), now()::date, '1 day')::date AS day) d
    CROSS JOIN (
      SELECT DISTINCT a.podcast_id, a.nominee_profile_id FROM agg a
    ) pairs
    LEFT JOIN (
      SELECT s2.podcast_id, s2.nominee_profile_id, s2.created_at::date AS day, COUNT(*) AS cnt
      FROM public.nomination_signatures s2
      WHERE s2.created_at >= now() - INTERVAL '14 days'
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
    ROUND(((a.votes_window - a.votes_prev_window)::numeric / NULLIF(a.votes_prev_window, 0)) * 100, 1) AS pct_change,
    a.first_vote_at,
    a.last_vote_at,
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
    CASE WHEN p_mode = 'recent'               THEN a.last_vote_at END DESC NULLS LAST,
    a.votes_total DESC
  LIMIT p_limit;
END; $$;

GRANT EXECUTE ON FUNCTION get_nominations_momentum(TEXT, INT, INT, UUID, UUID) TO authenticated, anon, service_role;

COMMENT ON FUNCTION get_nominations_momentum(TEXT, INT, INT, UUID, UUID) IS
'Nomination vote momentum from nomination_signatures, grouped by nominee_profile_id. Modes: velocity | risers | leaders | recent. Returns podcast + nominee display, windowed counts, pct_change, first/last vote timestamps, 14-day sparkline, and DB share count (unused by BLD-2242 — see gotcha g121). Optional p_podcast_id/p_nominee_profile_id narrow to an exact page.';

-- BLD-2242: total distinct (podcast, nominee) pairs with at least one vote —
-- the "Total Nominations" KPI card. SECURITY DEFINER for the same reason as
-- get_nominations_momentum (bypass RLS for an aggregate anon/authenticated
-- can safely see).
CREATE OR REPLACE FUNCTION get_nominations_total_count()
RETURNS BIGINT
LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT COUNT(*) FROM (
    SELECT DISTINCT podcast_id, nominee_profile_id FROM public.nomination_signatures
  ) t;
$$;

GRANT EXECUTE ON FUNCTION get_nominations_total_count() TO authenticated, anon, service_role;

COMMENT ON FUNCTION get_nominations_total_count() IS
'Count of distinct (podcast_id, nominee_profile_id) pairs in nomination_signatures — the all-time Total Nominations KPI.';
