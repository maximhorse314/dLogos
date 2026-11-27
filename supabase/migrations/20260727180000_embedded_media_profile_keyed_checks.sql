-- embedded_media_profile_keyed_checks.sql
--
-- Widens three `podcast_embedded_media` CHECK constraints to accept
-- `nominee_profile_id` in place of `x_handle`. Without this, embedded media STILL
-- cannot be written for an X-less nominee — the gap that 20260727120000 missed.
--
-- WHY THIS WAS MISSED: 20260727120000 relaxed the *canonicalization* CHECK on the
-- three nomination-content tables whose x_handle was NOT NULL. This table's x_handle
-- was ALREADY nullable and its canonicalization CHECK already NULL-tolerant, so it
-- looked done. But it carries three separate FLAG-DRIVEN checks, written in 2025
-- when x_handle *was* the identity (20251217180633 steps 4-5), and those were never
-- audited:
--
--   _nomination_requires_both   NOT show_on_nomination OR (podcast_id IS NOT NULL
--                               AND x_handle IS NOT NULL)
--   _speaker_requires_handle    NOT show_on_speaker OR x_handle IS NOT NULL
--   _requires_podcast_or_handle podcast_id IS NOT NULL OR x_handle IS NOT NULL
--
-- Writers now send `nominee_profile_id` only and let
-- `tg_sync_content_nominee_profile` derive x_handle, which is NULL for an X-less
-- nominee. CHECK constraints are evaluated AFTER BEFORE-triggers, so:
--   * nomination.embedded_media (show_on_nomination, podcast_id set, handle NULL)
--     violates _nomination_requires_both;
--   * speaker.embedded_media (show_on_speaker, podcast_id NULL, handle NULL)
--     violates BOTH _speaker_requires_handle and _requires_podcast_or_handle — a
--     speaker-scoped row for an X-less speaker is currently unrepresentable.
--
-- It has not blown up yet only because those prompts were returning empty item lists
-- (the "(@)" bug fixed in 20260727140000), so no row was ever attempted. Fixing the
-- prompts without this migration would turn "no_content" into a hard CHECK violation.
--
-- The intent of all three constraints is preserved exactly — "a nominee-scoped row
-- must identify its nominee" — only the definition of *identifying* a nominee is
-- updated from "has a handle" to "has a handle OR a profile id".
--
-- No data migration: every widened CHECK is strictly more permissive, so no existing
-- row can become invalid. ALTER ... ADD CONSTRAINT validates existing rows, and the
-- assertions below prove the new predicates hold before we swap them in.

BEGIN;

-- ── 1. Prove the widened predicates already hold for every existing row ─────────
-- ADD CONSTRAINT would do this too, but failing here gives a message that names the
-- offending constraint instead of a bare violation.
DO $$
DECLARE
  v_bad INT;
BEGIN
  SELECT count(*) INTO v_bad FROM public.podcast_embedded_media
  WHERE show_on_nomination
    AND NOT (podcast_id IS NOT NULL AND (x_handle IS NOT NULL OR nominee_profile_id IS NOT NULL));
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'podcast_embedded_media: % nomination row(s) would fail the widened _nomination_requires_both', v_bad;
  END IF;

  SELECT count(*) INTO v_bad FROM public.podcast_embedded_media
  WHERE show_on_speaker AND x_handle IS NULL AND nominee_profile_id IS NULL;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'podcast_embedded_media: % speaker row(s) would fail the widened _speaker_requires_handle', v_bad;
  END IF;

  SELECT count(*) INTO v_bad FROM public.podcast_embedded_media
  WHERE podcast_id IS NULL AND x_handle IS NULL AND nominee_profile_id IS NULL;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'podcast_embedded_media: % row(s) would fail the widened _requires_podcast_or_handle', v_bad;
  END IF;
END $$;

-- ── 2. Swap in the widened constraints (idempotent: DROP IF EXISTS first) ───────
ALTER TABLE public.podcast_embedded_media
  DROP CONSTRAINT IF EXISTS podcast_embedded_media_nomination_requires_both;
ALTER TABLE public.podcast_embedded_media
  ADD CONSTRAINT podcast_embedded_media_nomination_requires_both
  CHECK (
    NOT show_on_nomination
    OR (podcast_id IS NOT NULL AND (x_handle IS NOT NULL OR nominee_profile_id IS NOT NULL))
  );

ALTER TABLE public.podcast_embedded_media
  DROP CONSTRAINT IF EXISTS podcast_embedded_media_speaker_requires_handle;
ALTER TABLE public.podcast_embedded_media
  ADD CONSTRAINT podcast_embedded_media_speaker_requires_handle
  CHECK (NOT show_on_speaker OR x_handle IS NOT NULL OR nominee_profile_id IS NOT NULL);

ALTER TABLE public.podcast_embedded_media
  DROP CONSTRAINT IF EXISTS podcast_embedded_media_requires_podcast_or_handle;
ALTER TABLE public.podcast_embedded_media
  ADD CONSTRAINT podcast_embedded_media_requires_podcast_or_handle
  CHECK (podcast_id IS NOT NULL OR x_handle IS NOT NULL OR nominee_profile_id IS NOT NULL);

-- show_on_podcast's constraint (_podcast_requires_id) is intentionally untouched: it
-- requires podcast_id, which has nothing to do with nominee identity.

COMMENT ON COLUMN public.podcast_embedded_media.nominee_profile_id IS
  'Nominee/speaker identity (profiles.id). Satisfies the show_on_nomination / '
  'show_on_speaker CHECKs on its own — x_handle is a trigger-derived attribute and '
  'is NULL for an X-less nominee.';

COMMIT;
