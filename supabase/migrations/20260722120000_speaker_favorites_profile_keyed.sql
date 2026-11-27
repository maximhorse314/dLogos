-- speaker_favorites: profile-keyed favorited speaker (X-less support).
--
-- The favorited speaker was identified only by x_handle, so speakers without
-- an X handle (X-less nominees, supported since the GP-nominations rollout)
-- could not be favorited at all. Mirror the nomination_signatures model:
-- speaker_profile_id (FK -> profiles) is the canonical key going forward;
-- x_handle stays as a synced, now-optional attribute for legacy readers.

-- 1. Canonical column
ALTER TABLE public.speaker_favorites
  ADD COLUMN IF NOT EXISTS speaker_profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE;

-- 2. Backfill from the canonical handle (defensive normalisation — favorites
--    handles were normalised in 20260429000000, but cross-table joins keep
--    the LOWER/REPLACE guard by convention).
UPDATE public.speaker_favorites sf
SET speaker_profile_id = p.id
FROM public.profiles p
WHERE sf.speaker_profile_id IS NULL
  AND sf.x_handle IS NOT NULL
  AND LOWER(REPLACE(p.x_handle, '@', '')) = LOWER(REPLACE(sf.x_handle, '@', ''));

-- 3. x_handle becomes optional — X-less favorites store NULL. (The legacy
--    (profile_id, x_handle) unique constraint keeps guarding handle rows;
--    NULLs are exempt from it and guarded by the index below.)
ALTER TABLE public.speaker_favorites ALTER COLUMN x_handle DROP NOT NULL;

-- 4. Uniqueness + lookup on the canonical key
CREATE UNIQUE INDEX IF NOT EXISTS speaker_favorites_profile_speaker_uidx
  ON public.speaker_favorites (profile_id, speaker_profile_id)
  WHERE speaker_profile_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS speaker_favorites_speaker_profile_id_idx
  ON public.speaker_favorites (speaker_profile_id);

-- 5. Keep the two identity columns in sync on insert, whichever one the
--    writer sent (the API sends both; a not-yet-redeployed client may still
--    send only x_handle).
CREATE OR REPLACE FUNCTION public.speaker_favorites_sync_identity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.speaker_profile_id IS NULL AND NEW.x_handle IS NOT NULL THEN
    SELECT id INTO NEW.speaker_profile_id
    FROM public.profiles
    WHERE x_handle = NEW.x_handle;
  ELSIF NEW.x_handle IS NULL AND NEW.speaker_profile_id IS NOT NULL THEN
    SELECT x_handle INTO NEW.x_handle
    FROM public.profiles
    WHERE id = NEW.speaker_profile_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS speaker_favorites_sync_identity_trg ON public.speaker_favorites;
CREATE TRIGGER speaker_favorites_sync_identity_trg
  BEFORE INSERT ON public.speaker_favorites
  FOR EACH ROW
  EXECUTE FUNCTION public.speaker_favorites_sync_identity();
