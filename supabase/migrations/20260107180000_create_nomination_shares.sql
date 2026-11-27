-- Migration: Create nomination_shares table for tracking share actions
-- Description: Tracks share actions for podcast nominations with deduplication per user per nomination per platform

--------------------------------------------------------------------------------
-- TABLE: nomination_shares
-- Description: Stores share actions for podcast nominations (deduplicated)
--------------------------------------------------------------------------------
CREATE TABLE public.nomination_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  sharer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('x', 'facebook', 'whatsapp', 'telegram', 'text', 'native', 'copy_link')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,

  -- Unique constraint: one share per user per nomination per platform
  UNIQUE(podcast_id, x_handle, sharer_id, platform)
);

-- Add comments
COMMENT ON TABLE public.nomination_shares IS 'Tracks share actions for podcast nominations with deduplication per user per nomination per platform';
COMMENT ON COLUMN public.nomination_shares.podcast_id IS 'The podcast for this nomination';
COMMENT ON COLUMN public.nomination_shares.x_handle IS 'The X handle of the nominated guest';
COMMENT ON COLUMN public.nomination_shares.sharer_id IS 'The user who performed the share action';
COMMENT ON COLUMN public.nomination_shares.platform IS 'The platform used for sharing: x, facebook, whatsapp, telegram, text, native, copy_link';

--------------------------------------------------------------------------------
-- INDEXES
--------------------------------------------------------------------------------
CREATE INDEX idx_nomination_shares_podcast_id ON public.nomination_shares USING btree (podcast_id);
CREATE INDEX idx_nomination_shares_x_handle ON public.nomination_shares USING btree (x_handle);
CREATE INDEX idx_nomination_shares_podcast_x_handle ON public.nomination_shares USING btree (podcast_id, x_handle);
CREATE INDEX idx_nomination_shares_sharer_id ON public.nomination_shares USING btree (sharer_id);
CREATE INDEX idx_nomination_shares_platform ON public.nomination_shares USING btree (platform);
CREATE INDEX idx_nomination_shares_created_at ON public.nomination_shares USING btree (created_at DESC);

--------------------------------------------------------------------------------
-- TRIGGER: updated_at
--------------------------------------------------------------------------------
CREATE TRIGGER update_nomination_shares_updated_at
  BEFORE UPDATE ON public.nomination_shares
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

--------------------------------------------------------------------------------
-- ROW LEVEL SECURITY (RLS) POLICIES
--------------------------------------------------------------------------------
ALTER TABLE public.nomination_shares ENABLE ROW LEVEL SECURITY;

-- Anyone can view shares (for count display)
CREATE POLICY "Anyone can view nomination shares"
  ON public.nomination_shares FOR SELECT
  USING (true);

-- Authenticated users can create shares
CREATE POLICY "Authenticated users can create nomination shares"
  ON public.nomination_shares FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND sharer_id IN (
      SELECT id FROM public.profiles
      WHERE supabase_user_id = auth.uid()
         OR dynamic_user_id::text = (auth.jwt() ->> 'dynamic_user_id')
    )
  );

--------------------------------------------------------------------------------
-- RPC FUNCTION: get_nomination_shares_count
-- Description: Get count of shares for a nomination, optionally filtered by platform
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION get_nomination_shares_count(
  p_podcast_id UUID DEFAULT NULL,
  p_x_handle TEXT DEFAULT NULL,
  p_platform TEXT DEFAULT NULL,
  p_sharer_id UUID DEFAULT NULL,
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
  FROM public.nomination_shares
  WHERE
    (p_podcast_id IS NULL OR podcast_id = p_podcast_id)
    AND (p_x_handle IS NULL OR LOWER(x_handle) = LOWER(p_x_handle))
    AND (p_platform IS NULL OR platform = p_platform)
    AND (p_sharer_id IS NULL OR sharer_id = p_sharer_id)
    AND (date_filter IS NULL OR created_at >= date_filter);

  RETURN COALESCE(result_count, 0);
END;
$$;

COMMENT ON FUNCTION get_nomination_shares_count IS 'Get count of shares for a nomination with optional filters for podcast, x_handle, platform, sharer, and time period';
