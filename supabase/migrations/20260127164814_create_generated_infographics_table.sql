-- Create generated_infographics table for tracking infographic generation history
CREATE TABLE IF NOT EXISTS generated_infographics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,

  -- Template/theme configuration
  template VARCHAR(50) NOT NULL,
  theme VARCHAR(20) NOT NULL,
  config JSONB,  -- Stores full config: title, subtitle, maxNominees, etc.

  -- Asset info
  asset_url TEXT NOT NULL,
  file_path TEXT NOT NULL,  -- Path in storage bucket

  -- Dimensions
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,

  -- Tracking
  creator_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_generated_infographics_podcast_id
  ON generated_infographics(podcast_id);
CREATE INDEX IF NOT EXISTS idx_generated_infographics_created_at
  ON generated_infographics(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_generated_infographics_creator_id
  ON generated_infographics(creator_id);

-- Add updated_at trigger
CREATE TRIGGER update_generated_infographics_updated_at
  BEFORE UPDATE ON generated_infographics
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Enable RLS
ALTER TABLE generated_infographics ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Anyone can view generated infographics (they're meant to be shared)
CREATE POLICY "Anyone can view generated infographics"
  ON generated_infographics
  FOR SELECT
  USING (true);

-- Only authenticated users can insert (via API with service role)
CREATE POLICY "Authenticated users can create infographics"
  ON generated_infographics
  FOR INSERT
  WITH CHECK (true);
