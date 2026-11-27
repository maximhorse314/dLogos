-- Migration: Re-normalize nomination_signatures.x_handle and enforce via trigger.
--
-- Background:
--   20260120000006_normalize_signatures_x_handles.sql normalized all rows to
--   lower-case, no "@" prefix. Commit 75d92d03 (Apr 6, 2026) then changed the
--   signatures POST/GET handler to pass formatTwitterHandle(xHandle) — which
--   adds "@" — into create_nomination_signature. Since then, new rows have
--   been stored as "@handle" while all pre-existing and SSR/count/vote-import
--   paths still use "handle" (no @). Seven nominations are currently split
--   across both formats, causing the user-visible count to show only the
--   "@handle" subset (e.g. dwarkesh-podcast/vaclavsmil displays 1 instead of 22).
--
-- This migration:
--   1. Deletes "@handle" rows that would collide with an existing "handle"
--      row on (podcast_id, email) — keep the older, already-normalized row.
--      Videos FK'd to the deleted row are ON DELETE SET NULL.
--   2. Normalizes the remaining rows (lowercase + strip leading @) in place.
--   3. Installs a BEFORE INSERT/UPDATE trigger so any future caller that
--      forgets to normalize can't silently corrupt the table.

BEGIN;

-- 1. Delete "@handle" rows that collide with an already-normalized row.
--    Keep the older row; the "@handle" row is always the newer duplicate
--    (confirmed by dry-run: 1 collision — @itsdeaann by brian@dlogos.xyz).
WITH colliding AS (
  SELECT bad.id
  FROM nomination_signatures bad
  WHERE (bad.x_handle LIKE '@%' OR bad.x_handle <> lower(bad.x_handle))
    AND EXISTS (
      SELECT 1 FROM nomination_signatures good
      WHERE good.podcast_id = bad.podcast_id
        AND good.email = bad.email
        AND good.x_handle = lower(regexp_replace(bad.x_handle, '^@', ''))
        AND good.id <> bad.id
    )
)
DELETE FROM nomination_signatures WHERE id IN (SELECT id FROM colliding);

-- 2. Normalize all remaining rows in place.
UPDATE nomination_signatures
SET x_handle = lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle LIKE '@%' OR x_handle <> lower(x_handle);

-- 3. Enforce normalization at the DB layer (defense in depth).
CREATE OR REPLACE FUNCTION normalize_nomination_signature_x_handle()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.x_handle IS NOT NULL THEN
    NEW.x_handle := lower(regexp_replace(NEW.x_handle, '^@', ''));
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_normalize_nomination_signature_x_handle
  ON nomination_signatures;

CREATE TRIGGER trg_normalize_nomination_signature_x_handle
  BEFORE INSERT OR UPDATE OF x_handle ON nomination_signatures
  FOR EACH ROW
  EXECUTE FUNCTION normalize_nomination_signature_x_handle();

COMMENT ON FUNCTION normalize_nomination_signature_x_handle IS
'Normalizes nomination_signatures.x_handle to lowercase with no leading @. Ensures count/read paths that query either format match consistently.';

-- 4. Assertion: no "@" or mixed-case rows should remain.
DO $$
DECLARE
  v_bad INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_bad
  FROM nomination_signatures
  WHERE x_handle LIKE '@%' OR x_handle <> lower(x_handle);

  IF v_bad > 0 THEN
    RAISE EXCEPTION 'Normalization failed: % rows still have @ prefix or mixed case', v_bad;
  END IF;

  RAISE NOTICE 'nomination_signatures x_handle normalization complete; trigger installed.';
END $$;

COMMIT;
