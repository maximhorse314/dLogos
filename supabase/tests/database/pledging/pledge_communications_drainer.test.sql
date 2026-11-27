-- drain_pledge_communications + its config + its schedule (20260812100302).
--
-- The single most expensive thing this migration could get wrong is shipping
-- ARMED. A branch that merges with either switch seeded true starts emailing
-- backers about money the moment it deploys, from a phase where charging is
-- deliberately dark.
--
-- So the first assertions are about the seeded values, and they assert what the
-- MIGRATION writes rather than whatever an operator has since set: pgTAP runs
-- against a database built from the migrations alone.
--
-- No fixture load: none of this touches the nominee fixture set.
BEGIN;

SELECT plan(14);

-- ─── 1-3. Both switches ship off, and the defaults are the declared ones ─────
SELECT is(
  (SELECT value FROM public.app_configs WHERE key = 'pledge_communications_enabled'),
  'false',
  'pledge_communications_enabled is seeded off: no outbox row is written at all'
);

SELECT is(
  (SELECT (value::jsonb->>'enabled') FROM public.app_configs
   WHERE key = 'pledge_communications_settings'),
  'false',
  'the drainer is seeded asleep: nothing is dispatched to Resend'
);

-- The tunables are asserted because the drainer reads them with COALESCE
-- fallbacks: if the row shipped without them nothing would break loudly, the
-- fallbacks would silently become the contract, and a later edit to the seeded
-- JSON would appear to have no effect.
SELECT is(
  (SELECT (value::jsonb - 'enabled') FROM public.app_configs
   WHERE key = 'pledge_communications_settings'),
  '{"batchLimit": 20, "maxAttempts": 6, "stuckMinutes": 15}'::jsonb,
  'the seeded settings carry the declared batch limit, attempt cap and stuck cutoff'
);

-- ─── 4-5. Fail closed, and say so in a way a caller can read ─────────────────
-- Safe to call: the disabled branch returns before the stuck-row recovery and
-- before net.http_post, so this test sends nothing and writes nothing.
SELECT is(
  (SELECT dispatched FROM public.drain_pledge_communications()),
  false,
  'a disabled drainer dispatches nothing'
);

SELECT is(
  (SELECT reason FROM public.drain_pledge_communications()),
  'disabled',
  'and it says why: every early exit is machine-readable rather than a silent no-op'
);

-- ─── 6-8. The function and who may call it ───────────────────────────────────
SELECT is(
  (SELECT pg_get_function_identity_arguments(p.oid)
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname = 'drain_pledge_communications'),
  '',
  'drain_pledge_communications takes no arguments: cadence and limits are settings, not call sites'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.drain_pledge_communications()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.drain_pledge_communications()', 'EXECUTE'),
  'neither anon nor authenticated may wake the drainer'
);

SELECT ok(
  has_function_privilege('service_role', 'public.drain_pledge_communications()', 'EXECUTE'),
  'service_role may wake the drainer: the re-grant after REVOKE FROM PUBLIC is present'
);

-- ─── 9-11. The dispatch carries no tunables, and that is a security property ─
-- The drainer Edge Function is verify_jwt = false (no net.http_post in this repo
-- sends an Authorization header), so anyone who can reach its URL can post to
-- it. A maxAttempts in the body would therefore be attacker-controlled, and it
-- drives an IRREVERSIBLE transition: {"maxAttempts": 1} would walk every failing
-- receipt straight to terminal 'failed', where nothing retries it and the backer
-- never learns what they were told.
--
-- Both sides read the settings row independently instead. Asserted structurally
-- because the whole class of regression is one word inside a jsonb_build_object,
-- which nothing else here would notice.
SELECT ok(
  (SELECT p.prosrc NOT LIKE '%v_batch_limit%'
   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'drain_pledge_communications'),
  'SQL does not plumb batchLimit at all: the Edge Function reads it from the settings row'
);

SELECT ok(
  (SELECT p.prosrc NOT LIKE '%''maxAttempts'', v_max_attempts%'
   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'drain_pledge_communications'),
  'maxAttempts is never sent over the wire, though SQL reads it for its own terminal transition'
);

-- THE CLOSING PAREN IN THIS PATTERN IS THE ACTUAL PAYLOAD GUARD, which makes
-- this the strongest of the three. Matching
-- `jsonb_build_object('requestedBy', 'schedule')` INCLUDING its close means the
-- object holds exactly that one pair: any added key, tunable or not, moves the
-- paren and fails here. Assertions 9 and 10 pin two identifiers by name; this
-- one bounds the whole payload.
--
-- Assertion 9 is also the only pin on the per-run cap variable never coming
-- back, and it is why the migration keeps that explanation outside the body:
-- pg_proc.prosrc contains the body INCLUDING ITS COMMENTS, so a comment naming
-- the variable makes assertion 9 permanently false. That is exactly what
-- happened in review round 1.
SELECT ok(
  (SELECT p.prosrc LIKE '%jsonb_build_object(''requestedBy'', ''schedule'')%'
   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'drain_pledge_communications'),
  'the body is the requestedBy-only wake-up generate_polls_batch sends, not an instruction'
);

-- ─── 12-14. The schedule ─────────────────────────────────────────────────────
-- Registration is the half that is easy to lose. share-reminder-email-sender is
-- live and absent from supabase/config.toml, so a config-driven deploy does not
-- redeploy it; the schedule equivalent is a function that exists and is never
-- called. cron.job is readable here for the same reason the migration can read
-- it: both run as the database owner.
SELECT is(
  (SELECT count(*)::int FROM cron.job WHERE jobname = 'pledge-communications-drainer'),
  1,
  'exactly one drainer job is registered, so a re-run of the migration did not duplicate it'
);

SELECT is(
  (SELECT schedule FROM cron.job WHERE jobname = 'pledge-communications-drainer'),
  '* * * * *',
  'it wakes every minute, matching email_sending_job; the function decides whether anything happens'
);

SELECT ok(
  (SELECT command LIKE '%drain_pledge_communications%'
   FROM cron.job WHERE jobname = 'pledge-communications-drainer'),
  'the job calls drain_pledge_communications rather than reaching into the table directly'
);

SELECT * FROM finish();
ROLLBACK;
