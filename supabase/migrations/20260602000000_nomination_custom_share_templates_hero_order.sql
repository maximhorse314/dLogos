-- Adds carousel membership/order to custom share templates.
-- hero_order: NULL = not in the above-the-fold carousel; 1,2,3… = position;
-- position 1 doubles as the page's default SEO/OG image.
-- See docs/superpowers/specs/2026-06-02-guest-hero-share-carousel-design.md

BEGIN;

ALTER TABLE public.nomination_custom_share_templates
  ADD COLUMN IF NOT EXISTS hero_order smallint;

-- One row per carousel position per nomination.
CREATE UNIQUE INDEX IF NOT EXISTS nomination_custom_share_templates_hero_order_uidx
  ON public.nomination_custom_share_templates (podcast_id, x_handle, hero_order)
  WHERE hero_order IS NOT NULL;

COMMIT;
