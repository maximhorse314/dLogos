-- ============================================================================
-- Schedule the episode-video sweep.
--
-- Until now episode sync for watched shows rode PAGE TRAFFIC (episodes-rss
-- fires a background sync when a catalog is >6h stale), so a watched show
-- nobody happened to open would never register its new episode and the video
-- resolver would have nothing to find. This makes "did a new episode drop" a
-- scheduled fact.
--
-- Shape is the polls scheduler's, deliberately (20260811120000): pg_cron holds
-- NO secret — the dispatcher function is addressed only by
-- app_configs.project_id and posts to the episode-video-sweep-trigger Edge
-- Function, which holds APP_BASE_URL + WORKER_API_KEY as function secrets. The
-- Edge Function calls the app's sync-watched route (the sync leg is app code;
-- the RSS parser cannot live in a shared contract file), and the route hands
-- the video-resolve leg to ops-runner itself.
--
-- SHIPS DARK, fail-closed. The settings row below is seeded disabled; anything
-- unreadable also means asleep. Turning it on is a one-row flip of
-- app_configs.episode_video_sweep_settings once the Edge secrets are set and
-- ops-runner has PODCHASER_API_KEY — the flip is deliberately NOT part of this
-- migration so the schedule cannot start spending third-party quota before the
-- environments are ready.
-- ============================================================================

INSERT INTO app_configs (key, value)
VALUES ('episode_video_sweep_settings', '{"enabled": false, "limit": 10}')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.sweep_episode_videos()
RETURNS TABLE(dispatched BOOLEAN, reason TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_settings JSONB;
  v_limit INT;
  v_project_id TEXT;
BEGIN
  SELECT value::jsonb INTO v_settings
  FROM app_configs WHERE key = 'episode_video_sweep_settings';

  -- Fail closed: no row, unreadable row, or enabled anything-but-true all mean
  -- asleep — never "run with defaults".
  IF v_settings IS NULL OR NOT COALESCE((v_settings->>'enabled')::boolean, false) THEN
    RETURN QUERY SELECT false, 'disabled'; RETURN;
  END IF;

  v_limit := LEAST(GREATEST(COALESCE((v_settings->>'limit')::int, 10), 1), 50);

  SELECT value INTO v_project_id FROM app_configs WHERE key = 'project_id';
  IF v_project_id IS NULL THEN
    RAISE WARNING 'sweep_episode_videos: app_configs.project_id is not set';
    RETURN QUERY SELECT false, 'no project_id'; RETURN;
  END IF;

  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/episode-video-sweep-trigger', v_project_id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object('limit', v_limit)
  );

  RETURN QUERY SELECT true, 'dispatched';
END;
$$;

REVOKE ALL ON FUNCTION public.sweep_episode_videos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sweep_episode_videos() TO service_role;

COMMENT ON FUNCTION public.sweep_episode_videos() IS
  'Episode-video sweep dispatcher. Fail-closed on app_configs.episode_video_sweep_settings; posts to the episode-video-sweep-trigger Edge Function, which holds the app credential. Hourly x limit 10 sync walks the ~250-show watch set stalest-first roughly daily.';

-- Hourly (Ankit's cadence call — the Podchaser cost is per NEW EPISODE, once
-- ever, so cadence changes latency, not spend). The dispatcher's own enabled
-- flag is the on/off switch, so on/off never needs another migration.
SELECT cron.unschedule('sweep-episode-videos')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'sweep-episode-videos');
SELECT cron.schedule('sweep-episode-videos', '10 * * * *', $$SELECT public.sweep_episode_videos();$$);
