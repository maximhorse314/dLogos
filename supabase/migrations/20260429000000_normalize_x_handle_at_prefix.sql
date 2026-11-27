-- Migration: Normalize x_handle to @-prefixed lowercase across active tables
-- and lock the invariant in with CHECK constraints. No write-time triggers —
-- application code is responsible for normalizing inputs (via
-- formatTwitterHandle) and the CHECK is the safety net.
--
-- Background:
--   nomination_signatures had a trigger (trg_normalize_nomination_signature_x_handle)
--   that stripped the @ prefix on insert/update. The rest of the codebase stores
--   x_handle with @ (via formatTwitterHandle). This mismatch caused queries
--   passing @handle to silently miss rows, breaking vote counts and lookups.
--
--   Across the rest of the schema, x_handle storage was inconsistent: some
--   seeders wrote @-prefixed, some CRUD endpoints wrote bare. profiles is
--   supposed to be @-prefixed by convention but had no DB-level guarantee.
--   podcast_pledges historically stored bare handles; this migration brings
--   it in line with everything else.
--
-- This migration:
--   1. Drops the old @-stripping trigger/function on nomination_signatures.
--   2. For each table: dedupes case-folding collisions where applicable,
--      collapses '' → NULL on nullable columns, prepends @ + lowercases
--      remaining rows. NOT NULL columns abort if any '' rows exist.
--   3. Adds a CHECK constraint per table that allows only NULL (when nullable)
--      or canonical @-prefixed lowercase. Empty strings are rejected.
--   4. Final assertion: every covered row matches the canonical form.
--
-- Excluded tables (intentionally out of scope):
--   * petition_speakers, petition_backers, petition_beneficiaries
--   * podcast_nomination, podcast_nomination_votes (legacy/deprecated)
--   * topics.speaker_x_handle, podcasts.host_x_handle (different column names)
--   * proposers (defunct, no application references)
--
-- Note: Supabase's migration runner already wraps each file in a transaction,
-- so this file does not include an explicit BEGIN/COMMIT.

-- ============================================================================
-- 1. Drop the legacy @-stripping trigger
-- ============================================================================
DROP TRIGGER IF EXISTS trg_normalize_nomination_signature_x_handle ON nomination_signatures;
DROP FUNCTION IF EXISTS normalize_nomination_signature_x_handle();

-- ============================================================================
-- 2. Per-table dedup + normalize.
--    For NOT NULL tables, abort if any '' row exists (we won't silently
--    promote it to bare '@'). For nullable tables, collapse '' → NULL first
--    so the canonical form is "either NULL or @-prefixed lowercase".
-- ============================================================================

-- Sanity check: NOT NULL x_handle columns must not contain '' rows. If they
-- do, something upstream bypassed formatTwitterHandle and inserted an empty
-- string; surface that for human review instead of fabricating a '@' value.
DO $$
DECLARE
  v_bad INTEGER;
  v_table TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'nomination_signatures',
    'nomination_videos',
    'nomination_catalysts',
    'nomination_updates',
    'podcast_nomination_metadata',
    'kol_moments',
    'speaker_favorites'
  ] LOOP
    EXECUTE format('SELECT COUNT(*) FROM %I WHERE x_handle = ''''', v_table)
      INTO v_bad;
    IF v_bad > 0 THEN
      RAISE EXCEPTION 'Table % has % row(s) with x_handle = ''''. NOT NULL columns must not contain empty strings; resolve manually before re-running.', v_table, v_bad;
    END IF;
  END LOOP;
END $$;

-- Collapse '' → NULL on every nullable x_handle column so the post-migration
-- canonical form is exactly "NULL OR @<lowercase>".
UPDATE podcast_embedded_media SET x_handle = NULL WHERE x_handle = '';
UPDATE profiles               SET x_handle = NULL WHERE x_handle = '';
UPDATE reserved_profiles      SET x_handle = NULL WHERE x_handle = '';
UPDATE campaign_signatures    SET x_handle = NULL WHERE x_handle = '';
UPDATE campaign_speakers      SET x_handle = NULL WHERE x_handle = '';
UPDATE podcast_pledges        SET x_handle = NULL WHERE x_handle = '';

-- ---- nomination_signatures (unique on podcast_id, x_handle, email) ---------
WITH canonical AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY podcast_id, email, lower(regexp_replace(x_handle, '^@', ''))
           ORDER BY created_at ASC
         ) AS rn
  FROM nomination_signatures
)
DELETE FROM nomination_signatures
WHERE id IN (SELECT id FROM canonical WHERE rn > 1);

UPDATE nomination_signatures
SET x_handle = '@' || lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle NOT LIKE '@%' OR x_handle <> lower(x_handle);

-- ---- nomination_videos (no unique on x_handle) -----------------------------
UPDATE nomination_videos
SET x_handle = '@' || lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle NOT LIKE '@%' OR x_handle <> lower(x_handle);

-- ---- nomination_catalysts (unique on podcast_id, x_handle, name) -----------
WITH canonical AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY podcast_id, lower(regexp_replace(x_handle, '^@', '')), name
           ORDER BY created_at ASC
         ) AS rn
  FROM nomination_catalysts
)
DELETE FROM nomination_catalysts
WHERE id IN (SELECT id FROM canonical WHERE rn > 1);

UPDATE nomination_catalysts
SET x_handle = '@' || lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle NOT LIKE '@%' OR x_handle <> lower(x_handle);

-- ---- nomination_updates (no unique on x_handle) ----------------------------
UPDATE nomination_updates
SET x_handle = '@' || lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle NOT LIKE '@%' OR x_handle <> lower(x_handle);

-- ---- podcast_nomination_metadata (unique on podcast_id, x_handle) ----------
WITH canonical AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY podcast_id, lower(regexp_replace(x_handle, '^@', ''))
           ORDER BY created_at ASC
         ) AS rn
  FROM podcast_nomination_metadata
)
DELETE FROM podcast_nomination_metadata
WHERE id IN (SELECT id FROM canonical WHERE rn > 1);

UPDATE podcast_nomination_metadata
SET x_handle = '@' || lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle NOT LIKE '@%' OR x_handle <> lower(x_handle);

-- ---- podcast_embedded_media (x_handle nullable) ----------------------------
UPDATE podcast_embedded_media
SET x_handle = '@' || lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle IS NOT NULL
  AND (x_handle NOT LIKE '@%' OR x_handle <> lower(x_handle));

-- ---- profiles (x_handle UNIQUE, nullable) ----------------------------------
-- profiles holds real user accounts; refuse to auto-delete them. If two rows
-- collide on case-folded form, abort and let a human resolve.
DO $$
DECLARE
  v_collisions INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_collisions FROM (
    SELECT 1
    FROM profiles
    WHERE x_handle IS NOT NULL
    GROUP BY lower(regexp_replace(x_handle, '^@', ''))
    HAVING COUNT(*) > 1
  ) c;
  IF v_collisions > 0 THEN
    RAISE EXCEPTION 'profiles has % case-folded duplicate x_handle group(s). Resolve manually before re-running.', v_collisions;
  END IF;
END $$;

UPDATE profiles
SET x_handle = '@' || lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle IS NOT NULL
  AND (x_handle NOT LIKE '@%' OR x_handle <> lower(x_handle));

-- ---- reserved_profiles (x_handle UNIQUE, nullable) -------------------------
-- Reserved profiles are auto-generated stubs; safe to dedupe by keeping the
-- oldest row. The one known x_handle = '' row was already collapsed to NULL
-- by the section 2 preamble.
WITH canonical AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY lower(regexp_replace(x_handle, '^@', ''))
           ORDER BY created_at ASC
         ) AS rn
  FROM reserved_profiles
  WHERE x_handle IS NOT NULL
)
DELETE FROM reserved_profiles
WHERE id IN (SELECT id FROM canonical WHERE rn > 1);

UPDATE reserved_profiles
SET x_handle = '@' || lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle IS NOT NULL
  AND (x_handle NOT LIKE '@%' OR x_handle <> lower(x_handle));

-- ---- kol_moments (x_handle NOT NULL, no unique on x_handle alone) ----------
UPDATE kol_moments
SET x_handle = '@' || lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle NOT LIKE '@%' OR x_handle <> lower(x_handle);

-- ---- speaker_favorites (x_handle NOT NULL, unique on (profile_id, x_handle)) ----
WITH canonical AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY profile_id, lower(regexp_replace(x_handle, '^@', ''))
           ORDER BY created_at ASC
         ) AS rn
  FROM speaker_favorites
)
DELETE FROM speaker_favorites
WHERE id IN (SELECT id FROM canonical WHERE rn > 1);

UPDATE speaker_favorites
SET x_handle = '@' || lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle NOT LIKE '@%' OR x_handle <> lower(x_handle);

-- ---- campaign_signatures (x_handle nullable, unique on (campaign_id, x_handle)) ----
WITH canonical AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY campaign_id, lower(regexp_replace(x_handle, '^@', ''))
           ORDER BY created_at ASC
         ) AS rn
  FROM campaign_signatures
  WHERE x_handle IS NOT NULL
)
DELETE FROM campaign_signatures
WHERE id IN (SELECT id FROM canonical WHERE rn > 1);

UPDATE campaign_signatures
SET x_handle = '@' || lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle IS NOT NULL
  AND (x_handle NOT LIKE '@%' OR x_handle <> lower(x_handle));

-- ---- campaign_speakers (x_handle nullable, no unique) ----------------------
UPDATE campaign_speakers
SET x_handle = '@' || lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle IS NOT NULL
  AND (x_handle NOT LIKE '@%' OR x_handle <> lower(x_handle));

-- ---- podcast_pledges (x_handle nullable, historically bare) ----------------
-- Bring pledges in line with the rest of the schema. The pledging code path
-- (lib/pledging/service.ts, get_public_podcast_pledge_stats) is updated in
-- the same PR to send @-prefixed handles.
UPDATE podcast_pledges
SET x_handle = '@' || lower(regexp_replace(x_handle, '^@', ''))
WHERE x_handle IS NOT NULL
  AND (x_handle NOT LIKE '@%' OR x_handle <> lower(x_handle));

-- ============================================================================
-- 3. Add CHECK constraints.
--    these constraints are the only DB-level guard, so application code MUST
--    normalize inputs (formatTwitterHandle) before INSERT/UPDATE.
-- ============================================================================

ALTER TABLE nomination_signatures
  DROP CONSTRAINT IF EXISTS chk_nomination_signatures_x_handle_at_lower;
ALTER TABLE nomination_signatures
  ADD CONSTRAINT chk_nomination_signatures_x_handle_at_lower
  CHECK (x_handle = lower(x_handle) AND x_handle LIKE '@%');

ALTER TABLE nomination_videos
  DROP CONSTRAINT IF EXISTS chk_nomination_videos_x_handle_at_lower;
ALTER TABLE nomination_videos
  ADD CONSTRAINT chk_nomination_videos_x_handle_at_lower
  CHECK (x_handle = lower(x_handle) AND x_handle LIKE '@%');

ALTER TABLE nomination_catalysts
  DROP CONSTRAINT IF EXISTS chk_nomination_catalysts_x_handle_at_lower;
ALTER TABLE nomination_catalysts
  ADD CONSTRAINT chk_nomination_catalysts_x_handle_at_lower
  CHECK (x_handle = lower(x_handle) AND x_handle LIKE '@%');

ALTER TABLE nomination_updates
  DROP CONSTRAINT IF EXISTS chk_nomination_updates_x_handle_at_lower;
ALTER TABLE nomination_updates
  ADD CONSTRAINT chk_nomination_updates_x_handle_at_lower
  CHECK (x_handle = lower(x_handle) AND x_handle LIKE '@%');

ALTER TABLE podcast_nomination_metadata
  DROP CONSTRAINT IF EXISTS chk_podcast_nomination_metadata_x_handle_at_lower;
ALTER TABLE podcast_nomination_metadata
  ADD CONSTRAINT chk_podcast_nomination_metadata_x_handle_at_lower
  CHECK (x_handle = lower(x_handle) AND x_handle LIKE '@%');

ALTER TABLE podcast_embedded_media
  DROP CONSTRAINT IF EXISTS chk_podcast_embedded_media_x_handle_at_lower;
ALTER TABLE podcast_embedded_media
  ADD CONSTRAINT chk_podcast_embedded_media_x_handle_at_lower
  CHECK (x_handle IS NULL OR (x_handle = lower(x_handle) AND x_handle LIKE '@%'));

ALTER TABLE profiles
  DROP CONSTRAINT IF EXISTS chk_profiles_x_handle_at_lower;
ALTER TABLE profiles
  ADD CONSTRAINT chk_profiles_x_handle_at_lower
  CHECK (x_handle IS NULL OR (x_handle = lower(x_handle) AND x_handle LIKE '@%'));

ALTER TABLE reserved_profiles
  DROP CONSTRAINT IF EXISTS chk_reserved_profiles_x_handle_at_lower;
ALTER TABLE reserved_profiles
  ADD CONSTRAINT chk_reserved_profiles_x_handle_at_lower
  CHECK (x_handle IS NULL OR (x_handle = lower(x_handle) AND x_handle LIKE '@%'));

ALTER TABLE kol_moments
  DROP CONSTRAINT IF EXISTS chk_kol_moments_x_handle_at_lower;
ALTER TABLE kol_moments
  ADD CONSTRAINT chk_kol_moments_x_handle_at_lower
  CHECK (x_handle = lower(x_handle) AND x_handle LIKE '@%');

ALTER TABLE speaker_favorites
  DROP CONSTRAINT IF EXISTS chk_speaker_favorites_x_handle_at_lower;
ALTER TABLE speaker_favorites
  ADD CONSTRAINT chk_speaker_favorites_x_handle_at_lower
  CHECK (x_handle = lower(x_handle) AND x_handle LIKE '@%');

ALTER TABLE campaign_signatures
  DROP CONSTRAINT IF EXISTS chk_campaign_signatures_x_handle_at_lower;
ALTER TABLE campaign_signatures
  ADD CONSTRAINT chk_campaign_signatures_x_handle_at_lower
  CHECK (x_handle IS NULL OR (x_handle = lower(x_handle) AND x_handle LIKE '@%'));

ALTER TABLE campaign_speakers
  DROP CONSTRAINT IF EXISTS chk_campaign_speakers_x_handle_at_lower;
ALTER TABLE campaign_speakers
  ADD CONSTRAINT chk_campaign_speakers_x_handle_at_lower
  CHECK (x_handle IS NULL OR (x_handle = lower(x_handle) AND x_handle LIKE '@%'));

ALTER TABLE podcast_pledges
  DROP CONSTRAINT IF EXISTS chk_podcast_pledges_x_handle_at_lower;
ALTER TABLE podcast_pledges
  ADD CONSTRAINT chk_podcast_pledges_x_handle_at_lower
  CHECK (x_handle IS NULL OR (x_handle = lower(x_handle) AND x_handle LIKE '@%'));

-- ============================================================================
-- 4. Final assertion: every non-NULL x_handle row in every covered table is
--    now in canonical form.
-- ============================================================================
DO $$
DECLARE
  v_bad INTEGER;
  v_table TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'nomination_signatures',
    'nomination_videos',
    'nomination_catalysts',
    'nomination_updates',
    'podcast_nomination_metadata',
    'podcast_embedded_media',
    'profiles',
    'reserved_profiles',
    'kol_moments',
    'speaker_favorites',
    'campaign_signatures',
    'campaign_speakers',
    'podcast_pledges'
  ] LOOP
    EXECUTE format(
      'SELECT COUNT(*) FROM %I WHERE x_handle IS NOT NULL AND (x_handle = '''' OR x_handle NOT LIKE ''@%%'' OR x_handle <> lower(x_handle))',
      v_table
    ) INTO v_bad;

    IF v_bad > 0 THEN
      RAISE EXCEPTION 'Normalization failed: % rows in % still not in canonical form (NULL or @<lowercase>)', v_bad, v_table;
    END IF;
  END LOOP;

  RAISE NOTICE 'x_handle normalization complete across 13 tables; CHECK constraints installed.';
END $$;
