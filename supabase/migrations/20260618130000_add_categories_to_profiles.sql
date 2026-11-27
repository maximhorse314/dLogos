-- Add a `categories` array to profiles, mirroring podcasts.categories.
-- Profiles now hold both real users and the former reserved_profiles (public
-- figures / speakers), after the June 2026 merge (20260610100002 ..0016).
-- A nominee's displayed category is derived on read as
--   podcasts.categories ∩ profiles.categories   (falling back to the speaker's
-- own categories when there is no overlap), so this column is the speaker side
-- of that intersection. Same 75-slug taxonomy as podcasts (constants/categories.ts),
-- validated in the app layer — no DB CHECK, consistent with podcasts.categories.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS categories TEXT[] DEFAULT '{}';
