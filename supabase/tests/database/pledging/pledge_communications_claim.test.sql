-- claim_pledge_communications (20260812100302).
--
-- The claim is the only thing standing between a per-minute cron job and a
-- backer receiving the same money receipt twice. Everything below is about what
-- it must REFUSE to hand out: a row someone else already took, a row that is
-- backing off, a row that has finished.
--
-- WHAT THIS SUITE CANNOT PROVE, stated plainly rather than implied by omission:
-- pgTAP runs inside one transaction on one connection, so FOR UPDATE SKIP
-- LOCKED cannot be exercised here. Two concurrent sessions against the real
-- database are a preview-run obligation. What IS proved here is everything the
-- locking clause is wrapped around, plus a structural assertion that the clause
-- is still in the function body, so removing it fails a test instead of quietly
-- turning a batch claim into a race.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(17);

-- ─── 1-3. The function and who may call it ───────────────────────────────────
SELECT is(
  (SELECT pg_get_function_identity_arguments(p.oid)
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname = 'claim_pledge_communications'),
  -- pg_get_function_identity_arguments includes parameter NAMES when the
  -- function declares them (the P0 preview run proved it).
  'p_limit integer',
  'claim_pledge_communications takes a single named batch limit'
);

-- REVOKE FROM PUBLIC strips the grant every role inherits, so without the
-- explicit re-grant the drainer's own identity would lose EXECUTE and the
-- outbox would never drain at all.
SELECT ok(
  NOT has_function_privilege('anon', 'public.claim_pledge_communications(integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.claim_pledge_communications(integer)', 'EXECUTE'),
  'neither anon nor authenticated may claim communications'
);

SELECT ok(
  has_function_privilege('service_role', 'public.claim_pledge_communications(integer)', 'EXECUTE'),
  'service_role may claim: the re-grant after REVOKE FROM PUBLIC is present'
);

-- ─── Fixture rows ────────────────────────────────────────────────────────────
--   B  due 20 minutes ago, pending   -- the oldest, so it must be claimed first
--   A  due 10 minutes ago, pending
--   C  due in an hour, pending       -- backing off, must not be claimed
--   D  due 30 minutes ago, failed    -- terminal, must not be claimed
INSERT INTO public.podcast_pledge_communications
  (id, pledge_id, kind, idempotency_key, recipient_email,
   template_key, template_version, subject, body_html, body_text,
   render_snapshot, content_hash, status, next_attempt_at)
VALUES
  ('00000000-0000-4000-8000-0000000004b2', 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
   'pledge_affirmed', 'k-claim-b', 'alice@test.dlogos',
   'pledge_affirmed', 'v1', 'B', '<p>B</p>', 'B', '{}'::jsonb, 'hash-b',
   'pending', NOW() - INTERVAL '20 minutes'),
  ('00000000-0000-4000-8000-0000000004b1', 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
   'pledge_affirmed', 'k-claim-a', 'alice@test.dlogos',
   'pledge_affirmed', 'v1', 'A', '<p>A</p>', 'A', '{}'::jsonb, 'hash-a',
   'pending', NOW() - INTERVAL '10 minutes'),
  ('00000000-0000-4000-8000-0000000004b3', 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
   'pledge_affirmed', 'k-claim-c', 'alice@test.dlogos',
   'pledge_affirmed', 'v1', 'C', '<p>C</p>', 'C', '{}'::jsonb, 'hash-c',
   'pending', NOW() + INTERVAL '1 hour'),
  ('00000000-0000-4000-8000-0000000004b4', 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
   'pledge_affirmed', 'k-claim-d', 'alice@test.dlogos',
   'pledge_affirmed', 'v1', 'D', '<p>D</p>', 'D', '{}'::jsonb, 'hash-d',
   'failed', NOW() - INTERVAL '30 minutes');

-- ─── 4-8. One claim, limited and ordered, and what it does to the row ────────
CREATE TEMP TABLE claim_first AS
  SELECT * FROM public.claim_pledge_communications(1);

SELECT is(
  (SELECT count(*)::int FROM claim_first),
  1,
  'p_limit caps the batch: asking for one returns one, not both due rows'
);

-- Oldest first, so a row that has been waiting through several backoffs is not
-- starved by a steady arrival of fresh ones.
SELECT is(
  (SELECT idempotency_key FROM claim_first),
  'k-claim-b',
  'the oldest due row is claimed first'
);

SELECT is(
  (SELECT status FROM public.podcast_pledge_communications
   WHERE idempotency_key = 'k-claim-b'),
  'sending',
  'a claimed row moves to sending, which is the mutex'
);

-- Incrementing at CLAIM time is what makes a drainer that dies mid-send walk
-- toward maxAttempts rather than looping on the same row forever.
SELECT is(
  (SELECT attempts FROM public.podcast_pledge_communications
   WHERE idempotency_key = 'k-claim-b'),
  1,
  'the claim consumes exactly one attempt'
);

SELECT isnt(
  (SELECT claimed_at FROM public.podcast_pledge_communications
   WHERE idempotency_key = 'k-claim-b'),
  NULL,
  'claimed_at is stamped, so the stuck-row reaper has a cutoff to measure against'
);

-- ─── 9-11. What a second claim may and may not take ──────────────────────────
CREATE TEMP TABLE claim_second AS
  SELECT * FROM public.claim_pledge_communications(10);

SELECT is(
  (SELECT count(*)::int FROM claim_second),
  1,
  'a generous second claim returns only the one remaining due row'
);

SELECT is(
  (SELECT idempotency_key FROM claim_second),
  'k-claim-a',
  'it is the other due row: the already-claimed one is not handed out twice'
);

SELECT is(
  (SELECT count(*)::int FROM public.claim_pledge_communications(10)),
  0,
  'a third claim returns nothing: an idle drainer is the normal case, not an error'
);

-- ─── 12-13. The two kinds of row a claim must leave alone ────────────────────
-- Asserted on the rows themselves rather than only on what came back, because
-- "was not returned" and "was not touched" are different failures: a claim that
-- flipped C to sending and returned nothing would strand it forever.
SELECT ok(
  (SELECT status = 'pending' AND attempts = 0 AND claimed_at IS NULL
   FROM public.podcast_pledge_communications WHERE idempotency_key = 'k-claim-c'),
  'a row backing off to a future next_attempt_at is left untouched'
);

SELECT ok(
  (SELECT status = 'failed' AND attempts = 0 AND claimed_at IS NULL
   FROM public.podcast_pledge_communications WHERE idempotency_key = 'k-claim-d'),
  'a terminally failed row is never re-claimed, however long it has been due'
);

-- ─── 14-16. The retry budget, enforced at the chokepoint ─────────────────────
-- A row that has spent its budget must never be handed out again, and the guard
-- belongs HERE rather than only in the two writers that record a terminal
-- outcome: this is the single place a row is handed out, so a budget checked
-- anywhere else is a budget something can route around.
--
-- maxAttempts is 6 in the seeded settings, so a row at 6 is spent. It is also
-- due and pending, which is what makes the assertion mean something: every other
-- reason to skip it is absent.
INSERT INTO public.podcast_pledge_communications
  (id, pledge_id, kind, idempotency_key, recipient_email,
   template_key, template_version, subject, body_html, body_text,
   render_snapshot, content_hash, status, next_attempt_at, attempts)
VALUES
  ('00000000-0000-4000-8000-0000000004b5', 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
   'pledge_affirmed', 'k-claim-spent', 'alice@test.dlogos',
   'pledge_affirmed', 'v1', 'E', '<p>E</p>', 'E', '{}'::jsonb, 'hash-e',
   'pending', NOW() - INTERVAL '40 minutes', 6);

SELECT is(
  (SELECT count(*)::int FROM public.claim_pledge_communications(10)),
  0,
  'a due pending row at maxAttempts is not claimed: the retry budget is spent'
);

SELECT ok(
  (SELECT status = 'pending' AND attempts = 6 AND claimed_at IS NULL
   FROM public.podcast_pledge_communications WHERE idempotency_key = 'k-claim-spent'),
  'and it is left exactly as it was, for drain_pledge_communications to retire'
);

-- Where the budget comes from. Asserted structurally because the alternative is
-- a hardcoded 6 in the claim that silently disagrees with the settings row an
-- operator edits.
SELECT ok(
  (SELECT p.prosrc LIKE '%pledge_communications_settings%'
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'claim_pledge_communications'),
  'the claim reads maxAttempts from the settings row rather than hardcoding it'
);

-- ─── 17. The clause this suite cannot exercise ───────────────────────────────
-- A structural guard, not a behavioural one. Concurrency is verified on the
-- preview branch with two real sessions; this is what stops the locking clause
-- being dropped in an edit between now and then without anything noticing.
SELECT ok(
  (SELECT p.prosrc LIKE '%FOR UPDATE SKIP LOCKED%'
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'claim_pledge_communications'),
  'the claim still selects FOR UPDATE SKIP LOCKED: without it two drainers can take the same row'
);

SELECT * FROM finish();
ROLLBACK;
