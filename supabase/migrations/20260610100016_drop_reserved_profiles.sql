-- reserved_profiles end-of-life.
-- Frozen since 20260610100002 (one-time merge, every row bridged into profiles);
-- zero live readers since 20260610100015 (verified: pg_proc prosrc scan empty +
-- repo grep returned no app-code references).
-- Data preserved: all content columns merged into profiles; the id mapping is
-- copied below into profiles.legacy_reserved_profile_id so legacy references
-- remain translatable forever. PITR backups cover full recovery.
--
-- v1 RPC create_nomination_signature deduplicates via SELECT (not the dropped
-- constraint), so removing the legacy unique does not affect its behaviour.
--
-- Guarded throughout (IF EXISTS / to_regclass) per prod schema-drift convention
-- established in 20260602185110_drop_legacy_web3_tables.sql.

-------------------------------------------------------------------------------
-- 1. Lossless id mapping: store rp.id → profiles.id before the table disappears
-------------------------------------------------------------------------------

-- Add the bridge column once (safe to re-run).
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS legacy_reserved_profile_id UUID;

COMMENT ON COLUMN public.profiles.legacy_reserved_profile_id IS
  'id of the reserved_profiles row this profile absorbed in the 2026-06 '
  'consolidation (table dropped in 20260610100016). Lets legacy stored '
  'references translate forever. '
  'The merge in 20260610100002 matched on x_handle (unique on both tables), '
  'so each rp row mapped to exactly one profiles row — 1:1, never many-to-one. '
  'An UPDATE collision on the unique index below signals a logic violation and '
  'is intentionally allowed to abort the migration loudly.';

-- Populate from the still-live table (no-op if already populated or table gone).
DO $$ BEGIN
  IF to_regclass('public.reserved_profiles') IS NOT NULL THEN
    UPDATE public.profiles p
    SET    legacy_reserved_profile_id = rp.id
    FROM   public.reserved_profiles rp
    WHERE  rp.profile_id = p.id
      AND  p.legacy_reserved_profile_id IS NULL;
  END IF;
END $$;

-- Unique partial index: enforces 1:1 and makes legacy lookups O(1).
CREATE UNIQUE INDEX IF NOT EXISTS uniq_profiles_legacy_reserved_profile_id
  ON public.profiles (legacy_reserved_profile_id)
  WHERE legacy_reserved_profile_id IS NOT NULL;

-------------------------------------------------------------------------------
-- 2. Drop reserved_profiles (and everything owned by it via CASCADE)
--    Pre-flight confirmed: no external FK points to this table; the only FK
--    is reserved_profiles.profile_id → profiles.id (direction: rp → profiles),
--    so CASCADE only removes rp's own indexes/triggers/policies.
-------------------------------------------------------------------------------

DROP TABLE IF EXISTS public.reserved_profiles CASCADE;

-------------------------------------------------------------------------------
-- 3. Retire the legacy x_handle-based unique on nomination_signatures.
--    The mirror (podcast_id, nominee_profile_id, email) was added in
--    20260610100003 and is now the canonical uniqueness guarantee.
--    Drop the x_handle version ONLY once we confirm the mirror exists, to
--    preserve correctness in any out-of-order replay scenario.
-------------------------------------------------------------------------------

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE  conname = 'nomination_signatures_podcast_nominee_email_unique'
  ) THEN
    ALTER TABLE public.nomination_signatures
      DROP CONSTRAINT IF EXISTS nomination_signatures_podcast_handle_email_unique;
  END IF;
END $$;
