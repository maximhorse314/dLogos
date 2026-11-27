-- Canonical episodes synced from podcast RSS feeds, plus fan primitives
-- (saves, ratings, comments). AI-pipeline tables land in a later migration.

BEGIN;

CREATE TABLE IF NOT EXISTS public.episodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id uuid NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  guid text NOT NULL,
  slug text NOT NULL,
  title text NOT NULL,
  description text,
  date_published timestamptz,
  duration_seconds integer,
  audio_url text,
  episode_url text,
  image_url text,
  youtube_url text,
  transcript_status text NOT NULL DEFAULT 'none'
    CHECK (transcript_status IN ('none','queued','ready','failed')),
  transcript_source text
    CHECK (transcript_source IN ('rss','youtube','asr')),
  campaign_guest_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (podcast_id, guid),
  UNIQUE (podcast_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_episodes_podcast_published
  ON public.episodes USING btree (podcast_id, date_published DESC);

DROP TRIGGER IF EXISTS update_episodes_updated_at ON public.episodes;
CREATE TRIGGER update_episodes_updated_at
  BEFORE UPDATE ON public.episodes
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.episode_saves (
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('watchlist','favorite')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (profile_id, episode_id, kind)
);

CREATE INDEX IF NOT EXISTS idx_episode_saves_profile
  ON public.episode_saves USING btree (profile_id, kind, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_episode_saves_episode
  ON public.episode_saves USING btree (episode_id, kind);

CREATE TABLE IF NOT EXISTS public.episode_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  stars smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  review text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (episode_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_episode_ratings_episode
  ON public.episode_ratings USING btree (episode_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_episode_ratings_profile
  ON public.episode_ratings USING btree (profile_id, created_at DESC);

DROP TRIGGER IF EXISTS update_episode_ratings_updated_at ON public.episode_ratings;
CREATE TRIGGER update_episode_ratings_updated_at
  BEFORE UPDATE ON public.episode_ratings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.episode_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_comment_id uuid REFERENCES public.episode_comments(id) ON DELETE CASCADE,
  content text NOT NULL,
  timestamp_ms integer,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_episode_comments_episode
  ON public.episode_comments USING btree (episode_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_episode_comments_parent
  ON public.episode_comments USING btree (parent_comment_id)
  WHERE parent_comment_id IS NOT NULL;

ALTER TABLE public.podcasts
  ADD COLUMN IF NOT EXISTS episode_auto_process boolean NOT NULL DEFAULT false;
ALTER TABLE public.podcasts
  ADD COLUMN IF NOT EXISTS last_episodes_synced_at timestamptz;

-- RLS: public reads; all writes go through API routes using the service-role
-- client (bypasses RLS). Watchlist saves are private to the owner, so anon
-- SELECT only exposes favorites.
-- NOTE: watchlist rows are invisible to direct client reads by design — always read saves through the API (service role).
ALTER TABLE public.episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.episode_saves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.episode_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.episode_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "episodes_public_read" ON public.episodes;
CREATE POLICY "episodes_public_read" ON public.episodes
  FOR SELECT
  TO anon, authenticated
  USING (true);
DROP POLICY IF EXISTS "episode_saves_favorites_public_read" ON public.episode_saves;
CREATE POLICY "episode_saves_favorites_public_read" ON public.episode_saves
  FOR SELECT
  TO anon, authenticated
  USING (kind = 'favorite');
DROP POLICY IF EXISTS "episode_ratings_public_read" ON public.episode_ratings;
CREATE POLICY "episode_ratings_public_read" ON public.episode_ratings
  FOR SELECT
  TO anon, authenticated
  USING (true);
DROP POLICY IF EXISTS "episode_comments_public_read" ON public.episode_comments;
CREATE POLICY "episode_comments_public_read" ON public.episode_comments
  FOR SELECT
  TO anon, authenticated
  USING (true);

COMMIT;
