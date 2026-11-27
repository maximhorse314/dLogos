-- Create nomination_videos table if it doesn't exist yet
CREATE TABLE IF NOT EXISTS public.nomination_videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  signature_id UUID REFERENCES nomination_signatures(id) ON DELETE SET NULL,
  mux_upload_id TEXT,
  mux_playback_id TEXT,
  mux_asset_id TEXT,
  duration_seconds INTEGER,
  thumbnail_url TEXT,
  status VARCHAR(50) DEFAULT 'pending',
  moderation_status VARCHAR(50) DEFAULT 'pending',
  rejection_reason TEXT,
  moderated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  moderated_at TIMESTAMPTZ,
  is_featured BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT nomination_videos_status_check
    CHECK (status IN ('pending', 'uploading', 'processing', 'ready', 'error')),
  CONSTRAINT nomination_videos_moderation_check
    CHECK (moderation_status IN ('pending', 'approved', 'rejected'))
);

CREATE INDEX IF NOT EXISTS idx_nomination_videos_podcast_id
ON public.nomination_videos(podcast_id);

-- Add media_type column to distinguish video vs audio-only recordings
ALTER TABLE nomination_videos ADD COLUMN IF NOT EXISTS media_type TEXT DEFAULT 'video';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'nomination_videos_media_type_check'
  ) THEN
    ALTER TABLE nomination_videos ADD CONSTRAINT nomination_videos_media_type_check
      CHECK (media_type IN ('video', 'audio'));
  END IF;
END $$;
