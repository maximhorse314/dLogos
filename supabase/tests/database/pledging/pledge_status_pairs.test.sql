-- podcast_pledges_status_pair_check + the extended conditional_status CHECK
-- (20260812100103).
--
-- The CHECK ships the COMPUTED closure of the (status, conditional_status) state
-- space: the ten P0/D1 target pairs, the two extra pairs staging holds, and the
-- refund outcomes.
--
-- IT WAS 17 PAIRS IN P0 AND IS 16 NOW. 20260812100406 recomputed the fixpoint over
-- P4's six new writers, which added no pair, and dropped (refunded, none) once R6
-- gave the refund writers a recorded-refusal guard. The four remaining
-- refund-derived pairs are what those writers produce from real staging rows
-- carrying a succeeded send-now charge (13 of them as of 2026-08-11, all on the
-- confirmed shapes); they branch on the refunded TRANSACTION TYPE and never look
-- at the pair, which is why transaction state belongs in the start set at all.
-- See both migrations' comment blocks for the full derivation and writer list.
--
-- So this file asserts the fixpoint exactly: every member accepted, and a
-- representative sample of non-members rejected. The sample is chosen from the
-- pairs that EARLIER, hand-enumerated versions of this constraint wrongly
-- admitted, because those are the ones a future edit is most likely to re-add.
--
-- backer_id is left NULL in the accept cases: NULLs are distinct in
-- podcast_pledges_pending_draft_key, so several 'pending' rows for the same
-- podcast do not collide with the draft-uniqueness index (which has its own test).
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(26);

-- ─── 1-2. Constraint shape ───────────────────────────────────────────────────
-- IT SHIPPED NOT VALID AND IS NOW VALIDATED, by 20260812100406. Unvalidated was
-- right at the time: pre-existing rows were not scanned, so an unaudited
-- environment could not block the deploy. The cost is that an unvalidated CHECK
-- enforces new writes and says NOTHING about the rows already there, so P4
-- validates it once the surveyed environments were known to hold only admitted
-- pairs. Asserted as validated rather than deleted, because reverting to NOT VALID
-- would silently narrow the constraint from the table to the future.
SELECT is(
  (SELECT convalidated
   FROM pg_constraint
   WHERE conname = 'podcast_pledges_status_pair_check'),
  true,
  'podcast_pledges_status_pair_check exists and is now VALIDATED (P4)'
);

SELECT ok(
  (SELECT pg_get_constraintdef(oid) LIKE '%charging%'
   FROM pg_constraint
   WHERE conname = 'podcast_pledges_conditional_status_check'),
  'conditional_status CHECK admits the new charging state'
);

-- ─── 3-14. Every member of the fixpoint is writable ──────────────────────────
-- One assertion per admitted pair. If a future edit drops one of these, the
-- writer that produces it starts failing in production, so each is pinned by
-- name rather than sampled.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'pending', 'none') $$,
  'accepts (pending, none) -- the draft, created by the draft path'
);

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'confirmed', 'active') $$,
  'accepts (confirmed, active) -- card saved, written by the SetupIntent handler'
);

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'confirmed', 'scheduled_for_charge') $$,
  'accepts (confirmed, scheduled_for_charge) -- written by verifyReleaseForNomination'
);

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'confirmed', 'charging') $$,
  'accepts (confirmed, charging) -- no writer yet, P3 adds one'
);

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'confirmed', 'charged') $$,
  'accepts (confirmed, charged) -- 2 staging rows, written by the charge handler'
);

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'confirmed', 'failed') $$,
  'accepts (confirmed, failed) -- declined charge'
);

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'failed', 'failed') $$,
  'accepts (failed, failed) -- target state, no writer yet'
);

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'expired', 'expired') $$,
  'accepts (expired, expired) -- target state; nothing sets status=expired today'
);

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'canceled', 'canceled') $$,
  'accepts (canceled, canceled) -- target state, revoked before the episode'
);

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'refunded', 'refunded') $$,
  'accepts (refunded, refunded) -- money returned'
);

-- The two pairs that are in the set because staging holds them, not because the
-- target lifecycle wants them. (confirmed, expired) is 10 of staging's 20 rows
-- and is what the nightly sweeper writes -- if this were rejected, one row would
-- abort the whole set-based sweep.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'confirmed', 'expired') $$,
  'accepts (confirmed, expired) -- the sweeper''s output, 10 staging rows'
);

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'confirmed', 'canceled') $$,
  'accepts (confirmed, canceled) -- cancelLaterChargeForUser''s output, 2 staging rows'
);

-- ─── The five refund outcomes on real legacy rows ────────────────────────────
-- These carry send_now_amount_cents > 0 deliberately: that is what makes them
-- reachable. getRefundedPledgeState branches on the refunded transaction type, so
-- a send-now refund leaves the conditional leg untouched and a send-later refund
-- leaves the pledge status untouched.

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 500, 500, 50, 50,
             'confirmed', 'refunded') $$,
  'accepts (confirmed, refunded) -- later leg refunded, send-now charge keeps the status'
);

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 500, 500, 50, 50,
             'refunded', 'charged') $$,
  'accepts (refunded, charged) -- send-now leg refunded from (confirmed, charged)'
);

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 500, 500, 50, 50,
             'refunded', 'canceled') $$,
  'accepts (refunded, canceled) -- send-now leg refunded from (confirmed, canceled)'
);

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 500, 500, 50, 50,
             'refunded', 'expired') $$,
  'accepts (refunded, expired) -- send-now leg refunded from (confirmed, expired)'
);

-- (refunded, none) WAS ACCEPTED HERE AND IS NOW REJECTED, by 20260812100406.
-- This migration's own comment authorized the change ("drop this pair in the same
-- change that gives the refund writers a recorded-refusal guard"), and P4's R6
-- refund redesign is meant to be that change.
--
-- THE PRECONDITION IS A COMMITMENT, NOT A COMPLETED FACT, and this assertion must
-- not imply otherwise. The pair has TWO producers -- the admin refund route on a
-- row already at 'none', and getRefundedPledgeState hardcoding 'none' for any row
-- with no conditional portion -- and this rejection is only safe once R6's
-- recorded-refusal guard covers BOTH. Until it does, a refunded send-now charge on
-- such a row raises 23514 inside a webhook that does not catch it, and Stripe
-- retries the event forever. If this assertion is passing while that guard is
-- absent, the phase is not shippable: restore the pair and remove the assertion
-- together, or land the guard.
--
-- Asserted as a REJECTION rather than deleted, so the pair cannot quietly return:
-- re-admitting it has to fail this assertion first.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 500, 500, 50, 50,
             'refunded', 'none') $$,
  '23514',
  NULL,
  'rejects (refunded, none) -- dropped in P4, and only shippable alongside R6''s recorded-refusal guard in BOTH refund producers'
);

-- ─── 15-21. Non-members are rejected ─────────────────────────────────────────
-- Every pair below was admitted by an earlier hand-enumerated version of this
-- constraint and fell out of the computed closure. (refunded, charged) used to sit
-- in this group and has since been re-admitted, because the refund writers really
-- do produce it from a real row -- these six are the ones that survived that
-- re-check. (pending, active) has no writer at all; the rest are refused in code
-- by the guards fd237e121 added, so a write attempt now records an ignored event
-- instead of reaching the database.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'pending', 'active') $$,
  '23514',
  NULL,
  'rejects (pending, active) -- status is set atomically with conditional=active'
);

SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 1000, 0, 100, 0,
             'confirmed', 'none') $$,
  '23514',
  NULL,
  'rejects (confirmed, none) -- the pre-D1 send-now pledge is not representable'
);

SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'failed', 'active') $$,
  '23514',
  NULL,
  'rejects (failed, active) -- needs a declined send-now charge, which D1 removes'
);

SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'pending', 'failed') $$,
  '23514',
  NULL,
  'rejects (pending, failed) -- only reachable downstream of a split row'
);

SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'failed', 'expired') $$,
  '23514',
  NULL,
  'rejects (failed, expired) -- the sweeper image of a pair that cannot exist'
);

SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'pending', 'expired') $$,
  '23514',
  NULL,
  'rejects (pending, expired) -- same, once (pending, active) is unreachable'
);

-- ─── 22. An UPDATE into a non-member is rejected too ─────────────────────────
-- The CHECK is NOT VALID, which skips the initial scan but enforces every write.
-- This is the assertion that proves the second half.
--
-- The fixture row is (confirmed, expired), and 'expired' pairs legally only with
-- 'confirmed' and 'expired', so moving the status to 'pending' lands on
-- (pending, expired), a non-member.
SELECT throws_ok(
  $$ UPDATE public.podcast_pledges
       SET status = 'pending'
     WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001' $$,
  '23514',
  NULL,
  'NOT VALID does not exempt UPDATEs: (confirmed, expired) -> (pending, expired) is rejected'
);

SELECT * FROM finish();
ROLLBACK;
