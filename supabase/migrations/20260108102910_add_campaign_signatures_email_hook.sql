-- Creates a trigger that fires on new campaign signatures to send email notifications
-- Only sends for the ice-shooting campaign (checked in both trigger and edge function)
-- Trigger name: campaign_signatures_email_send_hook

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

  -- Only send email for ice-shooting campaign
  IF campaign_slug IS NULL OR campaign_slug != 'ice-shooting' THEN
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

  -- Call the edge function
  PERFORM
    net.http_post(
      url := format('https://%s.supabase.co/functions/v1/campaign-signatures-email-sender', project_id_value),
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

-- Create the trigger on the campaign_signatures table
CREATE TRIGGER campaign_signatures_email_send_hook
AFTER INSERT ON public.campaign_signatures
FOR EACH ROW
EXECUTE FUNCTION public.call_campaign_signatures_email_sender_webhook();

-- Grant permissions to the function
GRANT EXECUTE ON FUNCTION public.call_campaign_signatures_email_sender_webhook() TO authenticated;
GRANT EXECUTE ON FUNCTION public.call_campaign_signatures_email_sender_webhook() TO service_role;
GRANT EXECUTE ON FUNCTION public.call_campaign_signatures_email_sender_webhook() TO anon;
