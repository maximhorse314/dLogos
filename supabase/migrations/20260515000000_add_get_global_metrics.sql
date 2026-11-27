-- Returns site-wide counters used on the home and explore pages.
-- Distinct (podcast_id, x_handle) = unique nominations.
-- Total rows = total votes (each row in nomination_signatures is one vote).
CREATE OR REPLACE FUNCTION get_global_metrics()
RETURNS TABLE (
  podcasts BIGINT,
  speakers BIGINT,
  nominations BIGINT,
  votes BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (SELECT COUNT(*) FROM podcasts)::BIGINT AS podcasts,
    (SELECT COUNT(*) FROM reserved_profiles)::BIGINT AS speakers,
    (SELECT COUNT(DISTINCT (podcast_id, LOWER(REPLACE(x_handle, '@', '')))) FROM nomination_signatures)::BIGINT AS nominations,
    (SELECT COUNT(*) FROM nomination_signatures)::BIGINT AS votes;
$$;

GRANT EXECUTE ON FUNCTION get_global_metrics() TO anon, authenticated, service_role;
