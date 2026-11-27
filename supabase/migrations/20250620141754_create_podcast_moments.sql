-- Create podcast_moments table
CREATE TABLE podcast_moments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES podcasts(taddy_id) ON DELETE CASCADE,
  fan_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  asset_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  why_submitted TEXT,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- Create indexes for better query performance
CREATE INDEX idx_podcast_moments_podcast_id ON podcast_moments(podcast_id);
CREATE INDEX idx_podcast_moments_fan_id ON podcast_moments(fan_id);
CREATE INDEX idx_podcast_moments_status ON podcast_moments(status);

-- Create trigger to automatically update updated_at timestamp
CREATE TRIGGER update_podcast_moments_updated_at
  BEFORE UPDATE ON podcast_moments
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Enable Row Level Security
ALTER TABLE podcast_moments ENABLE ROW LEVEL SECURITY;

-- Create RLS policies
-- Anyone can view approved rows
CREATE POLICY "Anyone can view approved rows" ON podcast_moments
  FOR SELECT
  TO public
  USING (status = 'approved');

-- Authenticated users can view their own pending rows
CREATE POLICY "Authenticated users can view their own pending rows" ON podcast_moments
  FOR SELECT
  TO authenticated
  USING (
    status = 'pending'
    AND 
    fan_id IN (
      SELECT id 
      FROM profiles 
      WHERE supabase_user_id = (SELECT auth.uid()) 
        OR dynamic_user_id = (SELECT auth.jwt()->>'dynamic_user_id')::uuid
    )
  );

-- Authenticated users can create rows linked to their profile
CREATE POLICY "Authenticated users can create their own rows"
ON podcast_moments
FOR INSERT
TO authenticated
WITH CHECK (
  fan_id IN (
    SELECT id 
    FROM profiles 
    WHERE supabase_user_id = (SELECT auth.uid()) 
      OR dynamic_user_id = (SELECT auth.jwt()->>'dynamic_user_id')::uuid
  )
);

-- Authenticated users can update their own rows
CREATE POLICY "Authenticated users can update their own rows" ON podcast_moments
  FOR UPDATE
  TO authenticated
  USING (
    fan_id IN (
      SELECT id 
      FROM profiles 
      WHERE supabase_user_id = (SELECT auth.uid()) 
        OR dynamic_user_id = (SELECT auth.jwt()->>'dynamic_user_id')::uuid
    )
  )
  WITH CHECK (
    fan_id IN (
      SELECT id 
      FROM profiles 
      WHERE supabase_user_id = (SELECT auth.uid()) 
        OR dynamic_user_id = (SELECT auth.jwt()->>'dynamic_user_id')::uuid
    )
  );

-- Authenticated users can delete their own rows
CREATE POLICY "Authenticated users can delete their own rows" ON podcast_moments
  FOR DELETE
  TO authenticated
  USING (
    fan_id IN (
      SELECT id FROM profiles 
      WHERE supabase_user_id = (SELECT auth.uid()) 
        OR dynamic_user_id = (SELECT auth.jwt()->>'dynamic_user_id')::uuid
    )
  );

-- This function calls the Slack notifier function for podcast moments
CREATE OR REPLACE FUNCTION call_podcast_moments_slack_notifier()
RETURNS trigger AS
$$
DECLARE
  profile_data jsonb;
  podcast_title text;
  project_id text;
BEGIN
  -- Get profile data
  SELECT jsonb_build_object(
    'first_name', p.first_name,
    'last_name', p.last_name,
    'email', p.email
  ) INTO profile_data
  FROM profiles p
  WHERE p.id = NEW.fan_id;

  -- Get podcast title
  SELECT p.name INTO podcast_title
  FROM podcasts p
  WHERE p.taddy_id = NEW.podcast_id;

  -- Get project_id from app_configs where key = 'project_id'
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  -- send Slack notification
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/podcast-moments-slack-notifier', project_id),
    body := jsonb_build_object(
      'type', TG_OP,
      'table', TG_TABLE_NAME,
      'schema', TG_TABLE_SCHEMA,
      'record', row_to_json(NEW)::jsonb,
      'podcast_title', podcast_title,
      'profile', profile_data
    )
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger for podcast_moments table inserts
DROP TRIGGER IF EXISTS podcast_moments_slack_notifier_insert ON podcast_moments;
CREATE TRIGGER podcast_moments_slack_notifier_insert
AFTER INSERT ON podcast_moments
FOR EACH ROW EXECUTE FUNCTION call_podcast_moments_slack_notifier();

-- add webhook trigger for email notifications on podcast moments approval
CREATE OR REPLACE FUNCTION call_podcast_moments_email_sender_webhook()
RETURNS trigger AS
$$
DECLARE
  profile_data jsonb;
  podcast_title text;
  project_id text;
BEGIN
  -- Get profile data
  SELECT jsonb_build_object(
    'first_name', p.first_name,
    'last_name', p.last_name,
    'email', p.email
  ) INTO profile_data
  FROM profiles p
  WHERE p.id = NEW.fan_id;

  -- Get podcast title
  SELECT p.name INTO podcast_title
  FROM podcasts p
  WHERE p.taddy_id = NEW.podcast_id;

  -- Get project_id from app_configs where key = 'project_id'
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  -- only send emails for approved moments that were previously pending or rejected
  IF TG_OP = 'UPDATE' AND (OLD.status = 'pending' OR OLD.status = 'rejected') AND NEW.status = 'approved' THEN
    PERFORM net.http_post(
      url := format('https://%s.supabase.co/functions/v1/podcast-moments-email-sender', project_id),
      body := jsonb_build_object(
        'type', TG_OP,
        'table', TG_TABLE_NAME,
        'schema', TG_TABLE_SCHEMA,
        'record', row_to_json(NEW)::jsonb,
        'podcast_title', podcast_title,
        'profile', profile_data
      )
    );
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger for podcast_moments table updates
DROP TRIGGER IF EXISTS podcast_moments_approved_email_update ON podcast_moments;
CREATE TRIGGER podcast_moments_approved_email_update
AFTER UPDATE ON podcast_moments
FOR EACH ROW EXECUTE FUNCTION call_podcast_moments_email_sender_webhook();
