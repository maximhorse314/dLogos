-- Create podcast_nomination_media table
CREATE TABLE IF NOT EXISTS podcast_nomination_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  asset_url TEXT NOT NULL,
  description TEXT,
  "order" INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected')),
  creator_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  approver_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT podcast_nomination_media_podcast_handle_asset_unique UNIQUE (podcast_id, x_handle, asset_url)
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_podcast_nomination_media_podcast_id ON podcast_nomination_media(podcast_id);
CREATE INDEX IF NOT EXISTS idx_podcast_nomination_media_x_handle ON podcast_nomination_media(x_handle);
CREATE INDEX IF NOT EXISTS idx_podcast_nomination_media_podcast_x_handle ON podcast_nomination_media(podcast_id, x_handle);

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_podcast_nomination_media_updated_at ON podcast_nomination_media;
CREATE TRIGGER update_podcast_nomination_media_updated_at
  BEFORE UPDATE ON podcast_nomination_media
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
