-- ============================================================================
-- Pledging P3: the three states nobody can currently see.
--
-- Each of these is a place where the code DELIBERATELY REFUSED TO GUESS. That
-- refusal is correct every time -- guessing about money is how a card gets
-- charged twice -- but a refusal that nobody ever reads is indistinguishable
-- from a bug that never happened. These predicates make them loud.
--
-- THE DESIGN RULE, and it is stated per predicate rather than as one sweeping
-- claim, because it is not equally true of all three.
--
-- All three are STATE-BASED and carry no actioned flag. podcast_pledge_events is
-- append-only, enforced twice, so there is no actioned_at to set and no way to
-- tick a row off, and a second table whose only job is remembering what a human
-- has looked at is a table that can itself go stale.
--
-- For the FIRST TWO, fixing the underlying pledge clears the row by
-- construction: reconcile the reservation at Stripe, or move the pledge off the
-- state an event recorded, and it leaves the list with nothing to maintain and
-- nothing to forget.
--
-- THE THIRD IS DIFFERENT AND SAYS SO ITSELF. pledge_missing_receipts clears only
-- when a communication row exists for that consent, and NOTHING IN THIS PHASE
-- WRITES ONE RETROACTIVELY -- there is no backfill, and the enqueue only fires
-- on a new affirmation. So a row here does not leave by fixing the pledge; it
-- leaves when a receipt is written for it, which today means the enqueue switch
-- being on when the affirmation happened. Every affirmation made while that
-- switch is off stays listed permanently unless someone decides to backfill.
-- That is the open question the phase deliberately left to Ankit, and the list
-- is what makes either answer visible instead of quiet.
--
-- The first two follow the discipline send_share_reminder_batch uses for
-- already-sent exclusion (a LEFT JOIN and an IS NULL, rather than a flag someone
-- has to write). So does the third, mechanically. What differs is whether
-- anything in the system routinely produces the row that clears it.
--
-- READ-ONLY BY CONSTRUCTION. None of these writes anything, so none of them can
-- itself go wrong, and nothing here auto-resolves anything. That is not
-- timidity: see the conditional_charge note in section 1.
--
-- NOT SECURITY DEFINER, deliberately. Every one of these reads tables the
-- caller already reads directly elsewhere in the app, so a definer wrapper
-- would add privilege for no reason and make a future edit riskier than it
-- looks. They are STABLE, not IMMUTABLE, because they read tables and NOW().
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Stale charge reservations.
--
-- podcast_pledge_charge_attempts is written BEFORE the Stripe call, so a row
-- with status='reserved' and a NULL stripe_intent_id is the honest record of
-- "we were about to call Stripe and do not know what happened". The table
-- comment says outright: do not treat it as "nothing happened".
--
-- THE HANDLING IS ASYMMETRIC BY PURPOSE, and the asymmetry is the whole point:
--
--   setup              -- a SetupIntent moves no money, so a replay is safe;
--                         worst case is a duplicate card-setup object at
--                         Stripe. reserveChargeAttempt already falls through
--                         and calls Stripe again with the same key. These rows
--                         are garbage-collectable and are surfaced only as a
--                         count and a trend.
--
--   conditional_charge -- NEVER auto-resolve one. Stripe idempotency keys
--                         expire after roughly 24 hours, so a later replay of
--                         the same key is a SECOND CHARGE rather than a replay.
--                         lib/pledging/attempts.ts already refuses on exactly
--                         this ground rather than guessing. Each of these rows
--                         is a pledge that cannot be charged again until a
--                         human establishes whether money moved, and the admin
--                         surface must offer no resolve button for them.
--
-- human_only is returned as a column rather than left for the caller to derive
-- from purpose, so the rule travels with the data and a second surface cannot
-- re-derive it differently.
--
-- EXPECT THIS TO BE EMPTY FOR conditional_charge IN P3, and that emptiness is
-- the correct result rather than a broken query: pledge_charging_enabled is
-- seeded false, so no conditional charge can have been attempted yet. Building
-- the surface before the state can occur is the cheapest possible moment to
-- build it.
--
-- The default cutoff is 24 hours because that is the Stripe idempotency window
-- itself: inside it a setup replay is still genuinely a replay, and past it the
-- distinction above starts to bite.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pledge_stale_charge_reservations(
  p_older_than_hours INTEGER DEFAULT 24
)
RETURNS TABLE (
  attempt_id UUID,
  pledge_id UUID,
  purpose TEXT,
  attempt_key TEXT,
  human_only BOOLEAN,
  reserved_at TIMESTAMPTZ,
  age_hours NUMERIC,
  backer_id UUID,
  podcast_id UUID,
  pledge_status TEXT,
  pledge_conditional_status TEXT,
  total_amount_cents INTEGER
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    a.id,
    a.pledge_id,
    a.purpose,
    a.attempt_key,
    (a.purpose = 'conditional_charge'),
    a.created_at,
    -- The ::numeric cast is not cosmetic: there is no round(double precision,
    -- integer) in Postgres, and EXTRACT(EPOCH FROM interval) returns double
    -- precision before PG14. Casting makes this correct on either.
    ROUND((EXTRACT(EPOCH FROM (NOW() - a.created_at)) / 3600.0)::numeric, 1),
    p.backer_id,
    p.podcast_id,
    p.status,
    p.conditional_status,
    p.total_amount_cents
  FROM public.podcast_pledge_charge_attempts a
  JOIN public.podcast_pledges p ON p.id = a.pledge_id
  WHERE a.status = 'reserved'
    AND a.stripe_intent_id IS NULL
    AND a.created_at < NOW()
        - (GREATEST(COALESCE(p_older_than_hours, 24), 0) * INTERVAL '1 hour')
  ORDER BY (a.purpose = 'conditional_charge') DESC, a.created_at;
$$;

REVOKE ALL ON FUNCTION public.pledge_stale_charge_reservations(INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pledge_stale_charge_reservations(INTEGER) TO service_role;

COMMENT ON FUNCTION public.pledge_stale_charge_reservations(INTEGER) IS
  'Charge reservations that were written before a Stripe call and never learned '
  'its outcome (status reserved, no intent id), older than p_older_than_hours. '
  'WHAT AN OPERATOR DOES WITH A ROW: a setup row can be marked failed, since a '
  'SetupIntent moves no money and a replay is safe. A conditional_charge row '
  '(human_only = true) must NEVER be auto-resolved -- Stripe idempotency keys '
  'expire in about 24 hours, so replaying one is a second charge. Establish at '
  'Stripe whether money moved, then correct the pledge by hand. Expect no '
  'conditional_charge rows while pledge_charging_enabled is false.';

-- ----------------------------------------------------------------------------
-- 2. Unactioned anomalies.
--
-- SIX writers record "the money moved (or an event arrived) but the row could
-- not follow", rather than forcing an illegal state or dropping the event. They
-- live in TWO files, which is the thing an incomplete census gets wrong: the
-- Stripe webhook is the obvious home, but the pledge-status route reconciles
-- against Stripe on read and carries its own twin of two of them.
--
-- WITH an observed pair in the payload (four):
--   webhook.ts     pledge_state_write_skipped, reason
--     pure_send_now_shape_has_no_legal_confirmed_pair -- a send-now payment
--     succeeded on a pledge with no conditional portion, so no legal (status,
--     conditional_status) pair exists to write.
--   webhook.ts     ignored, reason pledge_is_not_an_unarmed_draft -- a
--     setup_intent.succeeded arrived for a pledge that has already settled;
--     arming it again would REVIVE a revoked, expired or refunded pledge.
--   webhook.ts     ignored + leg (recordIgnoredPaymentFailure) -- a
--     payment_failed arrived for a pledge with no charge in flight.
--   pledge-status.ts  ignored, reason pledge_is_not_an_unarmed_draft -- the
--     read-time twin of the arm-once refusal above.
--
-- WITHOUT an observed pair (two), which is what the ELSE branch below is for:
--   webhook.ts        ignored, reason card_country_unsupported -- the O2 arming
--     refusal. It records no pair because it can only fire on an unarmed draft.
--   pledge-status.ts  pledge_state_write_skipped, same reason as the webhook's
--     write-skipped leg but with no observed pair in its payload.
--
-- THE ELSE BRANCH IS CORRECT FOR BOTH, and for the second one the reason is not
-- self-evident from its own payload -- it rests on its CALLER.
-- reconcilePendingPledgeIfNeeded early-returns unless status = 'pending', so
-- that writer can only ever fire on a pending row, and the only legal pair for a
-- pending row is (pending, none) under podcast_pledges_status_pair_check. The
-- write it skipped is precisely what keeps the row there, so "still (pending,
-- none)" is exactly "still unreconciled".
--
-- If that early return is ever relaxed, this branch silently starts answering
-- for a state it was not reasoning about, and the symptom would be an anomaly
-- that never appears rather than one that appears wrongly. Written explicitly
-- rather than left to fall through a NULL comparison for the same reason: a
-- comparison that quietly evaluates to NULL drops the row and looks exactly
-- like "no anomalies".
--
-- STILL-ANOMALOUS IS THE WHOLE PREDICATE. If the pledge has since moved off the
-- state that made the event anomalous, a human (or a later webhook) has dealt
-- with it and the row is history, not a task.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pledge_unactioned_anomalies()
RETURNS TABLE (
  event_id UUID,
  pledge_id UUID,
  event_type TEXT,
  flag TEXT,
  reason TEXT,
  description TEXT,
  observed_status TEXT,
  observed_conditional_status TEXT,
  current_status TEXT,
  current_conditional_status TEXT,
  backer_id UUID,
  podcast_id UUID,
  occurred_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    e.id,
    e.pledge_id,
    e.event_type,
    CASE
      WHEN (e.payload->>'pledge_state_write_skipped') = 'true'
        THEN 'pledge_state_write_skipped'
      ELSE 'ignored'
    END,
    e.payload->>'reason',
    e.description,
    e.payload->>'observed_status',
    e.payload->>'observed_conditional_status',
    p.status,
    p.conditional_status,
    p.backer_id,
    p.podcast_id,
    e.created_at
  FROM public.podcast_pledge_events e
  JOIN public.podcast_pledges p ON p.id = e.pledge_id
  WHERE (
          (e.payload->>'pledge_state_write_skipped') = 'true'
       OR (e.payload->>'ignored') = 'true'
        )
    AND CASE
          WHEN jsonb_exists(e.payload, 'observed_status')
           AND jsonb_exists(e.payload, 'observed_conditional_status')
            THEN p.status IS NOT DISTINCT FROM (e.payload->>'observed_status')
             AND p.conditional_status IS NOT DISTINCT FROM (e.payload->>'observed_conditional_status')
          -- No observed pair recorded. Two writers land here (see the header):
          -- the card-country arming refusal, and the pledge-status route's
          -- write-skipped leg. Both can only fire on an unarmed draft, so the
          -- state that made them anomalous is (pending, none) and they clear
          -- when the pledge leaves it.
          ELSE p.status = 'pending' AND p.conditional_status = 'none'
        END
  ORDER BY e.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.pledge_unactioned_anomalies()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pledge_unactioned_anomalies() TO service_role;

COMMENT ON FUNCTION public.pledge_unactioned_anomalies() IS
  'Pledge events recording that a Stripe fact could not be written to the row, '
  'whose pledge is STILL in the state that made them anomalous. There is no '
  'actioned flag and there cannot be one: podcast_pledge_events is append-only. '
  'WHAT AN OPERATOR DOES WITH A ROW: read the description, establish the true '
  'state at Stripe, and correct the pledge. The row then leaves this list by '
  'itself, because the predicate is the pledge''s current state rather than a '
  'marker someone has to remember to set.';

-- ----------------------------------------------------------------------------
-- 3. Affirmed consents with no receipt.
--
-- The self-healing net under the enqueue. A receipt is written by the same
-- request that records the affirmation, and that INSERT can fail: a transient
-- database error, a render that throws, or -- by design -- the enqueue switch
-- being off. The affirmation is legally operative either way and is never
-- rolled back for a receipt, so without this predicate a missing receipt would
-- be permanently invisible.
--
-- EXPECT EVERY AFFIRMATION TO APPEAR HERE WHILE pledge_communications_enabled
-- IS FALSE. That is the switch working, not a fault, and it is exactly the
-- information the phase wanted: whether those backfilled rows ever get their
-- receipt when the switch is turned on is an open question for Ankit, and this
-- list is what makes either answer visible rather than quiet.
--
-- A SUPPRESSED OR FAILED COMMUNICATION IS NOT A MISSING ONE. Only the total
-- absence of a pledge_affirmed row counts: if a row exists, the receipt is
-- recorded and readable on the dashboard whatever became of the delivery, which
-- is precisely what D10 asks for.
--
-- SUPERSEDED CONSENTS ARE NOT EXCLUDED, deliberately. Every row in
-- podcast_pledge_consents is a distinct affirmation and each one earns its own
-- receipt (the idempotency key is per consent id, which is why a renewal
-- legitimately gets a new receipt). A consent that has since been superseded
-- still had a moment where someone agreed to something and was owed a record of
-- it.
--
-- The grace period exists so the list does not churn with affirmations whose
-- enqueue is still in flight in the same request.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pledge_missing_receipts(
  p_older_than_minutes INTEGER DEFAULT 15
)
RETURNS TABLE (
  consent_id UUID,
  pledge_id UUID,
  backer_id UUID,
  podcast_id UUID,
  pledge_status TEXT,
  pledge_conditional_status TEXT,
  total_amount_cents INTEGER,
  confirmed_at TIMESTAMPTZ,
  age_minutes NUMERIC,
  is_current_consent BOOLEAN
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    k.id,
    k.pledge_id,
    p.backer_id,
    p.podcast_id,
    p.status,
    p.conditional_status,
    p.total_amount_cents,
    k.confirmed_at,
    -- ::numeric for the same reason as pledge_stale_charge_reservations: there
    -- is no round(double precision, integer).
    ROUND((EXTRACT(EPOCH FROM (NOW() - k.confirmed_at)) / 60.0)::numeric, 1),
    -- IS NOT DISTINCT FROM rather than =, so a pledge whose pointer is NULL
    -- (every draft, and every materially redrafted pledge) reports false rather
    -- than NULL. A column an operator reads down a list should never answer
    -- "unknown" when the honest answer is "no".
    (p.current_consent_id IS NOT DISTINCT FROM k.id)
  FROM public.podcast_pledge_consents k
  JOIN public.podcast_pledges p ON p.id = k.pledge_id
  LEFT JOIN public.podcast_pledge_communications c
    ON c.consent_id = k.id
   AND c.kind = 'pledge_affirmed'
  WHERE c.id IS NULL
    AND k.confirmed_at < NOW()
        - (GREATEST(COALESCE(p_older_than_minutes, 15), 0) * INTERVAL '1 minute')
  ORDER BY k.confirmed_at DESC;
$$;

REVOKE ALL ON FUNCTION public.pledge_missing_receipts(INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pledge_missing_receipts(INTEGER) TO service_role;

COMMENT ON FUNCTION public.pledge_missing_receipts(INTEGER) IS
  'Affirmed consents older than p_older_than_minutes with no pledge_affirmed '
  'communication row at all. The self-healing net under the enqueue: an '
  'affirmation is never rolled back because a receipt insert failed, so this is '
  'how the gap becomes visible instead of silent. A suppressed or failed '
  'communication does NOT appear here -- the receipt exists and is readable, '
  'which is what D10 requires. Every affirmation appears here while '
  'pledge_communications_enabled is false, by design.';
