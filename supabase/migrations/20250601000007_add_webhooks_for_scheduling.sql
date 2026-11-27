-- -- Create the net schema if it doesn't exist
-- CREATE SCHEMA IF NOT EXISTS "net";

-- Ensure the http extension is enabled
CREATE EXTENSION IF NOT EXISTS "pg_net";

-- Function to call petitions-schedule-trigger on petition updates
CREATE OR REPLACE FUNCTION call_petition_schedule_webhook()
RETURNS TRIGGER AS $$
DECLARE
  project_id text;
BEGIN
  -- Get project_id from app_configs where key = 'project_id'
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  PERFORM
    net.http_post(
      url := format('https://%s.supabase.co/functions/v1/petitions-schedule-trigger', project_id),
      body := jsonb_build_object(
        'type', TG_OP,
        'table', TG_TABLE_NAME,
        'schema', TG_TABLE_SCHEMA,
        'record', row_to_json(NEW)::jsonb,
        'old_record', row_to_json(OLD)::jsonb
      )
    );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger for petitions table updates
DROP TRIGGER IF EXISTS petitions_schedule_hook ON petitions;
CREATE TRIGGER petitions_schedule_hook
  AFTER UPDATE ON petitions
  FOR EACH ROW
  EXECUTE FUNCTION call_petition_schedule_webhook();

-- Function to call petitions-sign-trigger on petition signature inserts
CREATE OR REPLACE FUNCTION call_petition_sign_webhook()
RETURNS TRIGGER AS $$
DECLARE
  project_id text;
BEGIN
  -- Get project_id from app_configs where key = 'project_id'
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  PERFORM
    net.http_post(
      url := format('https://%s.supabase.co/functions/v1/petitions-sign-trigger', project_id),
      body := jsonb_build_object(
        'type', TG_OP,
        'table', TG_TABLE_NAME,
        'schema', TG_TABLE_SCHEMA,
        'record', row_to_json(NEW)::jsonb
      )
    );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger for petition_signatures table inserts
DROP TRIGGER IF EXISTS petitions_sign_hook ON petition_signatures;
CREATE TRIGGER petitions_sign_hook
  AFTER INSERT ON petition_signatures
  FOR EACH ROW
  EXECUTE FUNCTION call_petition_sign_webhook();
