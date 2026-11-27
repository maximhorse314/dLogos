-- nomination_content_nominee_profile_unique.sql
--
-- Cleanup-phase follow-up to 20260610100010_nomination_children_nominee_profile.sql,
-- which added `nominee_profile_id` to nomination-content tables but deliberately
-- deferred adding a UNIQUE constraint on it ("to avoid constraint-add aborts on
-- legacy data with duplicate nominee rows per podcast").
--
-- Scoped to the 2 tables campaign-ops' AI seeding (ops-runner/src/campaigns/seeding/
-- sections.ts) upserts by (podcast_id, x_handle[, name]): `podcast_nomination_metadata`
-- and `nomination_catalysts`. Seeding an X-less nominee writes `x_handle: ''` (empty
-- string, not NULL — the column is NOT NULL on both tables), which collides across
-- DIFFERENT X-less nominees on the same podcast under the existing x_handle-keyed
-- UNIQUE constraint. Adding a UNIQUE on (podcast_id, nominee_profile_id[, name])
-- gives the seeding upserts a collision-safe conflict target regardless of whether
-- the nominee has an X handle. `nominee_profile_id` is NOT NULL on both tables
-- (backfilled + constrained in 20260610100010), so a plain (non-partial) UNIQUE is safe.

DO $$
DECLARE
  v_dupes INT;
BEGIN
  SELECT COUNT(*) INTO v_dupes FROM (
    SELECT podcast_id, nominee_profile_id
    FROM public.podcast_nomination_metadata
    GROUP BY podcast_id, nominee_profile_id
    HAVING COUNT(*) > 1
  ) d;
  IF v_dupes > 0 THEN
    RAISE EXCEPTION 'podcast_nomination_metadata: % duplicate (podcast_id, nominee_profile_id) group(s) — resolve before adding the UNIQUE constraint', v_dupes;
  END IF;
END $$;

DO $$
DECLARE
  v_dupes INT;
BEGIN
  SELECT COUNT(*) INTO v_dupes FROM (
    SELECT podcast_id, nominee_profile_id, name
    FROM public.nomination_catalysts
    GROUP BY podcast_id, nominee_profile_id, name
    HAVING COUNT(*) > 1
  ) d;
  IF v_dupes > 0 THEN
    RAISE EXCEPTION 'nomination_catalysts: % duplicate (podcast_id, nominee_profile_id, name) group(s) — resolve before adding the UNIQUE constraint', v_dupes;
  END IF;
END $$;

ALTER TABLE public.podcast_nomination_metadata
  ADD CONSTRAINT podcast_nomination_metadata_podcast_nominee_profile_unique
  UNIQUE (podcast_id, nominee_profile_id);

ALTER TABLE public.nomination_catalysts
  ADD CONSTRAINT nomination_catalysts_podcast_nominee_profile_name_unique
  UNIQUE (podcast_id, nominee_profile_id, name);
