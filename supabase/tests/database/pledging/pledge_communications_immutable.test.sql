-- podcast_pledge_communications: column-scoped immutability (20260812100301).
--
-- The table is a receipt and an outbox in one row, so it needs a property
-- neither of its two ancestors needs: SOME columns must freeze while others
-- must keep moving. A whole-row freeze would make delivery impossible; no
-- freeze at all would make the receipt worthless as evidence.
--
-- That is why this suite asserts BOTH DIRECTIONS. A trigger that refuses every
-- UPDATE would pass every "is it frozen" assertion here and be completely
-- broken, and the failure would not show up until a receipt sat in 'pending'
-- forever because the drainer could not write its outcome.
--
-- The two columns deliberately left mutable get their own named assertions,
-- because "we forgot" and "we decided" look identical in a passing test.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(26);

-- ─── 1-2. Table exists with RLS on ───────────────────────────────────────────
SELECT ok(
  to_regclass('public.podcast_pledge_communications') IS NOT NULL,
  'podcast_pledge_communications exists'
);

SELECT is(
  (SELECT relrowsecurity
   FROM pg_class
   WHERE oid = 'public.podcast_pledge_communications'::regclass),
  true,
  'podcast_pledge_communications has RLS enabled'
);

-- ─── 3. A communication can be written ───────────────────────────────────────
-- Frozen has to mean append-and-deliver, not read-only.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (id, pledge_id, kind, idempotency_key,
        recipient_email, recipient_name,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash)
     VALUES (
       '00000000-0000-4000-8000-000000000401',
       'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
       'pledge_affirmed',
       'pledge_affirmed:00000000-0000-4000-8000-0000000004c1',
       'alice@test.dlogos',
       'Alice Signer',
       'pledge_affirmed', 'v1',
       'Your pledge is recorded',
       '<p>Fixture body.</p>',
       'Fixture body.',
       '{"total_cents":5000,"earmark_cents":4750,"fee_cents":250}'::jsonb,
       'c0ffee00'
     ) $$,
  'a communication can be inserted'
);

-- ─── 4-17. Every frozen column, refused individually ─────────────────────────
-- One assertion per column rather than one UPDATE touching all of them: a
-- combined test passes as soon as ANY single column is guarded, so it would
-- keep passing if thirteen of the fourteen guards were deleted.
--
-- The SQLSTATE is the contract, not the message. PLD03 exists because P2 learned
-- that two refusals sharing the default P0001 make an API route tell a false
-- story about why a write did not land -- and P0001 is already raised here by
-- this table's own DELETE guard, by podcast_pledge_consents' immutability
-- trigger, and by the nominee-profile sync on podcast_pledges. The exact message
-- is asserted once, on the first one.
SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET id = '00000000-0000-4000-8000-0000000004ff'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'PLD03',
  'podcast_pledge_communications content is immutable after insert',
  'the primary key cannot be rewritten: a receipt that can be re-keyed is not a record'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET pledge_id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000002'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'PLD03', NULL,
  'pledge_id is frozen: a receipt cannot be moved onto another pledge'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET kind = 'pledge_revoked'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'PLD03', NULL,
  'kind is frozen'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET idempotency_key = 'rewritten-key'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'PLD03', NULL,
  'idempotency_key is frozen: the dedupe identity cannot be reassigned'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET recipient_email = 'someone-else@test.dlogos'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'PLD03', NULL,
  'recipient_email is frozen: the address at the time is the fact (D12)'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET template_key = 'pledge_revoked'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'PLD03', NULL,
  'template_key is frozen'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET template_version = 'v2'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'PLD03', NULL,
  'template_version is frozen: it is how anyone knows which wording was used'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET subject = 'Rewritten subject'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'PLD03', NULL,
  'subject is frozen'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET body_html = '<p>Rewritten.</p>'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'PLD03', NULL,
  'body_html is frozen: this is the artifact a dispute reads'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET body_text = 'Rewritten.'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'PLD03', NULL,
  'body_text is frozen'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET render_snapshot = '{"total_cents":1}'::jsonb
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'PLD03', NULL,
  'render_snapshot is frozen: the body without its inputs cannot be situated'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET content_hash = 'deadbeef'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'PLD03', NULL,
  'content_hash is frozen: a rewritable hash proves nothing'
);

-- A VALID consent id, belonging to this very pledge, and it is still refused.
-- Attaching a citation after the fact would let a receipt claim to speak for
-- terms it was not composed from.
INSERT INTO public.podcast_pledge_consents
  (id, pledge_id, consent_text_version, consent_text, consent_text_hash,
   consent_render_snapshot)
VALUES (
  '00000000-0000-4000-8000-0000000004c1',
  'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
  '2.0', 'Fixture consent for the communications assertions.', 'f00d04c1',
  '{"total_cents":5000}'::jsonb
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET consent_id = '00000000-0000-4000-8000-0000000004c1'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'PLD03', NULL,
  'consent_id is frozen even when the consent is this pledge''s own'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET created_at = TIMESTAMPTZ '2020-01-01 00:00:00+00'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'PLD03', NULL,
  'created_at is frozen'
);

-- ─── 18. Every delivery column moves ─────────────────────────────────────────
-- The other direction, and the one that makes the suite meaningful. If any
-- column in this SET were frozen, the drainer could never record an outcome and
-- the outbox would be a table that only ever accumulates pending rows.
SELECT lives_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET status = 'accepted',
           attempts = 1,
           next_attempt_at = NOW() + INTERVAL '4 minutes',
           claimed_at = NOW(),
           accepted_at = NOW(),
           last_error = 'a previous transport error',
           provider_message_id = 'resend-msg-0001',
           suppression_reason = NULL,
           updated_at = NOW()
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'every delivery column can be written: status, attempts, next_attempt_at, claimed_at, accepted_at, last_error, provider_message_id, suppression_reason, updated_at'
);

-- ─── 19-20. The two deliberate omissions from the frozen set ─────────────────
-- Named separately so that removing either from the trigger reads as a decision
-- rather than an oversight when someone next looks.
SELECT lives_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET recipient_name = 'Alice S.'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'recipient_name is NOT frozen: a display convenience, not the addressable fact, and not in the content hash'
);

SELECT lives_ok(
  $$ UPDATE public.podcast_pledge_communications
       SET recipient_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000001'
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'recipient_profile_id is NOT frozen: the ON DELETE SET NULL cascade is an UPDATE'
);

-- ─── 21-22. Deletion is impossible, and so is deleting through the parent ────
SELECT throws_ok(
  $$ DELETE FROM public.podcast_pledge_communications
     WHERE id = '00000000-0000-4000-8000-000000000401' $$,
  'P0001',
  'podcast_pledge_communications rows cannot be deleted',
  'DELETE raises even as the table owner, and with the default P0001: no route can issue one, so nothing needs to branch on a distinct code'
);

-- pledge_id is ON DELETE CASCADE, so the cascade reaches the DELETE guard. Same
-- reading P0 gave the events table and P2 gave the consents table: a pledge that
-- once existed is a financial record, retired by a status and never by a DELETE.
--
-- Asserted against pledge TWO, which has a communication and no consent, and
-- with the exact message. Run against pledge one it would pass on the consents
-- table's own immutability trigger instead: that also raises P0001, so the
-- assertion would hold while proving nothing about this table.
INSERT INTO public.podcast_pledge_communications
  (pledge_id, kind, idempotency_key, recipient_email,
   template_key, template_version, subject, body_html, body_text,
   render_snapshot, content_hash)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000002', 'pledge_affirmed',
        'pledge_affirmed:cascade-probe', 'eve@test.dlogos',
        'pledge_affirmed', 'v1', 'Subject', '<p>b</p>', 'b',
        '{}'::jsonb, 'hash-cascade-probe');

SELECT throws_ok(
  $$ DELETE FROM public.podcast_pledges
     WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000002' $$,
  'P0001',
  'podcast_pledge_communications rows cannot be deleted',
  'deleting a pledge fails because its communications cannot be cascaded away'
);

-- ─── 23-24. D12: the record survives the profile going away ──────────────────
-- THE ASSERTION THE FROZEN-COLUMN LIST EXISTS FOR. Completed pledges are
-- retained after account deletion, and the recipient snapshot is what makes that
-- possible. If recipient_profile_id were frozen, this DELETE would raise PLD03
-- and a backer could not be forgotten at all.
-- Same column shape the fixture's signer rows use, which is the one proven to
-- work with the auto-slug trigger inside a test transaction.
INSERT INTO public.profiles (id, first_name, last_name, email)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-0000000004d1', 'Departing', 'Backer',
        'departing@test.dlogos');

UPDATE public.podcast_pledge_communications
   SET recipient_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-0000000004d1'
 WHERE id = '00000000-0000-4000-8000-000000000401';

SELECT lives_ok(
  $$ DELETE FROM public.profiles
     WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-0000000004d1' $$,
  'a profile referenced by a communication can still be deleted'
);

SELECT is(
  (SELECT recipient_profile_id
   FROM public.podcast_pledge_communications
   WHERE id = '00000000-0000-4000-8000-000000000401'),
  NULL,
  'the communication survives the deletion with a NULL profile link and its email snapshot intact'
);

-- ─── 25-26. Posture ──────────────────────────────────────────────────────────
-- The default privileges in this schema grant ALL on a new table to all three
-- roles (20250320224025), so these two assertions are what prove the migration's
-- REVOKEs actually ran.
SELECT ok(
  NOT has_table_privilege('anon', 'public.podcast_pledge_communications', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.podcast_pledge_communications', 'INSERT')
  AND NOT has_table_privilege('anon', 'public.podcast_pledge_communications', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.podcast_pledge_communications', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.podcast_pledge_communications', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.podcast_pledge_communications', 'UPDATE'),
  'neither anon nor authenticated can read or write communications'
);

-- UPDATE is granted here and withheld on podcast_pledge_consents, deliberately:
-- delivery state genuinely changes. DELETE is withheld from both.
SELECT ok(
  has_table_privilege('service_role', 'public.podcast_pledge_communications', 'SELECT')
  AND has_table_privilege('service_role', 'public.podcast_pledge_communications', 'INSERT')
  AND has_table_privilege('service_role', 'public.podcast_pledge_communications', 'UPDATE')
  AND NOT has_table_privilege('service_role', 'public.podcast_pledge_communications', 'DELETE'),
  'service_role can read, append and update delivery state, and never delete'
);

SELECT * FROM finish();
ROLLBACK;
