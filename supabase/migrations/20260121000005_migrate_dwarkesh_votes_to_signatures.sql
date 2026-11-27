-- Migration: Migrate Dwarkesh Podcast votes to nomination_signatures
-- Podcast: Dwarkesh Podcast
-- Podcast ID: 91c6cb3d-7014-4805-b7ba-5dd022bb5a34
-- Preserves all metadata fields (field, has_warm_connection, warm_connection_details, source, content_url, image_url)

-- ============================================================================
-- STEP 1: Migrate votes WITH profile email (includes all metadata)
-- ============================================================================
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
  updated_at,
  -- Metadata fields
  field,
  has_warm_connection,
  warm_connection_details,
  source,
  content_url,
  image_url
)
SELECT
  pnv.podcast_id,
  pnv.x_handle,
  pnv.voter_id,
  COALESCE(p.first_name, 'Supporter'),
  COALESCE(p.last_name, ''),
  p.email,
  COALESCE(p.first_name, 'Supporter'),
  true, -- is_public
  pnv.comment,
  -- Generate unique 6-char invite code
  upper(substring(md5(pnv.id::text || 'dwarkesh_migrate_' || random()::text) from 1 for 6)),
  -- Calculate signature number within this nomination
  ROW_NUMBER() OVER (
    PARTITION BY pnv.podcast_id, pnv.x_handle
    ORDER BY pnv.created_at ASC
  )::INTEGER,
  pnv.created_at,
  COALESCE(pnv.updated_at, pnv.created_at),
  -- Metadata fields
  pnv.field,
  COALESCE(pnv.has_warm_connection, false),
  pnv.warm_connection_details,
  COALESCE(pnv.source, 'migrated'),
  pnv.content_url,
  pnv.image_url
FROM podcast_nomination_votes pnv
INNER JOIN profiles p ON pnv.voter_id = p.id
WHERE pnv.podcast_id = '91c6cb3d-7014-4805-b7ba-5dd022bb5a34'
  AND p.email IS NOT NULL
  AND p.email != ''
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
  updated_at,
  -- Metadata fields
  field,
  has_warm_connection,
  warm_connection_details,
  source,
  content_url,
  image_url
)
SELECT
  pnv.podcast_id,
  pnv.x_handle,
  pnv.voter_id,
  COALESCE(p.first_name, 'Supporter'),
  COALESCE(p.last_name, ''),
  -- Placeholder email from voter_id
  pnv.voter_id::text || '@migrated.dlogos.xyz',
  COALESCE(p.first_name, 'Supporter'),
  true, -- is_public (they signed in)
  pnv.comment,
  upper(substring(md5(pnv.id::text || 'dwarkesh_noemail_' || random()::text) from 1 for 6)),
  -- Signature number continues from previous step
  (SELECT COALESCE(MAX(signature_number), 0) FROM nomination_signatures ns2
   WHERE ns2.podcast_id = pnv.podcast_id AND ns2.x_handle = pnv.x_handle) +
  ROW_NUMBER() OVER (
    PARTITION BY pnv.podcast_id, pnv.x_handle
    ORDER BY pnv.created_at ASC
  )::INTEGER,
  pnv.created_at,
  COALESCE(pnv.updated_at, pnv.created_at),
  -- Metadata fields
  pnv.field,
  COALESCE(pnv.has_warm_connection, false),
  pnv.warm_connection_details,
  COALESCE(pnv.source, 'migrated'),
  pnv.content_url,
  pnv.image_url
FROM podcast_nomination_votes pnv
LEFT JOIN profiles p ON pnv.voter_id = p.id
WHERE pnv.podcast_id = '91c6cb3d-7014-4805-b7ba-5dd022bb5a34'
  AND pnv.voter_id IS NOT NULL
  AND (p.id IS NULL OR p.email IS NULL OR p.email = '')
  AND NOT EXISTS (
    SELECT 1 FROM nomination_signatures ns
    WHERE ns.podcast_id = pnv.podcast_id
      AND ns.x_handle = pnv.x_handle
      AND ns.signer_id = pnv.voter_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM nomination_signatures ns
    WHERE ns.podcast_id = pnv.podcast_id
      AND ns.x_handle = pnv.x_handle
      AND ns.email = pnv.voter_id::text || '@migrated.dlogos.xyz'
  )
ON CONFLICT (podcast_id, x_handle, email) DO NOTHING;

-- ============================================================================
-- STEP 3: Migrate anonymous votes
-- ============================================================================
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
  updated_at,
  -- Metadata fields
  field,
  has_warm_connection,
  warm_connection_details,
  source,
  content_url,
  image_url
)
SELECT
  pnv.podcast_id,
  pnv.x_handle,
  NULL, -- No signer_id for anonymous
  'Anonymous',
  'Supporter',
  -- Placeholder email from anonymous_id
  pnv.anonymous_id::text || '@anon.dlogos.xyz',
  'Anonymous',
  false, -- Not public for anonymous
  pnv.comment,
  upper(substring(md5(pnv.id::text || 'dwarkesh_anon_' || random()::text) from 1 for 6)),
  (SELECT COALESCE(MAX(signature_number), 0) FROM nomination_signatures ns2
   WHERE ns2.podcast_id = pnv.podcast_id AND ns2.x_handle = pnv.x_handle) +
  ROW_NUMBER() OVER (
    PARTITION BY pnv.podcast_id, pnv.x_handle
    ORDER BY pnv.created_at ASC
  )::INTEGER,
  pnv.created_at,
  COALESCE(pnv.updated_at, pnv.created_at),
  -- Metadata fields
  pnv.field,
  COALESCE(pnv.has_warm_connection, false),
  pnv.warm_connection_details,
  COALESCE(pnv.source, 'migrated'),
  pnv.content_url,
  pnv.image_url
FROM podcast_nomination_votes pnv
WHERE pnv.podcast_id = '91c6cb3d-7014-4805-b7ba-5dd022bb5a34'
  AND pnv.voter_id IS NULL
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
  v_source_votes INTEGER;
  v_target_signatures INTEGER;
  v_with_field INTEGER;
  v_with_warm_connection INTEGER;
BEGIN
  -- Count source votes
  SELECT COUNT(*) INTO v_source_votes
  FROM podcast_nomination_votes
  WHERE podcast_id = '91c6cb3d-7014-4805-b7ba-5dd022bb5a34';

  -- Count target signatures
  SELECT COUNT(*) INTO v_target_signatures
  FROM nomination_signatures
  WHERE podcast_id = '91c6cb3d-7014-4805-b7ba-5dd022bb5a34';

  -- Count signatures with metadata
  SELECT COUNT(*) INTO v_with_field
  FROM nomination_signatures
  WHERE podcast_id = '91c6cb3d-7014-4805-b7ba-5dd022bb5a34'
    AND field IS NOT NULL;

  SELECT COUNT(*) INTO v_with_warm_connection
  FROM nomination_signatures
  WHERE podcast_id = '91c6cb3d-7014-4805-b7ba-5dd022bb5a34'
    AND has_warm_connection = true;

  RAISE NOTICE '========================================';
  RAISE NOTICE 'Dwarkesh Podcast Votes Migration';
  RAISE NOTICE '========================================';
  RAISE NOTICE 'Source votes: %', v_source_votes;
  RAISE NOTICE 'Target signatures: %', v_target_signatures;
  RAISE NOTICE 'With field metadata: %', v_with_field;
  RAISE NOTICE 'With warm connection: %', v_with_warm_connection;
  RAISE NOTICE '========================================';
END $$;
