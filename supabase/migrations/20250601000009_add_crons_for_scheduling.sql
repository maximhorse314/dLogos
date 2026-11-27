-- Enable the pg_cron extension if not already enabled
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Enable the pg_net extension for HTTP requests
-- CREATE EXTENSION IF NOT EXISTS pg_net;

-- Add a cron job to call the email-sender edge function every minute
SELECT cron.schedule(
  'email_sending_job',
  '* * * * *',
  $$
  SELECT
    net.http_post(
      url := format('https://%s.supabase.co/functions/v1/email-sender', (SELECT value FROM app_configs WHERE key = 'project_id')),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{}'::jsonb
    ) as request;
  $$
);

-- Add a comment explaining the cron job
-- COMMENT ON TABLE cron.job IS 'Scheduled jobs managed by pg_cron';
