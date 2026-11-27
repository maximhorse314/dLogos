-- Migration: Fix x_profiles references to reserved_profiles
-- The x_profiles table does not exist - it should be reserved_profiles

-- ============================================================================
-- FIX: call_nomination_signature_notifications function
-- Changes: Line 51 FROM x_profiles -> FROM reserved_profiles
--          Line 48 Remove xp.name fallback (reserved_profiles doesn't have name column)
-- ============================================================================

CREATE OR REPLACE FUNCTION call_nomination_signature_notifications()
RETURNS TRIGGER AS $$
DECLARE
  project_id text;
  podcast_data jsonb;
  nominee_data jsonb;
  signature_count integer;
  referrer_name text;
  environment text;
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

  -- Get nominee data (from reserved_profiles - was incorrectly x_profiles)
  SELECT jsonb_build_object(
    'x_handle', NEW.x_handle,
    'first_name', xp.first_name,
    'last_name', xp.last_name
  ) INTO nominee_data
  FROM reserved_profiles xp
  WHERE xp.x_handle = NEW.x_handle;

  -- If no reserved_profile found, use basic info
  IF nominee_data IS NULL THEN
    nominee_data := jsonb_build_object(
      'x_handle', NEW.x_handle,
      'first_name', NULL,
      'last_name', NULL
    );
  END IF;

  -- Get current signature count for this nomination
  SELECT COUNT(*) INTO signature_count
  FROM nomination_signatures ns
  WHERE ns.podcast_id = NEW.podcast_id AND ns.x_handle = NEW.x_handle;

  -- Get referrer name if referrer_code exists
  IF NEW.referrer_code IS NOT NULL THEN
    SELECT CONCAT(ns.first_name, ' ', ns.last_name) INTO referrer_name
    FROM nomination_signatures ns
    WHERE ns.invite_code = NEW.referrer_code
    LIMIT 1;
  END IF;

  -- Build the payload
  DECLARE
    payload jsonb;
  BEGIN
    payload := jsonb_build_object(
      'type', TG_OP,
      'table', TG_TABLE_NAME,
      'schema', TG_TABLE_SCHEMA,
      'record', row_to_json(NEW)::jsonb,
      'podcast_data', podcast_data,
      'nominee_data', nominee_data,
      'signature_count', signature_count,
      'referrer_name', referrer_name,
      'environment', environment
    );

    -- Call Slack notifier function
    PERFORM net.http_post(
      url := format('https://%s.supabase.co/functions/v1/nomination-signatures-slack-notifier', project_id),
      body := payload
    );

    -- Call email sender function
    PERFORM net.http_post(
      url := format('https://%s.supabase.co/functions/v1/nomination-signatures-email-sender', project_id),
      body := payload
    );
  END;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Add comment
COMMENT ON FUNCTION call_nomination_signature_notifications() IS
'Trigger function that sends Slack and email notifications when a nomination signature is created. Fixed to use reserved_profiles instead of non-existent x_profiles table.';
