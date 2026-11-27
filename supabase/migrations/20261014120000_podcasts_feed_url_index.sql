-- Index podcasts.feed_url so an RSS URL can be resolved to a podcast.
--
-- GET /api/v2/partner/podcasts/resolve (and podcast.feed_url on the partner
-- process route, both via lib/podcast/feedUrl.ts) look a podcast up by its
-- feed. feed_url has never been indexed: on the ~2.8M-row table an equality or
-- IN lookup is a sequential scan that hits the statement timeout (57014 after
-- ~8s, measured on staging 2026-10-10), while slug and itunes_id lookups answer
-- in ~0.1s. feed_url is set on practically every row, so this indexes the
-- whole table.
--
-- HASH, not btree: the lookup is equality only (feed_url = ANY(...), which the
-- planner serves with a bitmap scan on a hash index), and a hash index stores a
-- 4-byte hash per row, so it is smaller than a btree over ~45-char URLs and has
-- no key-size limit. A btree build fails outright on a single value over
-- ~2.7KB, and that would block every later migration on that database.
-- Not unique: nothing guarantees one catalog row per feed.
--
-- Build: not CONCURRENTLY, so it holds a SHARE lock on podcasts for the length
-- of a full-table scan; writes to podcasts (RSS/iTunes sync, admin edits)
-- queue until it finishes. lock_timeout makes the migration fail fast rather
-- than wait behind a long-running writer (and make every later writer wait
-- behind it); a failed run rolls back cleanly and can be re-run. The 15min
-- statement_timeout replaces prod's ~2 min role default for this transaction
-- only, same pattern as 20261007100000_podcast_hosts.sql.

BEGIN;

SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '15min';

CREATE INDEX IF NOT EXISTS idx_podcasts_feed_url
  ON public.podcasts USING hash (feed_url);

COMMENT ON INDEX public.idx_podcasts_feed_url IS
  'Serves the RSS-url -> podcast lookup (lib/podcast/feedUrl.ts, feed_url = ANY(...)). Without it the lookup times out on the full table.';

COMMIT;
