-- pledge_counts_publicly / pledge_on_leaderboard (20260812100103).
--
-- These two functions are the only definition of "this pledge counts in
-- public". Every one of the ten target lifecycle pairs is asserted in both
-- directions, because the failure mode of a counting predicate is silent: a
-- wrong answer here understates or overstates a money total on a public page
-- and nothing errors.
--
-- No fixture load: both functions are IMMUTABLE and read no tables.
BEGIN;

SELECT plan(26);

-- ─── pledge_counts_publicly: counts ──────────────────────────────────────────
SELECT is(public.pledge_counts_publicly('confirmed', 'active'), true,
  'counts (confirmed, active) -- card saved, awaiting the episode');
SELECT is(public.pledge_counts_publicly('confirmed', 'scheduled_for_charge'), true,
  'counts (confirmed, scheduled_for_charge)');
SELECT is(public.pledge_counts_publicly('confirmed', 'charging'), true,
  'counts (confirmed, charging)');
SELECT is(public.pledge_counts_publicly('confirmed', 'charged'), true,
  'counts (confirmed, charged)');
-- A declined charge does not retract the commitment the backer made, so it
-- stays in the total (it is excluded from the leaderboard instead).
SELECT is(public.pledge_counts_publicly('confirmed', 'failed'), true,
  'counts (confirmed, failed) -- a decline does not retract the commitment');

-- ─── pledge_counts_publicly: does not count ──────────────────────────────────
SELECT is(public.pledge_counts_publicly('pending', 'none'), false,
  'does not count (pending, none) -- an abandoned draft is not a pledge');
SELECT is(public.pledge_counts_publicly('failed', 'failed'), false,
  'does not count (failed, failed) -- no card was ever saved');
SELECT is(public.pledge_counts_publicly('expired', 'expired'), false,
  'does not count (expired, expired)');
SELECT is(public.pledge_counts_publicly('canceled', 'canceled'), false,
  'does not count (canceled, canceled)');
SELECT is(public.pledge_counts_publicly('refunded', 'refunded'), false,
  'does not count (refunded, refunded)');
-- Deliberate: P0 pledging is conditional-only (D1), so a row with no
-- conditional leg is not a pledge in this model.
SELECT is(public.pledge_counts_publicly('confirmed', 'none'), false,
  'does not count (confirmed, none) -- the pre-D1 send-now shape, now unstorable');

-- ─── pledge_counts_publicly: total over NULLs ────────────────────────────────
SELECT is(public.pledge_counts_publicly(NULL, 'active'), false,
  'returns false, not NULL, for a NULL status');
SELECT is(public.pledge_counts_publicly('confirmed', NULL), false,
  'returns false, not NULL, for a NULL conditional_status');

-- ─── pledge_on_leaderboard: appears ──────────────────────────────────────────
SELECT is(public.pledge_on_leaderboard('confirmed', 'active', true), true,
  'leaderboard shows (confirmed, active) when the backer chose to be named');
SELECT is(public.pledge_on_leaderboard('confirmed', 'scheduled_for_charge', true), true,
  'leaderboard shows (confirmed, scheduled_for_charge)');
SELECT is(public.pledge_on_leaderboard('confirmed', 'charging', true), true,
  'leaderboard shows (confirmed, charging)');
SELECT is(public.pledge_on_leaderboard('confirmed', 'charged', true), true,
  'leaderboard shows (confirmed, charged)');

-- ─── pledge_on_leaderboard: does not appear ──────────────────────────────────
-- The one place the two predicates disagree: a total is a statement about
-- money, a leaderboard names a person.
SELECT is(public.pledge_on_leaderboard('confirmed', 'failed', true), false,
  'leaderboard excludes (confirmed, failed) even though the total counts it');
SELECT is(public.pledge_on_leaderboard('pending', 'none', true), false,
  'leaderboard excludes (pending, none)');
SELECT is(public.pledge_on_leaderboard('failed', 'failed', true), false,
  'leaderboard excludes (failed, failed)');
SELECT is(public.pledge_on_leaderboard('expired', 'expired', true), false,
  'leaderboard excludes (expired, expired)');
SELECT is(public.pledge_on_leaderboard('canceled', 'canceled', true), false,
  'leaderboard excludes (canceled, canceled)');
SELECT is(public.pledge_on_leaderboard('refunded', 'refunded', true), false,
  'leaderboard excludes (refunded, refunded)');
SELECT is(public.pledge_on_leaderboard('confirmed', 'none', true), false,
  'leaderboard excludes (confirmed, none) -- the pre-D1 send-now shape');

-- ─── pledge_on_leaderboard: privacy is not optional ──────────────────────────
SELECT is(public.pledge_on_leaderboard('confirmed', 'charged', false), false,
  'leaderboard never names a backer who did not opt in');
SELECT is(public.pledge_on_leaderboard('confirmed', 'charged', NULL), false,
  'a NULL is_public reads as not opted in, not as NULL');

SELECT * FROM finish();
ROLLBACK;
