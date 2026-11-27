-- podcast_pledge_transactions: the two unique indexes (20260407000002, narrowed by
-- 20260812100407).
--
-- THIS TABLE HAD NO pgTAP AT ALL, and that absence is the whole reason C1 survived
-- nine review rounds. `upsertPledgeTransaction` is a `jest.fn()` in every suite that
-- exercises the refund paths, and a mocked writer cannot express a unique index --
-- so 1448 passing tests said nothing about a table-wide UNIQUE constraint that made
-- every pledge refund throw on its first write.
--
-- What is pinned here is therefore the shape of the indexes themselves, in both
-- directions, plus the C1 reproduction as a standing regression test:
--
--   * a refund row MAY carry the payment intent of the charge it refunds. This is
--     R6's per-charge scoping and it is what the narrowed index buys.
--   * a second CHARGE row on one intent is still refused. That uniqueness is why
--     the index was narrowed rather than dropped: it is what stops a redelivered
--     payment_intent.succeeded double-counting a charge.
--   * a second refund row reusing a refund id is refused by the OTHER index.
--   * and the consequence of all three: a filter on stripe_payment_intent_id ALONE
--     now matches more than one row, which is a fact any caller reading that column
--     has to handle.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(16);

-- ─── 1-4. The two indexes, read from the catalog ─────────────────────────────
-- Read from pg_index rather than matching indexdef as a string: the catalog's
-- rendering of a predicate is not a contract, and a test that fails because
-- Postgres reformatted a WHERE clause teaches nobody anything.
SELECT ok(
  (SELECT i.indisunique AND i.indpred IS NOT NULL FROM pg_index i
    WHERE i.indexrelid = 'public.idx_podcast_pledge_transactions_payment_intent'::regclass),
  'the payment-intent index exists, is unique, and is partial'
);

-- The narrowing is the fix, so it is asserted directly: the predicate must mention
-- transaction_type, or this is still the table-wide index that broke every refund.
SELECT ok(
  (SELECT pg_get_expr(i.indpred, i.indrelid) LIKE '%transaction_type%'
     FROM pg_index i
    WHERE i.indexrelid = 'public.idx_podcast_pledge_transactions_payment_intent'::regclass),
  'and its predicate is scoped by transaction_type: charge rows only, not table-wide'
);

SELECT ok(
  (SELECT i.indisunique AND i.indpred IS NOT NULL FROM pg_index i
    WHERE i.indexrelid = 'public.idx_podcast_pledge_transactions_refund'::regclass),
  'the refund index exists, is unique, and is partial'
);

-- indisprimary is excluded because the PRIMARY KEY's index is also unique, and
-- counting it made this assertion read 3 against a correct schema on its first run.
SELECT is(
  (SELECT count(*)::int FROM pg_index i
   WHERE i.indrelid = 'public.podcast_pledge_transactions'::regclass
     AND i.indisunique
     AND NOT i.indisprimary),
  2,
  'exactly two unique indexes besides the primary key: one per intent for charges, one per refund id'
);

-- ─── 5-8. THE C1 REPRODUCTION ────────────────────────────────────────────────
-- The charge row first, exactly as a succeeded conditional payment writes it.
INSERT INTO public.podcast_pledge_transactions
  (id, pledge_id, transaction_type, amount_cents, status, stripe_payment_intent_id)
VALUES ('00000000-0000-4000-8000-000000000b01',
        'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
        'send_later_charge', 5000, 'succeeded', 'pi_pgtap_c1');

-- The write that used to throw 23505 on the WRONG index. Under the table-wide
-- version this INSERT failed, the conflict-retry never checked WHICH constraint,
-- its re-read on stripe_refund_id found nothing, and `.single()` matched zero rows
-- and threw: webhook 500 and Stripe retrying forever, or in the admin route money
-- refunded at Stripe with no record and an operator told it failed.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_transactions
       (pledge_id, transaction_type, amount_cents, status,
        stripe_payment_intent_id, stripe_refund_id)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
             'refund', 2000, 'succeeded', 'pi_pgtap_c1', 're_pgtap_1') $$,
  'a refund row MAY carry the payment intent of the charge it refunds (C1 reproduction)'
);

-- Many refunds per charge is the normal case R6 was built for, so the second one
-- must be as legal as the first.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_transactions
       (pledge_id, transaction_type, amount_cents, status,
        stripe_payment_intent_id, stripe_refund_id)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
             'refund', 1500, 'succeeded', 'pi_pgtap_c1', 're_pgtap_2') $$,
  'and a SECOND partial refund of the same charge is legal too: refunds are many-per-charge'
);

-- THE UNIQUENESS THAT SURVIVES, and the reason the index was narrowed instead of
-- dropped. A redelivered payment_intent.succeeded must not be able to write a
-- second charge row for one intent.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_transactions
       (pledge_id, transaction_type, amount_cents, status, stripe_payment_intent_id)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
             'send_later_charge', 5000, 'succeeded', 'pi_pgtap_c1') $$,
  '23505', NULL,
  'a second CHARGE row on one intent is still refused: charge dedupe is preserved'
);

-- Including the other charge type, so the predicate covers the vocabulary rather
-- than one value of it.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_transactions
       (pledge_id, transaction_type, amount_cents, status, stripe_payment_intent_id)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
             'send_now_charge', 5000, 'succeeded', 'pi_pgtap_c1') $$,
  '23505', NULL,
  'and the two charge types share one slot per intent: a send-now row cannot join a send-later one'
);

-- ─── 9-10. The refund index still does its own job ───────────────────────────
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_transactions
       (pledge_id, transaction_type, amount_cents, status,
        stripe_payment_intent_id, stripe_refund_id)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
             'refund', 500, 'succeeded', 'pi_pgtap_c1', 're_pgtap_1') $$,
  '23505', NULL,
  'a replayed refund id is refused by the refund index: one ledger row per refund'
);

-- Nothing was lost by narrowing the other index: refund dedupe never depended on it.
SELECT is(
  (SELECT count(*)::int FROM public.podcast_pledge_transactions
    WHERE stripe_payment_intent_id = 'pi_pgtap_c1' AND transaction_type = 'refund'),
  2,
  'the two accepted refunds are both on the ledger, and the replay added nothing'
);

-- ─── 11-12. THE SEAM THIS OPENS, pinned as a fact rather than described ──────
-- Two rows legally share an intent now, where the column used to be single-row by
-- construction. Any read filtering on it ALONE is therefore ambiguous, which is why
-- upsertPledgeTransaction's dedupe read must raise on a multi-row match rather than
-- read it as "no row" -- the misreading that routed C1 into an INSERT.
SELECT is(
  (SELECT count(*)::int FROM public.podcast_pledge_transactions
    WHERE stripe_payment_intent_id = 'pi_pgtap_c1'),
  3,
  'a filter on the intent ALONE matches three rows: one charge and two refunds'
);

-- Scoped by type it is single-row again, which is the shape a charge-path read wants.
SELECT is(
  (SELECT count(*)::int FROM public.podcast_pledge_transactions
    WHERE stripe_payment_intent_id = 'pi_pgtap_c1'
      AND transaction_type IN ('send_now_charge', 'send_later_charge')),
  1,
  'and scoped by transaction_type it is single-row again: that is what a charge read must filter on'
);

-- ─── 13-14. Rows with no Stripe identifier are outside both indexes ──────────
-- Both indexes are partial on their column being NOT NULL, so a legacy or pending
-- row that has no identifier yet does not collide with anything. That is what lets
-- the intent be backfilled later rather than being required at insert.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_transactions
       (pledge_id, transaction_type, amount_cents, status)
     SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'refund', 100, 'pending'
     FROM generate_series(1, 2) $$,
  'two rows with no Stripe identifier at all do not collide: both indexes are partial on NOT NULL'
);

SELECT lives_ok(
  $$ UPDATE public.podcast_pledge_transactions
        SET stripe_payment_intent_id = 'pi_pgtap_c1'
      WHERE pledge_id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001'
        AND transaction_type = 'refund'
        AND stripe_payment_intent_id IS NULL
        AND stripe_refund_id IS NULL $$,
  'and the intent can be backfilled onto them afterwards, which the charge index would have blocked'
);

-- ─── 15-16. Posture ─────────────────────────────────────────────────────────
-- 20260407000003 revoked anon/authenticated on this table. Asserted because the
-- ledger names amounts and Stripe identifiers for other people's money.
SELECT ok(
  NOT has_table_privilege('anon', 'public.podcast_pledge_transactions', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.podcast_pledge_transactions', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.podcast_pledge_transactions', 'INSERT'),
  'neither anon nor authenticated can read or write the transaction ledger'
);

SELECT ok(
  has_table_privilege('service_role', 'public.podcast_pledge_transactions', 'SELECT')
  AND has_table_privilege('service_role', 'public.podcast_pledge_transactions', 'INSERT')
  AND has_table_privilege('service_role', 'public.podcast_pledge_transactions', 'UPDATE'),
  'service_role can read, append and update it'
);

SELECT * FROM finish();
ROLLBACK;
