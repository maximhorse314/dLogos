-- Adds host_podcast_id to reserved_profiles and profiles so a profile (KOL or
-- registered user) can be linked to the podcast they host. Surfaced on the
-- profile page as "hosts <Podcast Name>" and editable from the speaker page
-- admin tools. Nullable; ON DELETE SET NULL so deleting a podcast doesn't
-- orphan or break the profile row.

ALTER TABLE reserved_profiles
  ADD COLUMN IF NOT EXISTS host_podcast_id UUID
    REFERENCES podcasts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_reserved_profiles_host_podcast_id
  ON reserved_profiles(host_podcast_id)
  WHERE host_podcast_id IS NOT NULL;

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS host_podcast_id UUID
    REFERENCES podcasts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_host_podcast_id
  ON profiles(host_podcast_id)
  WHERE host_podcast_id IS NOT NULL;
