-- Boost identity goes nominee_profile_id-first so every profile kind can be
-- boosted, including X-less nominees (follow-up to the 2026-06 profiles
-- consolidation; guest pages are slug-canonical and no longer know a handle).
--
-- Before: nomination_boosts.x_handle was NOT NULL and the sync trigger only
-- resolved the FK *from* the handle, so an FK-only insert raised a mismatch
-- (profile handle vs NULL). Now the trigger mirrors the PLEDGES recipe
-- (tg_sync_pledge_nominee_profile): handle-only resolves/auto-creates,
-- FK-only derives the handle from the profile (NULL ok = X-less nominee).
-- Unlike pledges, both-NULL stays invalid — a boost always targets a nominee.

-- 1. x_handle becomes optional. The canonical-format CHECK
--    (nomination_boosts_x_handle_canonical, '^@[a-z0-9_]+$') already passes
--    NULL, so only the NOT NULL has to go.
ALTER TABLE public.nomination_boosts ALTER COLUMN x_handle DROP NOT NULL;

COMMENT ON COLUMN public.nomination_boosts.x_handle IS
  'Derived canonical attribute (@lowercase), kept in sync by trigger from '
  'nominee_profile_id. NULL = nominee has no X account (profile_id is still set).';

COMMENT ON COLUMN public.nomination_boosts.nominee_profile_id IS
  'Nominee identity (profiles.id). Always non-NULL; x_handle is a derived, '
  'optional attribute kept in sync by trigger (NULL for X-less nominees).';

-- 2. Sync trigger: add the FK-only branch. Same name/attachment, so
--    CREATE OR REPLACE of the function is all that is needed.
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
  -- A boost always targets a nominee — both NULL is never valid here.
  IF NEW.x_handle IS NULL AND NEW.nominee_profile_id IS NULL THEN
    RAISE EXCEPTION 'nomination_boosts: nominee_profile_id or x_handle is required';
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
      RAISE EXCEPTION 'nomination_boosts: nominee profile % does not exist', NEW.nominee_profile_id;
    END IF;
    IF v_profile_handle IS DISTINCT FROM NEW.x_handle THEN
      RAISE EXCEPTION 'nomination_boosts: x_handle % does not match nominee profile % (its handle: %)',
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
        RAISE EXCEPTION 'nomination_boosts: could not resolve profile for %', NEW.x_handle;
      END IF;
    END IF;
    NEW.nominee_profile_id := v_profile_id;
    RETURN NEW;
  END IF;

  -- FK only: derive x_handle from the profile (NULL ok — X-less nominee).
  SELECT x_handle INTO v_profile_handle
  FROM public.profiles WHERE id = NEW.nominee_profile_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'nomination_boosts: nominee profile % does not exist', NEW.nominee_profile_id;
  END IF;
  NEW.x_handle := v_profile_handle;
  RETURN NEW;
END;
$$;
-- SECURITY DEFINER: service-role boost writers must auto-create reserved
-- profiles despite profiles RLS. EXECUTE revoked for hygiene (trigger
-- functions cannot be invoked directly anyway).
REVOKE EXECUTE ON FUNCTION public.tg_sync_boost_nominee_profile() FROM PUBLIC, anon, authenticated;

-- 3. Summary RPC: accept the nominee profile id (preferred) alongside the
--    legacy handle. Drop the old 2-arg signature first — adding defaulted
--    params to a new signature would otherwise leave an ambiguous overload
--    for PostgREST.
DROP FUNCTION IF EXISTS public.get_nomination_boost_summary(UUID, TEXT);

CREATE OR REPLACE FUNCTION public.get_nomination_boost_summary(
  p_podcast_id UUID,
  p_x_handle TEXT DEFAULT NULL,
  p_nominee_profile_id UUID DEFAULT NULL
)
RETURNS TABLE (
  boost_count BIGINT,
  total_amount_cents BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COUNT(*)::BIGINT AS boost_count,
    COALESCE(SUM(amount_cents), 0)::BIGINT AS total_amount_cents
  FROM nomination_boosts
  WHERE podcast_id = p_podcast_id
    AND status = 'paid'
    AND (
      (p_nominee_profile_id IS NOT NULL AND nominee_profile_id = p_nominee_profile_id)
      OR (
        p_nominee_profile_id IS NULL
        AND p_x_handle IS NOT NULL
        AND x_handle = '@' || lower(regexp_replace(p_x_handle, '^@', ''))
      )
    );
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_boost_summary(UUID, TEXT, UUID) TO anon, authenticated;
