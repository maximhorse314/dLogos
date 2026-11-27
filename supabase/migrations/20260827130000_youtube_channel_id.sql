-- The native episode->video resolver reads a show's uploads from YouTube's
-- keyless channel RSS, which is addressed by channel ID (UC...), not by the
-- @handle URL podchaser's socialLinks carries. Resolved once per show (lazily,
-- by the resolver, which persists what it learns) and cached here — after that
-- the show's ongoing resolution has no third-party dependency at all.
ALTER TABLE public.podcasts
  ADD COLUMN IF NOT EXISTS youtube_channel_id text;

COMMENT ON COLUMN public.podcasts.youtube_channel_id IS
  'YouTube channel id (UC...), the address of the keyless uploads feed. Cached by the resolver; rebuildable from youtube_channel_url.';
