-- Replace the functional unique index on lower(x_handle) with a plain
-- UNIQUE constraint on (podcast_id, x_handle, slot) so that
-- `ON CONFLICT (podcast_id, x_handle, slot)` upserts work in the API
-- handler. The application normalizes x_handle to lowercase before every
-- insert/update; a CHECK constraint enforces that invariant at the DB
-- level so case-insensitive uniqueness is preserved without the
-- functional index.
--
-- See docs/superpowers/specs/2026-05-27-custom-share-templates-design.md

BEGIN;

-- Defensive: there should be no rows in this brand-new table, but normalize
-- any that snuck in before this migration runs.
UPDATE public.nomination_custom_share_templates
SET x_handle = LOWER(REPLACE(x_handle, '@', ''))
WHERE x_handle <> LOWER(REPLACE(x_handle, '@', ''));

-- Drop the functional unique index — superseded by the plain UNIQUE constraint below.
DROP INDEX IF EXISTS public.nomination_custom_share_templates_pk_idx;

-- CHECK constraint enforces canonical handle form (lowercase, no leading @).
-- Mirrors the application-level normalization in the upload endpoint and the
-- canonical-form rule documented in MEMORY.md.
ALTER TABLE public.nomination_custom_share_templates
  ADD CONSTRAINT nomination_custom_share_templates_handle_normalized_chk
  CHECK (x_handle = LOWER(REPLACE(x_handle, '@', '')));

-- Plain UNIQUE constraint that ON CONFLICT can target by column list.
ALTER TABLE public.nomination_custom_share_templates
  ADD CONSTRAINT nomination_custom_share_templates_pkey_handle_slot
  UNIQUE (podcast_id, x_handle, slot);

COMMIT;
