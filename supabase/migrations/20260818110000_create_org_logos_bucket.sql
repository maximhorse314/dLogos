-- Create the org-logos storage bucket
--
-- Public-read bucket for admin-curated beneficiary organization logos, written by
-- POST /api/v2/admin/pledges/organizations/[id]/image at path "{organization_id}/{ts}-{name}.{ext}".
-- Exists because every.org hosts no artwork for some verified organizations (Center for Humane
-- Technology among them), which left their beneficiary card showing initials with no way to fix it.
--
-- Writes are service-role only (no anon insert/update policy) — the route is admin-gated and uses
-- the service client. Public SELECT so `getProxiedImageUrl` can pass the URL straight through:
-- supabase.co is already in its TRUSTED_CDN_DOMAINS list.

INSERT INTO storage.buckets (id, name, public)
VALUES ('org-logos', 'org-logos', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read org-logos"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'org-logos');
