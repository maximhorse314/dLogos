-- Admin Hub phase 3b, Task 9: the schedule the poster's reconcile never had,
-- plus two indexes the hourly sweep will want and one assertion about the
-- migration before this one.
--
-- TWO DIFFERENT THINGS ARE CALLED "RECONCILE" IN THIS FEATURE, and the pg_cron
-- job named `milestone-reconcile` (20260820100003) is NOT the one this file
-- schedules:
--
--   public.reconcile_milestone_events()   -- DB-side, nightly. Backfills ladder
--     rungs an entity already passed, reclaims stale claims, expires pending
--     events past 24 hours. Never touches X.
--
--   ops-runner POST /jobs/milestone-reconcile  -- the POSTER's sweep. Reads
--     @dlogosxyz's own timeline and matches `ambiguous` milestone_posts rows by
--     content hash (services/milestones/reconcile.ts). NOTHING CALLED IT.
--
-- An `ambiguous` row is a send that left the process and never answered, so the
-- post may or may not be live. The state machine refuses to retry those on
-- purpose, which makes this sweep the ONLY way such a row is ever resolved — and
-- it only works inside a window: younger than 2 minutes a send may still be in
-- flight, and older than 24 hours a 100-tweet timeline read can no longer be
-- trusted to still hold the tweet (MIN_AGE_MS / MAX_AGE_MS in reconcile.ts).
-- With no schedule, a row that went ambiguous while nobody was looking at the
-- admin hub simply stayed ambiguous forever, and the tweet it may have sent was
-- never linked to the milestone that caused it.
--
-- Every 30 minutes gives ~46 attempts inside that window, and the sweep is cheap
-- when there is nothing to do: `listAmbiguousPosts` runs FIRST and returns before
-- the X client is touched, so a quiet system spends one indexed DB query per run
-- and zero X calls.
--
-- IT IS NOT GATED ON x_posting_enabled, unlike dispatch_milestone_events(). The
-- switch answers "may we SEND", and this sweep sends nothing — it reads a
-- timeline to find out what was already sent. Turning posting off is also exactly
-- when an operator most needs to know which of the in-flight posts actually
-- landed, so gating it would withhold the answer at the worst moment.
--
-- Same bridge as the dispatcher, extended rather than duplicated: pg_cron cannot
-- hold a secret, so `supabase/functions/milestone-dispatch` is where the
-- credential lives, and it now routes on the body — `{eventIds: [...]}` to
-- /jobs/milestone-post, `{reconcile: true}` to /jobs/milestone-reconcile.

-- ===========================================================================
-- 1. An assertion about 20260820100003, NOT a drop.
-- ===========================================================================
--
-- reconcile_milestone_events() changed return type mid-branch: it was
-- TABLE(inserted, reclaimed) in 89ef99da8 and is TABLE(inserted, reclaimed,
-- expired) now, and 20260820100003 declares it with CREATE OR REPLACE, which
-- CANNOT change a return type. A database that applied the earlier file has the
-- two-column version, is marked as having applied 20260820100003, and will never
-- be given the fix — so its nightly reconcile silently stops expiring pending
-- events instead of failing.
--
-- The review note asked for `DROP FUNCTION IF EXISTS` here. A bare DROP in a
-- LATER migration would delete the working function and leave the
-- `milestone-reconcile` cron calling something that no longer exists, which is
-- the opposite of a guard; and re-creating it would put a second copy of a
-- 30-line body in a second file, the clobber hazard g78 documents. So this
-- ASSERTS instead: on every database that applies both files in one push (all of
-- them, since 20260820100003 has never reached a shared project) the check is a
-- no-op, and on a drifted branch database the deploy stops with the one-line
-- remedy rather than running on a function that quietly does less than it says.
DO $$
DECLARE
  v_names text[];
BEGIN
  SELECT p.proargnames INTO v_names
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname = 'reconcile_milestone_events';

  IF v_names IS NULL THEN
    RAISE EXCEPTION
      'reconcile_milestone_events() is missing: 20260820100003_milestone_detection.sql must apply before this migration';
  END IF;

  IF v_names <> ARRAY['inserted', 'reclaimed', 'expired'] THEN
    RAISE EXCEPTION
      'reconcile_milestone_events() returns (%) — this database applied a pre-fix 20260820100003 and its nightly reconcile never expires stale pending events. Remedy: DROP FUNCTION public.reconcile_milestone_events(); then re-run that migration''s definition.',
      array_to_string(v_names, ', ');
  END IF;
END $$;

-- ===========================================================================
-- 2. The dispatcher for the poster's sweep.
-- ===========================================================================
--
-- Same shape as dispatch_milestone_events(): read project_id from app_configs
-- (the ONE config key that is set in every environment — see the polls scheduler
-- header at 20260811120000 for why a url/key pair in a table was the wrong
-- answer), post to the bridge, let the bridge hold the credential.
--
-- It claims nothing and carries no ids. The sweep decides its own work from
-- milestone_posts.status, so a wake-up that overlaps a previous one is harmless:
-- the job is registered at concurrency 1 and every caller shares the dedupe key
-- "sweep", so a second submit collapses into the one in flight.
--
-- Fail-safe like its sibling: a missing project_id logs and returns rather than
-- raising, because a cron job that throws every 30 minutes is noise, and the
-- worst case here is that ambiguous rows stay ambiguous — exactly the state they
-- were already in.
CREATE OR REPLACE FUNCTION public.dispatch_milestone_reconcile()
RETURNS TABLE(dispatched boolean, reason text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_project_id text;
BEGIN
  SELECT value INTO v_project_id FROM public.app_configs WHERE key = 'project_id';
  IF v_project_id IS NULL THEN
    RAISE NOTICE 'dispatch_milestone_reconcile: app_configs.project_id is not set; nothing dispatched';
    RETURN QUERY SELECT false, 'no project_id'; RETURN;
  END IF;

  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/milestone-dispatch', v_project_id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object('reconcile', true, 'requestedBy', 'schedule')
  );

  RETURN QUERY SELECT true, 'dispatched';
END;
$$;

COMMENT ON FUNCTION public.dispatch_milestone_reconcile() IS
  'Every 30 minutes. Wakes ops-runner POST /jobs/milestone-reconcile through the milestone-dispatch Edge Function so ambiguous milestone_posts rows are matched against the account timeline inside their 2-minute-to-24-hour window. Carries no ids and claims nothing; NOT gated on x_posting_enabled, because the sweep reads rather than sends.';

REVOKE ALL ON FUNCTION public.dispatch_milestone_reconcile() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_milestone_reconcile() TO service_role;

-- ===========================================================================
-- 3. The schedule.
-- ===========================================================================
--
-- NAMED `milestone-post-reconcile`, not `milestone-reconcile`: that name is
-- already taken by the nightly DB-side job (20260820100003), and reusing it would
-- unschedule the backfill and replace it with this one. Same unschedule-then-
-- schedule guard as every other job in this feature, so re-running is safe.
--
-- Offset by 11 minutes so it never lands in the same minute as the every-5-minute
-- dispatcher, which is the run most likely to be creating new ambiguous rows.
SELECT cron.unschedule('milestone-post-reconcile')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'milestone-post-reconcile');
SELECT cron.schedule('milestone-post-reconcile', '11,41 * * * *',
  $$SELECT public.dispatch_milestone_reconcile();$$);

-- ===========================================================================
-- 4. Two partial indexes the window sweep asked for.
-- ===========================================================================
--
-- detect_milestone_windows() runs hourly and carries two NOT EXISTS guards that
-- are seq-scan shaped against a growing milestone_events:
--
--   momentum      rule_key = ? AND <entity id> = ? AND threshold = ? AND created_at >= ?
--   leaderboard   rule_key = ? AND podcast_id = ?  AND set_hash  = ? AND created_at >= ?
--
-- The existing indexes do not serve either: milestone_events_status_idx leads on
-- status (which these do not filter) and milestone_events_entity_idx has no
-- threshold, set_hash or created_at.
--
-- BOTH ARE PARTIAL, and that is what keeps them small. `set_hash` is written only
-- by the leaderboard rule, and `threshold` is NULL for the cadence and event
-- rules, so each index covers the slice of the table its own query reads and
-- ignores the rest. Cheap to add now while the table is empty; adding them later
-- means a build on a table the hourly sweep is already scanning.
CREATE INDEX IF NOT EXISTS milestone_events_rule_threshold_idx
  ON public.milestone_events (rule_key, threshold, created_at DESC)
  WHERE threshold IS NOT NULL;

CREATE INDEX IF NOT EXISTS milestone_events_rule_set_hash_idx
  ON public.milestone_events (rule_key, set_hash, created_at DESC)
  WHERE set_hash IS NOT NULL;
