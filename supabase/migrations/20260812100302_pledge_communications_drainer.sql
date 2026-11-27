-- ============================================================================
-- Pledging P3: how a communication actually leaves.
--
-- Two functions and a schedule:
--
--   claim_pledge_communications  -- the atomic claim, FOR UPDATE SKIP LOCKED,
--                                   modelled on claim_episode_job
--   drain_pledge_communications  -- the per-minute dispatcher, modelled on
--                                   generate_polls_batch
--   cron.schedule                -- the wake-up
--
-- Plus the two config rows they read, both seeded OFF.
--
-- WHY THE WORK LIVES IN AN EDGE FUNCTION AND NOT HERE: pg's only egress is
-- net.http_post, and it cannot usefully hold a Resend key. Every other email
-- sender in this repo is a Supabase Edge Function calling resend.emails.send
-- with its own Deno.env RESEND_API_KEY, and the secret therefore stays where
-- secrets already live. This SQL decides WHETHER to wake the sender; the sender
-- decides what happened to each row.
--
-- WHY NOT ops-runner: its own README says in-memory queues lose items on
-- restart and names worker/'s episode_jobs as the pattern for must-not-drop
-- work; background_jobs has no attempts column and a boot-only reaper; and its
-- dispatch would need app_configs.ops_runner_url + ops_runner_api_key, NEITHER
-- OF WHICH EXISTS IN ANY ENVIRONMENT -- which is precisely why generate_polls_batch
-- could never fire until 20260811120000 repointed it at an Edge Function. This
-- migration adopts that same corrected pattern from the start: the only config
-- SQL needs is project_id, which IS set everywhere.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The config rows, seeded so that merging this branch cannot send anything.
--
-- TWO switches, because enqueue and delivery are separately stoppable and have
-- different blast radii:
--
--   pledge_communications_enabled  -- may the app WRITE an outbox row at all
--                                     (read by lib/pledging/gating.ts, the
--                                     20260812100101 shape, fail-closed)
--   pledge_communications_settings -- may the drainer RUN, and how it behaves
--
-- Turning either on is a deliberate row edit by an admin, never a deploy.
--
-- ON CONFLICT DO NOTHING for the same reason 20260812100101 gives: if an
-- operator has already set a value this migration must not stomp it, and if the
-- rows are missing entirely both readers fail closed regardless.
--
-- The settings value is TEXT holding JSON, because app_configs.value is TEXT
-- (20250601000022) and polls_generation_settings already established the shape.
--   enabled      -- false ships the drainer asleep. Read by SQL.
--   batchLimit   -- rows per claim; caps the Edge Function's runtime, the habit
--                   send_share_reminder_batch documents at 20260501000002:26
--                   ("cap per run to avoid edge function timeouts"). Read ONLY
--                   by the Edge Function: SQL does not read it and does not send
--                   it, because the drainer is verify_jwt = false and a tunable
--                   on the wire is a tunable an anonymous caller can set.
--   maxAttempts  -- after this many claims a row goes terminal 'failed' and
--                   stays readable. Read by BOTH sides independently, from this
--                   row, and never passed between them.
--   stuckMinutes -- how long a row may sit in 'sending' before it is assumed
--                   the drainer died mid-flight. Read by SQL.
-- ----------------------------------------------------------------------------
INSERT INTO public.app_configs (key, value)
VALUES
  ('pledge_communications_enabled', 'false'),
  (
    'pledge_communications_settings',
    '{"enabled": false, "batchLimit": 20, "maxAttempts": 6, "stuckMinutes": 15}'
  )
ON CONFLICT (key) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. The atomic claim.
--
-- Modelled on claim_episode_job (20260612200000:65-86), which is the only
-- genuinely durable claim loop in this repo. The differences are that this one
-- claims a BATCH rather than a single row, and orders by next_attempt_at so a
-- backed-off row waits its turn.
--
-- FOR UPDATE SKIP LOCKED is what makes two concurrent drainers safe: the second
-- one steps over rows the first has locked instead of blocking on them or, far
-- worse, sending the same receipt twice.
--
-- attempts INCREMENTS AT CLAIM TIME, not at outcome time, and that is
-- deliberate: a drainer that dies between the claim and the outcome write has
-- still consumed an attempt, so a row that repeatedly kills the sender walks
-- toward maxAttempts instead of looping forever. The stuck-row requeue in
-- section 3 is what returns such a row to 'pending'.
--
-- THE RETRY BUDGET IS ENFORCED HERE, at the chokepoint, and not only by the two
-- writers that record a terminal outcome. The Edge Function retires a row when a
-- send fails on its last attempt, and section 3 retires one whose outcome write
-- never landed. Both are writers that could be wrong, skipped or replaced; this
-- is the single place a row is HANDED OUT, so a budget checked anywhere else is
-- a budget something can route around. A row at or past maxAttempts is simply
-- never claimed again.
--
-- Reading the setting here means the claim depends on app_configs. If the row is
-- missing or unparseable it falls back to 6, matching section 3's COALESCE
-- rather than refusing everything: unlike the arming switch, being wrong in this
-- direction costs an extra send attempt, not money, and a claim that refuses on
-- an unreadable config would stall delivery silently. Arming remains
-- fail-closed and lives in drain_pledge_communications.
--
-- The content-frozen trigger fires on this UPDATE and passes: status, attempts,
-- claimed_at and updated_at are all delivery columns.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_pledge_communications(p_limit INTEGER DEFAULT 20)
RETURNS SETOF public.podcast_pledge_communications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max_attempts INT;
BEGIN
  -- Degrading to the default has to survive a MALFORMED value, not just a
  -- missing row. `value::jsonb` on unparseable text and `::int` on a
  -- non-integer both raise 22P02 (invalid_text_representation), and an
  -- unhandled raise here would refuse every claim -- the opposite of the
  -- documented behaviour, and a hand-edited settings row is exactly the
  -- circumstance in which it would happen.
  BEGIN
    SELECT (value::jsonb->>'maxAttempts')::int
      INTO v_max_attempts
      FROM app_configs
     WHERE key = 'pledge_communications_settings';
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE WARNING
      'claim_pledge_communications: pledge_communications_settings is unparseable; using the default retry budget';
    v_max_attempts := NULL;
  END;

  v_max_attempts := GREATEST(COALESCE(v_max_attempts, 6), 1);

  RETURN QUERY
  UPDATE public.podcast_pledge_communications c
     SET status = 'sending',
         attempts = c.attempts + 1,
         claimed_at = NOW(),
         updated_at = NOW()
   WHERE c.id IN (
     SELECT d.id
       FROM public.podcast_pledge_communications d
      WHERE d.status = 'pending'
        AND d.next_attempt_at <= NOW()
        -- Strictly less than: with maxAttempts = 6 the sixth claim happens at
        -- attempts = 5 and takes it to 6, so the budget is spent exactly, not
        -- truncated by one.
        --
        -- BOUND WORTH KNOWING: a row past its budget that is NOT YET DUE stays
        -- 'pending' until its next_attempt_at passes, because the retirement
        -- sweep in drain_pledge_communications mirrors this function's own due
        -- predicate. With the six-hour backoff cap that is at most a six-hour
        -- window in which the row is unclaimable and not yet terminal. It is
        -- readable throughout, and being briefly late to a terminal label is a
        -- better trade than a sweep whose predicate disagrees with the claim's.
        AND d.attempts < v_max_attempts
      ORDER BY d.next_attempt_at, d.id
      FOR UPDATE SKIP LOCKED
      LIMIT GREATEST(COALESCE(p_limit, 20), 1)
   )
  RETURNING c.*;
END;
$$;

-- REVOKE FROM PUBLIC strips the implicit grant EVERY role inherits, including
-- service_role, which is the drainer's only identity. The re-grant is mandatory,
-- exactly as 20260612200000:89-92 spells out.
REVOKE ALL ON FUNCTION public.claim_pledge_communications(INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pledge_communications(INTEGER) TO service_role;

COMMENT ON FUNCTION public.claim_pledge_communications(INTEGER) IS
  'Atomically claims up to p_limit due communications for one drainer run: '
  'status pending -> sending, attempts + 1, claimed_at set. FOR UPDATE SKIP '
  'LOCKED, so concurrent drainers cannot claim the same row and a receipt '
  'cannot be sent twice. attempts increments at CLAIM time, so a drainer that '
  'dies mid-flight still consumes an attempt and the row walks toward '
  'maxAttempts rather than looping; drain_pledge_communications returns such a '
  'row to pending. A row at or past maxAttempts (read from '
  'app_configs.pledge_communications_settings, default 6) is never handed out '
  'again -- the retry budget is enforced at this chokepoint, not only by the '
  'writers that record a terminal outcome.';

-- ----------------------------------------------------------------------------
-- 3. The dispatcher.
--
-- The generate_polls_batch idiom (20260811120000), point for point: SECURITY
-- DEFINER SET search_path = public; the settings read INSIDE the function so
-- cadence and arming are admin settings rather than migrations; fail closed on
-- anything unreadable, never "run with defaults"; RETURNS TABLE(dispatched,
-- reason) so every early exit is machine-readable rather than a silent no-op.
--
-- ORDER IS DELIBERATE: the enabled check comes FIRST, before the stuck-row
-- requeue, so a disabled drainer writes nothing at all. Asleep means asleep. A
-- row stuck in 'sending' at the moment an operator disables the switch stays
-- stuck until it is turned back on, and nothing is lost by that -- the row is
-- still there, still readable, and the first run after re-arming recovers it.
--
-- NOTHING TUNABLE CROSSES THE WIRE, and that is a security property rather than
-- tidiness. The drainer Edge Function is verify_jwt = false, because no
-- net.http_post in this repo sends an Authorization header, so anyone who can
-- reach the function URL can post to it. A per-run cap or an attempt ceiling
-- carried in the request body would therefore be attacker-controlled, and the
-- attempt ceiling drives an IRREVERSIBLE transition: a request claiming a
-- ceiling of 1 would walk every failing receipt straight to terminal 'failed',
-- where nothing retries it and the backer never learns what they were told.
--
-- So each side reads app_configs.pledge_communications_settings itself. The
-- function below holds a service-role client and needs nothing told to it; the
-- dispatch body is the same requestedBy-only wake-up generate_polls_batch sends.
-- The per-run row cap is read only by the Edge Function and is deliberately
-- absent from this function entirely.
--
-- THIS EXPLANATION LIVES OUTSIDE THE FUNCTION BODY ON PURPOSE, and there are
-- TWO independent reasons, both learned the hard way in review.
--
-- First, pg_proc.prosrc contains the body INCLUDING ITS COMMENTS, and the pgTAP
-- suite asserts the absence of the per-run-cap identifier in prosrc as the pin
-- on that variable never coming back. A comment inside the body naming it makes
-- that assertion permanently false, which is what happened in round 1.
--
-- Second, and worse: a doubled dollar sign inside a body comment TERMINATES THE
-- DOLLAR-QUOTED BODY. The outer lexer is scanning for the closing delimiter and
-- does not know the body's comments are comments, so quoting the delimiter in
-- prose here would truncate the function mid-definition and leave the remainder
-- as unparseable SQL. That is why no comment in this file writes it out.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.drain_pledge_communications()
RETURNS TABLE(dispatched BOOLEAN, reason TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_settings JSONB;
  v_enabled BOOLEAN;
  -- No per-run row cap is declared here at all. See the block above the CREATE
  -- for why, and for why that explanation cannot live inside this body.
  v_max_attempts INT;
  v_stuck_minutes INT;
  v_project_id TEXT;
  v_requeued INT := 0;
  v_exhausted INT := 0;
  v_retired INT := 0;
BEGIN
  -- Unparseable settings are ASLEEP, not an error. A raise here would make the
  -- cron job fail every minute and log a stack trace rather than telling anyone
  -- what is wrong, and 22P02 is easy to cause: it is what a hand-edited row with
  -- a trailing comma produces.
  BEGIN
    SELECT value::jsonb INTO v_settings
      FROM app_configs
     WHERE key = 'pledge_communications_settings';
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE WARNING
      'drain_pledge_communications: pledge_communications_settings is not valid JSON; staying asleep';
    RETURN QUERY SELECT false, 'unreadable settings'; RETURN;
  END;

  IF v_settings IS NULL THEN
    RETURN QUERY SELECT false, 'no settings row'; RETURN;
  END IF;

  -- Fail closed: anything unreadable means asleep, never "run with defaults".
  --
  -- A non-boolean `enabled` is caught and reported rather than left to raise.
  -- Both directions are safe here, since the switch defaults to off either way,
  -- but an unhandled raise would make this cron job fail every minute with a
  -- stack trace instead of a reason -- and "every early exit is machine-readable"
  -- is the whole point of the (dispatched, reason) contract. Unlike the tunables
  -- below, a bad value here does NOT degrade to a default: the switch is a safety
  -- decision and must never be guessed.
  BEGIN
    v_enabled := COALESCE((v_settings->>'enabled')::boolean, false);
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE WARNING
      'drain_pledge_communications: the enabled flag is not a boolean; staying asleep';
    RETURN QUERY SELECT false, 'unreadable enabled flag'; RETURN;
  END;

  IF NOT v_enabled THEN
    RETURN QUERY SELECT false, 'disabled'; RETURN;
  END IF;

  -- The tunables degrade to defaults, unlike `enabled`: the switch is a safety
  -- decision and must never be guessed, while a bad cap or cutoff should not
  -- stop an ARMED drainer from delivering receipts.
  BEGIN
    v_max_attempts  := GREATEST(COALESCE((v_settings->>'maxAttempts')::int, 6), 1);
    v_stuck_minutes := GREATEST(COALESCE((v_settings->>'stuckMinutes')::int, 15), 1);
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE WARNING
      'drain_pledge_communications: a non-integer tunable in pledge_communications_settings; using defaults';
    v_max_attempts  := 6;
    v_stuck_minutes := 15;
  END;

  -- Recover rows the previous run abandoned.
  --
  -- A row in 'sending' whose claim is older than stuckMinutes means the drainer
  -- claimed it and never wrote an outcome: the function timed out, the process
  -- died, or the network went away mid-send. This is the time-cutoff reaper
  -- worker/ gets right (STUCK_JOB_MINUTES) and background_jobs gets wrong (its
  -- reaper is boot-only, and an Edge Function has no boot).
  --
  -- IT RUNS BEFORE DISPATCH so a recovered row is claimable by the very run
  -- this call is about to wake, rather than waiting a further minute.
  --
  -- THE HONEST AMBIGUITY, stated because it decides the backoff: we do not know
  -- whether the send happened. The claim consumed an attempt, so the row is
  -- returned to 'pending' with the normal backoff and will be retried. A
  -- duplicate receipt is possible in that window and is the lesser harm: the
  -- alternative is a backer who is told nothing about money they committed.
  -- Nothing deduplicates delivery-side today: the send passes no Resend
  -- idempotency key. P4 candidate: pass the communication row id as that key
  -- (stable across every retry of the row, exactly what such a key wants).
  --
  -- Rows that have used their attempts go terminal instead, or a row that kills
  -- the sender every time would be requeued forever.
  --
  -- Two sequential statements rather than one multi-CTE statement, on purpose:
  -- two data-modifying CTEs over the same table invite questions about
  -- materialization and snapshot visibility that a migration nobody can dry-run
  -- is the wrong place to answer. Run in this order the sets are disjoint
  -- twice over -- by the attempts predicate, and because the first statement has
  -- already moved its rows out of 'sending' before the second one looks.
  UPDATE public.podcast_pledge_communications c
     SET status = 'failed',
         last_error = format(
           'terminal: %s attempt(s) used and the last claim (at %s) never reported an outcome',
           c.attempts, c.claimed_at
         ),
         updated_at = NOW()
   WHERE c.id IN (
     SELECT d.id
       FROM public.podcast_pledge_communications d
      WHERE d.status = 'sending'
        AND d.claimed_at IS NOT NULL
        AND d.claimed_at < NOW() - (v_stuck_minutes * INTERVAL '1 minute')
        AND d.attempts >= v_max_attempts
      FOR UPDATE SKIP LOCKED
   );
  GET DIAGNOSTICS v_exhausted = ROW_COUNT;

  UPDATE public.podcast_pledge_communications c
     SET status = 'pending',
         -- 2^attempts minutes, capped at 6 hours. The exponent is capped too,
         -- so a hand-edited attempts value cannot overflow the double. Every
         -- argument is cast explicitly: power(2, 3) with bare integers is
         -- ambiguous between the numeric and double precision overloads, and
         -- only double precision multiplies an interval.
         next_attempt_at = NOW() + (
           LEAST(
             POWER(2::double precision, LEAST(c.attempts, 16)::double precision),
             360::double precision
           ) * INTERVAL '1 minute'
         ),
         last_error = format(
           'requeued: claimed at %s and no outcome was written within %s minute(s)',
           c.claimed_at, v_stuck_minutes
         ),
         updated_at = NOW()
   WHERE c.id IN (
     SELECT d.id
       FROM public.podcast_pledge_communications d
      WHERE d.status = 'sending'
        AND d.claimed_at IS NOT NULL
        AND d.claimed_at < NOW() - (v_stuck_minutes * INTERVAL '1 minute')
        AND d.attempts < v_max_attempts
      FOR UPDATE SKIP LOCKED
   );
  GET DIAGNOSTICS v_requeued = ROW_COUNT;

  -- Retire due 'pending' rows that have no retry budget left.
  --
  -- This exists BECAUSE claim_pledge_communications now refuses to hand out a row
  -- at or past maxAttempts. That guard is what stops the chokepoint over-sending,
  -- and its cost is that such a row would otherwise sit 'pending' forever:
  -- unclaimable, so never retried, and never terminal either, so absent from
  -- every "what failed" list. Invisible is worse than failed.
  --
  -- In the ordinary path this sweeps nothing. The Edge Function marks a row
  -- terminal the moment a send fails on its last attempt, and the stuck-row
  -- recovery above handles the case where that outcome write never landed. What
  -- reaches here is the case neither covers: an operator LOWERING maxAttempts
  -- under rows that had already spent more than the new budget.
  UPDATE public.podcast_pledge_communications c
     SET status = 'failed',
         last_error = format(
           'terminal: %s attempt(s) used, which is at or past the current maxAttempts of %s',
           c.attempts, v_max_attempts
         ),
         updated_at = NOW()
   WHERE c.id IN (
     SELECT d.id
       FROM public.podcast_pledge_communications d
      WHERE d.status = 'pending'
        AND d.next_attempt_at <= NOW()
        AND d.attempts >= v_max_attempts
      FOR UPDATE SKIP LOCKED
   );
  GET DIAGNOSTICS v_retired = ROW_COUNT;

  IF v_retired > 0 THEN
    RAISE WARNING
      'drain_pledge_communications: retired % due pending communication(s) already at or past maxAttempts %',
      v_retired, v_max_attempts;
  END IF;

  IF v_exhausted > 0 THEN
    -- Loud, because a terminal receipt means a backer may never learn what they
    -- were told. The row stays readable on the dashboard and in the admin
    -- observability list either way.
    RAISE WARNING
      'drain_pledge_communications: % communication(s) went terminal after % attempts',
      v_exhausted, v_max_attempts;
  END IF;

  -- Wake the sender.
  --
  -- No due-check on the rows themselves: this job runs every minute and the
  -- claim is cheap, so the Edge Function calling claim_pledge_communications
  -- and getting nothing back is the normal, correct idle case. Guarding it here
  -- would duplicate the claim's own WHERE clause in a second place that could
  -- then disagree with it.
  --
  -- The request body carries no tunables. The reasoning is in the block above
  -- the CREATE, and it has to be there: prosrc includes this comment, and the
  -- suite pins the absence of those identifiers here.
  SELECT value INTO v_project_id FROM app_configs WHERE key = 'project_id';
  IF v_project_id IS NULL THEN
    RAISE WARNING 'drain_pledge_communications: app_configs.project_id is not set';
    RETURN QUERY SELECT false, 'no project_id'; RETURN;
  END IF;

  PERFORM net.http_post(
    url := format(
      'https://%s.supabase.co/functions/v1/pledge-communications-drainer',
      v_project_id
    ),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object('requestedBy', 'schedule')
  );

  RETURN QUERY SELECT true, format(
    'dispatched (requeued %s, retired %s)', v_requeued, v_retired + v_exhausted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.drain_pledge_communications()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.drain_pledge_communications() TO service_role;

COMMENT ON FUNCTION public.drain_pledge_communications() IS
  'Per-minute dispatcher for the pledge communications outbox. Reads '
  'app_configs.pledge_communications_settings and returns (false, ''disabled'') '
  'unless armed, so arming is an admin row edit rather than a deploy. When '
  'armed it first recovers rows stuck in ''sending'' past stuckMinutes '
  '(requeued with backoff, or terminal once attempts are spent), then posts to '
  'the pledge-communications-drainer Edge Function, which holds the Resend key '
  'and writes each row''s outcome. Returns (dispatched, reason) so every early '
  'exit is machine-readable.';

-- ----------------------------------------------------------------------------
-- 4. The schedule.
--
-- Every minute, matching email_sending_job's cadence (20250601000009:8). The
-- function decides whether anything happens, which is the whole point of
-- keeping the arming check inside it.
--
-- THE UNSCHEDULE IS REDUNDANT, and is kept deliberately rather than by mistake.
-- cron.schedule upserts by jobname, so a re-run would be safe without it:
-- 20260409000001:77-78 ("Idempotent -- cron.schedule upserts by jobname, so
-- re-running this migration is safe") and 20260501000002:195 both say so and
-- both rely on it. It is kept only to match 20260810090200:73, the repo's most
-- recent scheduler migration and the one this whole function is modelled on, so
-- the two read the same way.
--
-- The WHERE EXISTS guard is NOT redundant and must stay: cron.unschedule raises
-- when no such job exists, so an unguarded call would break the first run of
-- this migration rather than a re-run.
-- ----------------------------------------------------------------------------
SELECT cron.unschedule('pledge-communications-drainer')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pledge-communications-drainer');

SELECT cron.schedule(
  'pledge-communications-drainer',
  '* * * * *',
  $$SELECT public.drain_pledge_communications();$$
);
