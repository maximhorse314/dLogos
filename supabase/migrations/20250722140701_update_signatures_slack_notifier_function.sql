-- Update the call_signatures_slack_notifier function to include slug and environment checks
CREATE OR REPLACE FUNCTION call_signatures_slack_notifier()
RETURNS TRIGGER AS $$
DECLARE
  profile_data jsonb;
  petition_title text;
  petition_slug text;
  environment_value text;
  project_id_value text;
BEGIN
  -- Get the environment from app_configs
  SELECT value INTO environment_value
  FROM app_configs
  WHERE key = 'environment';
  
  -- Only proceed if environment is production or testnet
  IF environment_value IS NULL OR (environment_value != 'production' AND environment_value != 'testnet') THEN
    RETURN NEW;
  END IF;

  -- Get the project_id from app_configs
  SELECT value INTO project_id_value
  FROM app_configs
  WHERE key = 'project_id';
  
  -- Only proceed if project_id exists and is not empty
  IF project_id_value IS NULL OR project_id_value = '' THEN
    RETURN NEW;
  END IF;

  -- Get just the required profile fields related to this signature
  SELECT jsonb_build_object(
    'first_name', p.first_name,
    'last_name', p.last_name,
    'email', p.email,
    'wallet_address', p.wallet_address
  ) INTO profile_data
  FROM profiles p
  WHERE p.id = NEW.signer_id;
  
  -- Get petition title and slug
  SELECT p.title, p.slug INTO petition_title, petition_slug
  FROM petitions p
  WHERE p.id = NEW.petition_id;
  
  PERFORM
    net.http_post(
      url := 'https://' || project_id_value || '.supabase.co/functions/v1/signatures-slack-notifier',
      body := jsonb_build_object(
        'type', TG_OP,
        'table', TG_TABLE_NAME,
        'schema', TG_TABLE_SCHEMA,
        'record', row_to_json(NEW)::jsonb,
        'petition_title', petition_title,
        'petition_slug', petition_slug,
        'profile', profile_data,
        'environment', environment_value
      )
    );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
