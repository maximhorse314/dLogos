-- Create podcast_nomination_metadata table
-- This table stores metadata for podcast nominations (unique podcast_id + x_handle combinations)
-- Only admins can insert/update the metadata
CREATE TABLE IF NOT EXISTS public.podcast_nomination_metadata (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  why_this_matters TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT podcast_nomination_metadata_podcast_x_handle_unique UNIQUE (podcast_id, x_handle)
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_podcast_nomination_metadata_podcast_id 
ON public.podcast_nomination_metadata(podcast_id);

CREATE INDEX IF NOT EXISTS idx_podcast_nomination_metadata_x_handle 
ON public.podcast_nomination_metadata(x_handle);

CREATE INDEX IF NOT EXISTS idx_podcast_nomination_metadata_podcast_x_handle 
ON public.podcast_nomination_metadata(podcast_id, x_handle);

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_podcast_nomination_metadata_updated_at ON public.podcast_nomination_metadata;
CREATE TRIGGER update_podcast_nomination_metadata_updated_at
  BEFORE UPDATE ON public.podcast_nomination_metadata
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Add comments to document the table
COMMENT ON TABLE public.podcast_nomination_metadata IS 
'Metadata for podcast nominations. Each row represents metadata for a unique (podcast_id, x_handle) nomination.';

COMMENT ON COLUMN public.podcast_nomination_metadata.podcast_id IS 
'The podcast being nominated for';

COMMENT ON COLUMN public.podcast_nomination_metadata.x_handle IS 
'The Twitter/X handle of the guest being nominated';

COMMENT ON COLUMN public.podcast_nomination_metadata.why_this_matters IS 
'Admin-curated explanation of why this nomination matters';

