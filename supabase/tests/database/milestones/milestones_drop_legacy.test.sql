-- Milestones legacy retirement (20260820100004): the three legacy tables are
-- gone, `milestone_tweet_config` is not, and the master switch flips atomically.
--
-- Entities used, from the shared fixture:
--   Lex aaaaaaaa-…-200000000001   Elon aaaaaaaa-…-100000000001
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(18);

-- ===========================================================================
-- 1. The legacy tables are gone, and the one that is NOT legacy stayed.
-- ===========================================================================
SELECT hasnt_table('public', 'milestone_thresholds',      'the legacy vote-threshold table is dropped');
SELECT hasnt_table('public', 'milestone_tweet_templates', 'the legacy template table is dropped');
SELECT hasnt_table('public', 'milestone_tweet_history',   'the legacy tweet-history table is dropped');

-- 20260820100001 hung `x_posting_enabled` on this same singleton row, so it is
-- the master switch's home and not legacy at all.
SELECT has_table('public', 'milestone_tweet_config', 'the singleton config table stays');
SELECT has_column('public', 'milestone_tweet_config', 'x_posting_enabled',
  'and it still carries the master switch');

-- The ladder SURVIVED its source. 20260820100002 took nomination.votes' ladder
-- from the enabled rows of `milestone_thresholds`, and that table is now gone —
-- so this is the only place left that can say the copy's result is still there
-- and still right. The literal is the 14 thresholds seeded by 20260107220000,
-- which are also exactly the registry's VOTE_LADDER, so it holds whether or not
-- the legacy UPDATE ever fired.
SELECT is(
  (SELECT ladder FROM public.milestone_rules WHERE rule_key = 'nomination.votes'),
  ARRAY[5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500, 1000]::int[],
  'the vote ladder outlived the thresholds table it was copied from');

-- The campaign-side tables are a SEPARATE system with its own live admin tab.
-- Sweeping them up with these would have taken a working surface down.
SELECT has_table('public', 'campaign_milestone_thresholds',
  'the campaign milestone tables are untouched');
SELECT has_table('public', 'campaign_milestone_tweet_history',
  'including its history, which the campaigns sub-tab still reads');

-- ===========================================================================
-- 2. The flip function exists and is service-role only. EXECUTE is the whole
-- authorisation story for a SECURITY DEFINER function, so a stray grant here
-- would hand the kill switch to every anon caller.
-- ===========================================================================
SELECT has_function('public', 'flip_x_posting', ARRAY['boolean']::name[], 'flip_x_posting exists');
SELECT is(
  (SELECT prosecdef FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'flip_x_posting'),
  true,
  'it is SECURITY DEFINER');
SELECT ok(
  NOT has_function_privilege('anon', 'public.flip_x_posting(boolean)', 'EXECUTE'),
  'anon cannot execute it');
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.flip_x_posting(boolean)', 'EXECUTE'),
  'authenticated cannot execute it');
SELECT ok(
  has_function_privilege('service_role', 'public.flip_x_posting(boolean)', 'EXECUTE'),
  'service_role can');

-- ===========================================================================
-- 3. THE BUCKLE. A false -> true flip writes the pending backlog off as
-- history in the same statement. Without it, everything detected while the
-- system was dark posts the moment the switch flips.
-- ===========================================================================
UPDATE public.milestone_tweet_config SET x_posting_enabled = false;

INSERT INTO public.milestone_events
  (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value, dedupe_key, status)
VALUES
  ('nomination.votes', 'nomination',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
   5, 5, 'flip-test-pending', 'pending'),
  -- A claimed row is already in the dispatcher's hands; rewriting it under the
  -- poster would race it for the same row.
  ('nomination.votes', 'nomination',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
   10, 10, 'flip-test-claimed', 'claimed');

-- The backlog is the WHOLE pending set, not just this test's row: the shared
-- fixture's own signatures and catalysts trip the detection triggers, so
-- loading it leaves real pending events behind. Reading the count here rather
-- than hardcoding 1 keeps the assertion about the buckle (everything pending
-- at flip time gets written off) instead of about how much the fixture seeds.
SELECT count(*)::int AS pending_before
  FROM public.milestone_events WHERE status = 'pending' \gset

SELECT is(
  (SELECT (public.flip_x_posting(true) ->> 'baselined')::int),
  :pending_before,
  'the flip reports every pending row it wrote off, and only those');

SELECT is(
  (SELECT status || '/' || COALESCE(error, '-') FROM public.milestone_events
    WHERE dedupe_key = 'flip-test-pending'),
  'baseline/flip baseline',
  'the pending backlog is baselined with a legible reason');

SELECT is(
  (SELECT status FROM public.milestone_events WHERE dedupe_key = 'flip-test-claimed'),
  'claimed',
  'a claimed row is left alone');

-- Already-live -> live baselines nothing: there is no backlog problem when
-- posting was never off.
INSERT INTO public.milestone_events
  (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value, dedupe_key, status)
VALUES ('nomination.votes', 'nomination',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
        15, 15, 'flip-test-second', 'pending');

-- The flip runs in its OWN statement: reading the row it just rewrote from the
-- same SELECT leaves the order of evaluation to the planner.
SELECT is(
  (SELECT (public.flip_x_posting(true) ->> 'baselined')::int),
  0,
  'a true -> true flip writes off nothing');

SELECT is(
  (SELECT status FROM public.milestone_events WHERE dedupe_key = 'flip-test-second'),
  'pending',
  'and leaves the backlog it did not claim to have touched');

SELECT * FROM finish();
ROLLBACK;
