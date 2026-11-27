DROP POLICY IF EXISTS "Avatar insert policy" ON storage.objects;
DROP POLICY IF EXISTS "Avatar update policy" ON storage.objects;
DROP POLICY IF EXISTS "Avatar delete policy" ON storage.objects;

-- Policy for uploading avatars (INSERT)
CREATE POLICY "Avatar insert policy"
ON storage.objects
FOR INSERT
WITH CHECK (
  bucket_id = 'avatars'
);

-- Policy for updating avatars (UPDATE)
CREATE POLICY "Avatar update policy"
ON storage.objects
FOR UPDATE
USING (
  bucket_id = 'avatars'
);

-- Policy for deleting avatars (DELETE)
CREATE POLICY "Avatar delete policy"
ON storage.objects
FOR DELETE
USING (
  bucket_id = 'avatars'
); 
