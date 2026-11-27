-- The three reconcile predicates (20260812100304).
--
-- Each one surfaces a place where the code deliberately refused to guess about
-- money. The refusals are correct; the problem they had until now is that
-- nobody could see them, and a refusal nobody reads is indistinguishable from a
-- bug that never happened.
--
-- THE ASSERTIONS THAT MATTER MOST ARE THE DISAPPEARING ONES. All three are
-- state-based with no actioned flag, because podcast_pledge_events is
-- append-only and there is nothing to tick. That design is only worth anything
-- if fixing the underlying row genuinely drops it off the list, so each section
-- below asserts both that a row appears AND that it stops appearing once the
-- state that made it anomalous is gone. A predicate that only ever grows is an
-- alert nobody will read twice.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(29);

-- A third pledge, an unarmed draft, for the arming-refusal anomaly.
INSERT INTO public.podcast_pledges
  (id, podcast_id, backer_id, total_amount_cents, send_now_amount_cents,
   send_later_amount_cents, split_now_percent, split_later_percent,
   fee_cents, earmark_cents, status, conditional_status)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000002',
        1000, 0, 1000, 0, 100, 50, 950, 'pending', 'none');

-- ═══ pledge_stale_charge_reservations ════════════════════════════════════════
--
--   R-old-setup     48h, reserved, no intent  -> listed, safe to garbage-collect
--   R-old-charge    48h, reserved, no intent  -> listed, HUMAN ONLY
--   R-fresh         now, reserved, no intent  -> absent, still plausibly in flight
--   R-known         48h, reserved, WITH intent-> absent, the outcome is knowable
--   R-succeeded     48h, succeeded            -> absent, nothing to reconcile
INSERT INTO public.podcast_pledge_charge_attempts
  (pledge_id, purpose, attempt_key, stripe_intent_id, status, created_at)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'setup', 'R-old-setup',
   NULL, 'reserved', NOW() - INTERVAL '48 hours'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'conditional_charge', 'R-old-charge',
   NULL, 'reserved', NOW() - INTERVAL '48 hours'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'setup', 'R-fresh',
   NULL, 'reserved', NOW()),
  ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'conditional_charge', 'R-known',
   'seti_known', 'reserved', NOW() - INTERVAL '48 hours'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'setup', 'R-succeeded',
   'seti_done', 'succeeded', NOW() - INTERVAL '48 hours');

-- ─── 1-3. The function and who may call it ───────────────────────────────────
SELECT is(
  (SELECT pg_get_function_identity_arguments(p.oid)
   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'pledge_stale_charge_reservations'),
  'p_older_than_hours integer',
  'pledge_stale_charge_reservations takes a named cutoff in hours'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.pledge_stale_charge_reservations(integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.pledge_stale_charge_reservations(integer)', 'EXECUTE'),
  'neither anon nor authenticated can read stale reservations'
);

SELECT ok(
  has_function_privilege('service_role', 'public.pledge_stale_charge_reservations(integer)', 'EXECUTE'),
  'service_role can read stale reservations: the re-grant after REVOKE FROM PUBLIC is present'
);

-- ─── 4-6. What is listed, and the flag that decides what may be done to it ───
SELECT is(
  (SELECT count(*)::int FROM public.pledge_stale_charge_reservations()),
  2,
  'only the two genuinely unreconciled reservations are listed'
);

-- Stripe idempotency keys expire in about 24 hours, so replaying one of these is
-- a SECOND CHARGE rather than a replay. The flag travels with the row so a
-- second surface cannot re-derive the rule differently and offer a resolve
-- button.
SELECT ok(
  (SELECT human_only FROM public.pledge_stale_charge_reservations()
   WHERE attempt_key = 'R-old-charge'),
  'a conditional_charge reservation is flagged human_only: nothing may auto-resolve it'
);

SELECT ok(
  NOT (SELECT human_only FROM public.pledge_stale_charge_reservations()
       WHERE attempt_key = 'R-old-setup'),
  'a setup reservation is not human_only: a SetupIntent moves no money, so a replay is safe'
);

-- ─── 7-9. What is not listed, and why each exclusion is correct ──────────────
SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.pledge_stale_charge_reservations()
              WHERE attempt_key = 'R-fresh'),
  'a reservation inside the cutoff is absent: it may still be in flight'
);

SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.pledge_stale_charge_reservations()
              WHERE attempt_key = 'R-known'),
  'a reservation carrying an intent id is absent: the outcome can be read at Stripe'
);

SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.pledge_stale_charge_reservations()
              WHERE attempt_key = 'R-succeeded'),
  'a settled attempt is absent: there is nothing to reconcile'
);

-- ─── 10. The human-only rows lead ────────────────────────────────────────────
-- An operator scanning this list must meet the rows that need judgement before
-- the ones that need housekeeping.
SELECT is(
  (SELECT attempt_key FROM public.pledge_stale_charge_reservations() LIMIT 1),
  'R-old-charge',
  'the human-only reservations sort first'
);

-- ═══ pledge_unactioned_anomalies ═════════════════════════════════════════════
--
--   E1  pledge_state_write_skipped, observed pair MATCHES its pledge -> listed
--   E2  ignored, observed pair the pledge has since left            -> absent
--   E3  ignored, NO observed pair (the arming refusal), draft        -> listed
--   E4  no flag at all                                               -> absent
INSERT INTO public.podcast_pledge_events (pledge_id, event_type, description, payload)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'send_now_charge_succeeded',
   'Send-now payment succeeded at Stripe but the row could not follow.',
   '{"pledge_state_write_skipped": true,
     "reason": "pure_send_now_shape_has_no_legal_confirmed_pair",
     "observed_status": "confirmed",
     "observed_conditional_status": "expired"}'::jsonb),
  ('aaaaaaaa-aaaa-aaaa-aaaa-600000000002', 'later_charge_failed',
   'Ignored a payment_failed for a pledge with no charge in flight.',
   '{"ignored": true, "leg": "conditional",
     "observed_status": "confirmed",
     "observed_conditional_status": "active"}'::jsonb),
  ('aaaaaaaa-aaaa-aaaa-aaaa-600000000003', 'later_portion_activated',
   'Did not arm this pledge: the card was issued in an unsupported country.',
   '{"ignored": true, "reason": "card_country_unsupported", "card_country": "IN"}'::jsonb),
  ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_created',
   'An ordinary event.', '{}'::jsonb);

-- ─── 11-13. The function and who may call it ─────────────────────────────────
SELECT is(
  (SELECT pg_get_function_identity_arguments(p.oid)
   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'pledge_unactioned_anomalies'),
  '',
  'pledge_unactioned_anomalies takes no arguments: the predicate is the pledge''s current state'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.pledge_unactioned_anomalies()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.pledge_unactioned_anomalies()', 'EXECUTE'),
  'neither anon nor authenticated can read anomalies'
);

SELECT ok(
  has_function_privilege('service_role', 'public.pledge_unactioned_anomalies()', 'EXECUTE'),
  'service_role can read anomalies'
);

-- ─── 14-18. Which events are still open ──────────────────────────────────────
SELECT is(
  (SELECT count(*)::int FROM public.pledge_unactioned_anomalies()
   WHERE pledge_id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001'),
  1,
  'the write-skipped event is listed while its pledge sits on the pair it recorded'
);

SELECT is(
  (SELECT flag FROM public.pledge_unactioned_anomalies()
   WHERE pledge_id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001'),
  'pledge_state_write_skipped',
  'the flag is reported, so an operator can tell a skipped write from an ignored event'
);

-- Already dealt with: the pledge left (confirmed, active) some time ago, so this
-- event is history rather than a task. Nothing had to mark it.
SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.pledge_unactioned_anomalies()
              WHERE pledge_id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000002'),
  'an event whose pledge has since moved off the observed pair is absent'
);

-- The arming refusal records no observed pair, because it can only happen on an
-- unarmed draft. Written as an explicit branch rather than left to a NULL
-- comparison, which would quietly drop the row and look exactly like "no
-- anomalies".
SELECT is(
  (SELECT count(*)::int FROM public.pledge_unactioned_anomalies()
   WHERE pledge_id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000003'),
  1,
  'the arming refusal is listed while the pledge is still an unarmed draft'
);

SELECT is(
  (SELECT count(*)::int FROM public.pledge_unactioned_anomalies()),
  2,
  'an ordinary event with no anomaly flag is never listed'
);

-- ─── 19-20. Fixing the pledge is what clears the list ────────────────────────
-- THE LOAD-BEARING PAIR. If these two do not hold, the predicate is an
-- ever-growing list and the no-actioned-flag design is worse than useless.
UPDATE public.podcast_pledges
   SET conditional_status = 'canceled'
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001';

SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.pledge_unactioned_anomalies()
              WHERE pledge_id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001'),
  'moving the pledge off the recorded pair drops its event from the list, with nothing to tick'
);

UPDATE public.podcast_pledges
   SET status = 'confirmed', conditional_status = 'active'
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000003';

SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.pledge_unactioned_anomalies()
              WHERE pledge_id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000003'),
  'arming the draft with a supported card drops the arming refusal too'
);

-- ═══ pledge_missing_receipts ═════════════════════════════════════════════════
--
--   C1  affirmed an hour ago, no communication at all -> listed
--   C2  affirmed just now                             -> absent, inside the grace
--   C3  affirmed an hour ago, accepted receipt        -> absent
--   C4  affirmed an hour ago, SUPPRESSED receipt      -> absent, it is still a record
--   C5  affirmed an hour ago, only a revocation notice-> listed, wrong kind
INSERT INTO public.podcast_pledge_consents
  (id, pledge_id, consent_text_version, consent_text, consent_text_hash,
   consent_render_snapshot, confirmed_at)
VALUES
  ('00000000-0000-4000-8000-0000000004e1', 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
   '2.0', 'C1', 'h1', '{}'::jsonb, NOW() - INTERVAL '1 hour'),
  ('00000000-0000-4000-8000-0000000004e2', 'aaaaaaaa-aaaa-aaaa-aaaa-600000000002',
   '2.0', 'C2', 'h2', '{}'::jsonb, NOW()),
  ('00000000-0000-4000-8000-0000000004e3', 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
   '2.0', 'C3', 'h3', '{}'::jsonb, NOW() - INTERVAL '1 hour'),
  ('00000000-0000-4000-8000-0000000004e4', 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
   '2.0', 'C4', 'h4', '{}'::jsonb, NOW() - INTERVAL '1 hour'),
  ('00000000-0000-4000-8000-0000000004e5', 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
   '2.0', 'C5', 'h5', '{}'::jsonb, NOW() - INTERVAL '1 hour');

INSERT INTO public.podcast_pledge_communications
  (pledge_id, kind, idempotency_key, recipient_email,
   template_key, template_version, subject, body_html, body_text,
   render_snapshot, content_hash, consent_id, status, suppression_reason,
   accepted_at)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_affirmed',
   'pledge_affirmed:00000000-0000-4000-8000-0000000004e3', 'alice@test.dlogos',
   'pledge_affirmed', 'v1', 'Receipt', '<p>r</p>', 'r', '{}'::jsonb, 'h-e3',
   '00000000-0000-4000-8000-0000000004e3', 'accepted', NULL, NOW()),
  ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_affirmed',
   'pledge_affirmed:00000000-0000-4000-8000-0000000004e4', NULL,
   'pledge_affirmed', 'v1', 'Receipt', '<p>r</p>', 'r', '{}'::jsonb, 'h-e4',
   '00000000-0000-4000-8000-0000000004e4', 'suppressed',
   'the backer has no email address on file', NULL),
  ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_revoked',
   'pledge_revoked:00000000-0000-4000-8000-0000000004e5', 'alice@test.dlogos',
   'pledge_revoked', 'v1', 'Revoked', '<p>r</p>', 'r', '{}'::jsonb, 'h-e5',
   '00000000-0000-4000-8000-0000000004e5', 'accepted', NULL, NOW());

-- ─── 21-23. The function and who may call it ─────────────────────────────────
SELECT is(
  (SELECT pg_get_function_identity_arguments(p.oid)
   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'pledge_missing_receipts'),
  'p_older_than_minutes integer',
  'pledge_missing_receipts takes a named grace period in minutes'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.pledge_missing_receipts(integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.pledge_missing_receipts(integer)', 'EXECUTE'),
  'neither anon nor authenticated can read missing receipts'
);

SELECT ok(
  has_function_privilege('service_role', 'public.pledge_missing_receipts(integer)', 'EXECUTE'),
  'service_role can read missing receipts'
);

-- ─── 24-28. Which affirmations are owed a receipt ────────────────────────────
SELECT ok(
  EXISTS (SELECT 1 FROM public.pledge_missing_receipts()
          WHERE consent_id = '00000000-0000-4000-8000-0000000004e1'),
  'an affirmation with no communication at all is listed: the enqueue never landed'
);

-- The grace exists so the list does not churn with affirmations whose enqueue is
-- still in flight in the same request.
SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.pledge_missing_receipts()
              WHERE consent_id = '00000000-0000-4000-8000-0000000004e2'),
  'an affirmation inside the grace period is absent'
);

SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.pledge_missing_receipts()
              WHERE consent_id = '00000000-0000-4000-8000-0000000004e3'),
  'an affirmation with an accepted receipt is absent'
);

-- D10 asks that the receipt be READABLE, not that it be delivered. A suppressed
-- row states plainly that there was nowhere to send it, which is a record, so it
-- is not a gap.
SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.pledge_missing_receipts()
              WHERE consent_id = '00000000-0000-4000-8000-0000000004e4'),
  'a SUPPRESSED receipt still counts as a receipt: the record exists and says why'
);

SELECT ok(
  EXISTS (SELECT 1 FROM public.pledge_missing_receipts()
          WHERE consent_id = '00000000-0000-4000-8000-0000000004e5'),
  'a communication of another kind does not satisfy the affirmation receipt'
);

-- ─── 29. Superseded affirmations are still owed their receipt ────────────────
-- Each affirmation is its own event and earns its own receipt, which is why the
-- idempotency key is per consent and a renewal legitimately gets a new one. The
-- pointer is reported so an operator can tell the operative consent from a
-- superseded one, not so the list can exclude either.
UPDATE public.podcast_pledges
   SET current_consent_id = '00000000-0000-4000-8000-0000000004e1'
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001';

SELECT ok(
  (SELECT is_current_consent FROM public.pledge_missing_receipts()
   WHERE consent_id = '00000000-0000-4000-8000-0000000004e1')
  AND NOT (SELECT is_current_consent FROM public.pledge_missing_receipts()
           WHERE consent_id = '00000000-0000-4000-8000-0000000004e5'),
  'the operative consent is flagged, and a superseded one is still listed rather than excluded'
);

SELECT * FROM finish();
ROLLBACK;
