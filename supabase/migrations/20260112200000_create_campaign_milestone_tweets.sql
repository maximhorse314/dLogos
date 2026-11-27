-- Create campaign milestone tweet system tables
-- This system auto-tweets from @dlogosxyz when campaign signatures hit configurable milestones

-- 1. Global configuration table for campaigns (singleton pattern)
CREATE TABLE IF NOT EXISTS public.campaign_milestone_tweet_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enabled BOOLEAN NOT NULL DEFAULT false,
  test_mode BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure only one config row exists
CREATE UNIQUE INDEX IF NOT EXISTS idx_campaign_milestone_tweet_config_singleton
ON public.campaign_milestone_tweet_config ((true));

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_campaign_milestone_tweet_config_updated_at ON public.campaign_milestone_tweet_config;
CREATE TRIGGER update_campaign_milestone_tweet_config_updated_at
  BEFORE UPDATE ON public.campaign_milestone_tweet_config
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Insert default config (disabled by default, test mode on for safety)
INSERT INTO public.campaign_milestone_tweet_config (enabled, test_mode)
VALUES (false, true)
ON CONFLICT DO NOTHING;

COMMENT ON TABLE public.campaign_milestone_tweet_config IS
'Global configuration for the campaign milestone tweet system. Only one row allowed.';


-- 2. Milestone thresholds table for campaigns (configurable signature counts that trigger tweets)
CREATE TABLE IF NOT EXISTS public.campaign_milestone_thresholds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  signature_count INTEGER NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT campaign_milestone_thresholds_signature_count_unique UNIQUE (signature_count)
);

-- Index for fast lookup
CREATE INDEX IF NOT EXISTS idx_campaign_milestone_thresholds_signature_count
ON public.campaign_milestone_thresholds(signature_count);

CREATE INDEX IF NOT EXISTS idx_campaign_milestone_thresholds_enabled
ON public.campaign_milestone_thresholds(enabled) WHERE enabled = true;

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_campaign_milestone_thresholds_updated_at ON public.campaign_milestone_thresholds;
CREATE TRIGGER update_campaign_milestone_thresholds_updated_at
  BEFORE UPDATE ON public.campaign_milestone_thresholds
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Seed default milestones for campaigns (higher numbers since campaigns typically get more signatures)
INSERT INTO public.campaign_milestone_thresholds (signature_count) VALUES
  (50), (100), (250), (500), (750), (1000), (1500), (2000), (2500), (5000), (7500), (10000)
ON CONFLICT (signature_count) DO NOTHING;

COMMENT ON TABLE public.campaign_milestone_thresholds IS
'Configurable milestone signature counts that trigger automated tweets for campaigns.';


-- 3. Tweet templates table for campaigns (customizable tweet messages)
CREATE TABLE IF NOT EXISTS public.campaign_milestone_tweet_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  template TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT false,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_campaign_milestone_tweet_templates_updated_at ON public.campaign_milestone_tweet_templates;
CREATE TRIGGER update_campaign_milestone_tweet_templates_updated_at
  BEFORE UPDATE ON public.campaign_milestone_tweet_templates
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Seed default templates for campaigns
-- Template variables: {{campaign_title}}, {{signature_count}}, {{link}}
INSERT INTO public.campaign_milestone_tweet_templates (name, template, is_default) VALUES
  ('Default', '{{signature_count}} people have signed "{{campaign_title}}"

The movement is growing. Add your name: {{link}}', true),
  ('Milestone Celebration', 'MILESTONE: {{signature_count}} signatures for "{{campaign_title}}"!

Join the movement demanding this conversation: {{link}}', false),
  ('Urgent Call', '{{signature_count}} voices and counting.

"{{campaign_title}}" is building momentum. Stand with them: {{link}}', false)
ON CONFLICT DO NOTHING;

COMMENT ON TABLE public.campaign_milestone_tweet_templates IS
'Tweet templates for campaigns with variable placeholders. Variables: {{campaign_title}}, {{signature_count}}, {{link}}';


-- 4. Tweet history table for campaigns (audit log + duplicate prevention)
CREATE TABLE IF NOT EXISTS public.campaign_milestone_tweet_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  signature_count INTEGER NOT NULL,
  milestone_threshold INTEGER NOT NULL,
  template_id UUID REFERENCES public.campaign_milestone_tweet_templates(id) ON DELETE SET NULL,
  tweet_content TEXT NOT NULL,
  tweet_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending', 'sent', 'failed', 'test_mode')),
  error_message TEXT,
  is_test BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast lookup
CREATE INDEX IF NOT EXISTS idx_campaign_milestone_tweet_history_campaign
ON public.campaign_milestone_tweet_history(campaign_id);

CREATE INDEX IF NOT EXISTS idx_campaign_milestone_tweet_history_status
ON public.campaign_milestone_tweet_history(status);

CREATE INDEX IF NOT EXISTS idx_campaign_milestone_tweet_history_created
ON public.campaign_milestone_tweet_history(created_at DESC);

-- Unique constraint to prevent duplicate tweets for same campaign + milestone
-- Only applies to successful tweets (sent or test_mode)
CREATE UNIQUE INDEX IF NOT EXISTS idx_campaign_milestone_tweet_history_unique_milestone
ON public.campaign_milestone_tweet_history(campaign_id, milestone_threshold)
WHERE status IN ('sent', 'test_mode');

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_campaign_milestone_tweet_history_updated_at ON public.campaign_milestone_tweet_history;
CREATE TRIGGER update_campaign_milestone_tweet_history_updated_at
  BEFORE UPDATE ON public.campaign_milestone_tweet_history
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

COMMENT ON TABLE public.campaign_milestone_tweet_history IS
'Audit log of all campaign milestone tweet attempts. Used for tracking and duplicate prevention.';

COMMENT ON COLUMN public.campaign_milestone_tweet_history.tweet_id IS
'Twitter API response ID for successfully posted tweets';

COMMENT ON COLUMN public.campaign_milestone_tweet_history.status IS
'Tweet status: pending (queued), sent (success), failed (error), test_mode (logged only)';


-- 5. RLS Policies (admin only for all tables)
ALTER TABLE public.campaign_milestone_tweet_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_milestone_thresholds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_milestone_tweet_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_milestone_tweet_history ENABLE ROW LEVEL SECURITY;

-- Config: Read for authenticated, write for service role only
CREATE POLICY "campaign_milestone_config_select" ON public.campaign_milestone_tweet_config
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "campaign_milestone_config_all_service" ON public.campaign_milestone_tweet_config
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Thresholds: Read for authenticated, write for service role only
CREATE POLICY "campaign_milestone_thresholds_select" ON public.campaign_milestone_thresholds
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "campaign_milestone_thresholds_all_service" ON public.campaign_milestone_thresholds
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Templates: Read for authenticated, write for service role only
CREATE POLICY "campaign_milestone_templates_select" ON public.campaign_milestone_tweet_templates
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "campaign_milestone_templates_all_service" ON public.campaign_milestone_tweet_templates
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- History: Read for authenticated, write for service role only
CREATE POLICY "campaign_milestone_history_select" ON public.campaign_milestone_tweet_history
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "campaign_milestone_history_all_service" ON public.campaign_milestone_tweet_history
  FOR ALL TO service_role USING (true) WITH CHECK (true);
