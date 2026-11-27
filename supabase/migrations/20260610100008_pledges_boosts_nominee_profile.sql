-- pledges + nomination_boosts get nominee_profile_id as the nominee identity.
--
-- podcast_pledges.x_handle is NULLABLE (podcast-level pledges have no guest) and
-- already canonical (CHECK chk_podcast_pledges_x_handle_at_lower from 20260429).
-- → mirror the TOPICS recipe: nullable FK, ON DELETE SET NULL, both-NULL valid.
--
-- nomination_boosts.x_handle is NOT NULL and already canonical
-- (CHECK nomination_boosts_x_handle_canonical ~ '^@[a-z0-9_]+$' from 20260512).
-- No drift in practice (table was created after canonicalization was enforced).
-- → mirror the SIGNATURES recipe: backfill, SET NOT NULL on FK.

-- =========================================================================
-- PART 1 — podcast_pledges
-- =========================================================================

-- 1a. Add nullable nominee_profile_id.
--     ON DELETE SET NULL: deleting a speaker profile demotes the pledge to
--     podcast-level rather than blocking the delete or cascading the row.
ALTER TABLE public.podcast_pledges
  ADD COLUMN IF NOT EXISTS nominee_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 1b. Backfill (BEFORE attaching the trigger so the per-row consistency check
--     doesn't run for every backfilled row).
DO $$
DECLARE
  v_orphans INT;
BEGIN
  -- Pass 1: link by canonical equality to existing profiles.
  UPDATE public.podcast_pledges pp
  SET nominee_profile_id = p.id
  FROM public.profiles p
  WHERE pp.nominee_profile_id IS NULL
    AND pp.x_handle IS NOT NULL
    AND p.x_handle = pp.x_handle;

  -- Pass 2: auto-create reserved profiles for unmatched handles.
  -- Disable the legacy scrape-on-insert trigger for the bulk auto-create:
  -- it would enqueue one net.http_post per net-new handle (thundering herd on
  -- deploy). The INSERT sets node_type explicitly; no trigger logic is needed.
  ALTER TABLE public.profiles DISABLE TRIGGER handle_x_profile_lookup_trigger;

  INSERT INTO public.profiles (x_handle, profile_type, node_type)
  SELECT DISTINCT pp.x_handle, 'reserved', 'kol'
  FROM public.podcast_pledges pp
  WHERE pp.nominee_profile_id IS NULL AND pp.x_handle IS NOT NULL
  ON CONFLICT (x_handle) DO NOTHING;

  ALTER TABLE public.profiles ENABLE TRIGGER handle_x_profile_lookup_trigger;

  -- Pass 3: re-link (catches any that were just created above).
  UPDATE public.podcast_pledges pp
  SET nominee_profile_id = p.id
  FROM public.profiles p
  WHERE pp.nominee_profile_id IS NULL
    AND pp.x_handle IS NOT NULL
    AND p.x_handle = pp.x_handle;

  -- Verifier: no row may have a non-NULL handle but a NULL profile_id.
  SELECT COUNT(*) INTO v_orphans
  FROM public.podcast_pledges
  WHERE x_handle IS NOT NULL AND nominee_profile_id IS NULL;
  IF v_orphans > 0 THEN
    RAISE EXCEPTION 'podcast_pledges nominee backfill incomplete: % orphans', v_orphans;
  END IF;
END $$;

-- 1c. Sync trigger.
CREATE OR REPLACE FUNCTION public.tg_sync_pledge_nominee_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_profile_id     UUID;
  v_profile_handle TEXT;
BEGIN
  -- Podcast-level pledge: both NULL is valid (unlike nomination_signatures).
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
      RAISE EXCEPTION 'podcast_pledges: nominee profile % does not exist', NEW.nominee_profile_id;
    END IF;
    IF v_profile_handle IS DISTINCT FROM NEW.x_handle THEN
      RAISE EXCEPTION 'podcast_pledges: x_handle % does not match nominee profile % (its handle: %)',
        NEW.x_handle, NEW.nominee_profile_id, v_profile_handle;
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
        RAISE EXCEPTION 'podcast_pledges: could not resolve profile for %', NEW.x_handle;
      END IF;
    END IF;
    NEW.nominee_profile_id := v_profile_id;
    RETURN NEW;
  END IF;

  -- FK only: derive x_handle from the profile (NULL ok — X-less nominee).
  SELECT x_handle INTO v_profile_handle
  FROM public.profiles WHERE id = NEW.nominee_profile_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'podcast_pledges: nominee profile % does not exist', NEW.nominee_profile_id;
  END IF;
  NEW.x_handle := v_profile_handle;  -- may be NULL for X-less nominees
  RETURN NEW;
END;
$$;
-- SECURITY DEFINER: pledge writers must auto-create reserved profiles despite
-- profiles RLS. EXECUTE revoked below for hygiene (trigger functions cannot be
-- invoked directly anyway).
REVOKE EXECUTE ON FUNCTION public.tg_sync_pledge_nominee_profile() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tg_sync_pledge_nominee_profile ON public.podcast_pledges;
CREATE TRIGGER tg_sync_pledge_nominee_profile
  BEFORE INSERT OR UPDATE OF x_handle, nominee_profile_id ON public.podcast_pledges
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_pledge_nominee_profile();

-- 1d. Partial index (useful for joining pledges → nominees with a profile).
CREATE INDEX IF NOT EXISTS idx_podcast_pledges_nominee_profile
  ON public.podcast_pledges (podcast_id, nominee_profile_id)
  WHERE nominee_profile_id IS NOT NULL;

COMMENT ON COLUMN public.podcast_pledges.nominee_profile_id IS
  'Nominee identity (profiles.id). NULL = podcast-level pledge (no guest). '
  'x_handle is a derived, optional attribute kept in sync by trigger; '
  'NULL x_handle = nominee has no X account (profile_id is still set).';

-- =========================================================================
-- PART 2 — nomination_boosts
-- =========================================================================
-- x_handle is NOT NULL and already canonical (CHECK nomination_boosts_x_handle_canonical).
-- No drift in practice — the table was created post-canonicalization.
-- Mirror the SIGNATURES recipe: backfill, then SET NOT NULL on the FK.

-- 2a. Add nullable nominee_profile_id (will be set NOT NULL after backfill).
--     ON DELETE SET NULL: a deleted speaker profile keeps the boost row intact
--     with just the x_handle. Callers can re-resolve if needed.
ALTER TABLE public.nomination_boosts
  ADD COLUMN IF NOT EXISTS nominee_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 2b. Backfill.
DO $$
DECLARE
  v_orphans INT;
BEGIN
  -- Pass 1: link by canonical equality to existing profiles.
  UPDATE public.nomination_boosts nb
  SET nominee_profile_id = p.id
  FROM public.profiles p
  WHERE nb.nominee_profile_id IS NULL
    AND p.x_handle = nb.x_handle;

  -- Pass 2: auto-create reserved profiles for unmatched handles.
  ALTER TABLE public.profiles DISABLE TRIGGER handle_x_profile_lookup_trigger;

  INSERT INTO public.profiles (x_handle, profile_type, node_type)
  SELECT DISTINCT nb.x_handle, 'reserved', 'kol'
  FROM public.nomination_boosts nb
  WHERE nb.nominee_profile_id IS NULL
  ON CONFLICT (x_handle) DO NOTHING;

  ALTER TABLE public.profiles ENABLE TRIGGER handle_x_profile_lookup_trigger;

  -- Pass 3: re-link.
  UPDATE public.nomination_boosts nb
  SET nominee_profile_id = p.id
  FROM public.profiles p
  WHERE nb.nominee_profile_id IS NULL
    AND p.x_handle = nb.x_handle;

  -- Verifier: no row may lack a profile_id (x_handle is always non-NULL here).
  SELECT COUNT(*) INTO v_orphans
  FROM public.nomination_boosts
  WHERE nominee_profile_id IS NULL;
  IF v_orphans > 0 THEN
    RAISE EXCEPTION 'nomination_boosts nominee backfill incomplete: % orphans', v_orphans;
  END IF;
END $$;

-- 2c. Sync trigger.
CREATE OR REPLACE FUNCTION public.tg_sync_boost_nominee_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_profile_id     UUID;
  v_profile_handle TEXT;
BEGIN
  -- x_handle is NOT NULL on nomination_boosts — both NULL is never valid here.
  -- Normalize handle: strip leading @ / slashes, force @lowercase.
  NEW.x_handle := '@' || lower(regexp_replace(NEW.x_handle, '^[@/]+', ''));

  -- Both set: they must agree.
  IF NEW.nominee_profile_id IS NOT NULL THEN
    SELECT x_handle INTO v_profile_handle
    FROM public.profiles WHERE id = NEW.nominee_profile_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'nomination_boosts: nominee profile % does not exist', NEW.nominee_profile_id;
    END IF;
    IF v_profile_handle IS DISTINCT FROM NEW.x_handle THEN
      RAISE EXCEPTION 'nomination_boosts: x_handle % does not match nominee profile % (its handle: %)',
        NEW.x_handle, NEW.nominee_profile_id, v_profile_handle;
    END IF;
    RETURN NEW;
  END IF;

  -- Handle only: resolve or auto-create a reserved profile (race-safe).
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
      RAISE EXCEPTION 'nomination_boosts: could not resolve profile for %', NEW.x_handle;
    END IF;
  END IF;
  NEW.nominee_profile_id := v_profile_id;
  RETURN NEW;
END;
$$;
-- SECURITY DEFINER: service-role boost writers must auto-create reserved profiles.
-- EXECUTE revoked below for hygiene.
REVOKE EXECUTE ON FUNCTION public.tg_sync_boost_nominee_profile() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tg_sync_boost_nominee_profile ON public.nomination_boosts;
CREATE TRIGGER tg_sync_boost_nominee_profile
  BEFORE INSERT OR UPDATE OF x_handle, nominee_profile_id ON public.nomination_boosts
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_boost_nominee_profile();

-- 2d. Lock down FK: every boost must resolve to a profile (x_handle NOT NULL
--     guarantees this after backfill; the trigger maintains it going forward).
ALTER TABLE public.nomination_boosts ALTER COLUMN nominee_profile_id SET NOT NULL;

-- 2e. Partial index.
CREATE INDEX IF NOT EXISTS idx_nomination_boosts_nominee_profile
  ON public.nomination_boosts (podcast_id, nominee_profile_id);

COMMENT ON COLUMN public.nomination_boosts.nominee_profile_id IS
  'Nominee identity (profiles.id). x_handle is a derived canonical attribute '
  'kept in sync by trigger. Both are always non-NULL on nomination_boosts.';
