-- nomination_children_nominee_profile.sql
-- Adds nominee_profile_id FK to all 7 nomination-content ("children") tables.
--
-- Tables covered (one shared trigger function handles all 7):
--   1. nomination_videos           x_handle NOT NULL, CHECK @lower  → RESTRICT + NOT NULL FK
--   2. nomination_catalysts        x_handle NOT NULL, CHECK @lower  → RESTRICT + NOT NULL FK
--   3. nomination_updates          x_handle NOT NULL, CHECK @lower  → RESTRICT + NOT NULL FK
--   4. podcast_nomination_metadata x_handle NOT NULL, CHECK @lower  → RESTRICT + NOT NULL FK
--   5. podcast_embedded_media      x_handle NULLABLE, CHECK allows NULL → SET NULL, nullable FK
--   6. nomination_shares           x_handle NOT NULL, NO @lower CHECK (drift table) → dedupe+normalize+CHECK then RESTRICT + NOT NULL FK
--   7. podcast_nomination_research x_handle NOT NULL, NO @lower CHECK (drift table) → normalize+CHECK then RESTRICT + NOT NULL FK
--
-- NOTE: No parallel UNIQUE on nominee_profile_id added in this phase — deferred to
-- cleanup phase to avoid constraint-add aborts on legacy data with duplicate nominee
-- rows per podcast (e.g. nomination_shares per-sharer rows map to many FKs).
--
-- ON DELETE decision: RESTRICT for all tables (including nullable-handle
-- podcast_embedded_media). These are nominee-owned content rows; a profile delete
-- with attached content must be explicit. App delete paths already reparent or
-- clean up signatures before profile deletion; content rows act as a safety guard.

-- =========================================================================
-- SECTION 0 — Drift tables: dedupe + normalize + add CHECK
-- (nomination_shares, podcast_nomination_research)
-- =========================================================================

-- ── 0a. nomination_shares ─────────────────────────────────────────────────
-- UNIQUE (podcast_id, x_handle, sharer_id, platform) exists.
-- Empty table locally (0 rows); dedupe is idempotent on empty.

DO $$
DECLARE
  v_deleted INT;
BEGIN
  -- Dedupe: keep the oldest row per post-normalization (podcast_id, canonical_handle, sharer_id, platform) key.
  -- Uses a CTE to identify duplicates after normalizing handles, then deletes newer ones.
  WITH normalized AS (
    SELECT id,
           podcast_id,
           '@' || lower(regexp_replace(trim(x_handle), '^[@/]+', '')) AS canonical_handle,
           sharer_id,
           platform,
           created_at
    FROM public.nomination_shares
    WHERE x_handle IS NOT NULL
  ),
  ranked AS (
    SELECT id,
           ROW_NUMBER() OVER (
             PARTITION BY podcast_id, canonical_handle, sharer_id, platform
             ORDER BY created_at ASC, id ASC
           ) AS rn
    FROM normalized
  ),
  to_delete AS (SELECT id FROM ranked WHERE rn > 1)
  DELETE FROM public.nomination_shares WHERE id IN (SELECT id FROM to_delete);

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RAISE NOTICE 'nomination_shares dedupe: deleted % duplicate row(s)', v_deleted;
END $$;

-- Normalize handle values in nomination_shares.
UPDATE public.nomination_shares
SET x_handle = '@' || lower(regexp_replace(trim(x_handle), '^[@/]+', ''))
WHERE x_handle IS NOT NULL
  AND x_handle <> '@' || lower(regexp_replace(trim(x_handle), '^[@/]+', ''));

-- Add canonical CHECK on nomination_shares (guarded).
DO $$ BEGIN
  ALTER TABLE public.nomination_shares
    ADD CONSTRAINT chk_nomination_shares_x_handle_at_lower
    CHECK (x_handle = lower(x_handle) AND x_handle LIKE '@%');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 0b. podcast_nomination_research ───────────────────────────────────────
-- UNIQUE (podcast_id, x_handle) exists.
-- x_handle NOT NULL. Empty table locally; dedupe is idempotent on empty.

DO $$
DECLARE
  v_deleted INT;
BEGIN
  -- Dedupe: keep the oldest row per post-normalization (podcast_id, canonical_handle) key.
  WITH normalized AS (
    SELECT id,
           podcast_id,
           '@' || lower(regexp_replace(trim(x_handle), '^[@/]+', '')) AS canonical_handle,
           created_at
    FROM public.podcast_nomination_research
    WHERE x_handle IS NOT NULL
  ),
  ranked AS (
    SELECT id,
           ROW_NUMBER() OVER (
             PARTITION BY podcast_id, canonical_handle
             ORDER BY created_at ASC, id ASC
           ) AS rn
    FROM normalized
  ),
  to_delete AS (SELECT id FROM ranked WHERE rn > 1)
  DELETE FROM public.podcast_nomination_research WHERE id IN (SELECT id FROM to_delete);

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RAISE NOTICE 'podcast_nomination_research dedupe: deleted % duplicate row(s)', v_deleted;
END $$;

-- Normalize handle values in podcast_nomination_research.
UPDATE public.podcast_nomination_research
SET x_handle = '@' || lower(regexp_replace(trim(x_handle), '^[@/]+', ''))
WHERE x_handle IS NOT NULL
  AND x_handle <> '@' || lower(regexp_replace(trim(x_handle), '^[@/]+', ''));

-- Add canonical CHECK on podcast_nomination_research (guarded).
DO $$ BEGIN
  ALTER TABLE public.podcast_nomination_research
    ADD CONSTRAINT chk_podcast_nomination_research_x_handle_at_lower
    CHECK (x_handle = lower(x_handle) AND x_handle LIKE '@%');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- =========================================================================
-- SECTION 1 — Add nominee_profile_id column to all 7 tables
-- =========================================================================
-- All 7 get ON DELETE RESTRICT (see file header rationale).
-- Tables with NOT NULL x_handle: FK will be set NOT NULL after backfill.
-- podcast_embedded_media (nullable x_handle): FK stays nullable.

ALTER TABLE public.nomination_videos
  ADD COLUMN IF NOT EXISTS nominee_profile_id UUID
    REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE public.nomination_catalysts
  ADD COLUMN IF NOT EXISTS nominee_profile_id UUID
    REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE public.nomination_updates
  ADD COLUMN IF NOT EXISTS nominee_profile_id UUID
    REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE public.podcast_nomination_metadata
  ADD COLUMN IF NOT EXISTS nominee_profile_id UUID
    REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE public.podcast_embedded_media
  ADD COLUMN IF NOT EXISTS nominee_profile_id UUID
    REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE public.nomination_shares
  ADD COLUMN IF NOT EXISTS nominee_profile_id UUID
    REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE public.podcast_nomination_research
  ADD COLUMN IF NOT EXISTS nominee_profile_id UUID
    REFERENCES public.profiles(id) ON DELETE RESTRICT;

-- =========================================================================
-- SECTION 2 — Backfill nominee_profile_id for all 7 tables
-- =========================================================================
-- Per-table: pass1 link existing profiles, collect-unmatched, ONE combined
-- auto-create pass (trigger disabled), pass2 re-link, verifier.

DO $$
DECLARE
  v_orphans INT;
  t         TEXT;
  tables    TEXT[] := ARRAY[
    'nomination_videos',
    'nomination_catalysts',
    'nomination_updates',
    'podcast_nomination_metadata',
    'podcast_embedded_media',
    'nomination_shares',
    'podcast_nomination_research'
  ];
BEGIN
  -- ── Pass 1 per table: link by canonical equality to existing profiles ──
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format(
      'UPDATE public.%I tbl
       SET nominee_profile_id = p.id
       FROM public.profiles p
       WHERE tbl.nominee_profile_id IS NULL
         AND tbl.x_handle IS NOT NULL
         AND p.x_handle = tbl.x_handle',
      t
    );
    RAISE NOTICE '%: pass1 link done', t;
  END LOOP;

  -- ── ONE combined auto-create pass (all 7 tables) ──────────────────────
  -- Disable the legacy scrape-on-insert trigger for the bulk auto-create:
  -- it would enqueue net.http_post per net-new handle (thundering herd on deploy).
  ALTER TABLE public.profiles DISABLE TRIGGER handle_x_profile_lookup_trigger;

  FOREACH t IN ARRAY tables LOOP
    EXECUTE format(
      'INSERT INTO public.profiles (x_handle, profile_type, node_type)
       SELECT DISTINCT tbl.x_handle, ''reserved'', ''kol''
       FROM public.%I tbl
       WHERE tbl.nominee_profile_id IS NULL
         AND tbl.x_handle IS NOT NULL
       ON CONFLICT (x_handle) DO NOTHING',
      t
    );
  END LOOP;

  ALTER TABLE public.profiles ENABLE TRIGGER handle_x_profile_lookup_trigger;

  -- ── Pass 2 per table: re-link newly created profiles ──────────────────
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format(
      'UPDATE public.%I tbl
       SET nominee_profile_id = p.id
       FROM public.profiles p
       WHERE tbl.nominee_profile_id IS NULL
         AND tbl.x_handle IS NOT NULL
         AND p.x_handle = tbl.x_handle',
      t
    );
    RAISE NOTICE '%: pass2 re-link done', t;
  END LOOP;

  -- ── Per-table verifier (scoped to rows where x_handle IS NOT NULL) ────
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format(
      'SELECT count(*) FROM public.%I
       WHERE x_handle IS NOT NULL AND nominee_profile_id IS NULL',
      t
    ) INTO v_orphans;
    IF v_orphans > 0 THEN
      RAISE EXCEPTION '% nominee backfill incomplete: % orphans', t, v_orphans;
    END IF;
    RAISE NOTICE '%: verifier OK (0 orphans)', t;
  END LOOP;
END $$;

-- =========================================================================
-- SECTION 3 — SET NOT NULL on FK for tables with NOT NULL x_handle
-- (podcast_embedded_media stays nullable — x_handle is nullable there)
-- =========================================================================
ALTER TABLE public.nomination_videos
  ALTER COLUMN nominee_profile_id SET NOT NULL;

ALTER TABLE public.nomination_catalysts
  ALTER COLUMN nominee_profile_id SET NOT NULL;

ALTER TABLE public.nomination_updates
  ALTER COLUMN nominee_profile_id SET NOT NULL;

ALTER TABLE public.podcast_nomination_metadata
  ALTER COLUMN nominee_profile_id SET NOT NULL;

ALTER TABLE public.nomination_shares
  ALTER COLUMN nominee_profile_id SET NOT NULL;

ALTER TABLE public.podcast_nomination_research
  ALTER COLUMN nominee_profile_id SET NOT NULL;

-- podcast_embedded_media.nominee_profile_id stays nullable (x_handle nullable).

-- =========================================================================
-- SECTION 4 — Generic sync trigger function (shared by all 7 tables)
-- =========================================================================
-- Handles all three cases:
--   a) both NULL → valid only if table allows it (x_handle NOT NULL tables
--      reject via column constraint before trigger logic would fire, so
--      RETURN NEW is safe; nullable tables like podcast_embedded_media allow it).
--   b) handle-only → normalize, resolve or auto-create reserved profile.
--   c) FK-only → derive x_handle from profile.
--   d) both set → must agree (consistency check).
-- Context: called as BEFORE INSERT OR UPDATE OF x_handle, nominee_profile_id.

CREATE OR REPLACE FUNCTION public.tg_sync_content_nominee_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_profile_id     UUID;
  v_profile_handle TEXT;
BEGIN
  -- Both NULL: valid for nullable-handle tables (e.g. podcast_embedded_media).
  -- For NOT NULL handle tables, PostgreSQL enforces column NOT NULL *after* BEFORE
  -- triggers complete — so RETURN NEW here is safe; the INSERT still fails on the
  -- returned row's NULL x_handle constraint. The trigger simply avoids adding a
  -- redundant error message in that path.
  IF NEW.x_handle IS NULL AND NEW.nominee_profile_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Normalize handle: strip leading @ / slashes, force @lowercase.
  IF NEW.x_handle IS NOT NULL THEN
    NEW.x_handle := '@' || lower(regexp_replace(NEW.x_handle, '^[@/]+', ''));
  END IF;

  -- Both set: they must agree.
  IF NEW.x_handle IS NOT NULL AND NEW.nominee_profile_id IS NOT NULL THEN
    SELECT x_handle INTO v_profile_handle
    FROM public.profiles WHERE id = NEW.nominee_profile_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'nominee profile % does not exist (table: %)',
        NEW.nominee_profile_id, TG_TABLE_NAME;
    END IF;
    IF v_profile_handle IS DISTINCT FROM NEW.x_handle THEN
      RAISE EXCEPTION '%.x_handle % does not match nominee profile % (its handle: %)',
        TG_TABLE_NAME, NEW.x_handle, NEW.nominee_profile_id, v_profile_handle;
    END IF;
    RETURN NEW;
  END IF;

  -- Handle only: resolve or auto-create a reserved profile (race-safe).
  IF NEW.x_handle IS NOT NULL THEN
    SELECT id INTO v_profile_id FROM public.profiles WHERE x_handle = NEW.x_handle;
    IF v_profile_id IS NULL THEN
      INSERT INTO public.profiles (x_handle, profile_type, node_type)
      VALUES (NEW.x_handle, 'reserved', 'kol')
      ON CONFLICT (x_handle) DO NOTHING
      RETURNING id INTO v_profile_id;
      IF v_profile_id IS NULL THEN
        SELECT id INTO v_profile_id FROM public.profiles WHERE x_handle = NEW.x_handle;
      END IF;
      IF v_profile_id IS NULL THEN
        RAISE EXCEPTION '%.tg_sync_content_nominee_profile: could not resolve profile for %',
          TG_TABLE_NAME, NEW.x_handle;
      END IF;
    END IF;
    NEW.nominee_profile_id := v_profile_id;
    RETURN NEW;
  END IF;

  -- FK only: derive x_handle from the profile (may be NULL for X-less nominees).
  SELECT x_handle INTO v_profile_handle
  FROM public.profiles WHERE id = NEW.nominee_profile_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'nominee profile % does not exist (table: %)',
      NEW.nominee_profile_id, TG_TABLE_NAME;
  END IF;
  NEW.x_handle := v_profile_handle;  -- NULL for X-less nominees (valid on nullable tables only)
  RETURN NEW;
END;
$$;
-- SECURITY DEFINER: content writers must auto-create reserved profiles despite
-- profiles RLS. EXECUTE revoked below for hygiene (trigger functions cannot be
-- invoked directly anyway).
REVOKE EXECUTE ON FUNCTION public.tg_sync_content_nominee_profile()
  FROM PUBLIC, anon, authenticated;

-- Attach the trigger to all 7 tables.
DROP TRIGGER IF EXISTS sync_content_nominee_profile ON public.nomination_videos;
CREATE TRIGGER sync_content_nominee_profile
  BEFORE INSERT OR UPDATE OF x_handle, nominee_profile_id ON public.nomination_videos
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_content_nominee_profile();

DROP TRIGGER IF EXISTS sync_content_nominee_profile ON public.nomination_catalysts;
CREATE TRIGGER sync_content_nominee_profile
  BEFORE INSERT OR UPDATE OF x_handle, nominee_profile_id ON public.nomination_catalysts
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_content_nominee_profile();

DROP TRIGGER IF EXISTS sync_content_nominee_profile ON public.nomination_updates;
CREATE TRIGGER sync_content_nominee_profile
  BEFORE INSERT OR UPDATE OF x_handle, nominee_profile_id ON public.nomination_updates
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_content_nominee_profile();

DROP TRIGGER IF EXISTS sync_content_nominee_profile ON public.podcast_nomination_metadata;
CREATE TRIGGER sync_content_nominee_profile
  BEFORE INSERT OR UPDATE OF x_handle, nominee_profile_id ON public.podcast_nomination_metadata
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_content_nominee_profile();

DROP TRIGGER IF EXISTS sync_content_nominee_profile ON public.podcast_embedded_media;
CREATE TRIGGER sync_content_nominee_profile
  BEFORE INSERT OR UPDATE OF x_handle, nominee_profile_id ON public.podcast_embedded_media
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_content_nominee_profile();

DROP TRIGGER IF EXISTS sync_content_nominee_profile ON public.nomination_shares;
CREATE TRIGGER sync_content_nominee_profile
  BEFORE INSERT OR UPDATE OF x_handle, nominee_profile_id ON public.nomination_shares
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_content_nominee_profile();

DROP TRIGGER IF EXISTS sync_content_nominee_profile ON public.podcast_nomination_research;
CREATE TRIGGER sync_content_nominee_profile
  BEFORE INSERT OR UPDATE OF x_handle, nominee_profile_id ON public.podcast_nomination_research
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_content_nominee_profile();

-- =========================================================================
-- SECTION 5 — Partial indexes
-- =========================================================================
-- All 7 tables have podcast_id — index (podcast_id, nominee_profile_id).

CREATE INDEX IF NOT EXISTS idx_nomination_videos_nominee_profile
  ON public.nomination_videos (podcast_id, nominee_profile_id)
  WHERE nominee_profile_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_nomination_catalysts_nominee_profile
  ON public.nomination_catalysts (podcast_id, nominee_profile_id)
  WHERE nominee_profile_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_nomination_updates_nominee_profile
  ON public.nomination_updates (podcast_id, nominee_profile_id)
  WHERE nominee_profile_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_podcast_nomination_metadata_nominee_profile
  ON public.podcast_nomination_metadata (podcast_id, nominee_profile_id)
  WHERE nominee_profile_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_podcast_embedded_media_nominee_profile
  ON public.podcast_embedded_media (podcast_id, nominee_profile_id)
  WHERE nominee_profile_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_nomination_shares_nominee_profile
  ON public.nomination_shares (podcast_id, nominee_profile_id)
  WHERE nominee_profile_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_podcast_nomination_research_nominee_profile
  ON public.podcast_nomination_research (podcast_id, nominee_profile_id)
  WHERE nominee_profile_id IS NOT NULL;

-- =========================================================================
-- SECTION 6 — Column comments
-- =========================================================================
COMMENT ON COLUMN public.nomination_videos.nominee_profile_id IS
  'Nominee identity (profiles.id). x_handle is a derived canonical attribute '
  'kept in sync by tg_sync_content_nominee_profile trigger. Both are always non-NULL.';

COMMENT ON COLUMN public.nomination_catalysts.nominee_profile_id IS
  'Nominee identity (profiles.id). x_handle is a derived canonical attribute '
  'kept in sync by tg_sync_content_nominee_profile trigger. Both are always non-NULL.';

COMMENT ON COLUMN public.nomination_updates.nominee_profile_id IS
  'Nominee identity (profiles.id). x_handle is a derived canonical attribute '
  'kept in sync by tg_sync_content_nominee_profile trigger. Both are always non-NULL.';

COMMENT ON COLUMN public.podcast_nomination_metadata.nominee_profile_id IS
  'Nominee identity (profiles.id). x_handle is a derived canonical attribute '
  'kept in sync by tg_sync_content_nominee_profile trigger. Both are always non-NULL.';

COMMENT ON COLUMN public.podcast_embedded_media.nominee_profile_id IS
  'Nominee identity (profiles.id). NULL = podcast-level or speaker media with no nominee. '
  'x_handle kept in sync by tg_sync_content_nominee_profile trigger (may be NULL for X-less nominees).';

COMMENT ON COLUMN public.nomination_shares.nominee_profile_id IS
  'Nominee identity (profiles.id). x_handle is a derived canonical attribute '
  'kept in sync by tg_sync_content_nominee_profile trigger. Both are always non-NULL.';

COMMENT ON COLUMN public.podcast_nomination_research.nominee_profile_id IS
  'Nominee identity (profiles.id). x_handle is a derived canonical attribute '
  'kept in sync by tg_sync_content_nominee_profile trigger. Both are always non-NULL.';
