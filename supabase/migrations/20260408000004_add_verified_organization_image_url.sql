-- ============================================================================
-- Add image_url + every.org linkage columns to verified_organizations.
-- The pledge beneficiary picker renders a logo per org; every.org is the
-- upstream source of the logo URL (Cloudinary-hosted) and the canonical slug.
-- ============================================================================

ALTER TABLE public.verified_organizations
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS every_org_slug TEXT,
  ADD COLUMN IF NOT EXISTS every_org_profile_url TEXT;

-- Dedupe future imports by EIN (nullable — not all orgs we track will have one
-- yet, but any that do should be unique). Partial index so NULL EINs are
-- allowed to coexist.
CREATE UNIQUE INDEX IF NOT EXISTS idx_verified_organizations_ein
  ON public.verified_organizations(ein)
  WHERE ein IS NOT NULL;

-- Also dedupe by every_org_slug when we have it, so re-imports UPSERT cleanly.
CREATE UNIQUE INDEX IF NOT EXISTS idx_verified_organizations_every_org_slug
  ON public.verified_organizations(every_org_slug)
  WHERE every_org_slug IS NOT NULL;
