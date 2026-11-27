-- The five new podcast_pledges columns (20260812100402) and the recomputed
-- transition closure (20260812100406).
--
-- What is worth asserting here is the half of each rule the DATABASE holds, and
-- being explicit that it is only a half:
--
--   renewal_count        the one-renewal cap. The 180-day total ceiling anchors on
--                        the earliest consent's confirmed_at, which a CHECK cannot
--                        reach, so that half lives in the renewal RPC. A test that
--                        implied the CHECK enforced R4 entirely would be worse
--                        than no test.
--   reaffirmation_reason enumerated at one value, so a second value is a
--                        deliberate migration rather than free text drifting in
--                        from a handler.
--   beneficiary_assignment_id  RESTRICT, and the backfill that makes guard 8's
--                        comparison possible at all.
--   the pair CHECK       recomputed over P4's writers, (refunded, none) dropped,
--                        and VALIDATED so it is a statement about every row rather
--                        than only about future ones.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(20);

-- ─── 1-4. The columns exist with the defaults the guards assume ──────────────
SELECT ok(
  (SELECT count(*) = 5 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'podcast_pledges'
      AND column_name IN ('revocation_requested_at', 'renewal_count',
                          'beneficiary_assignment_id', 'reaffirmation_required_at',
                          'reaffirmation_reason')),
  'all five lifecycle columns exist on podcast_pledges'
);

SELECT is(
  (SELECT is_nullable FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'podcast_pledges'
      AND column_name = 'renewal_count'),
  'NO',
  'renewal_count is NOT NULL: "how many renewals" has no unknown answer'
);

SELECT is(
  (SELECT renewal_count FROM public.podcast_pledges
    WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001'),
  0,
  'and it defaults to 0 on rows that predate it, so the cap is meaningful immediately'
);

-- The guards read these two and only these two, so a row that has never been
-- touched must present as "no request, no reaffirmation owed".
SELECT ok(
  (SELECT revocation_requested_at IS NULL AND reaffirmation_required_at IS NULL
     FROM public.podcast_pledges WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001'),
  'the two guard flags start NULL, so an untouched pledge is not silently refused'
);

-- ─── 5-7. The caps ───────────────────────────────────────────────────────────
SELECT lives_ok(
  $$ UPDATE public.podcast_pledges SET renewal_count = 1
      WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001' $$,
  'one renewal is allowed'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledges SET renewal_count = 2
      WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001' $$,
  '23514', NULL,
  'a second renewal is refused by the database, not only by the route'
);

-- BETWEEN rather than <=, because a negative count is not a smaller number of
-- renewals, it is a corrupt row.
SELECT throws_ok(
  $$ UPDATE public.podcast_pledges SET renewal_count = -1
      WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001' $$,
  '23514', NULL,
  'and a negative renewal count is refused too'
);

-- ─── 8-10. R3's reason ───────────────────────────────────────────────────────
SELECT lives_ok(
  $$ UPDATE public.podcast_pledges
        SET reaffirmation_required_at = NOW(), reaffirmation_reason = 'card_brand_changed'
      WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000002' $$,
  'the one observable reason a mandate is voided can be recorded'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledges SET reaffirmation_reason = 'card_expired'
      WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000002' $$,
  '23514', NULL,
  'a second reason is a deliberate migration, not a string a handler invents'
);

-- Deliberately NOT coupled by a CHECK requiring both or neither: the claim reads
-- the timestamp and only the timestamp, so coupling them would add a way for a
-- write to fail without adding a property anything relies on.
SELECT lives_ok(
  $$ UPDATE public.podcast_pledges SET reaffirmation_reason = NULL
      WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000002' $$,
  'and the reason may be cleared independently of the timestamp'
);

-- ─── 11-13. beneficiary_assignment_id ────────────────────────────────────────
INSERT INTO public.verified_organizations
  (id, name, website_url, display_description, ein, is_501c3_verified, is_active)
VALUES ('00000000-0000-4000-8000-000000000a01', 'pgTAP Column Org',
        'https://column-org.test', 'An eligible recipient.', '55-5555555', true, true);

INSERT INTO public.nomination_beneficiaries
  (id, podcast_id, nominee_profile_id, organization_id,
   organization_name_snapshot, organization_ein_snapshot)
VALUES ('00000000-0000-4000-8000-000000000a02',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
        '00000000-0000-4000-8000-000000000a01', 'pgTAP Column Org', '55-5555555');

SELECT lives_ok(
  $$ UPDATE public.podcast_pledges
        SET beneficiary_assignment_id = '00000000-0000-4000-8000-000000000a02'
      WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001' $$,
  'a pledge can name the assignment it was written against, as a real reference'
);

SELECT throws_ok(
  $$ UPDATE public.podcast_pledges
        SET beneficiary_assignment_id = '00000000-0000-4000-8000-000000000aff'
      WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001' $$,
  '23503', NULL,
  'and it cannot name an assignment that does not exist: this is what jsonb could not do'
);

-- RESTRICT rather than SET NULL, deliberately unlike recipient_organization_id on
-- the same table. The pledge's consent names this assignment, so losing the row
-- would make the sentence the backer agreed to unreconstructable.
SELECT throws_ok(
  $$ DELETE FROM public.nomination_beneficiaries
      WHERE id = '00000000-0000-4000-8000-000000000a02' $$,
  '23503', NULL,
  'an assignment a pledge points at cannot be deleted out from under it'
);

-- ─── 14-16. The recomputed closure ───────────────────────────────────────────
-- (refunded, none) is gone. Its only producer was a send-now refund against a
-- (pending, none) row, and R6 gives that writer a recorded-refusal guard:
-- refunding a pledge that was never confirmed is an anomaly to record, not a state
-- to store.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'refunded', 'none') $$,
  '23514', NULL,
  '(refunded, none) is no longer admitted: P4 is the phase its own comment named'
);

-- The four refund-derived pairs stay, because the legacy rows that produce them
-- stay. Asserted so a future tidy-up cannot drop them without a decision.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'refunded', 'expired') $$,
  '(refunded, expired) is still admitted: the send-now refund writers can still reach it'
);

-- (confirmed, charging) now has a writer for the first time, and P0 admitted it
-- ahead of one. This is the pair the mutex is made of.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             'confirmed', 'charging') $$,
  '(confirmed, charging) is admitted, and P4 is the phase that finally writes it'
);

-- ─── 17-18. Both previously-unvalidated CHECKs are now statements about every row
-- An unvalidated CHECK enforces new writes and says nothing about the rows already
-- there, so this is the difference between a claim about the future and a claim
-- about the table.
SELECT ok(
  (SELECT convalidated FROM pg_constraint
    WHERE conname = 'podcast_pledges_status_pair_check'),
  'podcast_pledges_status_pair_check is VALIDATED'
);

SELECT ok(
  (SELECT convalidated FROM pg_constraint
    WHERE conname = 'podcast_pledges_total_amount_bounds_check'),
  'podcast_pledges_total_amount_bounds_check is VALIDATED (O1 now covers existing rows)'
);

-- ─── 19-20. The four new event types, and only four ──────────────────────────
-- The bar is the one P3 set when it added one value and refused two: a new type
-- has to record something no existing type records and no payload flag can carry.
--
-- The character class includes digits, which two existing values need
-- (reminder_day_60_sent, reminder_day_170_sent). Without them the regex silently
-- matches 18 of 20 and the count assertion fails on correct code, which is how
-- this assertion was first written.
SELECT is(
  (SELECT count(*)::int FROM (
     SELECT unnest(regexp_matches(pg_get_constraintdef(oid), '''([a-z0-9_]+)''', 'g')) AS v
       FROM pg_constraint WHERE conname = 'podcast_pledge_events_event_type_check') t),
  20,
  'the event vocabulary holds exactly 20 values: P0''s 15, P3''s one, and P4''s four'
);

SELECT ok(
  (SELECT pg_get_constraintdef(oid) LIKE '%pledge_renewed%'
      AND pg_get_constraintdef(oid) LIKE '%pledge_reactivated%'
      AND pg_get_constraintdef(oid) LIKE '%pledge_closed_by_admin%'
      AND pg_get_constraintdef(oid) LIKE '%reaffirmation_required%'
      -- The rejected candidates, asserted absent so re-adding one is a decision:
      -- release_verified already means episode_confirmed, and
      -- later_charge_attempted already covers charge_claimed.
      AND pg_get_constraintdef(oid) NOT LIKE '%episode_confirmed%'
      AND pg_get_constraintdef(oid) NOT LIKE '%charge_claimed%'
     FROM pg_constraint WHERE conname = 'podcast_pledge_events_event_type_check'),
  'the four P4 values are admitted and the rejected candidates are still absent'
);

SELECT * FROM finish();
ROLLBACK;
