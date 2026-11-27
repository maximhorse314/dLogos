-- get_global_metrics() perf: extend the O(1) reltuples-estimate trick (used
-- for `podcasts` since 20260517000000_fix_get_global_metrics_perf.sql) to the
-- other two UNFILTERED whole-table counts:
--   - votes: was COUNT(*) FROM nomination_signatures
--   - profiles (fans): was COUNT(*) FROM profiles
-- Both are now GREATEST(reltuples, 0) lookups against pg_class — no table
-- scan, regardless of how large either table grows.
--
-- `nominations` stays an exact COUNT(DISTINCT (podcast_id, x_handle)) FROM
-- nomination_signatures. Investigated switching to podcast_nomination_metadata
-- (which is indexed on (podcast_id, x_handle)) but that table is populated
-- conditionally — admin "why this matters" edits, page views, AI seeding —
-- not for every nomination, so counting it would under-count vs the true
-- number of nominated (podcast, guest) pairs. No safe O(1) substitute exists
-- for this one; it needs a DISTINCT count over the real source of truth.
--
-- `speakers` stays an exact filtered COUNT(*) FROM profiles WHERE
-- profile_type='reserved' OR node_type='kol' — reltuples only estimates a
-- table's total row count, not a filtered subset, so it doesn't apply here.
-- Tracked as tech debt (docs/tech-debt.md) — the 24h in-process cache in
-- lib/load-home.ts already keeps this off the request path in practice.
--
-- Return shape unchanged; recreated per CLAUDE.md's drop-and-recreate
-- convention for RPCs whose logic changes.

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
    (SELECT GREATEST(reltuples, 0)::BIGINT FROM pg_class WHERE relname = 'nomination_signatures'),
    (SELECT GREATEST(reltuples, 0)::BIGINT FROM pg_class WHERE relname = 'profiles');
$$;

GRANT EXECUTE ON FUNCTION get_global_metrics() TO anon, authenticated, service_role;
