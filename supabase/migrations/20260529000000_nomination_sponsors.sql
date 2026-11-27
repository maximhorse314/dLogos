-- Sponsor branding per nomination (one sponsor per guest-podcast pair).
-- Admin-curated, public-read. Mirrors nomination_custom_share_templates pattern.

BEGIN;

CREATE TABLE IF NOT EXISTS public.nomination_sponsors (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id    uuid NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  x_handle      text NOT NULL,
  name          text NOT NULL,
  logo_url      text NOT NULL,
  link          text,
  accent_color  text,
  tagline       text,
  created_by    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- One sponsor per nomination.
CREATE UNIQUE INDEX IF NOT EXISTS nomination_sponsors_nomination_idx
  ON public.nomination_sponsors (podcast_id, lower(x_handle));

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.nomination_sponsors_set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS nomination_sponsors_set_updated_at ON public.nomination_sponsors;
CREATE TRIGGER nomination_sponsors_set_updated_at
  BEFORE UPDATE ON public.nomination_sponsors
  FOR EACH ROW EXECUTE FUNCTION public.nomination_sponsors_set_updated_at();

-- RLS: public read, service-role writes
ALTER TABLE public.nomination_sponsors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "nomination_sponsors_public_select" ON public.nomination_sponsors;
CREATE POLICY "nomination_sponsors_public_select"
  ON public.nomination_sponsors
  FOR SELECT
  TO anon, authenticated
  USING (true);

COMMIT;
