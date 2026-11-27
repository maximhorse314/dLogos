-- ============================================================================
-- Pledging P0: make the money record's invariants the database's job.
--
--   S13 podcast_pledge_events had event_type TEXT with no CHECK and full
--       UPDATE/DELETE granted to service_role. An audit trail an API key can
--       rewrite is not an audit trail. It becomes append-only, with an
--       enumerated vocabulary.
--   S19 podcast_pledges.podcast_id was ON DELETE CASCADE -- deleting a podcast
--       row silently deleted every pledge attached to it, and with it the
--       consent snapshot and the transaction ledger. It becomes RESTRICT.
--
-- Plus the lifecycle substrate the later phases build on: the `charging`
-- conditional state, a CHECK on which (status, conditional_status) pairs are
-- legal at all, and the two predicate functions that become the ONLY
-- definition of "this pledge counts in public".
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. S13a -- enumerate event_type.
--
-- Exactly the 15 values in the PledgeEvent["event_type"] union in
-- interfaces/pledge.ts, and nothing else. No speculative values: in
-- particular a kill-switch refusal writes NO event (nothing happened to the
-- pledge, and inventing an event for a request that was declined would put
-- non-events in the audit trail).
--
-- Added validated, not NOT VALID: every writer in the repo passes a value from
-- that union (verified by grep over the insertPledgeEvent call sites), so
-- existing rows cannot violate it. If this ALTER ever fails on an environment,
-- that failure IS the finding -- a row exists whose event_type no code path
-- explains.
-- ----------------------------------------------------------------------------
ALTER TABLE public.podcast_pledge_events
  DROP CONSTRAINT IF EXISTS podcast_pledge_events_event_type_check;

ALTER TABLE public.podcast_pledge_events
  ADD CONSTRAINT podcast_pledge_events_event_type_check
  CHECK (event_type IN (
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
  ));

-- ----------------------------------------------------------------------------
-- 2. S13b -- append-only, enforced twice.
--
-- The REVOKE stops the API: service_role is the identity every route uses, and
-- after this it can INSERT and SELECT events and nothing else.
--
-- The trigger stops everyone, including the table owner and any future
-- SECURITY DEFINER function, which grants alone cannot. TRUNCATE is
-- deliberately NOT covered -- it is owner-only, no app path can reach it, and
-- the pgTAP fixture loader relies on it to reset between tests.
--
-- CONSEQUENCE WORTH KNOWING: podcast_pledge_events.pledge_id is ON DELETE
-- CASCADE, so deleting a podcast_pledges row now FAILS -- its events cannot be
-- cascaded away. That is the intended reading of S19: a pledge that once
-- existed is a financial record, and the way to retire one is a status, not a
-- DELETE.
-- ----------------------------------------------------------------------------
REVOKE UPDATE, DELETE ON TABLE public.podcast_pledge_events FROM service_role;

CREATE OR REPLACE FUNCTION public.tg_podcast_pledge_events_append_only()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'podcast_pledge_events is append-only';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_podcast_pledge_events_append_only() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tg_podcast_pledge_events_append_only ON public.podcast_pledge_events;
CREATE TRIGGER tg_podcast_pledge_events_append_only
  BEFORE UPDATE OR DELETE ON public.podcast_pledge_events
  FOR EACH ROW EXECUTE FUNCTION public.tg_podcast_pledge_events_append_only();

COMMENT ON TABLE public.podcast_pledge_events IS
  'Append-only audit trail for podcast_pledges. UPDATE/DELETE are revoked from '
  'service_role AND blocked by tg_podcast_pledge_events_append_only, so a '
  'pledge''s history cannot be rewritten by the API or by a definer function. '
  'event_type is enumerated by podcast_pledge_events_event_type_check and must '
  'stay in step with PledgeEvent["event_type"] in interfaces/pledge.ts.';

-- ----------------------------------------------------------------------------
-- 3. S19 -- podcast deletion must not take the money records with it.
--    The constraint keeps its original (default) name so nothing that looks it
--    up by name drifts.
-- ----------------------------------------------------------------------------
ALTER TABLE public.podcast_pledges
  DROP CONSTRAINT IF EXISTS podcast_pledges_podcast_id_fkey;

ALTER TABLE public.podcast_pledges
  ADD CONSTRAINT podcast_pledges_podcast_id_fkey
  FOREIGN KEY (podcast_id) REFERENCES public.podcasts(id) ON DELETE RESTRICT;

-- ----------------------------------------------------------------------------
-- 4. New conditional state: `charging`.
--
-- The window between "we told Stripe to charge this saved card" and "Stripe
-- told us what happened". Without it, a retry cannot tell an in-flight charge
-- from one that never started, which is how a card gets charged twice.
-- ----------------------------------------------------------------------------
ALTER TABLE public.podcast_pledges
  DROP CONSTRAINT IF EXISTS podcast_pledges_conditional_status_check;

ALTER TABLE public.podcast_pledges
  ADD CONSTRAINT podcast_pledges_conditional_status_check
  CHECK (conditional_status IN (
    'none',
    'active',
    'scheduled_for_charge',
    'charging',
    'charged',
    'failed',
    'expired',
    'canceled',
    'refunded'
  ));

-- ----------------------------------------------------------------------------
-- 5. Which (status, conditional_status) pairs are legal.
--
-- status and conditional_status are two independent CHECKs today, so the table
-- accepts 54 combinations of which a handful mean anything. This CHECK names the
-- legal set.
--
-- THE SET IS COMPUTED, NOT ARGUED. Two earlier attempts enumerated it by
-- reasoning about which pairs "look reachable", and both left a hole one
-- writer-step away. So instead: take the start states, apply every writer in the
-- current codebase until nothing new appears, and ship that fixpoint. The
-- derivation is reproducible from this comment.
--
-- START STATES = the ten target pairs of the P0/D1 lifecycle, plus the only pairs
-- that exist in any real environment, plus the TRANSACTION state those real rows
-- carry. Staging (as of 2026-08-11) holds 20 pledge rows across exactly
-- (confirmed,expired) x10, (pending,none) x6, (confirmed,canceled) x2,
-- (confirmed,charged) x2. Production holds zero pledge rows.
--
-- THE TRANSACTION HALF MATTERS AS MUCH AS THE PAIR, and leaving it out is what
-- made two earlier versions of this CHECK wrong. 19 of those 20 staging rows have
-- send_now_amount_cents > 0, and 13 succeeded send_now_charge transaction rows
-- exist against them -- all on the CONFIRMED shapes (9 + 2 + 2). The six
-- (pending,none) rows carry a send-now amount but no succeeded charge, which
-- matters for exactly one pair; see (refunded, none) below.
-- The refund writers branch on the REFUNDED TRANSACTION TYPE, not
-- on the pair, so on those rows the send-now branch is live even though D1 means
-- no new row will ever have a send-now charge again. A start state is therefore a
-- (pair, has-a-send-now-charge) combination, and 'has a send-now charge' is a
-- property of the ROW, so it propagates through every later transition.
--
-- WRITERS, transcribed from the working tree, each as the exact pair it writes
-- given the row it matches:
--   W1  expire_overdue_podcast_pledges (20260409000001)
--       match conditional IN (active, scheduled_for_charge) -> (status, expired)
--   W2  cancelLaterChargeForUser (lib/pledging/service.ts)
--       match conditional = active -> (status=pending ? canceled : status, canceled)
--   W3  verifyReleaseForNomination (lib/pledging/service.ts, SET-BASED)
--       match conditional = active -> (status, scheduled_for_charge)
--   W4  charge-later failure write (charge-later.ts, route filters the queue)
--       match conditional = scheduled_for_charge -> (status, failed)
--   W6  webhook handleConditionalPaymentSucceeded (webhook.ts)
--       -> (confirmed, charged)
--   W7  webhook handleSetupIntentSucceeded and the pledge-status reconcile
--       (reconcilePendingPledgeIfNeeded, setup-intent branch) -> (confirmed, active)
--   W8  webhook handlePaymentFailed, conditional branch (webhook.ts)
--       -> (status, failed)
--   W10 webhook refund of a succeeded later charge (getRefundedPledgeState,
--       applied in handleChargeRefunded) and the equivalent branch of
--       refund.ts -> (refunded, refunded), since send_now is 0 under D1
--   W13 the draft path (createOrUpdatePendingPledgeDraft) CREATES (pending, none)
--   W14 the retry route writes NEITHER column (only the intent id, the attempt
--       counter and latest_error_message), so it contributes no transition
--
-- The webhook's conditional handlers ARE guarded in code as of fd237e121: the
-- conditional failure path now requires status='confirmed' AND conditional IN
-- (active, scheduled_for_charge, charging, failed) and records an ignored-event
-- instead of writing -- 'failed' was added in 9ac42f8c4 to keep a retry's own
-- decline signal, and its transition (confirmed,failed) -> (confirmed,failed) is a
-- self-loop on an admitted pair, so it changes the guard without changing this
-- set. The initial failure path requires (pending,none) and targets
-- (failed,failed) rather than preserving the old conditional_status, and
-- verifyReleaseForNomination gained the status='confirmed' half.
-- cancelLaterChargeForUser is UNMODIFIED: it needs no such guard, because its
-- `match conditional = active` can only select rows that are already
-- (confirmed, active) -- the sole admitted pair with conditional = active -- so
-- its output is closed over this set regardless. Those guards are why (pending,failed),
-- (expired,failed), (canceled,failed), (refunded,failed) and (failed,none) are
-- NOT in this set: the writers that would produce them now refuse instead.
--
-- Writers that need a SEND-NOW charge are excluded because D1 makes every pledge
-- conditional-only (send_now_amount_cents = 0), enforced server-side, so no
-- send-now charge is ever created again: W5 (initial PaymentIntent succeeded),
-- W9 (non-conditional payment failed), and the send-now branch of the refund
-- state machine. Those are precisely the writers that used to justify pairs like
-- (failed,active), (pending,failed) and (refunded,charged); with them gone, none
-- of those pairs is producible, so none is admitted.
--
-- RESULT: 17 pairs. The 12 pair-only start states plus the 5 the refund writers
-- produce from the real rows that carry a send-now charge. Re-verified closed:
-- every one of the 5 additions is terminal for the writers that could move it --
-- the sweeper matches conditional IN (active, scheduled_for_charge) and none of
-- them has that, cancelLater and verifyRelease both require (confirmed, active),
-- charge-later-fail requires scheduled_for_charge, and a second refund on any of
-- them re-writes the same pair or lands on (refunded, refunded). Each pair below
-- carries its provenance.
--
-- Added NOT VALID: existing rows are not scanned, so an unaudited environment
-- cannot block the deploy. New writes ARE enforced from this moment. Since the
-- surveyed environments hold only admitted pairs, a later VALIDATE CONSTRAINT
-- should succeed.
--
-- WHERE THIS SET WOULD GROW, and why that is a code problem rather than a reason
-- to widen:
--   * Model the pre-D1 world (split rows, send_now > 0) and the fixpoint is 27
--     pairs, including (failed,charged), (refunded,charging) and
--     (failed,refunded). D1 is what makes the lifecycle tractable.
--   * (confirmed, none) is the one pair a writer used to be able to reach from
--     outside this set: handleInitialPaymentSucceeded (webhook.ts) and the
--     pledge-status reconcile both wrote (confirmed, send_later > 0 ? active :
--     none), so on a legacy row with send_now > 0 AND send_later = 0 -- a pure
--     pre-D1 100:0 pledge -- they would have written it. It is deliberately NOT
--     admitted, because (confirmed, none) is the send-now shape D1 exists to make
--     unrepresentable. GUARDED IN CODE as of 9a8ef47db: both writes now require a
--     conditional portion and otherwise record a send_now_charge_succeeded event
--     carrying pledge_state_write_skipped, leaving the row for reconciliation
--     rather than forcing an illegal pair.
--
--   * W7's revival hazard, the one this CHECK could never have caught. Arming a
--     pledge writes (confirmed, active), which is LEGAL from every state, so
--     handleSetupIntentSucceeded and its pledge-status twin would happily write it
--     over a charged, canceled, expired, failed or refunded row -- silently
--     REVIVING a settled pledge, re-arming it for release and an off-session
--     charge, and coalescing refunded_at back to null. Staging holds 10
--     (confirmed, expired) rows of exactly that shape. The event-dedupe index is
--     no help either, since finalizePledgeStatus runs BEFORE the event insert.
--     GUARDED IN CODE: both writes now require (pending, none) and otherwise
--     record an ignored later_portion_activated event. That completes the set of
--     guards fd237e121 started.
--
-- Pending-draft duplicates: the duplicate-group query behind migration 104's RAISE
-- check returned ZERO groups on staging (6 pending rows, all distinct) and prod
-- holds no pledges, so that check passes as written.
-- ----------------------------------------------------------------------------
ALTER TABLE public.podcast_pledges
  DROP CONSTRAINT IF EXISTS podcast_pledges_status_pair_check;

-- Written as an explicit OR of equality pairs rather than the shorter
-- `(status, conditional_status) IN ((...),(...))` row-comparison form: this
-- spelling is unambiguously legal inside a CHECK constraint, and a migration
-- that cannot be dry-run against a database is not the place to lean on the
-- more elegant grammar.
ALTER TABLE public.podcast_pledges
  ADD CONSTRAINT podcast_pledges_status_pair_check
  CHECK (
    -- target state: draft, no card saved yet. Created by W13.
    (status = 'pending'   AND conditional_status = 'none')                 OR
    -- target state: card saved, waiting on the episode. Produced by W7.
    (status = 'confirmed' AND conditional_status = 'active')               OR
    -- target state: episode verified, charge queued. Produced by W3.
    (status = 'confirmed' AND conditional_status = 'scheduled_for_charge') OR
    -- target state: charge in flight at Stripe. No writer yet; P3 adds one.
    (status = 'confirmed' AND conditional_status = 'charging')             OR
    -- target state + 2 staging rows: charge captured. Produced by W6.
    (status = 'confirmed' AND conditional_status = 'charged')              OR
    -- target state: charge attempted and declined. Produced by W4 and W8.
    (status = 'confirmed' AND conditional_status = 'failed')               OR
    -- target state: the pledge never got a card. No writer yet.
    (status = 'failed'    AND conditional_status = 'failed')               OR
    -- target state: window closed, both legs retired. No writer yet: nothing in
    -- the current code sets status = 'expired'.
    (status = 'expired'   AND conditional_status = 'expired')              OR
    -- target state: backer revoked before the episode. W2 writes it only from
    -- (pending, active), which is not admitted, so it has no writer today.
    (status = 'canceled'  AND conditional_status = 'canceled')             OR
    -- target state: money returned. Produced by W10.
    (status = 'refunded'  AND conditional_status = 'refunded')             OR
    -- 10 staging rows: the sweeper closed the window on a live conditional leg.
    -- Produced by W1 from BOTH (confirmed, active) and
    -- (confirmed, scheduled_for_charge) -- it matches either.
    (status = 'confirmed' AND conditional_status = 'expired')              OR
    -- 2 staging rows: backer revoked from /pledges. Produced by W2 from
    -- (confirmed, active).
    (status = 'confirmed' AND conditional_status = 'canceled')             OR
    -- The five below are what the refund writers (getRefundedPledgeState in
    -- webhook.ts, and the equivalent branches of admin refund.ts) produce from the
    -- real staging rows that carry a send-now charge: 19 of 20 rows have
    -- send_now_amount_cents > 0 and 13 succeeded send_now_charge transactions exist
    -- against them as of 2026-08-11. Both writers branch on the refunded
    -- TRANSACTION TYPE and never look at the pair, so none of these is optional.
    --
    -- Refunding the LATER leg on a row that also has a send-now charge keeps the
    -- pledge status and only retires the conditional leg. From (confirmed, charged).
    (status = 'confirmed' AND conditional_status = 'refunded')             OR
    -- Refunding the SEND-NOW leg sets status='refunded' and leaves the conditional
    -- leg as it found it, because 'charged'/'canceled'/'expired'/'none' are all
    -- outside the branch that would rewrite it to 'canceled'.
    (status = 'refunded'  AND conditional_status = 'charged')              OR
    (status = 'refunded'  AND conditional_status = 'canceled')             OR
    (status = 'refunded'  AND conditional_status = 'expired')              OR
    -- PRECAUTIONARY, NOT OBSERVED. This is what a send-now refund would write
    -- against a (pending, none) row, and no such row is known to be refundable:
    -- staging's 13 succeeded send-now charges all sit on the confirmed shapes, and
    -- its six (pending,none) rows carry a send-now amount but no succeeded charge.
    -- It is admitted anyway because the cost of being wrong is asymmetric -- the
    -- refund writers never look at the pair, so a rejected write 23514s inside the
    -- webhook and Stripe retries it forever. Drop this pair in the same change that
    -- gives the refund writers a recorded-refusal guard (the way fd237e121 handled
    -- the stray-failure case); refunding a pledge that was never confirmed is an
    -- anomaly to record, not a state to store. Future work, not this phase.
    (status = 'refunded'  AND conditional_status = 'none')
  ) NOT VALID;

-- ----------------------------------------------------------------------------
-- 6. The only definition of public counting.
--
-- Every surface that shows a pot total, a backer count, or a leaderboard reads
-- these. The point is that "does this pledge count?" has one answer in one
-- place: today the same question is re-implemented as `status = 'confirmed'`
-- in a handful of RPCs and route filters, which is how a nomination page and
-- an admin dashboard end up disagreeing about the same money.
--
-- Both are IMMUTABLE and neither carries SET search_path. That is on purpose:
-- a SQL function with a SET clause cannot be inlined by the planner, and these
-- are evaluated once per row inside the stats RPCs. They reference no objects,
-- only operators, so there is nothing for a search_path to resolve wrongly.
--
-- COALESCE(..., false) makes them total: a NULL status or conditional_status
-- returns false rather than NULL. Both columns are NOT NULL on the table, so
-- this only matters when the functions are called directly -- and a predicate
-- that answers "unknown" is a predicate every caller has to remember to
-- COALESCE itself.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pledge_counts_publicly(
  p_status TEXT,
  p_conditional_status TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(
    p_status = 'confirmed'
      AND p_conditional_status IN (
        'active',
        'scheduled_for_charge',
        'charging',
        'charged',
        'failed'
      ),
    false
  );
$$;

COMMENT ON FUNCTION public.pledge_counts_publicly(TEXT, TEXT) IS
  'THE ONLY definition of whether a pledge counts toward a public total. A '
  'pledge counts once the card is saved (confirmed + a live conditional leg) '
  'and keeps counting through charging, charged, and failed. A declined '
  'charge does not retract the commitment the backer made. It stops counting '
  'when the pledge is retired: expired, canceled, refunded, or still a pending '
  'draft. Legacy (confirmed, none) send-now rows do NOT count, because P0 pledging is '
  'conditional-only per D1. Do not re-implement this as a status filter in a '
  'query; call it.';

CREATE OR REPLACE FUNCTION public.pledge_on_leaderboard(
  p_status TEXT,
  p_conditional_status TEXT,
  p_is_public BOOLEAN
)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(
    p_is_public
      AND p_status = 'confirmed'
      AND p_conditional_status IN (
        'active',
        'scheduled_for_charge',
        'charging',
        'charged'
      ),
    false
  );
$$;

COMMENT ON FUNCTION public.pledge_on_leaderboard(TEXT, TEXT, BOOLEAN) IS
  'THE ONLY definition of whether a pledge appears on a public leaderboard: '
  'the pledge_counts_publicly set, minus failed, and only when the backer '
  'chose to be named. failed is excluded here but not from the total because a '
  'total is a statement about committed money while a leaderboard names a '
  'person, and naming someone under a charge that did not go through is a '
  'claim about them we cannot stand behind. Do not re-implement this as a '
  'status filter in a query; call it.';

REVOKE ALL ON FUNCTION public.pledge_counts_publicly(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pledge_on_leaderboard(TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pledge_counts_publicly(TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.pledge_on_leaderboard(TEXT, TEXT, BOOLEAN) TO service_role;
