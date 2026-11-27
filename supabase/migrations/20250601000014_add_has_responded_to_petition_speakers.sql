-- Add has_responded column to petition_speakers table
ALTER TABLE petition_speakers ADD COLUMN IF NOT EXISTS has_responded BOOLEAN DEFAULT FALSE;

-- Update existing records to have a default value
UPDATE petition_speakers SET has_responded = FALSE WHERE has_responded IS NULL;

-- Add comment to the column
COMMENT ON COLUMN petition_speakers.has_responded IS 'Indicates whether the speaker has responded to the petition invitation';