-- Admin Hub notes (spec §8, D5): append-only, author + time on every row.
-- Typed refs + CHECK (the polls subject pattern) so a note can never point at
-- the wrong kind of thing; append-only at the TABLE (revoke + raise), not the UI.

CREATE TABLE IF NOT EXISTS public.admin_entity_notes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type       text NOT NULL CHECK (entity_type IN ('podcast','speaker','nomination')),
  podcast_id        uuid REFERENCES public.podcasts(id) ON DELETE CASCADE,
  profile_id        uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  body              text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 4000),
  author_email      text NOT NULL,
  author_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_entity_notes_refs_match_type CHECK (
    (entity_type = 'podcast'    AND podcast_id IS NOT NULL AND profile_id IS NULL) OR
    (entity_type = 'speaker'    AND podcast_id IS NULL     AND profile_id IS NOT NULL) OR
    (entity_type = 'nomination' AND podcast_id IS NOT NULL AND profile_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS admin_entity_notes_entity_idx
  ON public.admin_entity_notes (entity_type, podcast_id, profile_id, created_at DESC);

-- Append-only in fact.
CREATE OR REPLACE FUNCTION public.admin_entity_notes_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'admin_entity_notes is append-only' USING ERRCODE = 'P0001';
END $$;

-- Named for what it enforces: it blocks DELETE as well as UPDATE.
DROP TRIGGER IF EXISTS admin_entity_notes_no_update ON public.admin_entity_notes;
DROP TRIGGER IF EXISTS admin_entity_notes_immutable ON public.admin_entity_notes;
CREATE TRIGGER admin_entity_notes_immutable
  BEFORE UPDATE OR DELETE ON public.admin_entity_notes
  FOR EACH ROW EXECUTE FUNCTION public.admin_entity_notes_immutable();

REVOKE ALL ON public.admin_entity_notes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.admin_entity_notes TO service_role;

COMMENT ON TABLE public.admin_entity_notes IS
  'Admin Hub notes. Append-only (trigger raises on UPDATE/DELETE). entity_type + typed refs, CHECK-enforced.';
