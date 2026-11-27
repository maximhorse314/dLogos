-- Migration: Create topic_shares table for tracking topic share actions
-- Description: Tracks share actions for topics/questions with deduplication per user per topic per platform

--------------------------------------------------------------------------------
-- TABLE: topic_shares
-- Description: Stores share actions for topics/questions (deduplicated)
--------------------------------------------------------------------------------
CREATE TABLE public.topic_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  sharer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('x', 'facebook', 'whatsapp', 'telegram', 'text', 'native', 'copy_link')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,

  -- Unique constraint: one share per user per topic per platform
  UNIQUE(topic_id, sharer_id, platform)
);

-- Add comments
COMMENT ON TABLE public.topic_shares IS 'Tracks share actions for topics/questions with deduplication per user per topic per platform';
COMMENT ON COLUMN public.topic_shares.topic_id IS 'The topic that was shared';
COMMENT ON COLUMN public.topic_shares.sharer_id IS 'The user who performed the share action';
COMMENT ON COLUMN public.topic_shares.platform IS 'The platform used for sharing: x, facebook, whatsapp, telegram, text, native, copy_link';

--------------------------------------------------------------------------------
-- INDEXES
--------------------------------------------------------------------------------
CREATE INDEX idx_topic_shares_topic_id ON public.topic_shares USING btree (topic_id);
CREATE INDEX idx_topic_shares_sharer_id ON public.topic_shares USING btree (sharer_id);
CREATE INDEX idx_topic_shares_platform ON public.topic_shares USING btree (platform);
CREATE INDEX idx_topic_shares_created_at ON public.topic_shares USING btree (created_at DESC);

--------------------------------------------------------------------------------
-- ROW LEVEL SECURITY (RLS) POLICIES
--------------------------------------------------------------------------------
ALTER TABLE public.topic_shares ENABLE ROW LEVEL SECURITY;

-- Anyone can view shares (for count display)
CREATE POLICY "Anyone can view topic shares"
  ON public.topic_shares FOR SELECT
  USING (true);

-- Authenticated users can create shares
CREATE POLICY "Authenticated users can create topic shares"
  ON public.topic_shares FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND sharer_id IN (
      SELECT id FROM public.profiles
      WHERE supabase_user_id = auth.uid()
         OR dynamic_user_id::text = (auth.jwt() ->> 'dynamic_user_id')
    )
  );

--------------------------------------------------------------------------------
-- RPC FUNCTION: get_topic_shares_count
-- Description: Get count of shares for a topic, optionally filtered by platform
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION get_topic_shares_count(
  p_topic_id UUID DEFAULT NULL,
  p_sharer_id UUID DEFAULT NULL,
  p_platform TEXT DEFAULT NULL,
  p_days INTEGER DEFAULT NULL
)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  result_count BIGINT;
  date_filter TIMESTAMP WITH TIME ZONE;
BEGIN
  -- Calculate date filter if days provided
  IF p_days IS NOT NULL THEN
    date_filter := NOW() - (p_days || ' days')::INTERVAL;
  END IF;

  SELECT COUNT(DISTINCT id) INTO result_count
  FROM public.topic_shares
  WHERE
    (p_topic_id IS NULL OR topic_id = p_topic_id)
    AND (p_sharer_id IS NULL OR sharer_id = p_sharer_id)
    AND (p_platform IS NULL OR platform = p_platform)
    AND (date_filter IS NULL OR created_at >= date_filter);

  RETURN COALESCE(result_count, 0);
END;
$$;

COMMENT ON FUNCTION get_topic_shares_count IS 'Get count of shares for a topic with optional filters for topic, sharer, platform, and time period';
