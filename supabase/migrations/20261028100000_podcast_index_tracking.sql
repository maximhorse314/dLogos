-- supabase/migrations/20261028100000_podcast_index_tracking.sql
-- ============================================================================
-- Podcast index P1 (docs/features/podcast-index/architecture.md): the tracked
-- set, first_seen_at on episodes, a heartbeat table for the index process, and
-- the settings row (shipped OFF; fail-closed reader in schemas/podcast-index).
--
-- Tables and columns only: the feed checker claims due rows in
-- services/podcastIndex (Drizzle, FOR UPDATE SKIP LOCKED), not through an RPC,
-- and the table is a few hundred rows, so it carries no index of its own.
--
-- podcast_tracking becomes the one watch list. Existing episode_watch = true
-- shows are copied in as tier 'standard', resolve_video = true, so the video
-- sweep reads this table. episode_watch and episode_auto_process are dropped
-- in a later migration once nothing reads them (tech debt).
-- ============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.podcast_tracking (
  podcast_id uuid PRIMARY KEY REFERENCES public.podcasts(id) ON DELETE CASCADE,
  tier text NOT NULL CHECK (tier IN ('realtime','standard','paused')),
  rank integer,
  reason text NOT NULL CHECK (reason IN ('nominations','chart','manual','video')),
  transcribe boolean NOT NULL DEFAULT false,
  resolve_video boolean NOT NULL DEFAULT false,
  feed_url text NOT NULL,
  host_family text NOT NULL DEFAULT 'other',
  poll_interval_s integer NOT NULL CHECK (poll_interval_s >= 30),
  next_check_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  etag text,
  last_modified text,
  last_status integer,
  last_checked_at timestamptz,
  last_changed_at timestamptz,
  last_new_episode_at timestamptz,
  consecutive_failures integer NOT NULL DEFAULT 0,
  last_error text,
  websub_hub text,
  websub_topic text,
  websub_lease_until timestamptz,
  diarize text NOT NULL DEFAULT 'auto' CHECK (diarize IN ('auto','always','never')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS update_podcast_tracking_updated_at ON public.podcast_tracking;
CREATE TRIGGER update_podcast_tracking_updated_at
  BEFORE UPDATE ON public.podcast_tracking
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.podcast_tracking ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.podcast_tracking FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.podcast_tracking TO service_role;

COMMENT ON TABLE public.podcast_tracking IS
  'Podcast index: the one list of watched shows and their poll state. Service-role only.';

ALTER TABLE public.episodes ADD COLUMN IF NOT EXISTS first_seen_at timestamptz;
COMMENT ON COLUMN public.episodes.first_seen_at IS
  'When the podcast index first detected this episode (not the publish date). NULL for rows synced before 2026-10 and for catalog inserts (a show''s first sync, a bulk insert), which are not detections.';

CREATE TABLE IF NOT EXISTS public.service_heartbeats (
  service text PRIMARY KEY,
  beat_at timestamptz NOT NULL DEFAULT now(),
  info jsonb NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.service_heartbeats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_heartbeats FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.service_heartbeats TO service_role;

INSERT INTO public.app_configs (key, value)
VALUES (
  'podcast_index_settings',
  '{"enabled": false, "detection": {"enabled": false, "maxChecksPerMinute": 120, "batchSize": 10, "websub": false}}'
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.podcast_tracking (podcast_id, tier, reason, resolve_video, feed_url, poll_interval_s)
SELECT p.id, 'standard', 'video', true, p.feed_url, 21600
FROM public.podcasts p
WHERE p.episode_watch = true AND p.feed_url IS NOT NULL
ON CONFLICT (podcast_id) DO NOTHING;

ANALYZE public.podcast_tracking;

COMMIT;
