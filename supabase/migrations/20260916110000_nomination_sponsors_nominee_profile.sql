-- nomination_sponsors: add nominee_profile_id, the last nomination child table
-- still keyed on x_handle alone.
--
-- 20260610100010_nomination_children_nominee_profile.sql gave seven nomination
-- child tables (videos, catalysts, updates, metadata, embedded_media, shares,
-- research) a nominee_profile_id FK + backfill + sync trigger + index, making
-- profiles.id the join key and x_handle a synced display attribute.
-- nomination_sponsors was missed. The consequence is not cosmetic: an X-LESS
-- NOMINEE CAN NEVER HAVE A SPONSOR, because every read site filters on
-- x_handle and an X-less profile has none.
--
-- This closes that gap by reusing 20260610100010's own machinery verbatim --
-- same column definition, same backfill shape, same shared trigger function
-- (public.tg_sync_content_nominee_profile), same partial index -- so there is
-- one pattern for "a nomination child table's nominee identity", not two.
--
-- It is also a prerequisite for the nomination page's slug-keyed bundle RPCs
-- (see docs/architecture/nomination-page-ssr.md): those resolve a nominee to a
-- profiles.id and never touch x_handle, so a sponsor row reachable only by
-- handle would be invisible to them.
--
-- x_handle is intentionally NOT dropped here. It stays as the synced display
-- attribute the trigger maintains, exactly as on the other seven tables;
-- retiring the column is a separate change with its own read-site sweep.

BEGIN;

-- ── Column ────────────────────────────────────────────────────────────────
-- ON DELETE RESTRICT to match the seven siblings: a profile with sponsorship
-- history is not silently deletable.
ALTER TABLE public.nomination_sponsors
  ADD COLUMN IF NOT EXISTS nominee_profile_id UUID
    REFERENCES public.profiles(id) ON DELETE RESTRICT;

-- ── Backfill ──────────────────────────────────────────────────────────────
-- Pass 1: link rows whose handle already has a profile. profiles.x_handle and
-- nomination_sponsors.x_handle are both canonical @lowercase (20260429000000),
-- so plain equality uses the index.
UPDATE public.nomination_sponsors tbl
SET nominee_profile_id = p.id
FROM public.profiles p
WHERE tbl.nominee_profile_id IS NULL
  AND tbl.x_handle IS NOT NULL
  AND p.x_handle = tbl.x_handle;

-- Pass 2: auto-create reserved profiles for any handle with no row yet, then
-- re-link. handle_x_profile_lookup_trigger is disabled for the bulk insert for
-- the same reason 20260610100010 disables it -- it fires a net.http_post scrape
-- per net-new handle, which on a deploy is a thundering herd.
DO $$
DECLARE
  v_orphans INT;
BEGIN
  ALTER TABLE public.profiles DISABLE TRIGGER handle_x_profile_lookup_trigger;

  INSERT INTO public.profiles (x_handle, profile_type, node_type)
  SELECT DISTINCT tbl.x_handle, 'reserved', 'kol'
  FROM public.nomination_sponsors tbl
  WHERE tbl.nominee_profile_id IS NULL
    AND tbl.x_handle IS NOT NULL
  ON CONFLICT (x_handle) DO NOTHING;

  ALTER TABLE public.profiles ENABLE TRIGGER handle_x_profile_lookup_trigger;

  UPDATE public.nomination_sponsors tbl
  SET nominee_profile_id = p.id
  FROM public.profiles p
  WHERE tbl.nominee_profile_id IS NULL
    AND tbl.x_handle IS NOT NULL
    AND p.x_handle = tbl.x_handle;

  -- Verifier: fail the migration rather than leave a half-keyed table behind.
  SELECT COUNT(*) INTO v_orphans
  FROM public.nomination_sponsors
  WHERE nominee_profile_id IS NULL;

  IF v_orphans > 0 THEN
    RAISE EXCEPTION 'nomination_sponsors nominee backfill incomplete: % orphans', v_orphans;
  END IF;
  RAISE NOTICE 'nomination_sponsors: verifier OK (0 orphans)';
END $$;

-- x_handle is NOT NULL on this table, so every row now has a profile.
ALTER TABLE public.nomination_sponsors
  ALTER COLUMN nominee_profile_id SET NOT NULL;

-- ── Sync trigger ──────────────────────────────────────────────────────────
-- The SHARED function from 20260610100010 -- resolves handle -> profile (auto-
-- creating a reserved one), derives handle from profile, and rejects a
-- disagreeing pair. Not a copy: one definition of that rule for all eight
-- tables.
DROP TRIGGER IF EXISTS sync_content_nominee_profile ON public.nomination_sponsors;
CREATE TRIGGER sync_content_nominee_profile
  BEFORE INSERT OR UPDATE OF x_handle, nominee_profile_id ON public.nomination_sponsors
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_content_nominee_profile();

-- ── Index ─────────────────────────────────────────────────────────────────
-- Matches the seven siblings' (podcast_id, nominee_profile_id) shape: that is
-- exactly the predicate the page's sponsor read uses.
CREATE INDEX IF NOT EXISTS idx_nomination_sponsors_nominee_profile
  ON public.nomination_sponsors (podcast_id, nominee_profile_id);

COMMENT ON COLUMN public.nomination_sponsors.nominee_profile_id IS
'Canonical nominee identity (profiles.id). Read sites MUST filter on this, not
on x_handle -- an X-less nominee has no handle and was previously unable to
have a sponsor at all. x_handle remains as a trigger-synced display attribute.';

COMMIT;
