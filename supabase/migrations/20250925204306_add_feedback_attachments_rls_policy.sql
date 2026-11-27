-- Allow anyone to upload files to feedback-attachments bucket
-- This is safe because:
-- 1. The bucket is public (read-only for everyone)
-- 2. Files are only uploaded through the API with rate limiting
-- 3. File names are randomized to prevent conflicts

-- Allow INSERT for all authenticated and anonymous users
CREATE POLICY "Allow public uploads to feedback-attachments"
ON storage.objects
FOR INSERT
TO public
WITH CHECK (bucket_id = 'feedback-attachments');

-- Allow SELECT for everyone (public bucket)
CREATE POLICY "Allow public access to feedback-attachments"
ON storage.objects
FOR SELECT
TO public
USING (bucket_id = 'feedback-attachments');
