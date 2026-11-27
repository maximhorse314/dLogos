-- Create kol_moments table
CREATE TABLE kol_moments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  x_handle TEXT NOT NULL,
  fan_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  asset_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  why_submitted TEXT,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- Create indexes for better query performance
CREATE INDEX idx_kol_moments_x_handle ON kol_moments(x_handle);
CREATE INDEX idx_kol_moments_fan_id ON kol_moments(fan_id);
CREATE INDEX idx_kol_moments_status ON kol_moments(status);

-- Create trigger to automatically update updated_at timestamp
CREATE TRIGGER update_kol_moments_updated_at
  BEFORE UPDATE ON kol_moments
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Enable Row Level Security
ALTER TABLE kol_moments ENABLE ROW LEVEL SECURITY;

-- Create RLS policies
-- Anyone can view approved rows
CREATE POLICY "Anyone can view approved rows" ON kol_moments
  FOR SELECT
  TO public
  USING (status = 'approved');

-- Authenticated users can view their own pending rows
CREATE POLICY "Authenticated users can view their own pending rows" ON kol_moments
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
ON kol_moments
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
CREATE POLICY "Authenticated users can update their own rows" ON kol_moments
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
CREATE POLICY "Authenticated users can delete their own rows" ON kol_moments
  FOR DELETE
  TO authenticated
  USING (
    fan_id IN (
      SELECT id FROM profiles 
      WHERE supabase_user_id = (SELECT auth.uid()) 
        OR dynamic_user_id = (SELECT auth.jwt()->>'dynamic_user_id')::uuid
    )
  );

-- This function calls the Slack notifier function for kol moments
CREATE OR REPLACE FUNCTION call_kol_moments_slack_notifier()
RETURNS trigger AS
$$
DECLARE
  profile_data jsonb;
  kol_name text;
  project_id text;
BEGIN
  -- Get profile data (fan who submitted the moment)
  SELECT jsonb_build_object(
    'first_name', p.first_name,
    'last_name', p.last_name,
    'email', p.email
  ) INTO profile_data
  FROM profiles p
  WHERE p.id = NEW.fan_id;

  -- Get KOL name from profiles table first, then reserved_profiles if not found
  SELECT CONCAT(p.first_name, ' ', p.last_name) INTO kol_name
  FROM profiles p
  WHERE p.x_handle = NEW.x_handle;
  
  -- If not found in profiles, try reserved_profiles
  IF kol_name IS NULL THEN
    SELECT CONCAT(rp.first_name, ' ', rp.last_name) INTO kol_name
    FROM reserved_profiles rp
    WHERE rp.x_handle = NEW.x_handle;
  END IF;

  -- Get project_id from app_configs where key = 'project_id'
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  -- send Slack notification
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/kol-moments-slack-notifier', project_id),
    body := jsonb_build_object(
      'type', TG_OP,
      'table', TG_TABLE_NAME,
      'schema', TG_TABLE_SCHEMA,
      'record', row_to_json(NEW)::jsonb,
      'kol_name', kol_name,
      'profile', profile_data
    )
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- add webhook trigger for email notifications on kol moments approval
CREATE OR REPLACE FUNCTION call_kol_moments_email_sender_webhook()
RETURNS trigger AS
$$
DECLARE
  fan_data jsonb;
  kol_data jsonb;
  project_id text;
  environment_value text;
BEGIN
  -- Get fan data
  SELECT jsonb_build_object(
    'first_name', p.first_name,
    'last_name', p.last_name,
    'email', p.email
  ) INTO fan_data
  FROM profiles p
  WHERE p.id = NEW.fan_id;

  -- Get KOL data from profiles table first, then reserved_profiles if not found
  SELECT jsonb_build_object(
    'id', p.id,
    'first_name', p.first_name,
    'last_name', p.last_name,
    'x_handle', p.x_handle
  ) INTO kol_data
  FROM profiles p
  WHERE p.x_handle = NEW.x_handle;
  
  -- If not found in profiles, try reserved_profiles
  IF kol_data IS NULL THEN
    SELECT jsonb_build_object(
      'id', NULL,
      'first_name', rp.first_name,
      'last_name', rp.last_name,
      'x_handle', rp.x_handle
    ) INTO kol_data
    FROM reserved_profiles rp
    WHERE rp.x_handle = NEW.x_handle;
  END IF;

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
      url := format('https://%s.supabase.co/functions/v1/kol-moments-email-sender', project_id),
      body := jsonb_build_object(
        'type', TG_OP,
        'table', TG_TABLE_NAME,
        'schema', TG_TABLE_SCHEMA,
        'record', row_to_json(NEW)::jsonb,
        'fan_data', fan_data,
        'kol_data', kol_data,
        'environment', environment_value
      )
    );
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger for kol_moments table inserts
DROP TRIGGER IF EXISTS kol_moments_slack_notifier_insert ON kol_moments;
CREATE TRIGGER kol_moments_slack_notifier_insert
AFTER INSERT ON kol_moments
FOR EACH ROW EXECUTE FUNCTION call_kol_moments_slack_notifier();

-- Trigger for kol_moments table updates
DROP TRIGGER IF EXISTS kol_moments_approved_email_update ON kol_moments;
CREATE TRIGGER kol_moments_approved_email_update
AFTER UPDATE ON kol_moments
FOR EACH ROW EXECUTE FUNCTION call_kol_moments_email_sender_webhook();
