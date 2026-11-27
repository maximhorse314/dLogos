DROP POLICY IF EXISTS "Avatar insert policy" ON storage.objects;
DROP POLICY IF EXISTS "Avatar select policy" ON storage.objects;
DROP POLICY IF EXISTS "Avatar update policy" ON storage.objects;
DROP POLICY IF EXISTS "Avatar delete policy" ON storage.objects;

-- Policy for uploading avatars (INSERT)
CREATE POLICY "Avatar insert policy"
ON storage.objects
FOR INSERT
WITH CHECK (
  -- Only authenticated users can upload files
  (SELECT auth.role()) = 'authenticated'
  -- Only to the avatars bucket
  AND bucket_id = 'avatars'
  -- File name pattern: uid.[extension] or uid_[timestamp].[extension]
  AND (storage.filename(name) LIKE ((SELECT auth.uid()) || '.%') OR storage.filename(name) LIKE ((SELECT auth.uid()) || '_%'))
);

-- Policy for viewing avatars (SELECT)
CREATE POLICY "Avatar select policy"
ON storage.objects
FOR SELECT
USING (
  -- Anyone can view avatars
  bucket_id = 'avatars'
);

-- Policy for updating avatars (UPDATE)
CREATE POLICY "Avatar update policy"
ON storage.objects
FOR UPDATE
USING (
  -- Only the owner can update their avatar
  (SELECT auth.role()) = 'authenticated'
  AND bucket_id = 'avatars'
  AND (storage.filename(name) LIKE ((SELECT auth.uid()) || '.%') OR storage.filename(name) LIKE ((SELECT auth.uid()) || '_%'))
);

-- Policy for deleting avatars (DELETE)
CREATE POLICY "Avatar delete policy"
ON storage.objects
FOR DELETE
USING (
  -- Only the owner can delete their avatar
  (SELECT auth.role()) = 'authenticated'
  AND bucket_id = 'avatars'
  AND (storage.filename(name) LIKE ((SELECT auth.uid()) || '.%') OR storage.filename(name) LIKE ((SELECT auth.uid()) || '_%'))
); 
