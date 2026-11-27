-- Add field column to podcast_nomination_votes for categorizing nominees
ALTER TABLE podcast_nomination_votes
ADD COLUMN IF NOT EXISTS field TEXT;

-- Add check constraint for valid field values
ALTER TABLE podcast_nomination_votes
ADD CONSTRAINT valid_field CHECK (
  field IS NULL OR field IN ('Bio', 'History', 'Econ', 'Math', 'Physics', 'AI', 'Other')
);

-- Create index for efficient field filtering
CREATE INDEX IF NOT EXISTS idx_podcast_nomination_votes_field
ON podcast_nomination_votes(field) WHERE field IS NOT NULL;
