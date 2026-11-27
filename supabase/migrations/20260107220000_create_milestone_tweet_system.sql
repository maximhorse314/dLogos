-- Create milestone tweet system tables
-- This system auto-tweets from @dlogosxyz when nominations hit configurable milestones

-- 1. Global configuration table (singleton pattern)
CREATE TABLE IF NOT EXISTS public.milestone_tweet_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enabled BOOLEAN NOT NULL DEFAULT false,
  test_mode BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure only one config row exists
CREATE UNIQUE INDEX IF NOT EXISTS idx_milestone_tweet_config_singleton
ON public.milestone_tweet_config ((true));

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_milestone_tweet_config_updated_at ON public.milestone_tweet_config;
CREATE TRIGGER update_milestone_tweet_config_updated_at
  BEFORE UPDATE ON public.milestone_tweet_config
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Insert default config (disabled by default, test mode on for safety)
INSERT INTO public.milestone_tweet_config (enabled, test_mode)
VALUES (false, true)
ON CONFLICT DO NOTHING;

COMMENT ON TABLE public.milestone_tweet_config IS
'Global configuration for the milestone tweet system. Only one row allowed.';


-- 2. Milestone thresholds table (configurable vote counts that trigger tweets)
CREATE TABLE IF NOT EXISTS public.milestone_thresholds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vote_count INTEGER NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT milestone_thresholds_vote_count_unique UNIQUE (vote_count)
);

-- Index for fast lookup
CREATE INDEX IF NOT EXISTS idx_milestone_thresholds_vote_count
ON public.milestone_thresholds(vote_count);

CREATE INDEX IF NOT EXISTS idx_milestone_thresholds_enabled
ON public.milestone_thresholds(enabled) WHERE enabled = true;

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_milestone_thresholds_updated_at ON public.milestone_thresholds;
CREATE TRIGGER update_milestone_thresholds_updated_at
  BEFORE UPDATE ON public.milestone_thresholds
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Seed default milestones
INSERT INTO public.milestone_thresholds (vote_count) VALUES
  (5), (10), (15), (20), (30), (40), (50), (75), (100), (150), (200), (300), (500), (1000)
ON CONFLICT (vote_count) DO NOTHING;

COMMENT ON TABLE public.milestone_thresholds IS
'Configurable milestone vote counts that trigger automated tweets.';


-- 3. Tweet templates table (customizable tweet messages)
CREATE TABLE IF NOT EXISTS public.milestone_tweet_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  template TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT false,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_milestone_tweet_templates_updated_at ON public.milestone_tweet_templates;
CREATE TRIGGER update_milestone_tweet_templates_updated_at
  BEFORE UPDATE ON public.milestone_tweet_templates
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Seed default templates
-- Template variables: {{guest_handle}}, {{vote_count}}, {{podcast_name}}, {{link}}
INSERT INTO public.milestone_tweet_templates (name, template, is_default) VALUES
  ('Default', '{{guest_handle}} just hit {{vote_count}} nominations for {{podcast_name}}! Join the movement: {{link}}', true),
  ('Celebratory', 'Milestone reached! {{guest_handle}} now has {{vote_count}} supporters wanting them on {{podcast_name}}! Add your voice: {{link}}', false),
  ('Urgent', '{{vote_count}} people want {{guest_handle}} on {{podcast_name}}! The momentum is building: {{link}}', false)
ON CONFLICT DO NOTHING;

COMMENT ON TABLE public.milestone_tweet_templates IS
'Tweet templates with variable placeholders. Variables: {{guest_handle}}, {{vote_count}}, {{podcast_name}}, {{link}}';


-- 4. Tweet history table (audit log + duplicate prevention)
CREATE TABLE IF NOT EXISTS public.milestone_tweet_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  vote_count INTEGER NOT NULL,
  milestone_threshold INTEGER NOT NULL,
  template_id UUID REFERENCES public.milestone_tweet_templates(id) ON DELETE SET NULL,
  tweet_content TEXT NOT NULL,
  tweet_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending', 'sent', 'failed', 'test_mode')),
  error_message TEXT,
  is_test BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast lookup
CREATE INDEX IF NOT EXISTS idx_milestone_tweet_history_podcast_x_handle
ON public.milestone_tweet_history(podcast_id, x_handle);

CREATE INDEX IF NOT EXISTS idx_milestone_tweet_history_status
ON public.milestone_tweet_history(status);

CREATE INDEX IF NOT EXISTS idx_milestone_tweet_history_created
ON public.milestone_tweet_history(created_at DESC);

-- Unique constraint to prevent duplicate tweets for same nomination + milestone
-- Only applies to successful tweets (sent or test_mode)
CREATE UNIQUE INDEX IF NOT EXISTS idx_milestone_tweet_history_unique_milestone
ON public.milestone_tweet_history(podcast_id, x_handle, milestone_threshold)
WHERE status IN ('sent', 'test_mode');

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_milestone_tweet_history_updated_at ON public.milestone_tweet_history;
CREATE TRIGGER update_milestone_tweet_history_updated_at
  BEFORE UPDATE ON public.milestone_tweet_history
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

COMMENT ON TABLE public.milestone_tweet_history IS
'Audit log of all milestone tweet attempts. Used for tracking and duplicate prevention.';

COMMENT ON COLUMN public.milestone_tweet_history.tweet_id IS
'Twitter API response ID for successfully posted tweets';

COMMENT ON COLUMN public.milestone_tweet_history.status IS
'Tweet status: pending (queued), sent (success), failed (error), test_mode (logged only)';
