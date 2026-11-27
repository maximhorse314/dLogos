-- Migration: Complete votes to signatures migration
-- This migration converts ALL remaining podcast_nomination_votes to nomination_signatures
-- Handles votes with emails, without emails (placeholder), and anonymous votes
-- Must be idempotent (safe to run multiple times)

-- ============================================================================
-- STEP 1: Migrate votes WITH profile email
-- ============================================================================
-- Uses existing profile email addresses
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
  COALESCE(p.first_name, 'Supporter'),
  true, -- All migrated votes are public
  pnv.comment,
  -- Generate unique 6-char invite code
  upper(substring(md5(pnv.id::text || 'migrate_v2_' || random()::text) from 1 for 6)),
  -- Calculate signature number within this nomination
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
  -- Only migrate if not already exists
  AND NOT EXISTS (
    SELECT 1 FROM nomination_signatures ns
    WHERE ns.podcast_id = pnv.podcast_id
      AND ns.x_handle = pnv.x_handle
      AND ns.email = p.email
  )
ON CONFLICT (podcast_id, x_handle, email) DO NOTHING;

-- ============================================================================
-- STEP 2: Migrate votes WITHOUT profile email (use placeholder email)
-- ============================================================================
-- Generates placeholder emails from voter_id for users without email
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
  -- Generate unique placeholder email from voter_id
  pnv.voter_id::text || '@migrated.dlogos.xyz',
  COALESCE(p.first_name, 'Supporter'),
  true, -- Still public (they signed in)
  pnv.comment,
  upper(substring(md5(pnv.id::text || 'migrate_noemail_' || random()::text) from 1 for 6)),
  -- Recalculate signature_number including already migrated
  (SELECT COALESCE(MAX(signature_number), 0) FROM nomination_signatures ns2
   WHERE ns2.podcast_id = pnv.podcast_id AND ns2.x_handle = pnv.x_handle) +
  ROW_NUMBER() OVER (
    PARTITION BY pnv.podcast_id, pnv.x_handle
    ORDER BY pnv.created_at ASC
  )::INTEGER,
  pnv.created_at,
  COALESCE(pnv.updated_at, pnv.created_at)
FROM podcast_nomination_votes pnv
LEFT JOIN profiles p ON pnv.voter_id = p.id
WHERE pnv.voter_id IS NOT NULL
  AND (p.id IS NULL OR p.email IS NULL OR p.email = '')
  -- Don't migrate if already exists by signer_id
  AND NOT EXISTS (
    SELECT 1 FROM nomination_signatures ns
    WHERE ns.podcast_id = pnv.podcast_id
      AND ns.x_handle = pnv.x_handle
      AND ns.signer_id = pnv.voter_id
  )
  -- Don't migrate if already exists by placeholder email
  AND NOT EXISTS (
    SELECT 1 FROM nomination_signatures ns
    WHERE ns.podcast_id = pnv.podcast_id
      AND ns.x_handle = pnv.x_handle
      AND ns.email = pnv.voter_id::text || '@migrated.dlogos.xyz'
  )
ON CONFLICT (podcast_id, x_handle, email) DO NOTHING;

-- ============================================================================
-- STEP 3: Migrate anonymous votes (no voter_id, use anonymous_id)
-- ============================================================================
-- These are votes made without signing in, tracked by anonymous_id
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
  NULL, -- No signer_id for anonymous
  'Anonymous',
  'Supporter',
  -- Generate unique placeholder email from anonymous_id
  pnv.anonymous_id::text || '@anon.dlogos.xyz',
  'Anonymous',
  false, -- Not public for anonymous users
  pnv.comment,
  upper(substring(md5(pnv.id::text || 'anon_migrate_' || random()::text) from 1 for 6)),
  (SELECT COALESCE(MAX(signature_number), 0) FROM nomination_signatures ns2
   WHERE ns2.podcast_id = pnv.podcast_id AND ns2.x_handle = pnv.x_handle) +
  ROW_NUMBER() OVER (
    PARTITION BY pnv.podcast_id, pnv.x_handle
    ORDER BY pnv.created_at ASC
  )::INTEGER,
  pnv.created_at,
  COALESCE(pnv.updated_at, pnv.created_at)
FROM podcast_nomination_votes pnv
WHERE pnv.voter_id IS NULL
  AND pnv.anonymous_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM nomination_signatures ns
    WHERE ns.podcast_id = pnv.podcast_id
      AND ns.x_handle = pnv.x_handle
      AND ns.email = pnv.anonymous_id::text || '@anon.dlogos.xyz'
  )
ON CONFLICT (podcast_id, x_handle, email) DO NOTHING;

-- ============================================================================
-- STEP 4: Log migration statistics
-- ============================================================================
DO $$
DECLARE
  v_total_votes INTEGER;
  v_total_signatures INTEGER;
  v_votes_with_email INTEGER;
  v_votes_without_email INTEGER;
  v_anonymous_votes INTEGER;
BEGIN
  -- Count total votes
  SELECT COUNT(*) INTO v_total_votes FROM podcast_nomination_votes;

  -- Count total signatures after migration
  SELECT COUNT(*) INTO v_total_signatures FROM nomination_signatures;

  -- Count votes by category
  SELECT COUNT(*) INTO v_votes_with_email
  FROM podcast_nomination_votes pnv
  INNER JOIN profiles p ON pnv.voter_id = p.id
  WHERE p.email IS NOT NULL AND p.email != '';

  SELECT COUNT(*) INTO v_votes_without_email
  FROM podcast_nomination_votes pnv
  LEFT JOIN profiles p ON pnv.voter_id = p.id
  WHERE pnv.voter_id IS NOT NULL AND (p.id IS NULL OR p.email IS NULL OR p.email = '');

  SELECT COUNT(*) INTO v_anonymous_votes
  FROM podcast_nomination_votes
  WHERE voter_id IS NULL AND anonymous_id IS NOT NULL;

  RAISE NOTICE '========================================';
  RAISE NOTICE 'Complete Votes to Signatures Migration';
  RAISE NOTICE '========================================';
  RAISE NOTICE 'Source (podcast_nomination_votes): %', v_total_votes;
  RAISE NOTICE '  - With email: %', v_votes_with_email;
  RAISE NOTICE '  - Without email: %', v_votes_without_email;
  RAISE NOTICE '  - Anonymous: %', v_anonymous_votes;
  RAISE NOTICE '----------------------------------------';
  RAISE NOTICE 'Target (nomination_signatures): %', v_total_signatures;
  RAISE NOTICE '========================================';
END $$;
