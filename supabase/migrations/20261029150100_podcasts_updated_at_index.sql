-- Index podcasts by updated_at, so the search sync reads what changed instead of the whole table.
--
-- scripts/search-sync/run.mjs asks "how many podcasts changed since the last sync" and pages the
-- changes by updated_at. Unindexed on the ~2.83M-row table, the count hit PostgREST's statement
-- timeout and the sync fell back to a full rebuild: every podcast read from disk (cache hit 10%),
-- 2,433 page reads at 3 s mean in production's Query Performance (2026-10-29), the second-largest
-- load on a saturated disk (docs/features/seeding/tech-debt.md). With the index the count and the
-- incremental pages are range scans.
--
-- Build: not CONCURRENTLY (a migration runs in a transaction), so it holds a SHARE lock on podcasts
-- while it builds and podcast writes (RSS and iTunes sync, admin edits) queue; the lock is taken in
-- 5 s tries (below) rather than one long wait behind a writer, and a failed run rolls back cleanly and
-- can be re-run (same pattern as 20261014120000_podcasts_feed_url_index.sql).

BEGIN;

SET LOCAL statement_timeout = '15min';

-- Wait for the table's lock in short tries: a write holding it past one try (staging, 2026-10-29:
-- "canceling statement due to lock timeout") lets go between tries, so writers never queue behind
-- this build for long, and the migration fails only after two minutes of tries.
DO $$
DECLARE
  attempt int := 0;
BEGIN
  LOOP
    BEGIN
      SET LOCAL lock_timeout = '5s';
      CREATE INDEX IF NOT EXISTS idx_podcasts_updated_at
        ON public.podcasts (updated_at);
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      attempt := attempt + 1;
      IF attempt >= 24 THEN RAISE; END IF;
      PERFORM pg_sleep(5);
    END;
  END LOOP;
END
$$;

COMMENT ON INDEX public.idx_podcasts_updated_at IS
  'Podcasts changed since a time: the search sync''s changed count and incremental pages (scripts/search-sync/run.mjs).';

COMMIT;
