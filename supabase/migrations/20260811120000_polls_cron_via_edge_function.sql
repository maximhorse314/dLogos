-- Make the poll scheduler able to fire at all.
--
-- 20260810090200 dispatched straight to ops-runner, reading its URL and API key
-- from app_configs.ops_runner_url / ops_runner_api_key. NEITHER ROW HAS EVER
-- EXISTED IN ANY ENVIRONMENT, so the job woke hourly, found no config, and
-- returned 'ops-runner not configured' every time — fail-safe, and completely
-- inert. It also would have put a service credential in a table.
--
-- Every other scheduled job in this repo (share_reminder_sweeper, the moment
-- notifiers, the signature hooks) posts to an Edge Function addressed from
-- app_configs.project_id, which IS set everywhere, and lets the function hold
-- the credential in a real secret store. This adopts that pattern: the only
-- config SQL needs is project_id, and polls-generate-trigger owns the key.
--
-- Drop-and-recreate rather than an ALTER: the return contract is unchanged, so
-- the cron entry from the previous migration keeps working as-is.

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
  v_project_id TEXT;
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

  SELECT value INTO v_project_id FROM app_configs WHERE key = 'project_id';
  IF v_project_id IS NULL THEN
    RAISE WARNING 'generate_polls_batch: app_configs.project_id is not set';
    RETURN QUERY SELECT false, 'no project_id'; RETURN;
  END IF;

  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/polls-generate-trigger', v_project_id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object('requestedBy', 'schedule')
  );

  RETURN QUERY SELECT true, 'dispatched';
END;
$$;

REVOKE ALL ON FUNCTION public.generate_polls_batch() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_polls_batch() TO service_role;

COMMENT ON FUNCTION public.generate_polls_batch() IS
  'Hourly poll-generation dispatcher. Reads app_configs.polls_generation_settings and returns early unless this hour is due, so cadence is an admin setting rather than a migration. Posts to the polls-generate-trigger Edge Function, which holds the ops-runner credential.';
