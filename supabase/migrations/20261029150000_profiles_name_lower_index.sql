-- Index profiles by name, any case, so a name match reads a few rows instead of the whole table.
--
-- Production's Query Performance (2026-10-29) put `first_name ILIKE $1 AND last_name ILIKE $2` on
-- profiles at a quarter of all database time: 791 calls at 16.7 s mean, up to the role's 2 min
-- timeout, on a disk already saturated (IOwait ~95%), which stalled Supabase Auth's own commits.
-- ILIKE uses no btree index, so every match was a sequential scan. The callers now match
-- `lower(first_name) = lower($1) [AND lower(last_name) = lower($2)]` (services/profiles/names.ts
-- `nameIs`): the nominate teaser, person creation from the web, the host card, poll generation and
-- the podcast index's speaker match. A first name alone uses the leading column.
--
-- Build: not CONCURRENTLY (a migration runs in a transaction), so it holds a SHARE lock on profiles
-- while it builds and profile writes queue; the lock is taken in 5 s tries (below) rather than one
-- long wait behind a writer, and a failed run rolls back cleanly and can be re-run (same pattern as
-- 20261022120000_detail_page_read_indexes.sql). Its own file, so the lock ends at its own COMMIT.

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
      CREATE INDEX IF NOT EXISTS idx_profiles_name_lower
        ON public.profiles (lower(first_name), lower(last_name));
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      attempt := attempt + 1;
      IF attempt >= 24 THEN RAISE; END IF;
      PERFORM pg_sleep(5);
    END;
  END LOOP;
END
$$;

COMMENT ON INDEX public.idx_profiles_name_lower IS
  'A profile by its exact name, any case: services/profiles/names.ts nameIs (lower(first_name) = lower($1) [and lower(last_name) = lower($2)]).';

COMMIT;
