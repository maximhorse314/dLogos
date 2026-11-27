-- stage_pledges_for_confirmed_episode and cancel_pending_pledge_reminders
-- (20260812100404).
--
-- These two are the small end of P4 and the easy ones to get subtly wrong.
--
--   STAGING is a DERIVATION, not an attestation. conditional_status =
--   'scheduled_for_charge' is what fetchReleaseQueue and the charge-later batch
--   filter read, so the marker has to keep existing; the fact table is what
--   authorizes a charge. Being recomputable is the property that makes a missed
--   pledge a re-run rather than an incident, so idempotency is asserted rather
--   than assumed.
--
--   CANCELLING is the FIRST producer of podcast_pledge_communications.status =
--   'canceled', a value P3 admitted and nothing has ever written. It is the whole
--   time-triggered-email design: a future-dated pending row sits dormant and then
--   sends itself, and this is how one is called off. The dangerous mistake is
--   over-reach, and there are three shapes of it, each asserted:
--     * cancelling the EXPIRY NOTICE when the pledge really is expiring. The
--       expiry sweeper calls this function, so a blanket rule would have it
--       suppress the one email it is making true.
--     * stealing a row a drainer holds in 'sending'.
--     * rewriting a terminal row, which would be rewriting history.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(23);

-- ─── fixture ─────────────────────────────────────────────────────────────────
-- Two pledges on the same nominee, one live and one already scheduled, plus one
-- on a DIFFERENT nominee to prove the exactness of the nominee match.
INSERT INTO public.podcast_pledges
  (id, podcast_id, nominee_profile_id, backer_id,
   total_amount_cents, send_now_amount_cents, send_later_amount_cents,
   split_now_percent, split_later_percent, fee_cents, earmark_cents,
   status, conditional_status, expires_at)
VALUES
  ('00000000-0000-4000-8000-000000000801',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
   5000, 0, 5000, 0, 100, 250, 4750, 'confirmed', 'active', NOW() + INTERVAL '30 days'),
  ('00000000-0000-4000-8000-000000000802',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000002',
   2000, 0, 2000, 0, 100, 100, 1900, 'confirmed', 'active', NOW() + INTERVAL '30 days'),
  ('00000000-0000-4000-8000-000000000803',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000003',
   1000, 0, 1000, 0, 100, 50, 950, 'confirmed', 'active', NOW() + INTERVAL '30 days');

-- ─── 1-3. Signatures and grants ──────────────────────────────────────────────
SELECT is(
  (SELECT pg_get_function_identity_arguments(p.oid)
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'stage_pledges_for_confirmed_episode'),
  'p_podcast_id uuid, p_nominee_profile_id uuid',
  'stage_pledges_for_confirmed_episode takes the nomination key, named'
);

SELECT is(
  (SELECT pg_get_function_identity_arguments(p.oid)
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'cancel_pending_pledge_reminders'),
  'p_pledge_id uuid, p_reason text',
  'cancel_pending_pledge_reminders takes a pledge and a reason, named'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.stage_pledges_for_confirmed_episode(uuid,uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.cancel_pending_pledge_reminders(uuid,text)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.stage_pledges_for_confirmed_episode(uuid,uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.cancel_pending_pledge_reminders(uuid,text)', 'EXECUTE'),
  'both are service-role only'
);

-- ─── 4-9. Staging ────────────────────────────────────────────────────────────
-- GUARDED ON THE FACT, so it cannot be used as a general "stage these" hammer.
SELECT is(
  (SELECT staged_count FROM public.stage_pledges_for_confirmed_episode(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003')),
  0::bigint,
  'with no confirmation, staging moves nothing and does not raise'
);

INSERT INTO public.nomination_episode_confirmations
  (id, podcast_id, nominee_profile_id, episode_url, confirmed_by)
VALUES ('00000000-0000-4000-8000-000000000811',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
        'https://example.test/episodes/staged',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000009');

SELECT is(
  (SELECT staged_count FROM public.stage_pledges_for_confirmed_episode(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003')),
  2::bigint,
  'both of that nominee''s live pledges are staged in one set-based statement'
);

SELECT is(
  (SELECT staged_count FROM public.stage_pledges_for_confirmed_episode(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003')),
  0::bigint,
  'a re-run stages nothing: idempotent by construction rather than by a flag'
);

SELECT ok(
  (SELECT count(*) = 2 FROM public.podcast_pledges
    WHERE id IN ('00000000-0000-4000-8000-000000000801','00000000-0000-4000-8000-000000000802')
      AND conditional_status = 'scheduled_for_charge'),
  'the marker is what moved, and nothing else about the rows'
);

-- The exactness that matters: one attestation about one episode must not stage
-- another guest's backers.
SELECT ok(
  (SELECT conditional_status = 'active' FROM public.podcast_pledges
    WHERE id = '00000000-0000-4000-8000-000000000803'),
  'a DIFFERENT nominee''s pledge on the same show is untouched'
);

-- A pledge that arrives after the confirmation is fixed by calling it again,
-- which is the point of the derivation being recomputable.
INSERT INTO public.podcast_pledges
  (id, podcast_id, nominee_profile_id, backer_id,
   total_amount_cents, send_now_amount_cents, send_later_amount_cents,
   split_now_percent, split_later_percent, fee_cents, earmark_cents,
   status, conditional_status, expires_at)
VALUES ('00000000-0000-4000-8000-000000000804',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000005',
        7000, 0, 7000, 0, 100, 350, 6650, 'confirmed', 'active', NOW() + INTERVAL '30 days');

SELECT is(
  (SELECT staged_count FROM public.stage_pledges_for_confirmed_episode(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003')),
  1::bigint,
  'a pledge that arrived AFTER the confirmation is staged by re-running it'
);

-- ─── 10-20. Cancelling dormant reminders ─────────────────────────────────────
-- Four rows on one pledge: a dormant reminder, the expiry notice dated to the
-- deadline, an accepted receipt, and one a drainer is holding.
INSERT INTO public.podcast_pledge_communications
  (id, pledge_id, kind, idempotency_key, recipient_email, template_key,
   template_version, subject, body_html, body_text, render_snapshot, content_hash,
   status, next_attempt_at, accepted_at)
VALUES
  ('00000000-0000-4000-8000-000000000821', '00000000-0000-4000-8000-000000000801',
   'pledge_renewal_reminder', 'rem:c1:t14', 'alice@test.dlogos',
   'pledge-renewal-reminder', 'v1', 'Your window closes soon',
   '<p>b</p>', 'b', '{}'::jsonb, 'h1', 'pending', NOW() + INTERVAL '16 days', NULL),
  ('00000000-0000-4000-8000-000000000822', '00000000-0000-4000-8000-000000000801',
   'pledge_expired', 'exp:801', 'alice@test.dlogos',
   'pledge-expired', 'v1', 'Your pledge has lapsed',
   '<p>b</p>', 'b', '{}'::jsonb, 'h2', 'pending',
   (SELECT expires_at FROM public.podcast_pledges WHERE id = '00000000-0000-4000-8000-000000000801'),
   NULL),
  ('00000000-0000-4000-8000-000000000823', '00000000-0000-4000-8000-000000000801',
   'pledge_affirmed', 'aff:801', 'alice@test.dlogos',
   'pledge_affirmed', 'v1', 'Your pledge is recorded',
   '<p>b</p>', 'b', '{}'::jsonb, 'h3', 'accepted', NOW() - INTERVAL '2 days',
   NOW() - INTERVAL '2 days'),
  ('00000000-0000-4000-8000-000000000824', '00000000-0000-4000-8000-000000000801',
   'pledge_renewal_reminder', 'rem:c1:t7', 'alice@test.dlogos',
   'pledge-renewal-reminder', 'v1', 'Your window closes soon',
   '<p>b</p>', 'b', '{}'::jsonb, 'h4', 'sending', NOW() - INTERVAL '1 minute', NULL);

SELECT is(
  (SELECT canceled_count FROM public.cancel_pending_pledge_reminders(
     '00000000-0000-4000-8000-000000000801', 'the episode was confirmed')),
  1::bigint,
  'exactly the dormant reminder is canceled'
);

SELECT is(
  (SELECT status FROM public.podcast_pledge_communications
    WHERE id = '00000000-0000-4000-8000-000000000821'),
  'canceled',
  'the dormant reminder is the row that moved'
);

-- suppression_reason rather than last_error: both are mutable and the trigger
-- permits either, but suppression_reason is already the fan-rendered "why this was
-- never attempted", and calling a deliberate cancellation an error would put a
-- false word on a readable record.
SELECT is(
  (SELECT suppression_reason FROM public.podcast_pledge_communications
    WHERE id = '00000000-0000-4000-8000-000000000821'),
  'the episode was confirmed',
  'and it carries its reason where the dashboard already reads one'
);

-- THE ASSERTION THE SWEEPER DEPENDS ON.
SELECT is(
  (SELECT status FROM public.podcast_pledge_communications
    WHERE id = '00000000-0000-4000-8000-000000000822'),
  'pending',
  'the expiry notice SURVIVES: its moment still matches the pledge''s deadline'
);

SELECT is(
  (SELECT status FROM public.podcast_pledge_communications
    WHERE id = '00000000-0000-4000-8000-000000000823'),
  'accepted',
  'an accepted receipt is never rewritten: that would be rewriting history'
);

SELECT is(
  (SELECT status FROM public.podcast_pledge_communications
    WHERE id = '00000000-0000-4000-8000-000000000824'),
  'sending',
  'a row a drainer is holding is never stolen out from under its outcome write'
);

SELECT is(
  (SELECT canceled_count FROM public.cancel_pending_pledge_reminders(
     '00000000-0000-4000-8000-000000000801', 'called again')),
  0::bigint,
  'a second call cancels nothing: idempotent, and terminal rows stay terminal'
);

-- A renewal moves expires_at out, which leaves the expiry notice dated to a
-- deadline that no longer exists. THAT is when it becomes cancelable, and the rule
-- is expressed against the notice''s own date so it needs no knowledge of when
-- Track C chooses to fire it.
UPDATE public.podcast_pledges SET expires_at = expires_at + INTERVAL '60 days'
 WHERE id = '00000000-0000-4000-8000-000000000801';

SELECT is(
  (SELECT canceled_count FROM public.cancel_pending_pledge_reminders(
     '00000000-0000-4000-8000-000000000801', 'the pledge was renewed')),
  1::bigint,
  'once a renewal moves the deadline, the stale expiry notice IS canceled'
);

SELECT is(
  (SELECT status FROM public.podcast_pledge_communications
    WHERE id = '00000000-0000-4000-8000-000000000822'),
  'canceled',
  'and it is the notice that moved, not the receipt beside it'
);

-- A pledge that went terminal some OTHER way also retires its expiry notice: it
-- will never lapse, so the notice would state something that cannot happen.
INSERT INTO public.podcast_pledge_communications
  (id, pledge_id, kind, idempotency_key, recipient_email, template_key,
   template_version, subject, body_html, body_text, render_snapshot, content_hash,
   status, next_attempt_at)
VALUES
  ('00000000-0000-4000-8000-000000000825', '00000000-0000-4000-8000-000000000803',
   'pledge_expired', 'exp:803', 'carol@test.dlogos',
   'pledge-expired', 'v1', 'Your pledge has lapsed',
   '<p>b</p>', 'b', '{}'::jsonb, 'h5', 'pending',
   (SELECT expires_at FROM public.podcast_pledges WHERE id = '00000000-0000-4000-8000-000000000803'));

-- Setup, not an assertion: PERFORM is plpgsql-only, so the RPC is called as a
-- plain SELECT here and its result discarded.
SELECT revoked AS revoked_for_setup FROM public.revoke_pledge(
  '00000000-0000-4000-8000-000000000803',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000003', 'user', NULL);

SELECT is(
  (SELECT canceled_count FROM public.cancel_pending_pledge_reminders(
     '00000000-0000-4000-8000-000000000803', 'the pledge was revoked')),
  1::bigint,
  'a revoked pledge retires its expiry notice: it can no longer lapse'
);

SELECT ok(
  (SELECT count(*) = 0 FROM public.podcast_pledge_communications
    WHERE pledge_id <> '00000000-0000-4000-8000-000000000801'
      AND pledge_id <> '00000000-0000-4000-8000-000000000803'
      AND status = 'canceled'),
  'and no other pledge''s communications were touched: the function is keyed by pledge'
);

-- ─── The boundary the first version of this rule got wrong ───────────────────
-- An expiry notice dated an hour BEFORE the deadline. Under a rule that only asked
-- whether next_attempt_at < expires_at, such a row is cancelable the moment it is
-- written -- which means the expiry SWEEPER would suppress the very notice it makes
-- true, because it writes (expired, expired) and then calls this function. The
-- exemption is therefore on the pledge's STATUS rather than on the dates, and both
-- sides of it are asserted here.
INSERT INTO public.podcast_pledges
  (id, podcast_id, nominee_profile_id, backer_id,
   total_amount_cents, send_now_amount_cents, send_later_amount_cents,
   split_now_percent, split_later_percent, fee_cents, earmark_cents,
   status, conditional_status, expires_at)
VALUES ('00000000-0000-4000-8000-000000000805',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000005',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000008',
        6000, 0, 6000, 0, 100, 300, 5700, 'confirmed', 'active', NOW() + INTERVAL '20 days');

INSERT INTO public.podcast_pledge_communications
  (id, pledge_id, kind, idempotency_key, recipient_email, template_key,
   template_version, subject, body_html, body_text, render_snapshot, content_hash,
   status, next_attempt_at)
VALUES
  ('00000000-0000-4000-8000-000000000826', '00000000-0000-4000-8000-000000000805',
   'pledge_expired', 'exp:805', 'heidi@test.dlogos',
   'pledge-expired', 'v1', 'Your pledge has lapsed', '<p>b</p>', 'b', '{}'::jsonb, 'h6',
   'pending',
   (SELECT expires_at - INTERVAL '1 hour' FROM public.podcast_pledges
     WHERE id = '00000000-0000-4000-8000-000000000805'));

-- While the pledge is still live, an early-dated notice IS stale under the
-- deadline-moved reading, and cancelling it is right: a renewal is how it got there,
-- and Track C enqueues a fresh one for the new deadline.
SELECT is(
  (SELECT canceled_count FROM public.cancel_pending_pledge_reminders(
     '00000000-0000-4000-8000-000000000805', 'the deadline moved')),
  1::bigint,
  'an early-dated expiry notice on a LIVE pledge is cancelable'
);

-- And once the pledge has actually expired it is not, whatever the dates say.
UPDATE public.podcast_pledge_communications
   SET status = 'pending', suppression_reason = NULL
 WHERE id = '00000000-0000-4000-8000-000000000826';
UPDATE public.podcast_pledges SET status = 'expired', conditional_status = 'expired'
 WHERE id = '00000000-0000-4000-8000-000000000805';

SELECT is(
  (SELECT canceled_count FROM public.cancel_pending_pledge_reminders(
     '00000000-0000-4000-8000-000000000805', 'the pledge lapsed')),
  0::bigint,
  'the SAME early-dated notice survives once the pledge has expired: this is what the sweeper rests on'
);

SELECT is(
  (SELECT status FROM public.podcast_pledge_communications
    WHERE id = '00000000-0000-4000-8000-000000000826'),
  'pending',
  'and it is still pending, so it sends itself when its moment arrives'
);

SELECT * FROM finish();
ROLLBACK;
