-- Migration: Add nomination status tracking to podcast_nomination_metadata
-- Allows admins to set nomination status (contacted, scheduled, appeared)
-- with optional link (e.g. episode URL) and note (e.g. who contacted)

ALTER TABLE public.podcast_nomination_metadata
ADD COLUMN IF NOT EXISTS nomination_status TEXT DEFAULT 'accepted'
  CHECK (nomination_status IN ('accepted', 'contacted', 'scheduled', 'appeared')),
ADD COLUMN IF NOT EXISTS status_url TEXT,
ADD COLUMN IF NOT EXISTS status_note TEXT;

COMMENT ON COLUMN public.podcast_nomination_metadata.nomination_status IS
'Current status: accepted (default), contacted, scheduled, or appeared';

COMMENT ON COLUMN public.podcast_nomination_metadata.status_url IS
'Optional URL associated with the status (e.g., episode link for appeared)';

COMMENT ON COLUMN public.podcast_nomination_metadata.status_note IS
'Optional admin note about the status (e.g., "Contacted by Dwarkesh directly")';

CREATE INDEX IF NOT EXISTS idx_podcast_nomination_metadata_status
ON public.podcast_nomination_metadata(nomination_status)
WHERE nomination_status != 'accepted';
