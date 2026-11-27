-- Milestone detection (20260820100003): the crossing trigger, the event
-- triggers, the window sweep, reconcile, baseline and the dispatcher.
--
-- Entities used, all from the shared fixture:
--   Lex   aaaaaaaa-…-200000000001   Elon  aaaaaaaa-…-100000000001
--   All-In aaaaaaaa-…-200000000002  Sama  aaaaaaaa-…-100000000002
--   Tim   aaaaaaaa-…-200000000003   Naval aaaaaaaa-…-100000000003
--                                   Marc  aaaaaaaa-…-100000000004
--                                   Tucker aaaaaaaa-…-100000000005
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(48);

-- ===========================================================================
-- 1. THE CROSSING. Thirty signatures for one pair in ONE statement.
--
-- This is the assertion the whole statement-level design exists for. A row
-- trigger asking "does the count now EQUAL a ladder value" answers yes once
-- here — at 30 — and the product passes 5, 10, 15 and 20 in silence.
-- ===========================================================================
INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
       'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
       'Fan', 'Naval' || g, 'navalfan' || g || '@test.dlogos',
       'nv' || lpad(g::text, 6, '0'), g
  FROM generate_series(1, 30) AS g;

SELECT is(
  (SELECT array_agg(threshold ORDER BY threshold)
     FROM public.milestone_events
    WHERE rule_key = 'nomination.votes'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003'
      AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003'),
  ARRAY[5, 10, 15, 20, 30],
  'a 30-row bulk insert enqueues every ladder value it crossed, not only the one it landed on');

SELECT is(
  (SELECT array_agg(DISTINCT status)
     FROM public.milestone_events
    WHERE rule_key = 'nomination.votes'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003'),
  ARRAY['pending'],
  'crossings from a live write are pending, ready to post');

SELECT is(
  (SELECT metric_value FROM public.milestone_events
    WHERE rule_key = 'nomination.votes'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003'
      AND threshold = 30),
  30::numeric,
  'metric_value records the count reached, not the rung');

-- The same statement rolls up three other ways.
SELECT is(
  (SELECT array_agg(threshold ORDER BY threshold)
     FROM public.milestone_events
    WHERE rule_key = 'speaker.votes'
      AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003'),
  ARRAY[5, 10, 15, 20, 30],
  'the guest total across shows crosses the same rungs (1 existing + 30 new)');

SELECT is(
  (SELECT array_agg(threshold ORDER BY threshold)
     FROM public.milestone_events
    WHERE rule_key = 'podcast.new_nomination'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003'
      AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003'),
  ARRAY[5],
  'a new guest reaching their first 5 votes fires podcast.new_nomination once');

-- The rule is filed under the podcast in the registry, but the EVENT is the
-- pair: entity_type='podcast' cannot carry profile_id (the table CHECK forbids
-- it), so the template's {{guest_name}} would have nothing to resolve and the
-- dedupe key would fire once per show for all time.
SELECT is(
  (SELECT entity_type FROM public.milestone_events
    WHERE rule_key = 'podcast.new_nomination'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003'),
  'nomination',
  'podcast.new_nomination records the pair, so the post can name the guest');

-- ===========================================================================
-- 2. Dedupe and continued crossing. Thirty more of the same.
-- ===========================================================================
INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
       'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
       'Fan', 'Naval2' || g, 'navalfanb' || g || '@test.dlogos',
       'nw' || lpad(g::text, 6, '0'), 30 + g
  FROM generate_series(1, 30) AS g;

SELECT is(
  (SELECT array_agg(threshold ORDER BY threshold)
     FROM public.milestone_events
    WHERE rule_key = 'nomination.votes'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003'
      AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003'),
  ARRAY[5, 10, 15, 20, 30, 40, 50],
  'a second bulk adds only the newly crossed rungs; the first five are not duplicated');

-- ===========================================================================
-- 2b. TWO PAIRS IN ONE STATEMENT, sharing a speaker.
--
-- The case that separates "count the rows in this statement" from "count the
-- rows for THIS PAIR in this statement". One INSERT carries 10 rows for a pair
-- starting at 0 and 3 rows for a pair starting at 8; the pairs must be measured
-- independently, and the speaker rollup measured across both at once.
--
--   pair A   0 -> 10  crossings in (0, 10]  = 5, 10
--   pair B   8 -> 11  crossings in (8, 11]  = 10
--   speaker  8 -> 21  crossings in (8, 21]  = 10, 15, 20
--
-- A detector using the statement's total row count (13) for every group, or the
-- same prev for both pairs, gets all three of these wrong.
-- ===========================================================================
INSERT INTO public.profiles (id, profile_type, first_name, last_name, slug)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-100000000009', 'reserved', 'Twin', 'Speaker', 'twin-speaker-test1');

-- Pair B's first 8 votes predate detection: both rules off while they land, so
-- the statement under test starts from a real prev of 8 with no events behind it.
UPDATE public.milestone_rules SET enabled = false
 WHERE rule_key IN ('nomination.votes', 'speaker.votes');

INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
       'aaaaaaaa-aaaa-aaaa-aaaa-100000000009',
       'Fan', 'TwinSeed' || g, 'twinseed' || g || '@test.dlogos',
       'tw' || lpad(g::text, 5, '0'), g
  FROM generate_series(1, 8) AS g;

UPDATE public.milestone_rules SET enabled = true
 WHERE rule_key IN ('nomination.votes', 'speaker.votes');

-- ONE statement, both pairs.
INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
SELECT v.pid,
       'aaaaaaaa-aaaa-aaaa-aaaa-100000000009',
       'Fan', 'Twin' || v.tag || gs.i,
       'twin' || v.tag || gs.i || '@test.dlogos',
       v.code || lpad(gs.i::text, 5, '0'), 100 + gs.i
  FROM (VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000002'::uuid, 'a', 'ta', 10),
               ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003'::uuid, 'b', 'tb',  3))
         AS v(pid, tag, code, n)
  CROSS JOIN LATERAL generate_series(1, v.n) AS gs(i);

SELECT is(
  (SELECT array_agg(threshold ORDER BY threshold)
     FROM public.milestone_events
    WHERE rule_key = 'nomination.votes'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000002'
      AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000009'),
  ARRAY[5, 10],
  'the pair that went 0 to 10 in that statement crosses 5 and 10');

SELECT is(
  (SELECT array_agg(threshold ORDER BY threshold)
     FROM public.milestone_events
    WHERE rule_key = 'nomination.votes'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003'
      AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000009'),
  ARRAY[10],
  'the pair that went 8 to 11 in the SAME statement crosses only 10');

SELECT is(
  (SELECT array_agg(threshold ORDER BY threshold)
     FROM public.milestone_events
    WHERE rule_key = 'speaker.votes'
      AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000009'),
  ARRAY[10, 15, 20],
  'and the speaker rollup measures both pairs together, 8 to 21');

-- ===========================================================================
-- 3. The featured comment: an event rule keyed on the source row, not the week.
-- ===========================================================================
UPDATE public.nomination_signatures
   SET is_featured = true
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-300000000003';

SELECT is(
  (SELECT count(*)::int FROM public.milestone_events
    WHERE rule_key = 'nomination.comment_featured'
      AND dedupe_key LIKE '%aaaaaaaa-aaaa-aaaa-aaaa-300000000003'),
  1,
  'starring a comment enqueues one featured-comment event');

-- Unstar and restar. Same comment, same milestone: the key is the signature id.
UPDATE public.nomination_signatures SET is_featured = false
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-300000000003';
UPDATE public.nomination_signatures SET is_featured = true
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-300000000003';

SELECT is(
  (SELECT count(*)::int FROM public.milestone_events
    WHERE rule_key = 'nomination.comment_featured'
      AND dedupe_key LIKE '%aaaaaaaa-aaaa-aaaa-aaaa-300000000003'),
  1,
  'restarring the same comment does not enqueue it twice');

-- Signature 300000000004 has no comment. The post is the comment, so starring a
-- blank signature would render a card quoting nothing.
UPDATE public.nomination_signatures SET is_featured = true
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-300000000004';

SELECT is(
  (SELECT count(*)::int FROM public.milestone_events
    WHERE rule_key = 'nomination.comment_featured'
      AND dedupe_key LIKE '%aaaaaaaa-aaaa-aaaa-aaaa-300000000004'),
  0,
  'starring a signature with no comment enqueues nothing');

-- The fixture inserts two catalysts in one statement; each is its own milestone.
SELECT is(
  (SELECT count(*)::int FROM public.milestone_events
    WHERE rule_key = 'nomination.catalyst_joined'),
  2,
  'each catalyst row is its own event, keyed on the catalyst id');

-- ===========================================================================
-- 4. milestone_rules.enabled is authoritative at fire time, not the registry.
-- ===========================================================================
UPDATE public.milestone_rules SET enabled = false WHERE rule_key = 'nomination.votes';

INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000002',
       'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
       'Fan', 'Marc' || g, 'marcfan' || g || '@test.dlogos',
       'mc' || lpad(g::text, 6, '0'), g
  FROM generate_series(1, 5) AS g;

SELECT is(
  (SELECT count(*)::int FROM public.milestone_events
    WHERE rule_key = 'nomination.votes'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000002'
      AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000004'),
  0,
  'a rule an admin turned off in the table enqueues nothing, whatever the registry says');

SELECT isnt_empty($$
  SELECT 1 FROM public.milestone_events
   WHERE rule_key = 'podcast.votes'
     AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000002' $$,
  'disabling one rule leaves the other rules on the same statement firing');

UPDATE public.milestone_rules SET enabled = true WHERE rule_key = 'nomination.votes';

-- ===========================================================================
-- 5. Reconcile. Nothing detects a distinct-SHOW crossing at write time: the vote
-- that puts a guest on their second show looks like every other vote.
-- ===========================================================================
SELECT lives_ok($$ SELECT * FROM public.reconcile_milestone_events() $$,
  'reconcile runs');

SELECT isnt_empty($$
  SELECT 1 FROM public.milestone_events
   WHERE rule_key = 'speaker.new_show'
     AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003'
     AND threshold = 2
     AND status = 'pending' $$,
  'reconcile catches the shows-count crossing no write-time trigger can see');

-- Pair B is recorded at 10 and its rung 5 was never written (the seed ran with
-- the rule off). Reconcile fills it, and it must fill it as HISTORY: posting
-- "5 fans want X" under a nomination already past 11 is a wrong number, not a
-- late milestone.
SELECT is(
  (SELECT status FROM public.milestone_events
    WHERE rule_key = 'nomination.votes'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003'
      AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000009'
      AND threshold = 5),
  'baseline',
  'a rung reconciled below one already recorded is baseline, never pending');

SELECT is(
  (SELECT inserted FROM public.reconcile_milestone_events()),
  0,
  'a second reconcile inserts nothing new');

-- ===========================================================================
-- 6. LAUNCH BASELINE. Twelve votes arrive while the rule is off — exactly the
-- shape of a database that predates the detector. Switching the rule on must
-- record what was already passed WITHOUT queueing it for posting.
-- ===========================================================================
UPDATE public.milestone_rules SET enabled = false WHERE rule_key = 'nomination.votes';

INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
       'aaaaaaaa-aaaa-aaaa-aaaa-100000000005',
       'Fan', 'Tucker' || g, 'tuckerfan' || g || '@test.dlogos',
       'tk' || lpad(g::text, 6, '0'), g
  FROM generate_series(1, 12) AS g;

UPDATE public.milestone_rules SET enabled = true WHERE rule_key = 'nomination.votes';

SELECT lives_ok($$ SELECT public.milestone_backfill_ladders('baseline') $$,
  'the baseline backfill runs');

SELECT is(
  (SELECT array_agg(threshold ORDER BY threshold)
     FROM public.milestone_events
    WHERE rule_key = 'nomination.votes'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'
      AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000005'),
  ARRAY[5, 10],
  'the baseline records every threshold already passed');

SELECT is(
  (SELECT array_agg(DISTINCT status)
     FROM public.milestone_events
    WHERE rule_key = 'nomination.votes'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'
      AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000005'),
  ARRAY['baseline'],
  'baseline rows are baseline, so switching on does not post a year of history');

SELECT is(
  (SELECT public.milestone_backfill_ladders('baseline')),
  0,
  'the baseline is idempotent: a replay of the migration adds nothing');

SELECT throws_ok($$ SELECT public.milestone_backfill_ladders('done') $$,
  'P0001', NULL,
  'the backfill refuses a status other than baseline or pending');

-- ===========================================================================
-- 7. Windows: momentum takes the highest rung, the board keys on week + set.
-- ===========================================================================
SELECT lives_ok($$ SELECT public.detect_milestone_windows() $$,
  'the window sweep runs');

-- Naval has 61 votes inside the 7-day window and the ladder is 25/50/100.
-- Emitting 25 as well would post "25 votes this week" about a 61-vote week, and
-- would do it again every week the number held.
SELECT is(
  (SELECT array_agg(threshold ORDER BY threshold)
     FROM public.milestone_events
    WHERE rule_key = 'speaker.momentum'
      AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003'),
  ARRAY[50],
  'momentum posts only the highest rung the rolling window reached');

SELECT is(
  (SELECT count(*)::int FROM public.milestone_events
    WHERE rule_key = 'podcast.leaderboard'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
  1,
  'a show with three nominated guests gets one board event');

-- THE CADENCE KEY. Its week segment must come from the SAME timestamp the row
-- was stamped with. Read the clock twice around a Sunday midnight and the key
-- says one week while created_at says another, and next week's run writes a
-- second event for a board that already posted.
SELECT is(
  (SELECT split_part(dedupe_key, ':', 3) FROM public.milestone_events
    WHERE rule_key = 'podcast.leaderboard'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
  (SELECT public.milestone_iso_week(created_at) FROM public.milestone_events
    WHERE rule_key = 'podcast.leaderboard'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
  'the cadence key carries the ISO week of the row''s own created_at');

SELECT is(
  (SELECT split_part(dedupe_key, ':', 4) FROM public.milestone_events
    WHERE rule_key = 'podcast.leaderboard'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
  (SELECT set_hash FROM public.milestone_events
    WHERE rule_key = 'podcast.leaderboard'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
  'and the hash of the board it posted, so a changed board is a new key');

SELECT lives_ok($$ SELECT public.detect_milestone_windows() $$,
  'the window sweep runs again');

SELECT is(
  (SELECT count(*)::int FROM public.milestone_events
    WHERE rule_key = 'podcast.leaderboard'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
  1,
  'the same board in the same week does not post again');

-- A vote for the guest already at number one. The board is the same three names
-- in the same order, so there is nothing to announce. Hash the vote COUNTS into
-- set_hash instead of the rank and this becomes a fresh key, and the show posts
-- its leaderboard again every hour that anyone votes.
INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000005',
        'Fan', 'NoRank', 'norank@test.dlogos', 'lb000001', 99);

SELECT lives_ok($$ SELECT public.detect_milestone_windows() $$, 'sweep after a plain vote');

SELECT is(
  (SELECT count(*)::int FROM public.milestone_events
    WHERE rule_key = 'podcast.leaderboard'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
  1,
  'a vote for a top-three guest that changes no rank enqueues nothing');

-- Now overtake: Elon passes Tucker, so the board really is different.
INSERT INTO public.nomination_signatures
  (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
       'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
       'Fan', 'Rank' || g, 'rankfan' || g || '@test.dlogos',
       'rk' || lpad(g::text, 5, '0'), 200 + g
  FROM generate_series(1, 12) AS g;

SELECT lives_ok($$ SELECT public.detect_milestone_windows() $$, 'sweep after a rank change');

SELECT is(
  (SELECT count(*)::int FROM public.milestone_events
    WHERE rule_key = 'podcast.leaderboard'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
  2,
  'a genuine rank change posts at once, without waiting for the week');

-- ===========================================================================
-- 8. The dispatcher.
-- ===========================================================================
SELECT is(
  (SELECT reason FROM public.dispatch_milestone_events()),
  'posting disabled',
  'the dispatcher ships dark: with the kill switch off it claims nothing');

UPDATE public.milestone_tweet_config SET x_posting_enabled = true;
-- Removed so the batch is claimed and then left claimed, which is the
-- unconfigured-bridge path, and no HTTP request is queued from a test.
DELETE FROM public.app_configs WHERE key = 'project_id';

SELECT is(
  (SELECT claimed FROM public.dispatch_milestone_events()),
  20,
  'the dispatcher claims a bounded batch of 20');

SELECT is(
  (SELECT count(*)::int FROM public.milestone_events WHERE status = 'claimed'),
  20,
  'and exactly those 20 rows are claimed');

SELECT is(
  (SELECT count(*)::int FROM public.milestone_events
    WHERE rule_key = 'nomination.votes'
      AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'
      AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000005'
      AND status = 'baseline'),
  2,
  'baseline rows are never claimed: they record history, they do not post it');

-- An unconfigured bridge leaves the batch claimed rather than re-claiming and
-- re-abandoning it every five minutes. An hour later the reclaim returns it.
UPDATE public.milestone_events
   SET claimed_at = now() - interval '2 hours' WHERE status = 'claimed';

SELECT is(
  (SELECT public.reclaim_stale_claims()),
  20,
  'claims older than an hour go back to pending');

SELECT is(
  (SELECT count(*)::int FROM public.milestone_events WHERE attempts = 1),
  20,
  'and the reclaim counts the attempt, so a retry sweep has something to read');

-- ===========================================================================
-- 8b. MAX AGE. Whatever has piled up while posting was off, only the last day
-- of it is still news. The dispatcher will not claim older than that and the
-- nightly reconcile retires it, so flipping the switch on cannot drain months
-- of backlog to X twenty at a time.
-- ===========================================================================
UPDATE public.milestone_events
   SET created_at = now() - interval '48 hours' WHERE status = 'pending';

SELECT is(
  (SELECT claimed FROM public.dispatch_milestone_events()),
  0,
  'the dispatcher will not claim an event older than 24 hours');

SELECT * FROM public.reconcile_milestone_events();

-- Asserted as "nothing old is still pending" rather than "nothing is pending":
-- the same reconcile call also runs the backfill, and a row it legitimately
-- inserts is seconds old, not stale.
SELECT is(
  (SELECT count(*)::int FROM public.milestone_events
    WHERE status = 'pending' AND created_at < now() - interval '24 hours'),
  0,
  'the nightly reconcile retires them, so they cannot post later either');

SELECT isnt_empty($$
  SELECT 1 FROM public.milestone_events
   WHERE status = 'baseline' AND error = 'expired unposted' $$,
  'an expired event is kept as history and says why it never went');

-- ===========================================================================
-- 9. A BROKEN MILESTONE MUST NOT BREAK A VOTE.
--
-- This trigger fires inside the fan's INSERT, so an unhandled error in it rolls
-- that INSERT back and a broken milestone becomes a fan who cannot vote. Break
-- the events table for the duration of one statement and the vote must still
-- land. A missed milestone is recovered by the nightly reconcile; a refused vote
-- is simply lost.
-- ===========================================================================
ALTER TABLE public.milestone_events
  ADD CONSTRAINT milestone_events_tmp_break CHECK (false) NOT VALID;

SELECT lives_ok($$
  INSERT INTO public.nomination_signatures
    (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
  SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000002',
         'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
         'Fan', 'Broken' || g, 'brokenfan' || g || '@test.dlogos',
         'bk' || lpad(g::text, 6, '0'), g
    FROM generate_series(1, 6) AS g $$,
  'a milestone enqueue that fails does not roll back the votes that triggered it');

SELECT is(
  (SELECT count(*)::int FROM public.nomination_signatures
    WHERE podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000002'
      AND nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  6,
  'the votes are all there');

SELECT is(
  (SELECT count(*)::int FROM public.milestone_events
    WHERE podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000002'
      AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  0,
  'and the milestones for them were skipped, not half-written');

ALTER TABLE public.milestone_events DROP CONSTRAINT milestone_events_tmp_break;

SELECT * FROM finish();
ROLLBACK;
