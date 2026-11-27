-- ============================================================================
-- Episode -> YouTube video mapping: the watched-show set and the video columns.
--
-- WHY A WATCH FLAG RATHER THAN A RANKING. "The top 250" is not derivable from
-- anything this database holds: podcasts.spotify_rank is populated for a
-- handful of rows and degenerates immediately, and the real selection rule
-- (US chart presence AND a dialogue format AND full episodes actually published
-- to YouTube) is measured outside Postgres. So the set is an explicit, seeded
-- flag with the evidence stored beside it, not a query anyone has to re-derive.
--
-- episodes.youtube_url ALREADY EXISTS (20260610200000) and has never been
-- written by anything. It becomes the served value; the columns added here are
-- the provenance that lets the resolver be idempotent and auditable.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- The watched set.
-- ---------------------------------------------------------------------------
ALTER TABLE public.podcasts
  ADD COLUMN IF NOT EXISTS episode_watch boolean NOT NULL DEFAULT false;
ALTER TABLE public.podcasts
  ADD COLUMN IF NOT EXISTS youtube_channel_url text;
ALTER TABLE public.podcasts
  ADD COLUMN IF NOT EXISTS podchaser_id text;

COMMENT ON COLUMN public.podcasts.episode_watch IS
  'Seeded: this show is in the clipping watch set, so new episodes get a YouTube video resolved. Distinct from episode_auto_process, which governs transcript/breakdown jobs.';
COMMENT ON COLUMN public.podcasts.youtube_channel_url IS
  'The show''s YouTube channel. Provenance only - the channel is NOT how a video is resolved per episode, because a channel carries clips, Shorts and sometimes other shows entirely.';
COMMENT ON COLUMN public.podcasts.podchaser_id IS
  'Podchaser podcast id, cached so the resolver never re-searches. Rebuildable: our DB is the source of truth, this is a lookup key.';

-- Partial: the watch set is a small slice of a multi-million row table.
CREATE INDEX IF NOT EXISTS idx_podcasts_episode_watch
  ON public.podcasts (id) WHERE episode_watch;

-- ---------------------------------------------------------------------------
-- The per-episode video.
-- ---------------------------------------------------------------------------
ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS youtube_video_id text;
ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS youtube_source text
    CHECK (youtube_source IN ('podchaser','rss','manual'));
ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS youtube_checked_at timestamptz;

COMMENT ON COLUMN public.episodes.youtube_video_id IS
  'Bare YouTube video id. youtube_url stays the rendered value; this is what joins and dedupes.';
COMMENT ON COLUMN public.episodes.youtube_source IS
  'Which mechanism resolved the video, so a bad source can be re-run in isolation.';
COMMENT ON COLUMN public.episodes.youtube_checked_at IS
  'When resolution was last ATTEMPTED, set on success AND on a miss. Without it an episode that simply has no video is retried forever, and every retry spends third-party quota. The resolver queue reads this, not youtube_url.';

-- The resolver queue: watched shows, newest first, never-checked or stale.
-- Deliberately indexes the ATTEMPT, not the result, matching the queue's filter.
CREATE INDEX IF NOT EXISTS idx_episodes_video_unresolved
  ON public.episodes (podcast_id, date_published DESC)
  WHERE youtube_url IS NULL;

COMMIT;
