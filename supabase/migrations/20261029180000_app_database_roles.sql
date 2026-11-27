-- The app's own database roles, so each caller carries its own statement limit (docs/playbooks/services.md §3).
--
--   dlogos_web  the Next app (Drizzle over the transaction pooler, 6543): 8 s per statement, 8 s per lock wait,
--               Supabase's own limits for `authenticated` and `authenticator`. A stalled read gives its
--               Postgres connection back in seconds instead of holding it for the database's 2 min.
--   dlogos_ops  ops-runner (Drizzle over the session pooler): 60 s per statement, 15 s per lock wait. A long
--               job is many short statements (its slowest seen, 2026-10-29: about 1.3 s), so only a runaway
--               statement stops.
--
-- Each role is a member of `postgres` and inherits its privileges, so it reads and writes what the app did as
-- `postgres`, skips RLS on the tables `postgres` owns, and every trigger fires as before. `BYPASSRLS` is not
-- inherited and only a superuser can grant it on PG15: a table not owned by `postgres` with RLS on would
-- filter these roles. Least privilege stays tech debt ("The app's database roles are members of `postgres`").
--
-- No password here: each environment's engineer sets it by hand in the SQL editor and points the caller's
-- URL at `<role>.<project-ref>` (deploy.md, "The app's database roles"). Until then nothing connects as
-- these roles. pg_cron, migrations and the dashboard stay on `postgres`, unchanged.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dlogos_web') THEN
    CREATE ROLE dlogos_web LOGIN INHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dlogos_ops') THEN
    CREATE ROLE dlogos_ops LOGIN INHERIT;
  END IF;
END $$;

GRANT postgres TO dlogos_web;
GRANT postgres TO dlogos_ops;

ALTER ROLE dlogos_web SET statement_timeout = '8s';
ALTER ROLE dlogos_web SET lock_timeout = '8s';
ALTER ROLE dlogos_web SET search_path = "$user", public, extensions;

ALTER ROLE dlogos_ops SET statement_timeout = '60s';
ALTER ROLE dlogos_ops SET lock_timeout = '15s';
ALTER ROLE dlogos_ops SET search_path = "$user", public, extensions;
