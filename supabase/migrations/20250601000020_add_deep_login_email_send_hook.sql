CREATE OR REPLACE FUNCTION call_deep_login_email_sender_webhook()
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
      url := format('https://%s.supabase.co/functions/v1/deep-login-email-sender', project_id),
      body := jsonb_build_object(
        'type', TG_OP,
        'table', TG_TABLE_NAME,
        'schema', TG_TABLE_SCHEMA,
        'record', jsonb_build_object(
          'first_name', NEW.first_name,
          'email', NEW.email
        )
      )
    );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER profiles_deep_login_insert_hook
AFTER INSERT ON public.profiles
FOR EACH ROW
WHEN (NEW.supabase_user_id IS NOT NULL)
EXECUTE FUNCTION public.call_deep_login_email_sender_webhook();

CREATE TRIGGER profiles_deep_login_update_hook
AFTER UPDATE ON public.profiles
FOR EACH ROW
WHEN (OLD.supabase_user_id IS NULL AND NEW.supabase_user_id IS NOT NULL)
EXECUTE FUNCTION public.call_deep_login_email_sender_webhook();

-- Grant permissions to the function
GRANT EXECUTE ON FUNCTION public.call_deep_login_email_sender_webhook() TO authenticated;
GRANT EXECUTE ON FUNCTION public.call_deep_login_email_sender_webhook() TO service_role;
GRANT EXECUTE ON FUNCTION public.call_deep_login_email_sender_webhook() TO anon;
