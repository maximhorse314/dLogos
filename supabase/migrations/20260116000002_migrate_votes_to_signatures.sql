-- Migration: Migrate Existing Votes to Signatures
-- This migration converts existing podcast_nomination_votes to nomination_signatures
-- Must run AFTER 20260116000001_petition_style_nominations.sql

-- ============================================================================
-- PART 1: MIGRATE VOTES TO SIGNATURES
-- ============================================================================

-- Migrate existing podcast_nomination_votes to nomination_signatures
-- Uses profile data (first_name, last_name, email) from voter's profile
-- Only migrates votes where the voter has an email address
INSERT INTO nomination_signatures (
  podcast_id,
  x_handle,
  signer_id,
  first_name,
  last_name,
  email,
  display_name,
  is_public,
  comment,
  invite_code,
  signature_number,
  created_at,
  updated_at
)
SELECT
  pnv.podcast_id,
  pnv.x_handle,
  pnv.voter_id,
  COALESCE(p.first_name, 'Supporter'),
  COALESCE(p.last_name, ''),
  p.email,
  p.first_name, -- display_name defaults to first_name
  true, -- is_public (all migrated votes are public)
  pnv.comment,
  -- Generate unique invite code using md5 hash of vote id
  upper(substring(md5(pnv.id::text || 'salt' || random()::text) from 1 for 6)),
  -- Calculate signature number using row_number
  ROW_NUMBER() OVER (
    PARTITION BY pnv.podcast_id, pnv.x_handle
    ORDER BY pnv.created_at ASC
  )::INTEGER,
  pnv.created_at,
  COALESCE(pnv.updated_at, pnv.created_at)
FROM podcast_nomination_votes pnv
INNER JOIN profiles p ON pnv.voter_id = p.id
WHERE p.email IS NOT NULL
  AND p.email != ''
  -- Don't migrate if already exists (idempotent)
  AND NOT EXISTS (
    SELECT 1 FROM nomination_signatures ns
    WHERE ns.podcast_id = pnv.podcast_id
      AND ns.x_handle = pnv.x_handle
      AND ns.email = p.email
  )
ON CONFLICT (podcast_id, x_handle, email) DO NOTHING;

-- ============================================================================
-- PART 2: LOG MIGRATION STATS
-- ============================================================================

-- Create a temporary table to store migration stats
DO $$
DECLARE
  v_total_votes INTEGER;
  v_migrated_signatures INTEGER;
  v_votes_without_email INTEGER;
BEGIN
  -- Count total votes
  SELECT COUNT(*) INTO v_total_votes FROM podcast_nomination_votes;

  -- Count migrated signatures
  SELECT COUNT(*) INTO v_migrated_signatures FROM nomination_signatures;

  -- Count votes without email (couldn't migrate)
  SELECT COUNT(*) INTO v_votes_without_email
  FROM podcast_nomination_votes pnv
  LEFT JOIN profiles p ON pnv.voter_id = p.id
  WHERE p.email IS NULL OR p.email = '';

  RAISE NOTICE 'Migration Stats:';
  RAISE NOTICE '  Total votes: %', v_total_votes;
  RAISE NOTICE '  Migrated signatures: %', v_migrated_signatures;
  RAISE NOTICE '  Votes without email (not migrated): %', v_votes_without_email;
END $$;

-- ============================================================================
-- PART 3: DEPRECATE OLD VOTES TABLE
-- ============================================================================

-- Add deprecation comment to podcast_nomination_votes
COMMENT ON TABLE podcast_nomination_votes IS
'DEPRECATED (2026-01-16): Migrated to nomination_signatures.
This table is kept for rollback safety. Do not use for new data.
Will be archived after 30 days of stable operation.';

-- Add deprecation comments to columns
COMMENT ON COLUMN podcast_nomination_votes.voter_id IS
'DEPRECATED: Use nomination_signatures.signer_id instead';

COMMENT ON COLUMN podcast_nomination_votes.podcast_id IS
'DEPRECATED: Use nomination_signatures.podcast_id instead';

COMMENT ON COLUMN podcast_nomination_votes.x_handle IS
'DEPRECATED: Use nomination_signatures.x_handle instead';

COMMENT ON COLUMN podcast_nomination_votes.comment IS
'DEPRECATED: Use nomination_signatures.comment instead';
