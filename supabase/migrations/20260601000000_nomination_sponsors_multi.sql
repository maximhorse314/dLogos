-- Evolve nomination_sponsors from one-row-per-nomination to MANY sponsors per
-- nomination, each with rich sponsorship fields:
--   * logo/image is now optional (cards fall back to a colored wordmark)
--   * comment      — why this sponsor is backing the conversation
--   * metadata     — jsonb { "tier": "gold"|"silver"|"bronze", ...future }
--   * sort_order   — ordering within a tier
--
-- Additive + idempotent (ALTER TABLE IF EXISTS / ADD COLUMN IF NOT EXISTS) so it
-- is safe regardless of whether 20260529000000 already ran on a given environment.

BEGIN;

-- Allow multiple sponsors per nomination: drop the UNIQUE (podcast_id, lower(x_handle)) index.
DROP INDEX IF EXISTS public.nomination_sponsors_nomination_idx;

-- Logo/image is now optional.
ALTER TABLE IF EXISTS public.nomination_sponsors
  ALTER COLUMN logo_url DROP NOT NULL;

-- Why this sponsor is backing the conversation (shown on the card).
ALTER TABLE IF EXISTS public.nomination_sponsors
  ADD COLUMN IF NOT EXISTS comment text;

-- Extensible metadata. Drives tier ranking/styling: { "tier": "gold"|"silver"|"bronze" }.
ALTER TABLE IF EXISTS public.nomination_sponsors
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Ordering within a tier (ascending).
ALTER TABLE IF EXISTS public.nomination_sponsors
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

-- Non-unique lookup index (replaces the dropped unique one) for public/admin reads.
CREATE INDEX IF NOT EXISTS nomination_sponsors_lookup_idx
  ON public.nomination_sponsors (podcast_id, lower(x_handle));

COMMIT;
