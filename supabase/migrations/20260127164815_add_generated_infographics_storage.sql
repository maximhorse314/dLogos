-- Create the generated-infographics storage bucket
INSERT INTO storage.buckets (id, name, public)
VALUES ('generated-infographics', 'generated-infographics', true)
ON CONFLICT (id) DO NOTHING;

-- Policy for viewing infographics (SELECT) - Public read
CREATE POLICY "Public read access for generated infographics"
ON storage.objects
FOR SELECT
USING (bucket_id = 'generated-infographics');

-- Policy for uploading infographics (INSERT) - Service role handles this
-- We allow authenticated users as a fallback but primary uploads are server-side
CREATE POLICY "Authenticated users can upload generated infographics"
ON storage.objects
FOR INSERT
WITH CHECK (
  bucket_id = 'generated-infographics'
  AND auth.role() = 'authenticated'
);

-- Policy for service role to manage files
CREATE POLICY "Service role can manage generated infographics"
ON storage.objects
FOR ALL
USING (
  bucket_id = 'generated-infographics'
  AND auth.role() = 'service_role'
);
