-- supabase/tests/database/podcast_index/tracking.test.sql
-- The P1 schema: tables, the tier CHECK, grants and the settings row. The feed
-- claim is a services/podcastIndex function, tested on PGlite.
BEGIN;
SELECT plan(8);

SELECT has_table('public', 'podcast_tracking', 'podcast_tracking exists');
SELECT has_table('public', 'service_heartbeats', 'service_heartbeats exists');
SELECT has_column('public', 'episodes', 'first_seen_at', 'episodes.first_seen_at exists');

SELECT id AS pod_b FROM public.podcasts ORDER BY created_at OFFSET 1 LIMIT 1 \gset
DELETE FROM public.podcast_tracking WHERE podcast_id = :'pod_b';
SELECT throws_ok(
  format($$INSERT INTO public.podcast_tracking (podcast_id, tier, reason, feed_url, poll_interval_s) VALUES (%L, 'bogus', 'manual', 'x', 60)$$, :'pod_b'),
  '23514', NULL, 'tier CHECK rejects unknown tiers');

SELECT is(
  (SELECT (value::jsonb ->> 'enabled') FROM public.app_configs WHERE key = 'podcast_index_settings'),
  'false', 'settings row ships disabled');

SELECT ok(NOT has_table_privilege('anon', 'public.podcast_tracking', 'SELECT'), 'anon cannot read podcast_tracking');
SELECT ok(NOT has_table_privilege('authenticated', 'public.podcast_tracking', 'SELECT'), 'authenticated cannot read podcast_tracking');
SELECT ok(NOT has_table_privilege('anon', 'public.service_heartbeats', 'SELECT'), 'anon cannot read service_heartbeats');

SELECT * FROM finish();
ROLLBACK;
