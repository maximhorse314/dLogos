CREATE OR REPLACE FUNCTION call_signatures_email_sender_webhook()
RETURNS TRIGGER AS $$
DECLARE
  profile_data jsonb;
  petition_title text;
  project_id text;
BEGIN
  SELECT jsonb_build_object(
    'supabase_user_id', p.supabase_user_id,
    'first_name', p.first_name,
    'email', p.email
  ) INTO profile_data
  FROM profiles p
  WHERE p.id = NEW.signer_id;
  
  SELECT p.title INTO petition_title
  FROM petitions p
  WHERE p.id = NEW.petition_id;
  
  -- Get project_id from app_configs where key = 'project_id'
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';
  
  PERFORM
    net.http_post(
      url := format('https://%s.supabase.co/functions/v1/signatures-email-sender', project_id),
      body := jsonb_build_object(
        'type', TG_OP,
        'table', TG_TABLE_NAME,
        'schema', TG_TABLE_SCHEMA,
        'petition_id', NEW.petition_id,
        'petition_title', petition_title,
        'profile', profile_data
      )
    );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
