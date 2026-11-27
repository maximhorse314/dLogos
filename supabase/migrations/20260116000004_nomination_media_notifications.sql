-- Migration: Nomination Media Notification Triggers
-- Creates triggers to send Slack and email notifications for media submissions and moderation

-- Ensure the pg_net extension is enabled
CREATE EXTENSION IF NOT EXISTS "pg_net";

-- ============================================================================
-- TRIGGER FUNCTION: Call notification edge functions on media events
-- ============================================================================

CREATE OR REPLACE FUNCTION call_nomination_media_notifications()
RETURNS TRIGGER AS $$
DECLARE
  project_id text;
  podcast_data jsonb;
  nominee_data jsonb;
  submitter_data jsonb;
  environment text;
  payload jsonb;
BEGIN
  -- Get project_id from app_configs
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  -- Get environment from app_configs
  SELECT c.value INTO environment
  FROM app_configs c
  WHERE c.key = 'environment';

  -- Default to 'production' if not set
  IF environment IS NULL THEN
    environment := 'production';
  END IF;

  -- Get podcast data
  SELECT jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'slug', p.slug
  ) INTO podcast_data
  FROM podcasts p
  WHERE p.id = NEW.podcast_id;

  -- Get nominee data (from x_profiles)
  SELECT jsonb_build_object(
    'x_handle', NEW.x_handle,
    'first_name', COALESCE(xp.first_name, xp.name),
    'last_name', xp.last_name
  ) INTO nominee_data
  FROM x_profiles xp
  WHERE xp.x_handle = NEW.x_handle;

  -- If no x_profile found, use basic info
  IF nominee_data IS NULL THEN
    nominee_data := jsonb_build_object(
      'x_handle', NEW.x_handle,
      'first_name', NULL,
      'last_name', NULL
    );
  END IF;

  -- Get submitter data if creator_id exists
  IF NEW.creator_id IS NOT NULL THEN
    SELECT jsonb_build_object(
      'email', pr.email,
      'first_name', pr.first_name,
      'last_name', pr.last_name
    ) INTO submitter_data
    FROM profiles pr
    WHERE pr.id = NEW.creator_id;
  ELSE
    submitter_data := NULL;
  END IF;

  -- Build the payload
  payload := jsonb_build_object(
    'type', TG_OP,
    'table', TG_TABLE_NAME,
    'schema', TG_TABLE_SCHEMA,
    'record', row_to_json(NEW)::jsonb,
    'old_record', CASE WHEN TG_OP = 'UPDATE' THEN row_to_json(OLD)::jsonb ELSE NULL END,
    'podcast_data', podcast_data,
    'nominee_data', nominee_data,
    'submitter_data', submitter_data,
    'environment', environment
  );

  -- Call Slack notifier function (for all events)
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/nomination-media-slack-notifier', project_id),
    body := payload
  );

  -- Call email sender function (only for status changes - approval/rejection)
  IF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND (NEW.status = 'approved' OR NEW.status = 'rejected') THEN
    PERFORM net.http_post(
      url := format('https://%s.supabase.co/functions/v1/nomination-media-email-sender', project_id),
      body := payload
    );
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================================
-- TRIGGER: podcast_nomination_media INSERT and UPDATE
-- ============================================================================
--
-- Guarded behind a table-exists check: migration 20251217180633 renames
-- podcast_nomination_media → podcast_embedded_media. On envs where that
-- rename ran first (staging, Supabase Preview branches, fresh local), the
-- table this trigger attaches to no longer exists. No later migration
-- re-attaches this trigger to podcast_embedded_media, so the block is
-- effectively dead everywhere post-rename; the function definition above
-- is kept for historical record.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'podcast_nomination_media'
  ) THEN
    DROP TRIGGER IF EXISTS nomination_media_notification_hook ON podcast_nomination_media;
    CREATE TRIGGER nomination_media_notification_hook
      AFTER INSERT OR UPDATE ON podcast_nomination_media
      FOR EACH ROW
      EXECUTE FUNCTION call_nomination_media_notifications();

    COMMENT ON TRIGGER nomination_media_notification_hook ON podcast_nomination_media IS
    'Calls edge functions to send Slack notification on media events and email on approval/rejection';
  END IF;
END $$;

COMMENT ON FUNCTION call_nomination_media_notifications() IS
'Trigger function that sends Slack and email notifications for nomination media submissions and moderation';
