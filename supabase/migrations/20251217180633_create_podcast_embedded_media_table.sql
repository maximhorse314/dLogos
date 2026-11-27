-- Rename podcast_nomination_media table to podcast_embedded_media
-- make podcast_id and x_handle optional
-- add filter boolean fields

BEGIN;

-- Step 1: Rename the table
ALTER TABLE podcast_nomination_media RENAME TO podcast_embedded_media;

-- Step 2: Add filter boolean columns
ALTER TABLE podcast_embedded_media
  ADD COLUMN show_on_podcast boolean NOT NULL DEFAULT false,
  ADD COLUMN show_on_speaker boolean NOT NULL DEFAULT false,
  ADD COLUMN show_on_nomination boolean NOT NULL DEFAULT false;

-- Step 3: Drop the existing unique constraint that requires both fields
ALTER TABLE podcast_embedded_media
  DROP CONSTRAINT IF EXISTS podcast_nomination_media_podcast_handle_asset_unique;

-- Step 4: Make both fields nullable
ALTER TABLE podcast_embedded_media
  ALTER COLUMN podcast_id DROP NOT NULL,
  ALTER COLUMN x_handle DROP NOT NULL;

-- Step 5: Add check constraints to ensure required fields are provided based on boolean flags
-- When show_on_nomination is true, both podcast_id and x_handle must be provided
ALTER TABLE podcast_embedded_media
  ADD CONSTRAINT podcast_embedded_media_nomination_requires_both
  CHECK (NOT show_on_nomination OR (podcast_id IS NOT NULL AND x_handle IS NOT NULL));

-- When show_on_podcast is true, podcast_id must be provided
ALTER TABLE podcast_embedded_media
  ADD CONSTRAINT podcast_embedded_media_podcast_requires_id
  CHECK (NOT show_on_podcast OR podcast_id IS NOT NULL);

-- When show_on_speaker is true, x_handle must be provided
ALTER TABLE podcast_embedded_media
  ADD CONSTRAINT podcast_embedded_media_speaker_requires_handle
  CHECK (NOT show_on_speaker OR x_handle IS NOT NULL);

-- Ensure at least one field is provided (general requirement)
ALTER TABLE podcast_embedded_media
  ADD CONSTRAINT podcast_embedded_media_requires_podcast_or_handle
  CHECK (podcast_id IS NOT NULL OR x_handle IS NOT NULL);

-- Step 6: Drop old indexes
DROP INDEX IF EXISTS idx_podcast_nomination_media_podcast_id;
DROP INDEX IF EXISTS idx_podcast_nomination_media_x_handle;
DROP INDEX IF EXISTS idx_podcast_nomination_media_podcast_x_handle;

-- Step 7: Rename the trigger
DROP TRIGGER IF EXISTS update_podcast_nomination_media_updated_at ON podcast_embedded_media;
CREATE TRIGGER update_podcast_embedded_media_updated_at
  BEFORE UPDATE ON podcast_embedded_media
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

COMMIT;

