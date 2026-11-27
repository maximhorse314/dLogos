BEGIN;
SELECT plan(29);

-- 1. The five tables exist, plus the two columns the detector and the retry sweep
-- need that are easy to leave out (set_hash carries the leaderboard's posted set,
-- which metric_value cannot hold; attempts caps failed retries).
SELECT has_table('public', 'milestone_rules', 'milestone_rules exists');
SELECT has_table('public', 'milestone_templates', 'milestone_templates exists');
SELECT has_table('public', 'milestone_entity_overrides', 'milestone_entity_overrides exists');
SELECT has_table('public', 'milestone_events', 'milestone_events exists');
SELECT has_table('public', 'milestone_posts', 'milestone_posts exists');
SELECT has_column('public', 'milestone_events', 'set_hash', 'events carry the leaderboard set hash');
SELECT has_column('public', 'milestone_events', 'attempts', 'events count failed attempts');
SELECT has_column('public', 'milestone_events', 'dedupe_key', 'events carry the dedupe key');

-- 2. The kill switch, and that it ships dark.
SELECT has_column('public', 'milestone_tweet_config', 'x_posting_enabled', 'the posting flag exists');
SELECT is(
  (SELECT x_posting_enabled FROM public.milestone_tweet_config ORDER BY created_at LIMIT 1),
  false,
  'milestone posting ships off');

-- 3. Seed parity with constants/milestone_registry.ts. The REGISTRY-DRIVEN guard is
-- constants/__tests__/milestoneSeedParity.test.ts, which reads every migration and
-- fails when a rule is unseeded; the 13s below are this migration's own count and
-- are expected to move when a later migration seeds a 14th rule. What is checked
-- here is that the seed actually landed and carries its defaults.
SELECT is((SELECT count(*) FROM public.milestone_rules), 13::bigint, '13 rules seeded');
SELECT is((SELECT count(*) FROM public.milestone_templates WHERE is_default), 13::bigint, 'one default template per rule');
SELECT is(
  (SELECT count(*) FROM public.milestone_rules r
     WHERE NOT EXISTS (SELECT 1 FROM public.milestone_templates t WHERE t.rule_key = r.rule_key AND t.is_default)),
  0::bigint,
  'no rule is left without a default template');
SELECT is(
  (SELECT enabled FROM public.milestone_rules WHERE rule_key = 'nomination.pledge_total'),
  false,
  'pledge_total is registered but off, as the registry says');
SELECT is(
  (SELECT cadence FROM public.milestone_rules WHERE rule_key = 'podcast.leaderboard'),
  'week',
  'the leaderboard rule is a weekly cadence');
SELECT is(
  (SELECT ladder FROM public.milestone_rules WHERE rule_key = 'podcast.leaderboard'),
  NULL::int[],
  'a cadence rule carries no ladder');
SELECT is(
  (SELECT ladder FROM public.milestone_rules WHERE rule_key = 'nomination.votes'),
  ARRAY[5,10,15,20,30,40,50,75,100,150,200,300,500,1000]::int[],
  'the vote ladder is the registry ladder');

SELECT id AS podcast_id FROM public.podcasts ORDER BY created_at LIMIT 1 \gset
SELECT id AS profile_id FROM public.profiles WHERE profile_type = 'reserved' ORDER BY created_at LIMIT 1 \gset

-- 4. Events.
SELECT lives_ok(format($$
  INSERT INTO public.milestone_events (rule_key, entity_type, podcast_id, threshold, metric_value, dedupe_key, status)
  VALUES ('podcast.votes', 'podcast', %L, 50, 51, 'podcast.votes:%s:50', 'baseline')$$, :'podcast_id', :'podcast_id'),
  'a baseline podcast event inserts');

SELECT is(
  (SELECT attempts FROM public.milestone_events WHERE dedupe_key = 'podcast.votes:' || :'podcast_id' || ':50'),
  0,
  'attempts starts at 0');

SELECT throws_ok(format($$
  INSERT INTO public.milestone_events (rule_key, entity_type, podcast_id, threshold, dedupe_key, status)
  VALUES ('podcast.votes', 'podcast', %L, 50, 'podcast.votes:%s:50', 'pending')$$, :'podcast_id', :'podcast_id'),
  '23505', NULL, 'dedupe_key is what stops the same milestone posting twice');

SELECT throws_ok(format($$
  INSERT INTO public.milestone_events (rule_key, entity_type, podcast_id, dedupe_key, status)
  VALUES ('podcast.votes', 'podcast', %L, 'podcast.votes:%s:bad-status', 'queued')$$, :'podcast_id', :'podcast_id'),
  '23514', NULL, 'an unknown event status is refused');

SELECT throws_ok(format($$
  INSERT INTO public.milestone_events (rule_key, entity_type, podcast_id, profile_id, dedupe_key, status)
  VALUES ('speaker.votes', 'speaker', %L, %L, 'speaker.votes:mixed-refs', 'pending')$$, :'podcast_id', :'profile_id'),
  '23514', NULL, 'a speaker event must not carry a podcast_id');

SELECT throws_ok(format($$
  INSERT INTO public.milestone_events (rule_key, entity_type, podcast_id, dedupe_key, status)
  VALUES ('podcast.not_a_rule', 'podcast', %L, 'podcast.not_a_rule:x', 'pending')$$, :'podcast_id'),
  '23503', NULL, 'an event cannot name a rule the registry does not have');

-- 5. Posts.
SELECT lives_ok(format($$
  INSERT INTO public.milestone_posts (rule_key, entity_type, podcast_id, content, content_hash, status, source)
  VALUES ('podcast.votes', 'podcast', %L, '50 votes. See the board: https://x', 'abc123', 'test_mode', 'auto')$$, :'podcast_id'),
  'a test-mode auto post inserts');

SELECT throws_ok(format($$
  INSERT INTO public.milestone_posts (entity_type, podcast_id, content, content_hash, status, source)
  VALUES ('podcast', %L, 'x', 'h', 'queued', 'auto')$$, :'podcast_id'),
  '23514', NULL, 'an unknown post status is refused');

SELECT throws_ok(format($$
  INSERT INTO public.milestone_posts (entity_type, podcast_id, content, content_hash, status, source)
  VALUES ('podcast', %L, 'x', 'h', 'sent', 'cron')$$, :'podcast_id'),
  '23514', NULL, 'a post is either auto or manual');

-- 6. Overrides: one row per (rule, entity), across NULL-carrying typed refs.
SELECT lives_ok(format($$
  INSERT INTO public.milestone_entity_overrides (rule_key, entity_type, podcast_id, muted, updated_by)
  VALUES ('podcast.votes', 'podcast', %L, true, 'admin@dlogos.xyz')$$, :'podcast_id'),
  'a per-podcast mute inserts');

SELECT throws_ok(format($$
  INSERT INTO public.milestone_entity_overrides (rule_key, entity_type, podcast_id, muted)
  VALUES ('podcast.votes', 'podcast', %L, false)$$, :'podcast_id'),
  '23505', NULL, 'one override per (rule, entity) even though profile_id is NULL');

-- 7. Templates: a second default would make which text posts a matter of row order.
SELECT throws_ok($$
  INSERT INTO public.milestone_templates (rule_key, name, template, is_default)
  VALUES ('nomination.votes', 'Second default', 'another {{link}}', true)$$,
  '23505', NULL, 'exactly one default template per rule');

SELECT * FROM finish();
ROLLBACK;
