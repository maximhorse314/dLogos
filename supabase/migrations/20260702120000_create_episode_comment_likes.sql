-- Likes on episode comments (Discussion section, prototype parity).
-- Writes go through the authed Next API with the service role; RLS exposes
-- public reads only — same pattern as the other episode_* tables.

CREATE TABLE IF NOT EXISTS public.episode_comment_likes (
  comment_id uuid NOT NULL REFERENCES public.episode_comments(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_episode_comment_likes_comment
  ON public.episode_comment_likes (comment_id);

ALTER TABLE public.episode_comment_likes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "episode_comment_likes_public_read" ON public.episode_comment_likes;
CREATE POLICY "episode_comment_likes_public_read" ON public.episode_comment_likes
  FOR SELECT USING (true);
