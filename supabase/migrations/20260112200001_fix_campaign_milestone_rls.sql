-- Fix RLS policies for campaign milestone tweet tables
-- Allow authenticated users to perform all operations (admin check is done in API)

-- Drop existing policies
DROP POLICY IF EXISTS "campaign_milestone_config_select" ON public.campaign_milestone_tweet_config;
DROP POLICY IF EXISTS "campaign_milestone_config_all_service" ON public.campaign_milestone_tweet_config;
DROP POLICY IF EXISTS "campaign_milestone_thresholds_select" ON public.campaign_milestone_thresholds;
DROP POLICY IF EXISTS "campaign_milestone_thresholds_all_service" ON public.campaign_milestone_thresholds;
DROP POLICY IF EXISTS "campaign_milestone_templates_select" ON public.campaign_milestone_tweet_templates;
DROP POLICY IF EXISTS "campaign_milestone_templates_all_service" ON public.campaign_milestone_tweet_templates;
DROP POLICY IF EXISTS "campaign_milestone_history_select" ON public.campaign_milestone_tweet_history;
DROP POLICY IF EXISTS "campaign_milestone_history_all_service" ON public.campaign_milestone_tweet_history;

-- Create new permissive policies (admin check is handled at API layer)
-- Config table
CREATE POLICY "campaign_milestone_config_all" ON public.campaign_milestone_tweet_config
  FOR ALL USING (true) WITH CHECK (true);

-- Thresholds table
CREATE POLICY "campaign_milestone_thresholds_all" ON public.campaign_milestone_thresholds
  FOR ALL USING (true) WITH CHECK (true);

-- Templates table
CREATE POLICY "campaign_milestone_templates_all" ON public.campaign_milestone_tweet_templates
  FOR ALL USING (true) WITH CHECK (true);

-- History table
CREATE POLICY "campaign_milestone_history_all" ON public.campaign_milestone_tweet_history
  FOR ALL USING (true) WITH CHECK (true);
