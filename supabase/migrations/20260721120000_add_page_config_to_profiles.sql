-- Add page_config column to profiles table
-- Stores per-speaker-page section layout configuration (visibility/order/title
-- overrides for the page's real rendered regions: topics, nominations, media,
-- dive-deeper, activity, fans — see lib/profile/sections.ts). NULL means "use
-- default layout" — no data migration needed for existing profiles. Mirrors
-- podcasts.page_config (20260304200348_add_podcast_page_config.sql), scoped
-- down (no whole-page hidden flag — see docs/tech-debt.md "Speaker page has no
-- whole-page hide toggle").
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS page_config JSONB DEFAULT NULL;

COMMENT ON COLUMN public.profiles.page_config IS
  'Speaker-page section visibility/order/title overrides (JSONB, shape { sections: [{id,visible,order,title?,subtitle?}] }). NULL = default layout. Written via the speaker_page_layout seed section (merge action, shallow-merged).';
