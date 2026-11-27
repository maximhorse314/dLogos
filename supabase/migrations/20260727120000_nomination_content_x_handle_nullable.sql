-- nomination_content_x_handle_nullable.sql
--
-- Makes `x_handle` NULLABLE on the three nomination-content tables that still
-- forced it, so an X-less nominee's content can actually be stored:
--   podcast_nomination_metadata, nomination_catalysts, nomination_updates
--
-- WHY: each of these had `x_handle TEXT NOT NULL` *and*
--   CHECK (x_handle = lower(x_handle) AND x_handle LIKE '@%')   [20260429000000]
-- which together leave an X-less nominee with NO legal value: '' violates the
-- CHECK ('' LIKE '@%' is false) and NULL violates NOT NULL. Every write for an
-- X-less nominee was therefore impossible, from both seeding entry points
-- (ops-runner campaign activate and the admin Seeding modal). The premise stated
-- in 20260724010000 -- "Seeding an X-less nominee writes x_handle: ''" -- was
-- wrong; that row could never land.
--
-- This aligns the three tables with the shape the rest of the schema already
-- uses for the same concept:
--   * topics.speaker_x_handle          [20260610100006]
--   * podcast_embedded_media.x_handle  [20260429000000]
--   * profiles.x_handle                [20260429000000]
-- i.e. nullable column + `x_handle IS NULL OR (canonical form)` CHECK.
--
-- SAFETY: identity does not depend on x_handle on any of these tables.
--   * `nominee_profile_id` is already NOT NULL on all three [20260610100010 §3].
--   * The profile-keyed UNIQUE constraints already exist [20260724010000]:
--       podcast_nomination_metadata (podcast_id, nominee_profile_id)
--       nomination_catalysts        (podcast_id, nominee_profile_id, name)
--   * The BEFORE trigger `tg_sync_content_nominee_profile` [20260610100010 §4]
--     DERIVES x_handle from nominee_profile_id on its "FK only" branch and
--     already documents "NULL for X-less nominees". Writers should send
--     `nominee_profile_id` and let the trigger fill x_handle.
--
-- The pre-existing x_handle-keyed UNIQUE constraints
-- (podcast_nomination_metadata_podcast_x_handle_unique,
--  nomination_catalysts_podcast_handle_name_unique) are deliberately LEFT IN
-- PLACE: Postgres treats NULLs as distinct, so several X-less nominees on one
-- podcast no longer collide, while handled nominees keep their guarantee.
-- NOTE for writers: because of that NULL-distinctness, an UPSERT targeting
-- ON CONFLICT (podcast_id, x_handle) can never match an X-less row -- upserts
-- must target the profile-keyed constraints added in 20260724010000.
--
-- No data migration: relaxing NOT NULL and widening a CHECK cannot invalidate
-- existing rows (every current row has a canonical @handle).
--
-- OUT OF SCOPE: nomination_videos has the identical NOT NULL + CHECK wall but is
-- not part of any seeding path; tracked in docs/tech-debt.md.

-- =========================================================================
-- 1. Drop NOT NULL on x_handle
-- =========================================================================
ALTER TABLE public.podcast_nomination_metadata ALTER COLUMN x_handle DROP NOT NULL;
ALTER TABLE public.nomination_catalysts        ALTER COLUMN x_handle DROP NOT NULL;
ALTER TABLE public.nomination_updates          ALTER COLUMN x_handle DROP NOT NULL;

-- =========================================================================
-- 2. Widen the canonicalization CHECK to allow NULL
--    Same constraint names as 20260429000000 so this is a true replacement.
-- =========================================================================
ALTER TABLE public.podcast_nomination_metadata
  DROP CONSTRAINT IF EXISTS chk_podcast_nomination_metadata_x_handle_at_lower;
ALTER TABLE public.podcast_nomination_metadata
  ADD CONSTRAINT chk_podcast_nomination_metadata_x_handle_at_lower
  CHECK (x_handle IS NULL OR (x_handle = lower(x_handle) AND x_handle LIKE '@%'));

ALTER TABLE public.nomination_catalysts
  DROP CONSTRAINT IF EXISTS chk_nomination_catalysts_x_handle_at_lower;
ALTER TABLE public.nomination_catalysts
  ADD CONSTRAINT chk_nomination_catalysts_x_handle_at_lower
  CHECK (x_handle IS NULL OR (x_handle = lower(x_handle) AND x_handle LIKE '@%'));

ALTER TABLE public.nomination_updates
  DROP CONSTRAINT IF EXISTS chk_nomination_updates_x_handle_at_lower;
ALTER TABLE public.nomination_updates
  ADD CONSTRAINT chk_nomination_updates_x_handle_at_lower
  CHECK (x_handle IS NULL OR (x_handle = lower(x_handle) AND x_handle LIKE '@%'));

-- =========================================================================
-- 3. Document the derived nature of the column
--    Mirrors the wording already on topics.speaker_profile_id [20260610100006].
-- =========================================================================
COMMENT ON COLUMN public.podcast_nomination_metadata.x_handle IS
  'Derived, optional attribute kept in sync by tg_sync_content_nominee_profile. '
  'NULL = the nominee has no X account. nominee_profile_id is the identity; '
  'write that and let the trigger fill this column.';

COMMENT ON COLUMN public.nomination_catalysts.x_handle IS
  'Derived, optional attribute kept in sync by tg_sync_content_nominee_profile. '
  'NULL = the nominee has no X account. nominee_profile_id is the identity; '
  'write that and let the trigger fill this column.';

COMMENT ON COLUMN public.nomination_updates.x_handle IS
  'Derived, optional attribute kept in sync by tg_sync_content_nominee_profile. '
  'NULL = the nominee has no X account. nominee_profile_id is the identity; '
  'write that and let the trigger fill this column.';
