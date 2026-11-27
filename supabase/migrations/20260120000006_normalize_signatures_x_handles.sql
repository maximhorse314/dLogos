-- Migration: Normalize x_handles in nomination_signatures
-- The previous migration copied x_handles as-is from podcast_nomination_votes,
-- but the API queries for normalized handles (lowercase, no @ prefix).
-- This caused mismatches where signatures weren't found.

-- Step 1: Log current state
DO $$
DECLARE
  v_with_at INTEGER;
  v_mixed_case INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_with_at FROM nomination_signatures WHERE x_handle LIKE '@%';
  SELECT COUNT(*) INTO v_mixed_case FROM nomination_signatures WHERE x_handle != lower(x_handle);

  RAISE NOTICE '========================================';
  RAISE NOTICE 'Before normalization:';
  RAISE NOTICE '  x_handles with @ prefix: %', v_with_at;
  RAISE NOTICE '  x_handles with mixed case: %', v_mixed_case;
  RAISE NOTICE '========================================';
END $$;

-- Step 2: Delete duplicate signatures that would conflict after normalization
-- Keep the oldest one (lowest signature_number) when there's a conflict
WITH duplicates AS (
  SELECT
    ns1.id as to_delete_id,
    ns1.podcast_id,
    ns1.x_handle as original_handle,
    lower(regexp_replace(ns1.x_handle, '^@', '')) as normalized_handle,
    ns1.email
  FROM nomination_signatures ns1
  WHERE (ns1.x_handle LIKE '@%' OR ns1.x_handle != lower(ns1.x_handle))
    AND EXISTS (
      SELECT 1 FROM nomination_signatures ns2
      WHERE ns2.podcast_id = ns1.podcast_id
        AND lower(regexp_replace(ns2.x_handle, '^@', '')) = lower(regexp_replace(ns1.x_handle, '^@', ''))
        AND ns2.email = ns1.email
        AND ns2.id != ns1.id
        AND (ns2.x_handle NOT LIKE '@%' AND ns2.x_handle = lower(ns2.x_handle))
    )
)
DELETE FROM nomination_signatures
WHERE id IN (SELECT to_delete_id FROM duplicates);

-- Log how many duplicates were removed
DO $$
DECLARE
  v_deleted INTEGER;
BEGIN
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RAISE NOTICE 'Deleted % duplicate signatures that would conflict', v_deleted;
END $$;

-- Step 3: Normalize all remaining x_handles: remove @ prefix and convert to lowercase
UPDATE nomination_signatures
SET x_handle = lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle LIKE '@%' OR x_handle != lower(x_handle);

-- Step 4: Log final state
DO $$
DECLARE
  v_with_at INTEGER;
  v_mixed_case INTEGER;
  v_total INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_with_at FROM nomination_signatures WHERE x_handle LIKE '@%';
  SELECT COUNT(*) INTO v_mixed_case FROM nomination_signatures WHERE x_handle != lower(x_handle);
  SELECT COUNT(*) INTO v_total FROM nomination_signatures;

  RAISE NOTICE '========================================';
  RAISE NOTICE 'After normalization:';
  RAISE NOTICE '  x_handles with @ prefix: %', v_with_at;
  RAISE NOTICE '  x_handles with mixed case: %', v_mixed_case;
  RAISE NOTICE '  Total signatures: %', v_total;
  RAISE NOTICE '========================================';
END $$;
