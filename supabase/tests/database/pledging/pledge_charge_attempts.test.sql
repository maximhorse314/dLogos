-- podcast_pledge_charge_attempts (20260812100104).
--
-- The whole table exists so that a duplicated request loses an INSERT instead of
-- creating a second SetupIntent or a second charge. The uniqueness assertion is
-- therefore the one that matters most: if attempt_key stops being unique, the
-- idempotency guarantee is gone and nothing else in the design notices.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(9);

-- ─── 1-2. Table exists with RLS on ───────────────────────────────────────────
SELECT ok(
  to_regclass('public.podcast_pledge_charge_attempts') IS NOT NULL,
  'podcast_pledge_charge_attempts exists'
);

SELECT is(
  (SELECT relrowsecurity
   FROM pg_class
   WHERE oid = 'public.podcast_pledge_charge_attempts'::regclass),
  true,
  'podcast_pledge_charge_attempts has RLS enabled'
);

-- ─── 3. status defaults to 'reserved' ────────────────────────────────────────
-- 'reserved' with a NULL stripe_intent_id is the record of "we were about to
-- call Stripe and do not yet know what happened". It has to be the default, or
-- the window the table exists to describe is not describable.
INSERT INTO public.podcast_pledge_charge_attempts (pledge_id, purpose, attempt_key)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'setup', 'attempt-key-alpha');

SELECT is(
  (SELECT status
   FROM public.podcast_pledge_charge_attempts
   WHERE attempt_key = 'attempt-key-alpha'),
  'reserved',
  'a new attempt defaults to status reserved'
);

-- ─── 4. attempt_key is unique across the whole table ─────────────────────────
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_charge_attempts (pledge_id, purpose, attempt_key)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'setup', 'attempt-key-alpha') $$,
  '23505',
  NULL,
  'a repeated attempt_key loses the INSERT -- this is the idempotency guarantee'
);

-- ─── 5. ...including across a different pledge and purpose ───────────────────
-- Uniqueness is global, not per pledge: a key that collides is a bug in the
-- caller, and the table must surface it rather than quietly allowing two rows.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_charge_attempts (pledge_id, purpose, attempt_key)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000002', 'conditional_charge', 'attempt-key-alpha') $$,
  '23505',
  NULL,
  'attempt_key uniqueness is global, not scoped to pledge_id or purpose'
);

-- ─── 6-7. The two enumerated columns ─────────────────────────────────────────
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_charge_attempts (pledge_id, purpose, attempt_key)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'refund', 'attempt-key-beta') $$,
  '23514',
  NULL,
  'purpose is limited to setup and conditional_charge'
);

SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_charge_attempts
       (pledge_id, purpose, attempt_key, status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'setup', 'attempt-key-gamma', 'pending') $$,
  '23514',
  NULL,
  'status is limited to reserved, succeeded and failed'
);

-- ─── 8-9. Backend-only posture ───────────────────────────────────────────────
SELECT ok(
  NOT has_table_privilege('anon', 'public.podcast_pledge_charge_attempts', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.podcast_pledge_charge_attempts', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.podcast_pledge_charge_attempts', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.podcast_pledge_charge_attempts', 'INSERT'),
  'neither anon nor authenticated can read or write charge attempts'
);

SELECT ok(
  has_table_privilege('service_role', 'public.podcast_pledge_charge_attempts', 'SELECT')
  AND has_table_privilege('service_role', 'public.podcast_pledge_charge_attempts', 'INSERT')
  AND has_table_privilege('service_role', 'public.podcast_pledge_charge_attempts', 'UPDATE'),
  'service_role can reserve, read and settle an attempt'
);

SELECT * FROM finish();
ROLLBACK;
