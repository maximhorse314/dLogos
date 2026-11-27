-- Function to call signatures-slack-notifier on petition signature inserts
CREATE OR REPLACE FUNCTION call_signatures_slack_notifier()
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
      url := format('https://%s.supabase.co/functions/v1/signatures-slack-notifier', project_id),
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
DROP TRIGGER IF EXISTS signatures_slack_notifier_hook ON petition_signatures;
CREATE TRIGGER signatures_slack_notifier_hook
  AFTER INSERT OR UPDATE ON petition_signatures
  FOR EACH ROW
  EXECUTE FUNCTION call_signatures_slack_notifier();
