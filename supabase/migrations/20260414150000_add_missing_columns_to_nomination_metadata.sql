-- Add columns to podcast_nomination_metadata that were missing from production.
-- These were previously applied to dev/staging but never pushed to production.

ALTER TABLE public.podcast_nomination_metadata
ADD COLUMN IF NOT EXISTS hook TEXT,
ADD COLUMN IF NOT EXISTS sources JSONB DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS page_config JSONB;

COMMENT ON COLUMN public.podcast_nomination_metadata.hook IS
'Headline pitch for the nomination (1-2 sentences)';

COMMENT ON COLUMN public.podcast_nomination_metadata.sources IS
'Array of source citations: [{"title": "...", "url": "...", "source": "NBC News"}]';

COMMENT ON COLUMN public.podcast_nomination_metadata.page_config IS
'JSON config for nomination page section visibility and ordering';