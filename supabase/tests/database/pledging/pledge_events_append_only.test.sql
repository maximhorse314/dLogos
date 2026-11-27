-- podcast_pledge_events: append-only + enumerated event_type
-- (20260812100103, S13).
--
-- An audit trail that the API key can rewrite is not an audit trail. Two
-- independent mechanisms are asserted here, because either one alone leaves a
-- hole: the grants stop service_role (which is what every route runs as), and
-- the trigger stops everyone including the table owner and any future SECURITY
-- DEFINER function.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(9);

-- A real event to attempt to rewrite. The fixture pledge is (confirmed, 'expired').
INSERT INTO public.podcast_pledge_events (pledge_id, event_type, description)
VALUES (
  'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
  'pledge_created',
  'Fixture event for the append-only assertions.'
);

-- ─── 1-2. The trigger blocks rewriting history, for anyone ───────────────────
-- pgTAP runs as the table owner, so grants do not apply to this connection at
-- all -- which is exactly why these two assertions are the meaningful ones.
SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_events
       SET description = 'rewritten'
     WHERE pledge_id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001' $$,
  'P0001',
  'podcast_pledge_events is append-only',
  'UPDATE on podcast_pledge_events raises, even as the table owner'
);

SELECT throws_ok(
  $$ DELETE FROM public.podcast_pledge_events
     WHERE pledge_id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001' $$,
  'P0001',
  'podcast_pledge_events is append-only',
  'DELETE on podcast_pledge_events raises, even as the table owner'
);

-- ─── 3. Appending still works ────────────────────────────────────────────────
-- Append-only has to mean append-ONLY, not read-only.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_events (pledge_id, event_type, description)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'release_verified', 'ok') $$,
  'INSERT into podcast_pledge_events still works'
);

-- ─── 4. Deleting a pledge is now blocked by its own history ──────────────────
-- pledge_id is ON DELETE CASCADE, so the cascade hits the append-only trigger.
-- This is the intended reading of S19: a pledge is retired by a status, never a
-- DELETE.
SELECT throws_ok(
  $$ DELETE FROM public.podcast_pledges
     WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001' $$,
  'P0001',
  'podcast_pledge_events is append-only',
  'deleting a pledge fails because its events cannot be cascaded away'
);

-- ─── 5-6. event_type is enumerated ───────────────────────────────────────────
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_events (pledge_id, event_type, description)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'kill_switch_refused', 'x') $$,
  '23514',
  NULL,
  'an event_type outside the TS union is rejected'
);

-- Every value in PledgeEvent["event_type"] must be writable, including the ones
-- whose writers have not shipped yet (the reminder events).
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_events (pledge_id, event_type, description)
     SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001', t, 'ok'
     FROM unnest(ARRAY[
       'pledge_created',
       'send_now_charge_succeeded',
       'later_portion_activated',
       'release_verified',
       'later_charge_attempted',
       'later_charge_succeeded',
       'later_charge_failed',
       'later_charge_canceled',
       'later_charge_expired',
       'send_now_disbursed',
       'send_later_disbursed',
       'refund_issued',
       'org_suggestion_submitted',
       'reminder_day_60_sent',
       'reminder_day_170_sent'
     ]) AS t $$,
  'all 15 event types in the TS union are accepted'
);

-- ─── 7-9. service_role can append and read, and nothing else ─────────────────
SELECT ok(
  has_table_privilege('service_role', 'public.podcast_pledge_events', 'INSERT')
  AND has_table_privilege('service_role', 'public.podcast_pledge_events', 'SELECT'),
  'service_role keeps INSERT and SELECT on podcast_pledge_events'
);

SELECT ok(
  NOT has_table_privilege('service_role', 'public.podcast_pledge_events', 'UPDATE'),
  'service_role has no UPDATE on podcast_pledge_events'
);

SELECT ok(
  NOT has_table_privilege('service_role', 'public.podcast_pledge_events', 'DELETE'),
  'service_role has no DELETE on podcast_pledge_events'
);

SELECT * FROM finish();
ROLLBACK;
