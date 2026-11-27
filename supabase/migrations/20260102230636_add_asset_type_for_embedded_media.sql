-- Add asset_type column to podcast_embedded_media table
-- Default value is 'media' for existing records
-- New constraint ensures asset_type is either 'media' or 'link'

BEGIN;

-- Step 1: Add asset_type column
ALTER TABLE podcast_embedded_media
  ADD COLUMN asset_type TEXT;

-- Step 2: Update all existing records to 'media'
UPDATE podcast_embedded_media
  SET asset_type = 'media'
  WHERE asset_type IS NULL;

-- Step 3: Add NOT NULL constraint now that all rows have values
ALTER TABLE podcast_embedded_media
  ALTER COLUMN asset_type SET NOT NULL;

-- Step 4: Set default value for future inserts
ALTER TABLE podcast_embedded_media
  ALTER COLUMN asset_type SET DEFAULT 'media';

-- Step 5: Add check constraint to ensure asset_type is either 'media' or 'link'
ALTER TABLE podcast_embedded_media
  ADD CONSTRAINT podcast_embedded_media_asset_type_check
  CHECK (asset_type IN ('media', 'link'));

COMMIT;