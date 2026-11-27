-- Migration: Add metadata columns to nomination_signatures
-- These fields exist in podcast_nomination_votes but were not in nomination_signatures
-- Required for preserving full vote data during migration

-- ============================================================================
-- PART 1: ADD METADATA COLUMNS
-- ============================================================================

-- Field category (Bio, History, Econ, Math, Physics, AI, Other)
ALTER TABLE nomination_signatures
ADD COLUMN IF NOT EXISTS field TEXT;

-- Warm connection fields
ALTER TABLE nomination_signatures
ADD COLUMN IF NOT EXISTS has_warm_connection BOOLEAN DEFAULT false;

ALTER TABLE nomination_signatures
ADD COLUMN IF NOT EXISTS warm_connection_details TEXT;

-- Source tracking (app vs x vs migrated)
ALTER TABLE nomination_signatures
ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'app';

-- Content and image URLs (for X-sourced votes)
ALTER TABLE nomination_signatures
ADD COLUMN IF NOT EXISTS content_url TEXT;

ALTER TABLE nomination_signatures
ADD COLUMN IF NOT EXISTS image_url TEXT;

-- ============================================================================
-- PART 2: ADD CONSTRAINTS
-- ============================================================================

-- Check constraint for valid field values (matching votes table)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'valid_signature_field'
  ) THEN
    ALTER TABLE nomination_signatures
    ADD CONSTRAINT valid_signature_field CHECK (
      field IS NULL OR field IN ('Bio', 'History', 'Econ', 'Math', 'Physics', 'AI', 'Other')
    );
  END IF;
END $$;

-- Check constraint for valid source values
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'valid_signature_source'
  ) THEN
    ALTER TABLE nomination_signatures
    ADD CONSTRAINT valid_signature_source CHECK (
      source IS NULL OR source IN ('app', 'x', 'migrated')
    );
  END IF;
END $$;

-- ============================================================================
-- PART 3: ADD INDEXES
-- ============================================================================

-- Index for field filtering (useful for field-based queries)
CREATE INDEX IF NOT EXISTS idx_nomination_signatures_field
ON nomination_signatures(field) WHERE field IS NOT NULL;

-- Index for warm connections
CREATE INDEX IF NOT EXISTS idx_nomination_signatures_warm_connection
ON nomination_signatures(podcast_id, has_warm_connection)
WHERE has_warm_connection = true;

-- ============================================================================
-- PART 4: ADD COLUMN COMMENTS
-- ============================================================================

COMMENT ON COLUMN nomination_signatures.field IS
'Category/field of expertise: Bio, History, Econ, Math, Physics, AI, Other';

COMMENT ON COLUMN nomination_signatures.has_warm_connection IS
'Signer has a personal connection to the nominee and is willing to make an introduction';

COMMENT ON COLUMN nomination_signatures.warm_connection_details IS
'Details about how the signer knows the nominee and can facilitate an intro';

COMMENT ON COLUMN nomination_signatures.source IS
'Source of the signature: app (signed via web), x (imported from Twitter), migrated (from old votes)';

COMMENT ON COLUMN nomination_signatures.content_url IS
'URL to source content (e.g., tweet URL for X-sourced signatures)';

COMMENT ON COLUMN nomination_signatures.image_url IS
'Image URL associated with the signature (e.g., from X post)';
