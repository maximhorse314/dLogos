-- Storage for direct-to-storage uploads (docs/features/uploads/architecture.md §4).
--
-- Uploads no longer pass through our functions: a Server Action has services/uploads mint a signed
-- upload URL into the private `uploads-pending` bucket, the browser PUTs the bytes, and confirming
-- moves the checked object into its destination bucket. Every Storage call in that flow is made with
-- the service role (services/uploads/storage.ts), and a signed-URL upload needs no policy, so
-- `uploads-pending` gets none: anon and authenticated can neither read, list, write nor delete it.
--
-- Bucket limits are the second of three size checks (claim, bucket, confirm). They match
-- services/uploads/policies.ts `UPLOAD_POLICIES`; change both together.
--
-- Not here, on purpose:
--   * The `avatars` INSERT/UPDATE/DELETE policies ("Avatar insert/update/delete policy",
--     20250601000027) stay until avatar uploads move to signed URLs: lib/storage/avatarUpload.ts
--     still uploads from the browser with the user's own client (profile edit, onboarding, the vote
--     form's photo, the X sign-in and X link callbacks). "Avatar select policy" stays too: the X
--     callbacks list the bucket to skip an avatar already stored.
--   * The project-wide upload limit (must be >= 25 MB): a Storage setting, not SQL (dashboard,
--     Storage > Settings, or the Management API). Default 50 MB.
--
-- Idempotent: buckets are upserted (`avatars` and `feedback-attachments` were created in the dashboard
-- on staging and production; a fresh preview branch gets them created public, as they are there),
-- policies are dropped with IF EXISTS.

-- 1. The private staging bucket: 25 MB (the largest policy, transcription audio); the union of every
--    policy's types (services/uploads/types.ts `SniffedMime`). Never public.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'uploads-pending',
  'uploads-pending',
  false,
  26214400,
  ARRAY[
    'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf',
    'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav', 'audio/mpeg'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Feedback attachments: 10 MB, images and PDF (policy `feedbackAttachment`). Public reads stay
--    (Slack shows the images inline from their public URL).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'feedback-attachments',
  'feedback-attachments',
  true,
  10485760,
  ARRAY['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Anyone could upload any file of any size here with the anon key, and list every attachment.
-- Attachments now arrive by a service-role move out of `uploads-pending`. A public bucket still
-- serves /object/public/... without a SELECT policy; the policy only enabled listing.
DROP POLICY IF EXISTS "Allow public uploads to feedback-attachments" ON storage.objects;
DROP POLICY IF EXISTS "Allow public access to feedback-attachments" ON storage.objects;

-- 3. Avatars: 5 MB, images (every avatar picker already caps at 5 MB and PNG/JPEG/GIF/WebP; X
--    avatars are JPEG or PNG). Limits only: see the header for why the policies stay.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/gif', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;
