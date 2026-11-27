-- Add media field to petitions table to store YouTube clips and other embeddable media
-- This field will store an array of media objects with type, url, index for ordering, and metadata

ALTER TABLE petitions 
ADD COLUMN media JSONB DEFAULT '[]'::jsonb;

-- Add constraint to ensure media is always an array
ALTER TABLE petitions 
ADD CONSTRAINT petitions_media_is_array 
CHECK (jsonb_typeof(media) = 'array'); 