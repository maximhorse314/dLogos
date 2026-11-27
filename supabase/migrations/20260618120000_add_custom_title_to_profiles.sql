-- Admin-editable display-name override for profiles (primarily speakers).
--
-- Mirrors podcast_nomination_metadata.custom_title: when set, it overrides the
-- name shown on the speaker profile page heading, the SEO/OpenGraph title, and
-- the default share image (sd.jpg) — all of which derive from
-- generateDisplayName(). NULL means "derive the name from first/last name".
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS custom_title TEXT;

COMMENT ON COLUMN public.profiles.custom_title IS
  'Admin-set display-name override for the profile (primarily speakers). NULL = derive the name from first/last name. Takes precedence in generateDisplayName().';
