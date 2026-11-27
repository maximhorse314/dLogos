-- Custom admin-uploaded share images per nomination.
-- See docs/superpowers/specs/2026-05-27-custom-share-templates-design.md

BEGIN;

CREATE TABLE IF NOT EXISTS public.nomination_custom_share_templates (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id  uuid NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  x_handle    text NOT NULL,
  slot        smallint NOT NULL CHECK (slot BETWEEN 1 AND 9),
  image_url   text NOT NULL,
  width       int,
  height      int,
  bytes       int,
  created_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Slot number is the deep-link code; one row per (nomination, slot).
CREATE UNIQUE INDEX IF NOT EXISTS nomination_custom_share_templates_pk_idx
  ON public.nomination_custom_share_templates (podcast_id, lower(x_handle), slot);

-- updated_at maintenance
CREATE OR REPLACE FUNCTION public.nomination_custom_share_templates_set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS nomination_custom_share_templates_set_updated_at ON public.nomination_custom_share_templates;
CREATE TRIGGER nomination_custom_share_templates_set_updated_at
  BEFORE UPDATE ON public.nomination_custom_share_templates
  FOR EACH ROW EXECUTE FUNCTION public.nomination_custom_share_templates_set_updated_at();

-- RLS — public read (images are served as OG meta to anyone), admin writes via service role
ALTER TABLE public.nomination_custom_share_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "nomination_custom_share_templates_public_select" ON public.nomination_custom_share_templates;
CREATE POLICY "nomination_custom_share_templates_public_select"
  ON public.nomination_custom_share_templates
  FOR SELECT
  TO anon, authenticated
  USING (true);

COMMIT;
