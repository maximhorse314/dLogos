-- Update webhook trigger function for email notifications on podcast moments approval
CREATE OR REPLACE FUNCTION call_podcast_moments_email_sender_webhook()
RETURNS trigger AS
$$
DECLARE
  profile_data jsonb;
  podcast_data jsonb;
  project_id text;
  environment_value text;
BEGIN
  -- Get profile data
  SELECT jsonb_build_object(
    'first_name', p.first_name,
    'last_name', p.last_name,
    'email', p.email
  ) INTO profile_data
  FROM profiles p
  WHERE p.id = NEW.fan_id;

  -- Get podcast data
  SELECT jsonb_build_object(
    'name', p.name,
    'slug', p.slug,
    'image_url', p.image_url
  ) INTO podcast_data
  FROM podcasts p
  WHERE p.taddy_id = NEW.podcast_id;

  -- Get project_id from app_configs where key = 'project_id'
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  -- Get environment from app_configs where key = 'environment'
  SELECT c.value INTO environment_value
  FROM app_configs c
  WHERE c.key = 'environment';

  -- only send emails for approved moments that were previously pending or rejected
  IF TG_OP = 'UPDATE' AND (OLD.status = 'pending' OR OLD.status = 'rejected') AND NEW.status = 'approved' THEN
    PERFORM net.http_post(
      url := format('https://%s.supabase.co/functions/v1/podcast-moments-email-sender', project_id),
      body := jsonb_build_object(
        'type', TG_OP,
        'table', TG_TABLE_NAME,
        'schema', TG_TABLE_SCHEMA,
        'record', row_to_json(NEW)::jsonb,
        'podcast_data', podcast_data,
        'profile', profile_data,
        'environment', environment_value
      )
    );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
