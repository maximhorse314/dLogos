-- Custom share uploads for ALL three page kinds (spec D6, §11). One table, typed
-- refs + CHECK; nomination rows migrated in from nomination_custom_share_templates
-- (x_handle -> nominee profile). The old table stays until phase 4 deletes the
-- old admin dialog; until then BOTH write paths target THIS table (Task 6).

CREATE TABLE IF NOT EXISTS public.custom_share_templates (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type       text NOT NULL CHECK (entity_type IN ('podcast','speaker','nomination')),
  podcast_id        uuid REFERENCES public.podcasts(id) ON DELETE CASCADE,
  profile_id        uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  slot              smallint NOT NULL CHECK (slot BETWEEN 1 AND 9),
  image_url         text NOT NULL,
  width             int,
  height            int,
  bytes             int,
  carousel_position smallint CHECK (carousel_position IS NULL OR carousel_position BETWEEN 1 AND 9),
  created_by        uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT custom_share_templates_refs_match_type CHECK (
    (entity_type = 'podcast'    AND podcast_id IS NOT NULL AND profile_id IS NULL) OR
    (entity_type = 'speaker'    AND podcast_id IS NULL     AND profile_id IS NOT NULL) OR
    (entity_type = 'nomination' AND podcast_id IS NOT NULL AND profile_id IS NOT NULL)
  )
);

-- One row per (entity, slot). NULL refs are distinct in a plain UNIQUE, so key on
-- COALESCEd uuids (the same trick nomination_beneficiaries uses).
CREATE UNIQUE INDEX IF NOT EXISTS custom_share_templates_entity_slot_uidx
  ON public.custom_share_templates (
    entity_type,
    COALESCE(podcast_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(profile_id, '00000000-0000-0000-0000-000000000000'::uuid),
    slot);

CREATE UNIQUE INDEX IF NOT EXISTS custom_share_templates_carousel_uidx
  ON public.custom_share_templates (
    entity_type,
    COALESCE(podcast_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(profile_id, '00000000-0000-0000-0000-000000000000'::uuid),
    carousel_position)
  WHERE carousel_position IS NOT NULL;

DROP TRIGGER IF EXISTS custom_share_templates_updated_at ON public.custom_share_templates;
CREATE TRIGGER custom_share_templates_updated_at
  BEFORE UPDATE ON public.custom_share_templates
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

REVOKE ALL ON public.custom_share_templates FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.custom_share_templates TO service_role;
-- The hero carousel is a PUBLIC read; it goes through the API route with the
-- service-role client (Task 6), so no anon grant is needed here.

-- Backfill nomination rows. Handle -> profile via the canonical @lowercase handle.
-- carousel_position is bounded 1..9 here; the legacy hero_order (20260602000000) has
-- NO bounds CHECK, and ON CONFLICT DO NOTHING does not catch a 23514 CHECK violation,
-- so one out-of-range legacy value would abort the whole migration. Out-of-range
-- positions are dropped to NULL (the image is still migrated, it just isn't in the
-- carousel) rather than failing the deploy.
INSERT INTO public.custom_share_templates
  (entity_type, podcast_id, profile_id, slot, image_url, width, height, bytes, carousel_position, created_by, created_at, updated_at)
SELECT 'nomination', l.podcast_id, p.id, l.slot, l.image_url, l.width, l.height, l.bytes,
       CASE WHEN l.hero_order BETWEEN 1 AND 9 THEN l.hero_order END,
       l.created_by, l.created_at, l.updated_at
  FROM public.nomination_custom_share_templates l
  JOIN public.profiles p ON lower(p.x_handle) = '@' || lower(l.x_handle)
-- ON CONFLICT DO NOTHING DROPS THE WHOLE ROW, NOT JUST THE CLASH. The legacy table
-- keys on (podcast_id, lower(x_handle), slot) while the join here folds case, so two
-- legacy rows differing ONLY by handle case land on the same (podcast, profile, slot):
-- the first wins and the second is discarded image and all, not merged. Accepted —
-- x_handle has been canonical @lowercase since 20260429 (a1/a14), so this needs a row
-- predating that AND a same-slot twin. The RAISE NOTICE below reports the unmapped
-- rows; a case-collapsed pair is not counted there because it DID map, just not alone.
ON CONFLICT DO NOTHING;

-- The join above is an INNER join: a legacy row whose bare-lowercase x_handle resolves
-- to no profile is NOT migrated. Say so in the deploy log rather than dropping it in
-- silence (the count is 0 on a healthy DB).
DO $$
DECLARE
  v_unmapped int;
BEGIN
  SELECT count(*) INTO v_unmapped
    FROM public.nomination_custom_share_templates l
    LEFT JOIN public.profiles p ON lower(p.x_handle) = '@' || lower(l.x_handle)
   WHERE p.id IS NULL;
  RAISE NOTICE 'admin_hub custom_share_templates backfill: % legacy rows had no matching profile and were not migrated', v_unmapped;
END $$;

COMMENT ON TABLE public.custom_share_templates IS
  'Admin-uploaded share images per page (podcast / speaker / nomination), 9 slots, optional carousel order. Supersedes nomination_custom_share_templates.';
