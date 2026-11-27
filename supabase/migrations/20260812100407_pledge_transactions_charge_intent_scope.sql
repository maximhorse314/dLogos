-- ============================================================================
-- Pledging P4 (C1, schema half): the payment-intent uniqueness becomes
-- CHARGE-SCOPED, so a refund row may carry the intent of the charge it refunds.
--
-- THE DEFECT THIS FIXES IS THAT EVERY PLEDGE REFUND THROWS ON ITS FIRST WRITE.
-- idx_podcast_pledge_transactions_payment_intent (20260407000002:166-168) is
-- UNIQUE on stripe_payment_intent_id across the WHOLE TABLE. That was harmless
-- while nothing but charges carried an intent: the old refund upsert passed none.
-- R6's per-charge refund scoping changed that -- a refund row now records the
-- intent of the charge it refunds, and by construction a row already holds that
-- value, because the refunded charge is FOUND by matching it. So the refund insert
-- collided with the CHARGE row on the payment-intent index, and:
--
--   * in the webhook, the throw escaped to a 500 and Stripe retried the event
--     forever, with no ledger row, no event and no transition;
--   * in the admin route, it threw AFTER refunds.create had succeeded at Stripe,
--     so money was gone, nothing was recorded, and the operator was told the
--     refund failed. That route is not gated on charging, so it is reachable
--     today.
--
-- WHY NARROW THE INDEX RATHER THAN DROP IT. The uniqueness is load-bearing for a
-- different job: it is what stops a redelivered payment_intent.succeeded writing a
-- SECOND charge row for one intent. Dropping it would trade a refund bug for a
-- double-accounting bug. Charges are one-per-intent; refunds are many-per-charge
-- and are deduplicated by their own index on stripe_refund_id. So the uniqueness
-- belongs on charge rows only, which is what the predicate below says.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The transaction-type vocabulary, with provenance, because the new predicate
--    enumerates it and an enumeration without provenance is a guess.
--
-- podcast_pledge_transactions.transaction_type is CHECK-constrained to exactly
-- three values (20260407000002:133-134), and PledgeTransactionType
-- (interfaces/pledge.ts::PledgeTransactionType) is the same three. Every writer, verified
-- by grep rather than assumed:
--
--   send_now_charge    CHARGE. webhook.ts handleInitialPaymentSucceeded, and the
--                      pledge-status reconcile in service.ts.
--   send_later_charge  CHARGE. webhook.ts handleConditionalPaymentSucceeded, and
--                      its conditional payment-failed branch.
--   refund             NOT a charge. webhook.ts handleRefundEvent, and the admin
--                      refund route.
--
-- THE CHARGE TYPES ARE LISTED EXPLICITLY rather than written as
-- `transaction_type <> 'refund'`, and the two spellings fail differently on the
-- day a fourth type is added:
--
--   the explicit list leaves a new type OUT of charge dedupe, so a redelivery
--     could write two rows -- a silent accounting fault;
--   `<> 'refund'` pulls a new NON-charge type (a chargeback, a dispute
--     adjustment) INTO charge dedupe, where it collides with the charge row on the
--     same intent and reproduces exactly the failure this migration exists to fix.
--
-- Neither is safe by default, so the choice is the one that forces a decision at
-- the right moment: widening the transaction_type CHECK is the same edit that has
-- to answer "is this a charge?", and this predicate is where the answer goes.
-- ----------------------------------------------------------------------------

-- ----------------------------------------------------------------------------
-- 2. Drop and recreate, keeping the NAME.
--
-- The name is kept even though its meaning narrows, for the reason
-- 20260812100103:99-102 gives about the podcast FK: nothing that looks it up by
-- name should drift. Here that is not hypothetical -- lib/pledging/service.ts's
-- conflict-retry docblock cites this index by name as its dependency. COMMENT ON
-- INDEX below carries the narrowed scope, so a reader who greps the name finds the
-- truth rather than inferring it from the old one.
--
-- NO PRECONDITION GUARD IS NEEDED, and that is worth stating rather than leaving
-- as an omission: the new predicate is a strict SUBSET of the old one (it adds a
-- conjunct), so any table the old index could exist on satisfies the new one
-- trivially. A CREATE that failed here would mean the old index was already
-- absent AND duplicate charge intents had accumulated, which is a different
-- finding and would report itself as 23505 naming this index.
--
-- DROP first, unconditionally-if-exists, so a re-run replaces rather than skips:
-- CREATE UNIQUE INDEX IF NOT EXISTS would silently keep a table-wide index that
-- already had this name, which is precisely the state this migration exists to
-- end.
-- ----------------------------------------------------------------------------
DROP INDEX IF EXISTS public.idx_podcast_pledge_transactions_payment_intent;

CREATE UNIQUE INDEX idx_podcast_pledge_transactions_payment_intent
  ON public.podcast_pledge_transactions (stripe_payment_intent_id)
  WHERE stripe_payment_intent_id IS NOT NULL
    AND transaction_type IN ('send_now_charge', 'send_later_charge');

COMMENT ON INDEX public.idx_podcast_pledge_transactions_payment_intent IS
  'One CHARGE row per Stripe payment intent. Deliberately NOT table-wide: a refund '
  'row records the intent of the charge it refunds (R6''s per-charge scoping), and '
  'a table-wide unique index made every refund collide with its own charge row. '
  'Charges are one-per-intent and this index is what stops a redelivered '
  'payment_intent.succeeded writing a second charge row; refunds are '
  'many-per-charge and are deduplicated by '
  'idx_podcast_pledge_transactions_refund on stripe_refund_id. The charge types '
  'are enumerated rather than expressed as "not a refund", so adding a fourth '
  'transaction_type has to decide whether it is a charge.';

-- ----------------------------------------------------------------------------
-- 3. THE SEAM THIS OPENS, and it is not rhetorical.
--
-- Two rows may now legally share a stripe_payment_intent_id: the charge, and each
-- refund of it. Any read that filters on that column ALONE is therefore ambiguous
-- by construction, where it used to be single-row by construction.
--
-- upsertPledgeTransaction's dedupe read is exactly such a read on the charge path
-- (matchColumn is stripe_payment_intent_id when no refund id is supplied). It
-- raises on a multi-row match rather than treating it as "no row" -- which is the
-- correct fail-loud behaviour and is what stops the PGRST116-to-23505 loop the
-- review traced -- but it means a redelivered payment_intent.succeeded for a
-- pledge that has since been refunded is a raised error rather than a no-op.
--
-- That residual is deliberately NOT closed here, because closing it in SQL would
-- mean guessing which row a type-unscoped read wanted. The fix belongs at the
-- read: scope it by transaction_type the way this index now is. Recorded so the
-- next reader of this file does not have to re-derive it, and pinned by
-- supabase/tests/database/pledging/pledge_transactions_indexes.test.sql, which
-- asserts the two-row fact directly.
-- ----------------------------------------------------------------------------
