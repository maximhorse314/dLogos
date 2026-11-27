-- The poster's reconcile schedule (20260820100005).
--
-- The bug this file guards against is an ABSENCE, which is why every assertion
-- below is about registration rather than behaviour: ops-runner's
-- /jobs/milestone-reconcile existed, worked, and was never called by anything, so
-- `ambiguous` milestone_posts rows could only be resolved by an admin who happened
-- to open the hub inside the 24-hour matching window.
--
-- The second thing it guards is the NAME. `milestone-reconcile` is already taken by
-- the nightly DB-side backfill, and cron.schedule on an existing name REPLACES the
-- job — so a new schedule reusing it would silently retire the backfill.
BEGIN;

SELECT plan(14);

-- ─── 1-3. The dispatcher ─────────────────────────────────────────────────────
SELECT has_function(
  'public', 'dispatch_milestone_reconcile', ARRAY[]::text[],
  'dispatch_milestone_reconcile() exists');

SELECT is(
  (SELECT p.prosecdef FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'dispatch_milestone_reconcile'),
  true,
  'it is SECURITY DEFINER, like every other scheduled function here — pg_cron runs as no useful role');

-- It reaches ops-runner through the SAME Edge Function the post dispatcher uses,
-- because that is where the credential lives. A body that named the job route
-- directly would need OPS_RUNNER_URL + WORKER_API_KEY in a table.
SELECT ok(
  (SELECT p.prosrc LIKE '%functions/v1/milestone-dispatch%'
     AND p.prosrc LIKE '%''reconcile'', true%'
   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'dispatch_milestone_reconcile'),
  'it posts {"reconcile": true} to the milestone-dispatch bridge');

-- ─── 4. The deliberate NON-gate ──────────────────────────────────────────────
-- dispatch_milestone_events() reads x_posting_enabled before it claims. This one
-- must not: the sweep sends nothing, it READS the timeline to find out what was
-- already sent, and turning posting off is exactly when that answer matters most.
SELECT ok(
  (SELECT p.prosrc NOT LIKE '%x_posting_enabled%'
   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'dispatch_milestone_reconcile'),
  'it is NOT gated on the posting kill switch — a read is not a send');

-- ─── 5-6. Grants, matching the rest of detection ─────────────────────────────
SELECT ok(
  has_function_privilege('service_role', 'public.dispatch_milestone_reconcile()', 'EXECUTE'),
  'service_role may execute it');
SELECT ok(
  NOT has_function_privilege('anon', 'public.dispatch_milestone_reconcile()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.dispatch_milestone_reconcile()', 'EXECUTE'),
  'anon and authenticated may not — detection is service-role only');

-- ─── 7-9. The schedule ───────────────────────────────────────────────────────
SELECT is(
  (SELECT count(*)::int FROM cron.job WHERE jobname = 'milestone-post-reconcile'),
  1,
  'exactly one milestone-post-reconcile job is registered, so a re-run did not duplicate it');

SELECT is(
  (SELECT schedule FROM cron.job WHERE jobname = 'milestone-post-reconcile'),
  '11,41 * * * *',
  'every 30 minutes — ~46 wake-ups inside reconcile.ts''s 2-minute-to-24-hour matching window');

SELECT ok(
  (SELECT command LIKE '%dispatch_milestone_reconcile%'
   FROM cron.job WHERE jobname = 'milestone-post-reconcile'),
  'it calls the dispatcher rather than reaching into milestone_posts directly');

-- ─── 10-11. The nightly DB-side job SURVIVED ─────────────────────────────────
-- The whole reason for the longer name. If this pair ever fails, a new schedule
-- has taken `milestone-reconcile` and the ladder backfill stopped running.
SELECT is(
  (SELECT count(*)::int FROM cron.job WHERE jobname = 'milestone-reconcile'),
  1,
  'the nightly DB-side reconcile is still registered under its own name');
SELECT ok(
  (SELECT command LIKE '%reconcile_milestone_events%'
   FROM cron.job WHERE jobname = 'milestone-reconcile'),
  'and it still calls reconcile_milestone_events(), not the poster''s sweep');

-- ─── 12. The signature 20260820100005 asserts ────────────────────────────────
-- 20260820100003 declares this with CREATE OR REPLACE, which cannot change a
-- return type, so a database that applied the two-column version keeps it and
-- silently stops expiring pending events. The migration raises on that; this pins
-- what "correct" means.
SELECT is(
  (SELECT p.proargnames FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'reconcile_milestone_events'),
  ARRAY['inserted', 'reclaimed', 'expired'],
  'reconcile_milestone_events() returns the three-column shape the migration asserts');

-- ─── 13-14. The two partial indexes ──────────────────────────────────────────
-- Partial on purpose: set_hash is written only by the leaderboard rule and
-- threshold is NULL for the cadence and event rules, so each index covers exactly
-- the slice its own NOT EXISTS guard reads.
SELECT ok(
  (SELECT indexdef LIKE '%rule_key, threshold, created_at DESC%'
      AND indexdef LIKE '%WHERE (threshold IS NOT NULL)%'
   FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = 'milestone_events_rule_threshold_idx'),
  'the momentum guard has a partial (rule_key, threshold, created_at) index');

SELECT ok(
  (SELECT indexdef LIKE '%rule_key, set_hash, created_at DESC%'
      AND indexdef LIKE '%WHERE (set_hash IS NOT NULL)%'
   FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = 'milestone_events_rule_set_hash_idx'),
  'the leaderboard guard has a partial (rule_key, set_hash, created_at) index');

SELECT * FROM finish();
ROLLBACK;
