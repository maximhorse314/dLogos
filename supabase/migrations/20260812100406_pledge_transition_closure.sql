-- ============================================================================
-- Pledging P4: the transition table recomputed over P4's writers, and both
-- previously-unvalidated CHECKs validated.
--
-- THE SET IS COMPUTED, NOT ARGUED, and it is recomputed rather than reasoned
-- about. 20260812100103 section 5 established the method after two earlier
-- attempts enumerated the set by deciding which pairs "look reachable" and both
-- left a hole one writer-step away. P4 adds more writers than any previous
-- phase, so the fixpoint is taken again from the start states.
--
-- THE ANSWER IS 16 PAIRS: the 17 that shipped in P0, minus (refunded, none). No
-- new pair, six new writers, and two pairs that keep their rows while losing
-- their writer. That was the expected answer, which is exactly why it had to be
-- computed instead of asserted.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The recomputation, written out so the next phase can reproduce it rather
--    than trust it.
--
-- START STATES are unchanged from 20260812100103: the ten target pairs of the
-- D1 lifecycle, plus the pairs real environments hold (staging as of 2026-08-11:
-- (confirmed,expired) x10, (pending,none) x6, (confirmed,canceled) x2,
-- (confirmed,charged) x2; production holds no pledge rows), plus the TRANSACTION
-- state those rows carry. The transaction half still matters as much as the pair:
-- 19 of those 20 rows have send_now_amount_cents > 0 with 13 succeeded
-- send_now_charge transactions against them, and the refund writers branch on the
-- refunded TRANSACTION TYPE rather than on the pair, so "has a send-now charge" is
-- a property of the ROW that propagates through every later transition.
--
-- WRITERS AFTER P4. The four new SQL ones first, then the TypeScript ones, each
-- as the exact pair it writes given the row it matches.
--
--   S1  claim_pledge_for_charge (20260812100403)
--       match (confirmed, active | scheduled_for_charge) -> (confirmed, charging)
--       This is the writer 20260812100103's own comment predicted and misdated:
--       it labelled (confirmed, charging) "No writer yet; P3 adds one". P3 did
--       not. P4 does.
--   S2  revoke_pledge (20260812100404)
--       match (confirmed, active | scheduled_for_charge | failed)
--         -> (canceled, canceled)
--       On (confirmed, charging) it writes NO pair: it records
--       revocation_requested_at and refuses, so the charge-outcome handler
--       finishes the job. On any other pair it refuses.
--   S3  stage_pledges_for_confirmed_episode (20260812100404)
--       match (confirmed, active) -> (confirmed, scheduled_for_charge)
--       Replaces verifyReleaseForNomination (W3), same output pair.
--   S4  expire_overdue_podcast_pledges (20260812100405)
--       match (confirmed, active | scheduled_for_charge | failed)
--         -> (expired, expired)
--       BOTH axes now, where W1 wrote the conditional leg only. 'charging' is
--       deliberately outside its match.
--
--   W2  cancelLaterChargeForUser -- MOVES ONTO S2 (Track B), so it stops being a
--       writer of its own. This is what leaves (confirmed, canceled) with rows
--       and no writer.
--   W4  charge-later failure write -- its SOURCE moves from
--       scheduled_for_charge to charging, because the claim transitions the row
--       before Stripe is called. Output (confirmed, failed), unchanged.
--   W6  webhook handleConditionalPaymentSucceeded -> (confirmed, charged), now
--       from (confirmed, charging).
--   W7  handleSetupIntentSucceeded and the pledge-status reconcile twin
--       -> (confirmed, active), still guarded to (pending, none) sources. The
--       guard stays exactly as it is: reactivation is the LEGITIMATE version of
--       that transition and gets its own writer (T2) rather than a relaxation
--       here. Staging holds 10 rows of precisely the vulnerable shape.
--   W8  webhook handlePaymentFailed, conditional branch -> (confirmed, failed).
--       Its CONDITIONAL_FAILABLE_STATUSES already includes 'charging'
--       (webhook.ts::CONDITIONAL_FAILABLE_STATUSES), so P4 needed no change there.
--   W9  the initial-leg failure path -> (failed, failed) from (pending, none).
--       CORRECTION to 20260812100103, which labels (failed, failed) "No writer
--       yet" in the CHECK body while its prose says the initial failure path
--       targets it. Both are half right: the writer EXISTS in code and cannot
--       fire for any pledge created under D1, because no send-now PaymentIntent
--       is ever created. Dormant, not absent.
--   W10 the refund writers -> (refunded, refunded) for a later-leg refund, plus
--       the four send-now-derived pairs on legacy rows. R6 rewrites them
--       (per-refund rows, pledge transition only when cumulative refunds equal
--       the charge) without changing which pairs they can produce, EXCEPT for the
--       one dropped below.
--   W13 the draft path CREATES (pending, none).
--   W14 the retry route writes neither column.
--
--   T1  renewal (Track C) -> (confirmed, active) from (confirmed, active). A
--       self-loop: it moves expires_at, renewal_count and the consent pointer.
--   T2  reactivation (Track C) -> (confirmed, active) from (expired, expired).
--   T3  admin-close (Track B, R1) revokes every open pledge THROUGH S2, so it
--       contributes S2's output and nothing new.
--   T4  the charge-outcome handler honouring revocation_requested_at (Track B):
--       a decline goes (confirmed, charging) -> (canceled, canceled); a success
--       goes to (confirmed, charged) and records an anomaly for a human.
--   T5  update-card writes no pair. It creates a SetupIntent on an existing
--       pledge, and W7's arm-once guard refuses to write (confirmed, active) over
--       a non-draft.
--   T6  restoreDeclinedPledgeForRetry (lib/pledging/service.ts, Track B)
--       match (confirmed, failed) -> (confirmed, scheduled_for_charge)
--       Decline recovery, and the writer that claims the outbound edge this census
--       previously recorded as unclaimed. It carries its own guards -- the pair,
--       R2's grace window (the earlier of the decline plus PLEDGE_DECLINE_GRACE_DAYS
--       and expires_at) and the episode-confirmation fact -- and asserts BOTH source
--       columns in its own UPDATE's WHERE, so a lost race writes nothing and reports
--       itself rather than forcing a pair. It moves the row INTO S1's chargeable set
--       rather than widening that set: guard 3 still admits (confirmed, active) and
--       (confirmed, scheduled_for_charge) only, which is why this writer needed no
--       change to claim_pledge_for_charge and adds no pair here.
--
-- THE CLOSURE, pair by pair. Every writer applied to every admitted pair, until
-- nothing new appears:
--   (pending, none)          -> W7 gives (confirmed, active); W9 gives
--                               (failed, failed). The refund writers no longer
--                               produce anything here; see the drop below.
--   (confirmed, active)      -> S1 charging; S3 scheduled_for_charge; S2
--                               canceled; S4 expired; W8 failed; T1 itself.
--   (confirmed, scheduled)   -> S1 charging; S2 canceled; S4 expired;
--                               W4/W8 failed.
--   (confirmed, charging)    -> W6 charged; W8 failed; T4 canceled. S4 does not
--                               match it and S2 writes no pair.
--   (confirmed, charged)     -> W10 (refunded, refunded), or (refunded, charged)
--                               on a row that also carries a send-now charge.
--   (confirmed, failed)      -> S2 canceled; S4 expired; W8 itself;
--                               T6 (confirmed, scheduled_for_charge) on decline
--                               recovery; W10 (refunded, canceled) via the send-now
--                               branch.
--   (failed, failed)         -> terminal for every writer.
--   (expired, expired)       -> T2 (confirmed, active);
--                               W10 (refunded, expired) via the send-now branch.
--   (canceled, canceled)     -> terminal; S2 returns an idempotent success
--                               without writing; W10 (refunded, canceled).
--   (refunded, refunded)     -> terminal; a second refund rewrites the same pair.
--   (confirmed, expired)     -> W10 (refunded, expired). NO WRITER PRODUCES IT
--                               ANY MORE.
--   (confirmed, canceled)    -> W10 (refunded, canceled). NO WRITER PRODUCES IT
--                               ANY MORE.
--   (confirmed, refunded)    -> W10 again, same pair or (refunded, refunded).
--   (refunded, charged),
--   (refunded, canceled),
--   (refunded, expired)      -> terminal: S1 refuses on status = 'refunded', S2
--                               refuses, and none of charged/canceled/expired is
--                               in S4's match.
--
-- Nothing new appeared. Fixpoint reached at 16.
--
-- (refunded, none) IS DROPPED, and 20260812100103's own comment authorized exactly
-- this change: "Drop this pair in the same change that gives the refund writers a
-- recorded-refusal guard... Future work, not this phase." R6 IS that change.
--
-- IT HAS TWO PRODUCERS, NOT ONE. An earlier revision of this comment named only
-- the narrower one and argued the broader case away; both are transcribed from the
-- working tree here.
--
--   P-a  the ADMIN refund route (pages/api/v2/admin/pledges/[id]/refund.ts).
--        Refunding the send-now leg computes nextConditionalStatus as the row's
--        EXISTING conditional_status unless that is active / scheduled_for_charge /
--        failed, so on a row already at 'none' it writes (refunded, none). This is
--        the narrow producer: it needs a source pair of (pending, none).
--
--   P-b  the WEBHOOK, getRefundedPledgeState (pages/api/v2/stripe/webhook.ts).
--        Its send_now_charge branch's final return writes conditionalStatus 'none' in
--        TWO circumstances, not one, and the second was missed on the first pass:
--          * hasLaterPortion is false (send_later_amount_cents = 0), where 'none' is
--            HARDCODED irrespective of the pair the row started from -- so a refunded
--            send-now charge on any pledge with no conditional portion writes
--            (refunded, none) from (confirmed, expired), from (confirmed, charged),
--            from anywhere. This is the broad case.
--          * hasLaterPortion is TRUE but currentConditionalStatus is already 'none',
--            where the same return passes that value through -- a legacy split draft
--            sitting at (pending, none) with a succeeded send-now charge. Same source
--            pair as P-a, so it changes the enumeration and not the conclusion.
--
-- WHAT MAKES THE DROP SAFE IS NOT A ROW SURVEY. An earlier revision argued from
-- staging's shapes ("13 succeeded send-now charges, all on the confirmed pairs"),
-- and that argument does not reach P-b's broad case at all: its precondition is
-- send_later_amount_cents = 0, which no survey in this file has established for
-- those rows, and a migration cannot query a shared database to find out. So the
-- reasoning has to be about the CODE, and about what a rejected write costs: 23514
-- raised inside finalizePledgeStatus is not caught there, so the webhook 500s and
-- STRIPE RETRIES THE EVENT FOREVER while the refund goes unrecorded.
--
-- THEREFORE THIS DROP IS SAFE ONLY TOGETHER WITH R6's RECORDED-REFUSAL GUARD IN
-- BOTH PRODUCERS (Track B, this phase).
--
-- THE GUARD'S CONDITION IS THE PAIR IT WOULD WRITE, NOT THE PLEDGE'S HISTORY, and
-- this distinction is the whole reason to state it here. An earlier revision
-- described it as refusing "a refund of a pledge that was never confirmed", which is
-- P-a's shape and only P-a's: a guard built to that sentence would let P-b's broad
-- case straight through from (confirmed, expired) or (confirmed, charged) and leave
-- the 500 loop exactly where it was. The condition is:
--
--     compute the (status, conditional_status) pair the refund writer is about to
--     write; if that pair is not admitted by this CHECK, do not write it. Record the
--     refusal as an anomaly event carrying the computed pair, and return success to
--     Stripe so the event is not retried forever.
--
-- Source-agnostic, so it covers both producers and any third one a later phase adds.
-- It is also the shape fd237e121 already used for the stray-failure case, and the
-- shape pledge_unactioned_anomalies() already surfaces (it reads
-- pledge_state_write_skipped with observed_status / observed_conditional_status in the
-- payload), so nothing new has to be invented to make the refusal visible.
--
-- THE TWO CHANGES SHIP TOGETHER OR REVERT TOGETHER: if R6 does not land, restore this
-- pair in the same change that removes the guard. A CHECK and its writers disagreeing
-- is a 500 loop on a money path, which is strictly worse than an admitted pair nobody
-- wants.
-- ----------------------------------------------------------------------------
ALTER TABLE public.podcast_pledges
  DROP CONSTRAINT IF EXISTS podcast_pledges_status_pair_check;

-- Written as an explicit OR of equality pairs rather than the shorter
-- row-comparison form, for the reason 20260812100103:261-265 gives: this
-- spelling is unambiguously legal inside a CHECK constraint, and a migration
-- nobody can dry-run against a database is not the place to lean on the more
-- elegant grammar.
--
-- Added NOT VALID and then VALIDATEd in section 2, rather than added validated in
-- one statement. The two are equivalent in outcome and not in cost: ADD ... NOT
-- VALID takes a brief ACCESS EXCLUSIVE lock and returns, while the scan runs
-- under VALIDATE's weaker SHARE UPDATE EXCLUSIVE, which does not block reads or
-- writes on a table that holds financial records.
ALTER TABLE public.podcast_pledges
  ADD CONSTRAINT podcast_pledges_status_pair_check
  CHECK (
    -- target state: draft, no card saved yet. Created by W13.
    (status = 'pending'   AND conditional_status = 'none')                 OR
    -- target state: card saved, waiting on the episode. Produced by W7, by T1's
    -- self-loop on renewal, and by T2 on reactivation.
    (status = 'confirmed' AND conditional_status = 'active')               OR
    -- target state: episode confirmed, charge queued. Produced by S3, which
    -- DERIVES it from nomination_episode_confirmations rather than attesting
    -- anything itself.
    (status = 'confirmed' AND conditional_status = 'scheduled_for_charge') OR
    -- target state: charge in flight at Stripe, and the mutex that stops a second
    -- run charging the same card. Produced by S1. This is the pair P0 admitted
    -- with no writer; P4 is the phase that writes it.
    (status = 'confirmed' AND conditional_status = 'charging')             OR
    -- target state + 2 staging rows: charge captured. Produced by W6.
    (status = 'confirmed' AND conditional_status = 'charged')              OR
    -- target state: charge attempted and declined. Produced by W4 and W8, and
    -- kept counting publicly for a curable window by R2, which is why S4 now
    -- sweeps it.
    --
    -- ITS OUTBOUND EDGE IS NOW CLAIMED, by T6 (restoreDeclinedPledgeForRetry). S1
    -- refuses this pair -- guard 3 admits (confirmed, active) and
    -- (confirmed, scheduled_for_charge) only, and the pgTAP suite pins that -- so
    -- decline recovery moves the row back to a chargeable pair before a retry claims
    -- it, rather than the claim being widened to reach it. Both target pairs were
    -- already admitted, so T6 added no pair. Widening guard 3 to admit 'failed'
    -- instead remains a different change, in a different file, and it would falsify
    -- that shipped assertion.
    (status = 'confirmed' AND conditional_status = 'failed')               OR
    -- target state: the pledge never got a card. Produced by W9 from
    -- (pending, none), which is dormant under D1 rather than absent.
    (status = 'failed'    AND conditional_status = 'failed')               OR
    -- target state: window closed, both legs retired. Produced by S4, which is
    -- new in P4: before it, nothing in the codebase set status = 'expired'.
    (status = 'expired'   AND conditional_status = 'expired')              OR
    -- target state: the backer revoked before the episode. Produced by S2, which
    -- is new in P4, and by T4 when a revocation requested mid-charge is followed
    -- by a decline.
    (status = 'canceled'  AND conditional_status = 'canceled')             OR
    -- target state: money returned. Produced by W10.
    (status = 'refunded'  AND conditional_status = 'refunded')             OR
    -- 10 staging rows, AND NO LONGER ANY WRITER. W1 produced it by writing the
    -- conditional leg alone; S4 replaced W1 and writes both axes. The pair stays
    -- admitted because the rows stay: a constraint that rejected them would make
    -- every future write to those rows fail.
    (status = 'confirmed' AND conditional_status = 'expired')              OR
    -- 2 staging rows, AND NO LONGER ANY WRITER, for the same reason: W2 wrote it
    -- from (confirmed, active) and now routes through S2, which writes both axes.
    (status = 'confirmed' AND conditional_status = 'canceled')             OR
    -- The four below are what the refund writers produce from the real staging
    -- rows that carry a send-now charge. Both writers branch on the refunded
    -- TRANSACTION TYPE and never look at the pair, so none of these is optional
    -- while those rows exist. R6 rewrites those writers per refund id without
    -- changing which pairs they can reach.
    --
    -- Refunding the LATER leg on a row that also has a send-now charge keeps the
    -- pledge status and retires only the conditional leg. From (confirmed, charged).
    (status = 'confirmed' AND conditional_status = 'refunded')             OR
    -- Refunding the SEND-NOW leg sets status = 'refunded' and leaves the
    -- conditional leg as it found it, because charged / canceled / expired are all
    -- outside the branch that would rewrite it to 'canceled'.
    (status = 'refunded'  AND conditional_status = 'charged')              OR
    (status = 'refunded'  AND conditional_status = 'canceled')             OR
    (status = 'refunded'  AND conditional_status = 'expired')
    --
    -- (refunded, none) WAS HERE AND IS GONE. See the header for its TWO producers
    -- (the admin refund route on an already-'none' row, and getRefundedPledgeState
    -- hardcoding 'none' for any row with no conditional portion), and for why this
    -- drop is safe ONLY alongside R6's recorded-refusal guard in both of them.
    -- Restoring it and removing that guard are the same change.
  ) NOT VALID;

-- ----------------------------------------------------------------------------
-- 2. VALIDATE both CHECKs that shipped NOT VALID.
--
-- Both were shipped unvalidated so an unaudited environment could not block a
-- deploy, which was right at the time and is a statement about the future only:
-- an unvalidated CHECK enforces new writes and says nothing about the rows
-- already there. The P0 and P2 preview runs confirmed the surveyed environments
-- hold only admitted pairs and no sub-floor amounts, so this is the phase to make
-- them statements about the whole table.
--
-- THE TWO ARE GUARDED DIFFERENTLY, and the difference is about drift rather than
-- taste:
--
--   the amount bounds are ONE comparison, so a counting guard can restate them in
--   one line with no realistic chance of the copy diverging, and it produces the
--   number an operator needs (P2's own comment says legacy rows MAY sit below the
--   floor, which makes this the likelier of the two to fail).
--
--   the pair CHECK is a sixteen-clause predicate. A counting guard would have to
--   restate all sixteen, and a guard whose copy of the rule has drifted from the
--   rule reports the wrong number with total confidence. So it is wrapped in an
--   exception handler that names the query to run instead. Less information, none
--   of it capable of being wrong.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_out_of_bounds INT;
BEGIN
  SELECT COUNT(*) INTO v_out_of_bounds
  FROM public.podcast_pledges
  WHERE total_amount_cents NOT BETWEEN 100 AND 25000000;

  IF v_out_of_bounds > 0 THEN
    RAISE EXCEPTION
      'podcast_pledges holds % row(s) whose total_amount_cents is outside the O1 bounds of 100..25000000; reconcile them before podcast_pledges_total_amount_bounds_check can be validated',
      v_out_of_bounds;
  END IF;
END $$;

ALTER TABLE public.podcast_pledges
  VALIDATE CONSTRAINT podcast_pledges_total_amount_bounds_check;

DO $$
BEGIN
  ALTER TABLE public.podcast_pledges
    VALIDATE CONSTRAINT podcast_pledges_status_pair_check;
EXCEPTION WHEN check_violation THEN
  RAISE EXCEPTION
    'podcast_pledges holds at least one row outside the 16 admitted (status, conditional_status) pairs. Find them with: SELECT status, conditional_status, COUNT(*) FROM public.podcast_pledges GROUP BY 1, 2 ORDER BY 3 DESC; then reconcile the rows, or establish which WRITER produced the pair and add it to the closure in this migration with its provenance. Do NOT widen the CHECK to make a write land: the set is a fixpoint over writers, and two earlier attempts to enumerate it by reasoning each left a hole one writer-step away.';
END $$;

-- ----------------------------------------------------------------------------
-- 3. event_type: the third drop-and-recreate, adding exactly four values.
--
-- The bar is the one 20260812100303 set when it added ONE value and refused two:
-- a new event type has to record something no existing type records and no
-- payload flag can carry, because podcast_pledge_communications is already the
-- record of what was SAID and podcast_pledge_events is the record of what
-- HAPPENED to the pledge.
--
-- ADDED, with what each one records that nothing else does:
--   pledge_renewed        the backer extended the window. Distinct from
--                         consent_affirmed, which records that they agreed to
--                         something, not that the deadline moved.
--   pledge_reactivated    a lapsed pledge came back. This is W7's forbidden
--                         transition performed legitimately, so the timeline has
--                         to be able to tell it from an arming.
--   pledge_closed_by_admin  R1. The nomination was closed and every open pledge
--                         revoked; the reason travels in this event, and it is
--                         what explains the frozen beneficiary assignment
--                         afterwards.
--   reaffirmation_required  R3. A card-brand change voided the mandate. Nothing
--                         else in the vocabulary can say "we still hold a valid
--                         card and no longer hold permission to use it".
--
-- REJECTED, with the reason:
--   episode_confirmed     release_verified already means precisely this. Renaming
--                         it would rewrite the meaning of every historical row.
--   charge_claimed        later_charge_attempted already covers it, and the
--                         attempt key belongs in that event's payload. A claim
--                         that never reaches Stripe is not an attempt to charge.
--   a refund-partial type refund_issued plus the refund id in the payload, one
--                         event per refund row, is what R6's per-refund ledger
--                         already gives. A second type would double-write one
--                         fact into two places that can disagree.
--   an expiry type        later_charge_expired is unchanged by S4's both-axes
--                         write. The pledge lapsing and its conditional leg
--                         lapsing are the same event now, not two.
--   card_updated_required this is reaffirmation_required under another name, and
--                         the other name is the misleading one: the card may be
--                         perfectly good. No pre-flight check exists (Stripe's
--                         50c minimum bars a probe charge and a SetupIntent
--                         exposes no off_session flag), so an event that says the
--                         card needs updating asserts something nobody has
--                         observed.
--
-- NOT FIXED HERE, and named so it is not mistaken for an oversight:
-- later_charge_failed is written for an initial-leg anomaly in one path, so the
-- name mislabels those rows. Correcting it means either a new type whose only job
-- is relabelling history, or rewriting rows in an append-only table. Neither is
-- worth it; it stays in docs/tech-debt.md.
--
-- Re-validated rather than NOT VALID, for the reason 20260812100103:26-31 gives:
-- every writer passes a value from the TypeScript union, so existing rows cannot
-- violate it, and if this ALTER ever fails on an environment then that failure IS
-- the finding.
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
    'reminder_day_170_sent',
    'consent_affirmed',
    -- P4.
    'pledge_renewed',
    'pledge_reactivated',
    'pledge_closed_by_admin',
    'reaffirmation_required'
  ));

-- The table comment already states that this union must stay in step with
-- PledgeEvent["event_type"] in interfaces/pledge.ts. Restated here so the pairing
-- survives someone reading this migration alone: TypeScript is updated in the
-- same phase and a test asserts the two lists agree, because a union that lives
-- only in TypeScript is exactly how event_type went unconstrained for months
-- (S13).
