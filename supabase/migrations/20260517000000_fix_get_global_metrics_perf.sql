-- Fix get_global_metrics() statement-timeout issue.
--
-- The original migration (20260515000000_add_get_global_metrics.sql) used
-- `COUNT(*) FROM podcasts` which scans all 2.8M rows. On prod that exceeds
-- Supabase's default 8s statement_timeout, so the RPC returns:
--   {"code":"57014","message":"canceling statement due to statement timeout"}
-- which the SSR loader catches and degrades to ZERO_TOTALS, leaving the
-- home page rendering "0 Nominations 0 Votes" to crawlers.
--
-- Fix: use pg_class.reltuples for the big-table count. It's an estimate
-- maintained by ANALYZE/VACUUM, accurate within ~5% for steady tables, and
-- runs in O(1). The other tables stay exact:
--   - reserved_profiles: ~27K rows (instant)
--   - nomination_signatures: ~6.5K rows (instant)
--   - nomination_signatures DISTINCT (podcast_id, x_handle): ~3K (instant)
--
-- GREATEST(reltuples, 0) guards against the -1 sentinel that pg_class uses
-- before the first ANALYZE on a fresh table.
--
-- CREATE OR REPLACE — idempotent. Safe to re-apply.

CREATE OR REPLACE FUNCTION get_global_metrics()
RETURNS TABLE (podcasts BIGINT, speakers BIGINT, nominations BIGINT, votes BIGINT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (SELECT GREATEST(reltuples, 0)::BIGINT FROM pg_class WHERE relname = 'podcasts'),
    (SELECT COUNT(*) FROM reserved_profiles)::BIGINT,
    (SELECT COUNT(DISTINCT (podcast_id, LOWER(REPLACE(x_handle, '@', ''))))
       FROM nomination_signatures)::BIGINT,
    (SELECT COUNT(*) FROM nomination_signatures)::BIGINT;
$$;

GRANT EXECUTE ON FUNCTION get_global_metrics() TO anon, authenticated, service_role;
