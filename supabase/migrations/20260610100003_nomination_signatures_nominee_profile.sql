-- nomination_signatures gets nominee_profile_id as THE nominee identity.
-- x_handle becomes nullable (people without X accounts can be nominated).
-- A BEFORE trigger keeps the pair coherent and auto-creates reserved profiles
-- for brand-new handles. v1 RPCs (create_nomination_signature etc.) keep
-- working unchanged: they write x_handle, the trigger fills nominee_profile_id.

-- 1. Column (RESTRICT: deleting a profile that holds signatures must be explicit).
ALTER TABLE public.nomination_signatures
  ADD COLUMN IF NOT EXISTS nominee_profile_id UUID REFERENCES public.profiles(id) ON DELETE RESTRICT;

-- 2. x_handle optional + CHECK relaxed to allow NULL.
ALTER TABLE public.nomination_signatures ALTER COLUMN x_handle DROP NOT NULL;
ALTER TABLE public.nomination_signatures
  DROP CONSTRAINT IF EXISTS chk_nomination_signatures_x_handle_at_lower;
ALTER TABLE public.nomination_signatures
  ADD CONSTRAINT chk_nomination_signatures_x_handle_at_lower
  CHECK (x_handle IS NULL OR (x_handle = lower(x_handle) AND x_handle LIKE '@%'));

-- 3. Backfill (BEFORE attaching the trigger so the per-row consistency check
-- doesn't run for every backfilled row).
DO $$
DECLARE
  v_orphans INT;
BEGIN
  UPDATE public.nomination_signatures ns
  SET nominee_profile_id = p.id
  FROM public.profiles p
  WHERE ns.nominee_profile_id IS NULL
    AND ns.x_handle IS NOT NULL
    AND p.x_handle = ns.x_handle;

  -- handles that exist on NO profile (not even via the reserved_profiles merge)
  -- become fresh reserved profiles, then link.
  -- Disable the legacy scrape-on-insert trigger for the bulk auto-create:
  -- it would enqueue one net.http_post per net-new handle (thundering herd on
  -- deploy). The INSERT sets node_type explicitly; no trigger logic is needed.
  ALTER TABLE public.profiles DISABLE TRIGGER handle_x_profile_lookup_trigger;

  INSERT INTO public.profiles (x_handle, profile_type, node_type)
  SELECT DISTINCT ns.x_handle, 'reserved', 'kol'
  FROM public.nomination_signatures ns
  WHERE ns.nominee_profile_id IS NULL AND ns.x_handle IS NOT NULL
  ON CONFLICT (x_handle) DO NOTHING;

  ALTER TABLE public.profiles ENABLE TRIGGER handle_x_profile_lookup_trigger;

  UPDATE public.nomination_signatures ns
  SET nominee_profile_id = p.id
  FROM public.profiles p
  WHERE ns.nominee_profile_id IS NULL
    AND ns.x_handle IS NOT NULL
    AND p.x_handle = ns.x_handle;

  SELECT COUNT(*) INTO v_orphans
  FROM public.nomination_signatures
  WHERE x_handle IS NOT NULL AND nominee_profile_id IS NULL;
  IF v_orphans > 0 THEN
    RAISE EXCEPTION 'signature nominee backfill incomplete: % orphans', v_orphans;
  END IF;
END $$;

-- 4. Sync trigger.
CREATE OR REPLACE FUNCTION public.tg_sync_nominee_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_profile_id     UUID;
  v_profile_handle TEXT;
BEGIN
  IF NEW.x_handle IS NULL AND NEW.nominee_profile_id IS NULL THEN
    RAISE EXCEPTION 'nomination_signatures: either x_handle or nominee_profile_id is required';
  END IF;

  IF NEW.x_handle IS NOT NULL THEN
    NEW.x_handle := '@' || lower(regexp_replace(NEW.x_handle, '^[@/]+', ''));
  END IF;

  -- Both set: they must agree.
  IF NEW.x_handle IS NOT NULL AND NEW.nominee_profile_id IS NOT NULL THEN
    SELECT x_handle INTO v_profile_handle
    FROM public.profiles WHERE id = NEW.nominee_profile_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'nomination_signatures: nominee profile % does not exist', NEW.nominee_profile_id;
    END IF;
    IF v_profile_handle IS DISTINCT FROM NEW.x_handle THEN
      RAISE EXCEPTION 'nomination_signatures: x_handle % does not match nominee profile % (its handle: %)',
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
        RAISE EXCEPTION 'nomination_signatures: could not resolve profile for %', NEW.x_handle;
      END IF;
    END IF;
    NEW.nominee_profile_id := v_profile_id;
    RETURN NEW;
  END IF;

  -- FK only: derive x_handle from the profile (stays NULL for X-less nominees — valid).
  SELECT x_handle INTO v_profile_handle
  FROM public.profiles WHERE id = NEW.nominee_profile_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'nomination_signatures: nominee profile % does not exist', NEW.nominee_profile_id;
  END IF;
  NEW.x_handle := v_profile_handle;
  RETURN NEW;
END;
$$;
-- SECURITY DEFINER: anon/auth signature writers must auto-create reserved profiles
-- despite profiles RLS. EXECUTE revoked below for hygiene (trigger functions
-- cannot be invoked directly anyway).
REVOKE EXECUTE ON FUNCTION public.tg_sync_nominee_profile() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sync_nominee_profile ON public.nomination_signatures;
CREATE TRIGGER sync_nominee_profile
  BEFORE INSERT OR UPDATE OF x_handle, nominee_profile_id ON public.nomination_signatures
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_nominee_profile();

-- 5. Lock down + dedupe key + index.
ALTER TABLE public.nomination_signatures ALTER COLUMN nominee_profile_id SET NOT NULL;

DO $$ BEGIN
  ALTER TABLE public.nomination_signatures
    ADD CONSTRAINT nomination_signatures_podcast_nominee_email_unique
    UNIQUE (podcast_id, nominee_profile_id, email);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- Cannot collide on existing data: signatures x_handle is canonical (CHECK) and unique
-- per person (profiles_x_handle_unique), so (podcast,x_handle,email) uniqueness implies
-- (podcast,nominee_profile_id,email) uniqueness for backfilled rows.

CREATE INDEX IF NOT EXISTS idx_nomination_signatures_nominee_profile
  ON public.nomination_signatures (podcast_id, nominee_profile_id);

COMMENT ON COLUMN public.nomination_signatures.nominee_profile_id IS
  'THE nominee identity (profiles.id). x_handle is a derived, optional attribute kept in sync by trigger; NULL x_handle = nominee has no X account.';
