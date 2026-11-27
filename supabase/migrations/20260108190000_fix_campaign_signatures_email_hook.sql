-- Fix: Add headers to the campaign signatures email webhook call
-- The original migration was missing the Content-Type header

CREATE OR REPLACE FUNCTION call_campaign_signatures_email_sender_webhook()
RETURNS TRIGGER AS $$
DECLARE
  campaign_data jsonb;
  campaign_slug text;
  environment_value text;
  project_id_value text;
BEGIN
  -- Get campaign data including slug
  SELECT jsonb_build_object(
    'slug', c.slug,
    'title', c.title,
    'gofundme_url', c.gofundme_url,
    'topics', c.topics
  ), c.slug INTO campaign_data, campaign_slug
  FROM campaigns c
  WHERE c.id = NEW.campaign_id;

  -- Only send email for justice-for-renee campaign
  IF campaign_slug IS NULL OR campaign_slug != 'justice-for-renee' THEN
    RETURN NEW;
  END IF;

  -- Get environment from app_configs
  SELECT value INTO environment_value
  FROM app_configs
  WHERE key = 'environment';

  -- Get project_id from app_configs
  SELECT value INTO project_id_value
  FROM app_configs
  WHERE key = 'project_id';

  -- Only proceed if we have the required config
  IF project_id_value IS NULL OR project_id_value = '' THEN
    RAISE WARNING 'project_id not found in app_configs, skipping email';
    RETURN NEW;
  END IF;

  -- Call the edge function with proper headers
  PERFORM
    net.http_post(
      url := format('https://%s.supabase.co/functions/v1/campaign-signatures-email-sender', project_id_value),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := jsonb_build_object(
        'type', TG_OP,
        'table', TG_TABLE_NAME,
        'schema', TG_TABLE_SCHEMA,
        'record', row_to_json(NEW)::jsonb,
        'campaign_data', campaign_data,
        'environment', COALESCE(environment_value, 'production')
      )
    );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
