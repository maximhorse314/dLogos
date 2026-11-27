-- Add a profiles (fans) count to get_global_metrics() so the landing page's
-- "Active fans" stat can be hydrated during SSR, same as podcasts/speakers/
-- nominations/votes already are (see lib/load-home.ts). Matches the exact
-- COUNT(*) FROM profiles used by GET /api/v2/profiles/count so the SSR value
-- and the client SWR value never disagree.
--
-- Return type changes (new column), so DROP + CREATE rather than
-- CREATE OR REPLACE.

DROP FUNCTION IF EXISTS get_global_metrics();

CREATE FUNCTION get_global_metrics()
RETURNS TABLE (podcasts BIGINT, speakers BIGINT, nominations BIGINT, votes BIGINT, profiles BIGINT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (SELECT GREATEST(reltuples, 0)::BIGINT FROM pg_class WHERE relname = 'podcasts'),
    (SELECT COUNT(*) FROM profiles
       WHERE (profile_type = 'reserved' OR node_type = 'kol'))::BIGINT,
    (SELECT COUNT(DISTINCT (podcast_id, LOWER(REPLACE(x_handle, '@', ''))))
       FROM nomination_signatures)::BIGINT,
    (SELECT COUNT(*) FROM nomination_signatures)::BIGINT,
    (SELECT COUNT(*) FROM profiles)::BIGINT;
$$;

GRANT EXECUTE ON FUNCTION get_global_metrics() TO anon, authenticated, service_role;
