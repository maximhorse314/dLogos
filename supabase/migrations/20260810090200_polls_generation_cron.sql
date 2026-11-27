-- Scheduled poll generation.
--
-- The house pattern (share_reminder_sweeper, pledge_expiry_sweeper): pg_cron +
-- a SECURITY DEFINER function + net.http_post. The DUE-CHECK LIVES INSIDE THE
-- FUNCTION, not in the cron expression, so cadence is an admin setting rather
-- than a migration: the job wakes hourly and usually does nothing.

CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.generate_polls_batch()
RETURNS TABLE(dispatched BOOLEAN, reason TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_settings JSONB;
  v_enabled BOOLEAN;
  v_runs_per_day INT;
  v_hour_utc INT;
  v_every INT;
  v_hour INT := EXTRACT(HOUR FROM (NOW() AT TIME ZONE 'UTC'))::INT;
  v_ops_url TEXT;
  v_api_key TEXT;
BEGIN
  SELECT value::jsonb INTO v_settings FROM app_configs WHERE key = 'polls_generation_settings';

  IF v_settings IS NULL THEN
    RETURN QUERY SELECT false, 'no settings row'; RETURN;
  END IF;

  -- Fail closed: anything unreadable means asleep, never "run with defaults".
  v_enabled := COALESCE((v_settings->>'enabled')::boolean, false);
  IF NOT v_enabled THEN
    RETURN QUERY SELECT false, 'disabled'; RETURN;
  END IF;

  v_runs_per_day := GREATEST(COALESCE((v_settings->>'runsPerDay')::int, 1), 1);
  v_hour_utc := COALESCE((v_settings->>'hourUtc')::int, 13);

  IF v_runs_per_day <= 1 THEN
    IF v_hour <> v_hour_utc THEN
      RETURN QUERY SELECT false, 'not due'; RETURN;
    END IF;
  ELSE
    v_every := GREATEST(24 / v_runs_per_day, 1);
    IF ((v_hour - v_hour_utc) % v_every + v_every) % v_every <> 0 THEN
      RETURN QUERY SELECT false, 'not due'; RETURN;
    END IF;
  END IF;

  SELECT value INTO v_ops_url FROM app_configs WHERE key = 'ops_runner_url';
  SELECT value INTO v_api_key FROM app_configs WHERE key = 'ops_runner_api_key';
  IF v_ops_url IS NULL OR v_api_key IS NULL THEN
    RAISE WARNING 'generate_polls_batch: ops_runner_url / ops_runner_api_key not configured';
    RETURN QUERY SELECT false, 'ops-runner not configured'; RETURN;
  END IF;

  PERFORM net.http_post(
    url := v_ops_url || '/jobs/polls-generate',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-api-key', v_api_key),
    body := jsonb_build_object('requestedBy', 'schedule')
  );

  RETURN QUERY SELECT true, 'dispatched';
END;
$$;

REVOKE ALL ON FUNCTION public.generate_polls_batch() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_polls_batch() TO service_role;

-- Hourly wake-up; the function decides whether this hour is a run.
SELECT cron.unschedule('generate-polls-batch')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'generate-polls-batch');

SELECT cron.schedule('generate-polls-batch', '5 * * * *', $$SELECT public.generate_polls_batch();$$);

COMMENT ON FUNCTION public.generate_polls_batch() IS
  'Hourly poll-generation dispatcher. Reads app_configs.polls_generation_settings and returns early unless this hour is due, so cadence is an admin setting rather than a migration.';
