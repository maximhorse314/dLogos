CREATE OR REPLACE FUNCTION call_signatures_slack_notifier()
RETURNS TRIGGER AS $$
DECLARE
  profile_data jsonb;
  petition_title text;
  project_id text;
BEGIN
  -- Get just the required profile fields related to this signature
  SELECT jsonb_build_object(
    'first_name', p.first_name,
    'last_name', p.last_name,
    'email', p.email
  ) INTO profile_data
  FROM profiles p
  WHERE p.id = NEW.signer_id;
  
  -- Get just the petition title
  SELECT p.title INTO petition_title
  FROM petitions p
  WHERE p.id = NEW.petition_id;
  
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
        'record', row_to_json(NEW)::jsonb,
        'petition_title', petition_title,
        'profile', profile_data
      )
    );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop existing trigger
DROP TRIGGER IF EXISTS signatures_slack_notifier_hook ON petition_signatures;

-- Trigger for INSERT operations
CREATE TRIGGER signatures_slack_notifier_insert
  AFTER INSERT ON petition_signatures
  FOR EACH ROW
  EXECUTE FUNCTION call_signatures_slack_notifier();

-- Trigger for UPDATE operations when comment changes
CREATE TRIGGER signatures_slack_notifier_update
  AFTER UPDATE ON petition_signatures
  FOR EACH ROW
  WHEN (OLD.comment IS DISTINCT FROM NEW.comment)
  EXECUTE FUNCTION call_signatures_slack_notifier();
