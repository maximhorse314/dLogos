-- Three indexes for the detail pages' reads that today read a whole show's (or a poll's) rows and sort
-- them in memory (approved by the engineer 2026-10-22; docs/routes/episode.md, podcast.md, polls.md):
--
-- 1. episodes (podcast_id, date_published DESC NULLS LAST, id): the episode page's "More from this show"
--    (`showLatestEpisodesPage`, services/episodes/pageColumns.ts: newest 12, undated last, then id) and the
--    podcast page's episode lists that sort the same way. idx_episodes_podcast_published is
--    `date_published DESC` (NULLS FIRST), which cannot serve a `DESC NULLS LAST` order, so a big show
--    (JRE, ~2.5k episodes) is read and sorted per fill. It stays: other reads sort NULLS FIRST.
-- 2. episodes (podcast_id, transcript_status, date_published DESC NULLS LAST): the podcast page's
--    processed scan (`processedEpisodesQuery`, services/episodes/catalog.ts: a show's newest 50
--    transcript-ready episodes, undated last), which sorts the show's ready episodes in memory. NULLS
--    LAST to match the query's order (a plain DESC would leave the sort in place, see 1).
-- 3. poll_votes (poll_id, created_at DESC, id) WHERE profile_id IS NOT NULL: the voter faces
--    (`pollsBundle`, services/polls/db.ts: the newest real votes of the page's polls), which read every
--    vote of those polls and then sort. idx_poll_votes_poll stays: it serves the anonymous votes too.
--
-- Each adds write cost (an episode sync, a vote). Build: not CONCURRENTLY (a migration runs in a
-- transaction), so each holds a SHARE lock on its table while it builds and writers queue; lock_timeout
-- fails the migration fast rather than wait behind a long writer, and a failed run rolls back cleanly and
-- can be re-run (same pattern as 20261014120000_podcasts_feed_url_index.sql).

BEGIN;

SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '15min';

CREATE INDEX IF NOT EXISTS idx_episodes_podcast_published_nulls_last
  ON public.episodes (podcast_id, date_published DESC NULLS LAST, id);

COMMENT ON INDEX public.idx_episodes_podcast_published_nulls_last IS
  'A show''s episodes newest first, undated last, then id: "More from this show" and the podcast page''s episode lists (services/episodes).';

CREATE INDEX IF NOT EXISTS idx_episodes_podcast_transcript_published
  ON public.episodes (podcast_id, transcript_status, date_published DESC NULLS LAST);

COMMENT ON INDEX public.idx_episodes_podcast_transcript_published IS
  'A show''s episodes by transcript status, newest first, undated last: the processed scan (services/episodes/catalog.ts processedEpisodesQuery).';

CREATE INDEX IF NOT EXISTS idx_poll_votes_poll_recent
  ON public.poll_votes (poll_id, created_at DESC, id)
  WHERE profile_id IS NOT NULL;

COMMENT ON INDEX public.idx_poll_votes_poll_recent IS
  'A poll''s newest votes by signed-in fans: the voter faces (services/polls/db.ts pollsBundle).';

COMMIT;
