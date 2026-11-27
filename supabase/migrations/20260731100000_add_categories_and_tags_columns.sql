-- Add `categories` to episodes and topics, mirroring podcasts.categories /
-- profiles.categories: same TEXT[] DEFAULT '{}', same 75-slug taxonomy
-- (constants/categories.ts), validated in the app layer only (no DB CHECK),
-- consistent with the existing two tables.
ALTER TABLE public.episodes ADD COLUMN IF NOT EXISTS categories TEXT[] DEFAULT '{}';
ALTER TABLE public.topics ADD COLUMN IF NOT EXISTS categories TEXT[] DEFAULT '{}';

-- Add `tags` (freeform, no fixed taxonomy) to the same four tables, plus
-- podcast_nomination_metadata so nominations can carry tags too.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}';
ALTER TABLE public.podcasts ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}';
ALTER TABLE public.episodes ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}';
ALTER TABLE public.topics ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}';
ALTER TABLE public.podcast_nomination_metadata ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}';

COMMENT ON COLUMN public.episodes.categories IS 'Same 75-slug taxonomy as podcasts.categories/profiles.categories (constants/categories.ts), app-validated.';
COMMENT ON COLUMN public.topics.categories IS 'Same 75-slug taxonomy as podcasts.categories/profiles.categories (constants/categories.ts), app-validated.';

COMMENT ON COLUMN public.profiles.tags IS 'Freeform tags, no fixed taxonomy (unlike categories).';
COMMENT ON COLUMN public.podcasts.tags IS 'Freeform tags, no fixed taxonomy (unlike categories).';
COMMENT ON COLUMN public.episodes.tags IS 'Freeform tags, no fixed taxonomy (unlike categories).';
COMMENT ON COLUMN public.topics.tags IS 'Freeform tags, no fixed taxonomy (unlike categories).';
COMMENT ON COLUMN public.podcast_nomination_metadata.tags IS 'Freeform tags on a nomination (podcast_id, x_handle), no fixed taxonomy.';
