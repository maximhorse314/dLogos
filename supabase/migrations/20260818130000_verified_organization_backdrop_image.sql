-- ============================================================================
-- Per-organization cause imagery for the beneficiary card's picture window.
--
-- The card paints a violet gradient behind the logo plate today, and that is a
-- designed state rather than a placeholder: no text ever sits on the window, so
-- an organization with no photograph loses a photograph and nothing else. What
-- it cannot do is show the CAUSE — a well being drilled, a classroom, a net over
-- a bed — which is the one image a fan deciding where their money goes actually
-- wants to see.
--
-- CURATED-ONLY, AND DELIBERATELY NOT ENRICHED. every.org's details endpoint does
-- carry a `coverImageUrl`, and `enrichOrganization` deliberately does not reach
-- for it: that field is the organization's own banner (often a logo lockup on a
-- flat colour), not a photograph of the work, and the window is 222px of the
-- most prominent surface on the card. A wrong picture there is worse than the
-- gradient. `OrganizationEnrichmentPatch` names the columns enrichment may write
-- and this is not among them, so a blank backdrop stays blank until an admin
-- uploads one through the organization editor.
--
-- WE HOST THE BYTES, same as `image_url`: the admin route copies the upload into
-- the `org-logos` bucket under a `backdrops/` prefix and stores OUR public URL.
-- A hotlink dies the day the other site reorganizes, and makes their server
-- answer for our page's traffic.
-- ============================================================================

ALTER TABLE public.verified_organizations
  ADD COLUMN IF NOT EXISTS backdrop_image_url TEXT;

COMMENT ON COLUMN public.verified_organizations.backdrop_image_url IS
  'Admin-curated cause photograph behind the beneficiary card''s logo plate. NULL means "paint the gradient", which is the designed no-image state. Curated-only: every.org enrichment never writes it (its coverImageUrl is a banner, not the work). Written only by POST /api/v2/admin/pledges/organizations/[id]/image with slot=backdrop, which hosts the bytes in the org-logos bucket under backdrops/.';
