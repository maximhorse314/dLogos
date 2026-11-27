-- revoke_pledge (20260812100404).
--
-- D6's promise is "no charge, no hold, revoke any time", and it is made in the
-- hashed consent preimage, on /terms and on /privacy. Three properties carry it:
--
--   * BOTH AXES. cancelLaterChargeForUser writes conditional_status alone and
--     leaves status = 'confirmed', which is why staging holds two
--     (confirmed, canceled) rows and why a revoked pledge could keep reading as
--     confirmed on any surface that looks at one column.
--   * THE RACE. A revocation and a charge claim both take the row FOR UPDATE, so
--     before a claim they serialize and the first writer wins. The one window
--     that needs more than a lock is AFTER a successful claim: money may already
--     have moved, so asserting (canceled, canceled) would be a lie. That case
--     records the request and refuses.
--   * IT IS NEVER GATED ON A KILL-SWITCH. A paused platform must still let a
--     backer withdraw, or an operator pausing pledging has also frozen everyone's
--     ability to get out of it.
--
-- Both orders of the revoke-vs-claim race are exercised here. The concurrent
-- version needs two sessions and is a preview-run obligation; what this proves is
-- the sequential behaviour the lock serializes contenders into.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(21);

-- ─── fixture ─────────────────────────────────────────────────────────────────
-- Three pledges: one live, one already terminal, one that will be mid-charge.
INSERT INTO public.podcast_pledges
  (id, podcast_id, nominee_profile_id, backer_id,
   total_amount_cents, send_now_amount_cents, send_later_amount_cents,
   split_now_percent, split_later_percent, fee_cents, earmark_cents,
   status, conditional_status, expires_at, stripe_customer_id, stripe_payment_method_id)
VALUES
  ('00000000-0000-4000-8000-000000000701',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
   5000, 0, 5000, 0, 100, 250, 4750, 'confirmed', 'active',
   NOW() + INTERVAL '30 days', 'cus_a', 'pm_a'),
  ('00000000-0000-4000-8000-000000000702',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000002',
   4000, 0, 4000, 0, 100, 200, 3800, 'confirmed', 'failed',
   NOW() + INTERVAL '10 days', 'cus_b', 'pm_b'),
  ('00000000-0000-4000-8000-000000000703',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000005',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000003',
   3000, 0, 3000, 0, 100, 150, 2850, 'confirmed', 'charging',
   NOW() + INTERVAL '10 days', 'cus_c', 'pm_c');

-- ─── 1-3. Signature and grants ───────────────────────────────────────────────
SELECT is(
  (SELECT pg_get_function_identity_arguments(p.oid)
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'revoke_pledge'),
  'p_pledge_id uuid, p_actor_profile_id uuid, p_actor_type text, p_reason text',
  'revoke_pledge takes the pledge, who is revoking, in what capacity, and why'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.revoke_pledge(uuid,uuid,text,text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.revoke_pledge(uuid,uuid,text,text)', 'EXECUTE'),
  'a browser cannot revoke directly: the route does it as service_role, after authenticating the backer'
);

SELECT ok(
  has_function_privilege('service_role', 'public.revoke_pledge(uuid,uuid,text,text)', 'EXECUTE'),
  'service_role may revoke'
);

-- ─── 4-7. The ordinary revocation, both axes ─────────────────────────────────
CREATE TEMP TABLE rev_live AS
  SELECT * FROM public.revoke_pledge(
    '00000000-0000-4000-8000-000000000701',
    'aaaaaaaa-aaaa-aaaa-aaaa-000000000001', 'user', NULL);

SELECT ok((SELECT revoked FROM rev_live), 'a live conditional pledge is revocable by its backer');

SELECT is((SELECT refusal_code FROM rev_live), NULL, 'with no refusal code');

SELECT ok(
  (SELECT status = 'canceled' AND conditional_status = 'canceled'
     FROM public.podcast_pledges WHERE id = '00000000-0000-4000-8000-000000000701'),
  'BOTH axes are written: the PLEDGE is revoked, not merely its conditional leg'
);

-- One timestamp across every column, because the revocation receipt states the
-- revocation DATE back to the backer and a receipt naming a different day from
-- the row it describes reads as carelessness in a dispute.
SELECT ok(
  (SELECT cancelled_at IS NOT NULL
      AND revocation_requested_at IS NOT NULL
      AND cancelled_at = revocation_requested_at
     FROM public.podcast_pledges WHERE id = '00000000-0000-4000-8000-000000000701'),
  'cancelled_at and the request stamp are written, from one clock read'
);

-- ─── 8-9. Idempotency, because a fan may click twice ─────────────────────────
CREATE TEMP TABLE rev_again AS
  SELECT * FROM public.revoke_pledge(
    '00000000-0000-4000-8000-000000000701',
    'aaaaaaaa-aaaa-aaaa-aaaa-000000000001', 'user', NULL);

SELECT ok(
  (SELECT revoked AND refusal_code IS NULL AND NOT revocation_requested FROM rev_again),
  'revoking an already-revoked pledge is an idempotent SUCCESS, never "we could not do that"'
);

SELECT ok(
  (SELECT revocation_requested_at = (SELECT cancelled_at FROM public.podcast_pledges
                                      WHERE id = '00000000-0000-4000-8000-000000000701')
     FROM public.podcast_pledges WHERE id = '00000000-0000-4000-8000-000000000701'),
  'and it rewrites nothing: the second call leaves the first revocation''s stamps alone'
);

-- ─── 10-11. R2's curable window is revocable ─────────────────────────────────
-- A declined charge keeps counting publicly for up to seven days. A backer
-- looking at "we could not charge your card" must be able to end it rather than
-- wait out a grace period they never asked for.
CREATE TEMP TABLE rev_failed AS
  SELECT * FROM public.revoke_pledge(
    '00000000-0000-4000-8000-000000000702',
    'aaaaaaaa-aaaa-aaaa-aaaa-0000000000ad', 'admin', 'the nomination was closed');

SELECT ok((SELECT revoked FROM rev_failed), 'a (confirmed, failed) pledge is revocable');

SELECT ok(
  (SELECT status = 'canceled' AND conditional_status = 'canceled'
     FROM public.podcast_pledges WHERE id = '00000000-0000-4000-8000-000000000702'),
  'and it lands on both axes like any other revocation'
);

-- ─── 12-15. The race, in the order where the claim went first ────────────────
CREATE TEMP TABLE rev_charging AS
  SELECT * FROM public.revoke_pledge(
    '00000000-0000-4000-8000-000000000703',
    'aaaaaaaa-aaaa-aaaa-aaaa-000000000003', 'user', NULL);

SELECT is(
  (SELECT refusal_code FROM rev_charging), 'charge_in_flight',
  'a revocation arriving mid-charge is refused, because money may already have moved'
);

SELECT ok(
  (SELECT NOT revoked AND revocation_requested FROM rev_charging),
  'and it reports that the REQUEST is on the record even though the pledge did not move'
);

SELECT ok(
  (SELECT conditional_status = 'charging' AND status = 'confirmed'
      AND revocation_requested_at IS NOT NULL
     FROM public.podcast_pledges WHERE id = '00000000-0000-4000-8000-000000000703'),
  'the pair is untouched and the flag is set: the charge-outcome handler finishes the job'
);

-- THE OTHER ORDER. The flag now blocks the claim, so a revocation that arrives
-- before the charge resolves wins by refusing the next claim rather than by
-- racing it. (D6: revocation wins.)
UPDATE public.app_configs SET value = 'true' WHERE key = 'pledge_charging_enabled';
UPDATE public.podcast_pledges SET conditional_status = 'active'
 WHERE id = '00000000-0000-4000-8000-000000000703';

SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-000000000703', 'pgtap-rev-1',
     '00000000-0000-4000-8000-0000000007ff', '2.0')),
  'revocation_requested',
  'a recorded revocation request refuses the NEXT claim, so revocation wins the race either way'
);

UPDATE public.app_configs SET value = 'false' WHERE key = 'pledge_charging_enabled';

-- ─── 16-19. What is not revocable, and why each ──────────────────────────────
-- A draft affirmed nothing and saved no card, so there is nothing to revoke; the
-- draft path reuses or replaces it.
INSERT INTO public.podcast_pledges
  (id, podcast_id, backer_id, total_amount_cents, send_now_amount_cents,
   send_later_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status)
VALUES ('00000000-0000-4000-8000-000000000704',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000004',
        1000, 0, 1000, 0, 100, 'pending', 'none');

SELECT is(
  (SELECT refusal_code FROM public.revoke_pledge(
     '00000000-0000-4000-8000-000000000704',
     'aaaaaaaa-aaaa-aaaa-aaaa-000000000004', 'user', NULL)),
  'pledge_not_revocable',
  'a draft is not revocable: nothing was affirmed and no card was saved'
);

-- The fixture's own pledges are (confirmed, expired), a real staging shape. A
-- lapsed pledge is already over, and telling a backer it was "revoked" would
-- relabel their history.
SELECT is(
  (SELECT refusal_code FROM public.revoke_pledge(
     'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
     'aaaaaaaa-aaaa-aaaa-aaaa-000000000001', 'user', NULL)),
  'pledge_not_revocable',
  'a lapsed pledge is not revocable either: it is already over'
);

SELECT is(
  (SELECT refusal_code FROM public.revoke_pledge(
     '00000000-0000-4000-8000-0000000007ee',
     'aaaaaaaa-aaaa-aaaa-aaaa-000000000001', 'user', NULL)),
  'pledge_not_found',
  'and a pledge that does not exist is reported as missing'
);

-- R1's admin-close carries a closure reason into every pledge it revokes, so the
-- database refuses an unexplained admin revocation. A backer needs no reason.
SELECT throws_ok(
  $$ SELECT * FROM public.revoke_pledge(
       '00000000-0000-4000-8000-000000000703',
       'aaaaaaaa-aaaa-aaaa-aaaa-0000000000ad', 'admin', '   ') $$,
  '22023',
  'revoke_pledge: an admin revocation must carry a reason',
  'an admin revocation with no reason raises: R1 needs the reason in every pledge''s event'
);

-- ─── 20-21. Caller bugs raise; they are not refusals ─────────────────────────
SELECT throws_ok(
  $$ SELECT * FROM public.revoke_pledge(
       '00000000-0000-4000-8000-000000000703',
       'aaaaaaaa-aaaa-aaaa-aaaa-0000000000ad', 'robot', 'because') $$,
  '22023', NULL,
  'an unknown actor type raises: there is no honest sentence to tell a fan about it'
);

-- The function must NOT consult either switch. Asserted structurally because the
-- behavioural version would need the switches to be capable of blocking it, which
-- is exactly what must never be true.
SELECT ok(
  (SELECT p.prosrc NOT LIKE '%pledge_charging_enabled%'
      AND p.prosrc NOT LIKE '%pledge_saving_enabled%'
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'revoke_pledge'),
  'revoke_pledge reads NEITHER kill-switch: a paused platform must still let a backer withdraw'
);

SELECT * FROM finish();
ROLLBACK;
