-- Create the speaker-profile-images storage bucket
--
-- Creates a public-read storage bucket for admin-uploaded raw speaker photos.
-- Writes are restricted to the service role (no anon insert/update policy).
-- Used by POST /api/v2/admin/speakers/[xHandle]/photo to overwrite the file
-- at path "{handle_lower}.{ext}" and update reserved_profiles.image_url.

INSERT INTO storage.buckets (id, name, public)
VALUES ('speaker-profile-images', 'speaker-profile-images', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read speaker-profile-images"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'speaker-profile-images');
