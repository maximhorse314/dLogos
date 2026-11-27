-- Add custom_title column to podcast_nomination_metadata
-- Allows admins to override the default "Get X on Y" hero title
ALTER TABLE public.podcast_nomination_metadata
ADD COLUMN IF NOT EXISTS custom_title TEXT;

COMMENT ON COLUMN public.podcast_nomination_metadata.custom_title IS
'Admin-curated custom title for the nomination page hero. Falls back to "Get {speaker} on {podcast}" when null.';
