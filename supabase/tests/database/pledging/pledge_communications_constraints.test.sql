-- podcast_pledge_communications: the constraints (20260812100301).
--
-- Four separate promises, each of which fails silently if it stops holding:
--
--   status      -- the vocabulary must not overclaim. 'accepted' means Resend
--                  took the call. There is no bounce webhook in this repo, so
--                  'sent' and 'delivered' are claims we cannot support, and the
--                  CHECK is what stops one appearing later by habit.
--   kind        -- P4's values are declared and inert. If the CHECK ever loses
--                  them, P4 needs a second drop-and-recreate on a table holding
--                  financial records.
--   deliverable -- a row with nowhere to send must be an explicit, readable
--                  SUPPRESSED row rather than a pending one that fails forever.
--   consent FK  -- composite, so a receipt cannot cite another pledge's terms.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(19);

-- Two consents on DIFFERENT pledges, for the composite-FK assertions below.
INSERT INTO public.podcast_pledge_consents
  (id, pledge_id, consent_text_version, consent_text, consent_text_hash,
   consent_render_snapshot)
VALUES
  ('00000000-0000-4000-8000-0000000004a1',
   'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
   '2.0', 'Consent belonging to pledge one.', 'f00d04a1',
   '{"total_cents":5000}'::jsonb),
  ('00000000-0000-4000-8000-0000000004a2',
   'aaaaaaaa-aaaa-aaaa-aaaa-600000000002',
   '2.0', 'Consent belonging to pledge two.', 'f00d04a2',
   '{"total_cents":2500}'::jsonb);

-- ─── 1-2. The status vocabulary, and the word it must not accept ─────────────
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash, status, accepted_at)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_affirmed',
             'k-accepted', 'alice@test.dlogos',
             'pledge_affirmed', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb, 'hash-accepted', 'accepted', NOW()) $$,
  'accepted is a legal status: Resend took the call'
);

-- R3. 'sent' is a delivery claim, and delivery is not knowable here. This
-- assertion is the guard against it reappearing when someone adds a status by
-- habit rather than by decision.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash, status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_affirmed',
             'k-sent', 'alice@test.dlogos',
             'pledge_affirmed', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb, 'hash-sent', 'sent') $$,
  '23514', NULL,
  'sent is NOT a legal status: this repo cannot know that anything was delivered'
);

-- ─── 3. An invented status ───────────────────────────────────────────────────
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash, status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_affirmed',
             'k-bogus-status', 'alice@test.dlogos',
             'pledge_affirmed', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb, 'hash-bogus-status', 'delivered') $$,
  '23514', NULL,
  'an invented status is rejected'
);

-- ─── 4-5. Deliverability, both directions ────────────────────────────────────
-- D10 in its strongest form: a backer with no usable address still gets a
-- recorded, readable row saying so.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash, status, suppression_reason)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_affirmed',
             'k-suppressed', NULL,
             'pledge_affirmed', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb, 'hash-suppressed', 'suppressed',
             'the backer has no email address on file') $$,
  'a suppressed row may have no address: the receipt exists and says why'
);

SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash, status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_affirmed',
             'k-pending-noaddr', NULL,
             'pledge_affirmed', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb, 'hash-pending-noaddr', 'pending') $$,
  '23514', NULL,
  'a pending row with no address is rejected: it could only ever fail forever'
);

-- ─── 6-7. A terminal status must carry the fact that makes it readable ───────
-- The accepting halves are already covered: assertion 1 inserts an accepted row
-- WITH accepted_at, assertion 4 a suppressed row WITH a reason. These are the
-- refusing halves, and without them both CHECKs could be deleted with nothing
-- noticing.
--
-- A suppressed row whose reason is NULL tells a backer their receipt was not
-- sent and declines to say why. That reason is rendered to them, so its absence
-- is a blank on their dashboard rather than merely an internal gap.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash, status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_affirmed',
             'k-suppressed-noreason', NULL,
             'pledge_affirmed', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb, 'hash-suppressed-noreason', 'suppressed') $$,
  '23514', NULL,
  'a suppressed row with no suppression_reason is rejected'
);

-- 'accepted' with no timestamp cannot answer "when", which is the first question
-- anyone asks of a receipt and the only one Resend's acceptance licenses us to
-- answer at all.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash, status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_affirmed',
             'k-accepted-nots', 'alice@test.dlogos',
             'pledge_affirmed', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb, 'hash-accepted-nots', 'accepted') $$,
  '23514', NULL,
  'an accepted row with no accepted_at is rejected'
);

-- ─── 8-10. kind ─────────────────────────────────────────────────────────────
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_revoked',
             'k-revoked', 'alice@test.dlogos',
             'pledge_revoked', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb, 'hash-revoked') $$,
  'pledge_revoked is live in P3'
);

-- Declared for P4 and inert: no renderer exists, so the enqueue cannot produce
-- one. Asserted anyway, because the point of declaring them now is that P4 does
-- not have to drop and recreate this CHECK on a table full of money records.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_pledging_closed',
             'k-p4-declared', 'alice@test.dlogos',
             'pledge_pledging_closed', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb, 'hash-p4-declared') $$,
  'P4''s kinds are declared and accepted now, so P4 needs no second CHECK migration'
);

SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_newsletter',
             'k-bogus-kind', 'alice@test.dlogos',
             'pledge_newsletter', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb, 'hash-bogus-kind') $$,
  '23514', NULL,
  'an invented kind is rejected'
);

-- ─── 11. Idempotency ────────────────────────────────────────────────────────
-- The enqueue's whole duplicate-tolerance path depends on this raising 23505 so
-- it can read the winner instead of writing a second receipt for one event.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000002', 'pledge_affirmed',
             'k-accepted', 'eve@test.dlogos',
             'pledge_affirmed', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb, 'hash-dup') $$,
  '23505', NULL,
  'a repeated idempotency_key loses the INSERT, across pledges and kinds alike'
);

-- ─── 12-14. The composite consent pointer ───────────────────────────────────
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash, consent_id)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_affirmed',
             'k-own-consent', 'alice@test.dlogos',
             'pledge_affirmed', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb, 'hash-own-consent',
             '00000000-0000-4000-8000-0000000004a1') $$,
  'a receipt can cite its own pledge''s consent'
);

-- THE ASSERTION A SINGLE-COLUMN FK WOULD HAVE PASSED. Consent ...04a2 belongs to
-- pledge two; a receipt for pledge one citing it would quote an amount and a
-- charity a different person agreed to, and every non-null check downstream
-- would be satisfied.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash, consent_id)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_affirmed',
             'k-other-consent', 'alice@test.dlogos',
             'pledge_affirmed', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb, 'hash-other-consent',
             '00000000-0000-4000-8000-0000000004a2') $$,
  '23503', NULL,
  'a receipt cannot cite ANOTHER pledge''s consent'
);

-- MATCH SIMPLE skips the check when a referencing column is NULL, which is what
-- lets a communication that speaks for no particular affirmation exist at all.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot, content_hash, consent_id)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_revoked',
             'k-null-consent', 'alice@test.dlogos',
             'pledge_revoked', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb, 'hash-null-consent', NULL) $$,
  'a NULL consent_id is legal: a revocation notice speaks for no single affirmation'
);

-- ─── 15-16. The two NOT NULLs that make a row evidence ──────────────────────
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        render_snapshot)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_affirmed',
             'k-nohash', 'alice@test.dlogos',
             'pledge_affirmed', 'v1', 'Subject', '<p>b</p>', 'b',
             '{}'::jsonb) $$,
  '23502', NULL,
  'content_hash is required: it cannot be added retroactively, which is why it is in this phase'
);

SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_communications
       (pledge_id, kind, idempotency_key, recipient_email,
        template_key, template_version, subject, body_html, body_text,
        content_hash)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_affirmed',
             'k-nosnapshot', 'alice@test.dlogos',
             'pledge_affirmed', 'v1', 'Subject', '<p>b</p>', 'b',
             'hash-nosnapshot') $$,
  '23502', NULL,
  'render_snapshot is required: stored text nobody can situate is not evidence'
);

-- ─── 17-18. The indexes the claim and the dashboard depend on ───────────────
-- Asserted against pg_indexes rather than pgTAP's has_index, which no other
-- suite in this repo uses and whose availability is therefore unproven here.
SELECT ok(
  EXISTS (SELECT 1 FROM pg_indexes
          WHERE schemaname = 'public'
            AND tablename = 'podcast_pledge_communications'
            AND indexname = 'podcast_pledge_communications_due_idx'),
  'the partial claim index exists, so the drainer does not scan an archive that is never pruned'
);

SELECT ok(
  EXISTS (SELECT 1 FROM pg_indexes
          WHERE schemaname = 'public'
            AND tablename = 'podcast_pledge_communications'
            AND indexname = 'podcast_pledge_communications_pledge_idx'),
  'the dashboard read index exists'
);

-- ─── 19. Defaults ───────────────────────────────────────────────────────────
-- A row arrives claimable: pending, zero attempts, due now. Anything else and
-- the enqueue would have to remember to set three columns for delivery to
-- happen at all.
SELECT ok(
  (SELECT status = 'pending' AND attempts = 0 AND next_attempt_at <= NOW()
   FROM public.podcast_pledge_communications
   WHERE idempotency_key = 'k-null-consent'),
  'a new communication defaults to pending, zero attempts, and due immediately'
);

SELECT * FROM finish();
ROLLBACK;
