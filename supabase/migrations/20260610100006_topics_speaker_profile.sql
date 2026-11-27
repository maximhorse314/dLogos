-- topics gets speaker_profile_id as the speaker identity.
-- speaker_x_handle becomes canonical (CHECK @lowercase) and nullable.
-- A BEFORE trigger keeps the pair coherent and auto-creates reserved profiles
-- for brand-new handles. podcast-level topics (both NULL) are valid.
-- v1 RPCs (get_topics_with_stats etc.) keep working: they query by speaker_x_handle
-- and the LOWER() comparison tolerates the now-canonical @-prefixed storage.

-- =========================================================================
-- 1. Unique-constraint audit on topics.speaker_x_handle
--    Result: NO unique index or constraint involves speaker_x_handle.
--    The only relevant unique constraint is topics.id (PK).
--    Therefore no dedupe step is required before normalization.
-- =========================================================================

-- =========================================================================
-- 2. Normalize legacy handle drift BEFORE adding the CHECK.
--    Converts: bare ('vaclavsmil') → '@vaclavsmil'
--              mixed-case ('@VaclavSmil') → '@vaclavsmil'
--              empty string '' → NULL
--    Idempotent: rows already in @lowercase form are skipped by the WHERE.
-- =========================================================================
UPDATE public.topics
SET speaker_x_handle = CASE
  WHEN trim(speaker_x_handle) = '' THEN NULL
  ELSE '@' || lower(regexp_replace(trim(speaker_x_handle), '^[@/]+', ''))
END
WHERE speaker_x_handle IS NOT NULL
  AND (
    trim(speaker_x_handle) = ''
    OR speaker_x_handle <> '@' || lower(regexp_replace(trim(speaker_x_handle), '^[@/]+', ''))
  );

-- =========================================================================
-- 3. Add the canonicalization CHECK (guarded — safe to re-run).
-- =========================================================================
DO $$ BEGIN
  ALTER TABLE public.topics
    ADD CONSTRAINT chk_topics_speaker_x_handle_at_lower
    CHECK (speaker_x_handle IS NULL OR (speaker_x_handle = lower(speaker_x_handle) AND speaker_x_handle LIKE '@%'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- =========================================================================
-- 4. Add speaker_profile_id column.
--    ON DELETE SET NULL: deleting a speaker profile demotes the topic to
--    podcast-level rather than blocking the delete or cascading the row.
--    NOT NULL is intentionally NOT added: podcast-level topics are legitimate
--    with both speaker_x_handle and speaker_profile_id NULL.
-- =========================================================================
ALTER TABLE public.topics
  ADD COLUMN IF NOT EXISTS speaker_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

-- =========================================================================
-- 5. Backfill (BEFORE attaching the trigger so the per-row consistency check
--    doesn't run for every backfilled row).
-- =========================================================================
DO $$
DECLARE
  v_orphans INT;
BEGIN
  -- Pass 1: link by canonical equality to existing profiles.
  UPDATE public.topics t
  SET speaker_profile_id = p.id
  FROM public.profiles p
  WHERE t.speaker_profile_id IS NULL
    AND t.speaker_x_handle IS NOT NULL
    AND p.x_handle = t.speaker_x_handle;

  -- Pass 2: auto-create reserved profiles for unmatched handles.
  -- Disable the legacy scrape-on-insert trigger for the bulk auto-create:
  -- it would enqueue one net.http_post per net-new handle (thundering herd on
  -- deploy). The INSERT sets node_type explicitly; no trigger logic is needed.
  ALTER TABLE public.profiles DISABLE TRIGGER handle_x_profile_lookup_trigger;

  INSERT INTO public.profiles (x_handle, profile_type, node_type)
  SELECT DISTINCT t.speaker_x_handle, 'reserved', 'kol'
  FROM public.topics t
  WHERE t.speaker_profile_id IS NULL AND t.speaker_x_handle IS NOT NULL
  ON CONFLICT (x_handle) DO NOTHING;

  ALTER TABLE public.profiles ENABLE TRIGGER handle_x_profile_lookup_trigger;

  -- Pass 3: re-link (catches any that were just created above).
  UPDATE public.topics t
  SET speaker_profile_id = p.id
  FROM public.profiles p
  WHERE t.speaker_profile_id IS NULL
    AND t.speaker_x_handle IS NOT NULL
    AND p.x_handle = t.speaker_x_handle;

  -- Verifier: no row may have a non-NULL handle but a NULL profile_id.
  SELECT COUNT(*) INTO v_orphans
  FROM public.topics
  WHERE speaker_x_handle IS NOT NULL AND speaker_profile_id IS NULL;
  IF v_orphans > 0 THEN
    RAISE EXCEPTION 'topics speaker backfill incomplete: % orphans', v_orphans;
  END IF;
END $$;

-- =========================================================================
-- 6. Sync trigger.
-- =========================================================================
CREATE OR REPLACE FUNCTION public.tg_sync_topic_speaker_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_profile_id     UUID;
  v_profile_handle TEXT;
BEGIN
  -- Podcast-level topic: both NULL is valid (unlike nomination_signatures).
  IF NEW.speaker_x_handle IS NULL AND NEW.speaker_profile_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Normalize handle: strip leading @ / slashes, force @lowercase.
  IF NEW.speaker_x_handle IS NOT NULL THEN
    NEW.speaker_x_handle := '@' || lower(regexp_replace(NEW.speaker_x_handle, '^[@/]+', ''));
  END IF;

  -- Both set: they must agree.
  IF NEW.speaker_x_handle IS NOT NULL AND NEW.speaker_profile_id IS NOT NULL THEN
    SELECT x_handle INTO v_profile_handle
    FROM public.profiles WHERE id = NEW.speaker_profile_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'topics: speaker profile % does not exist', NEW.speaker_profile_id;
    END IF;
    IF v_profile_handle IS DISTINCT FROM NEW.speaker_x_handle THEN
      RAISE EXCEPTION 'topics: speaker_x_handle % does not match speaker profile % (its handle: %)',
        NEW.speaker_x_handle, NEW.speaker_profile_id, v_profile_handle;
    END IF;
    RETURN NEW;
  END IF;

  -- Handle only: resolve or auto-create a reserved profile (race-safe).
  IF NEW.speaker_x_handle IS NOT NULL THEN
    SELECT id INTO v_profile_id FROM public.profiles WHERE x_handle = NEW.speaker_x_handle;
    IF v_profile_id IS NULL THEN
      INSERT INTO public.profiles (x_handle, profile_type, node_type)
      VALUES (NEW.speaker_x_handle, 'reserved', 'kol')
      ON CONFLICT (x_handle) DO NOTHING
      RETURNING id INTO v_profile_id;
      IF v_profile_id IS NULL THEN
        SELECT id INTO v_profile_id FROM public.profiles WHERE x_handle = NEW.speaker_x_handle;
      END IF;
      IF v_profile_id IS NULL THEN
        RAISE EXCEPTION 'topics: could not resolve profile for %', NEW.speaker_x_handle;
      END IF;
    END IF;
    NEW.speaker_profile_id := v_profile_id;
    RETURN NEW;
  END IF;

  -- FK only: derive speaker_x_handle from the profile (NULL ok — X-less speaker).
  SELECT x_handle INTO v_profile_handle
  FROM public.profiles WHERE id = NEW.speaker_profile_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'topics: speaker profile % does not exist', NEW.speaker_profile_id;
  END IF;
  NEW.speaker_x_handle := v_profile_handle;  -- may be NULL for X-less speakers
  RETURN NEW;
END;
$$;
-- SECURITY DEFINER: anon/auth topic writers must auto-create reserved profiles
-- despite profiles RLS. EXECUTE revoked below for hygiene (trigger functions
-- cannot be invoked directly anyway).
REVOKE EXECUTE ON FUNCTION public.tg_sync_topic_speaker_profile() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tg_sync_topic_speaker_profile ON public.topics;
CREATE TRIGGER tg_sync_topic_speaker_profile
  BEFORE INSERT OR UPDATE OF speaker_x_handle, speaker_profile_id ON public.topics
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_topic_speaker_profile();

-- =========================================================================
-- 7. Index.
-- =========================================================================
CREATE INDEX IF NOT EXISTS idx_topics_speaker_profile
  ON public.topics (podcast_id, speaker_profile_id)
  WHERE speaker_profile_id IS NOT NULL;

-- =========================================================================
-- 8. Column comment.
-- =========================================================================
COMMENT ON COLUMN public.topics.speaker_profile_id IS
  'Speaker identity (profiles.id). NULL = podcast-level topic (no guest). '
  'speaker_x_handle is a derived, optional attribute kept in sync by trigger; '
  'NULL x_handle = speaker has no X account (profile_id is still set).';
