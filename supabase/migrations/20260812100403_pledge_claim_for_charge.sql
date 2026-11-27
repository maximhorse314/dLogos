-- ============================================================================
-- Pledging P4: ONE function authorizes money, and it is the only thing that
-- does.
--
-- WHAT IT REPLACES. chargeLaterPledge (lib/pledging/service.ts) checks the
-- charging switch, a non-empty attempt key, and conditional_status IN (active,
-- scheduled_for_charge) READ OFF AN ALREADY-FETCHED IN-MEMORY ROW WITH NO LOCK.
-- Of the nine guards spec 5.2 asks for, that is two and a half. Guards 1, 2, 4,
-- 7, 8 and 9 are absent, which is why consent_confirmed_at and
-- current_consent_id are written, cleared, and read by no charge path at all
-- (S10). This function is guard 1's first reader.
--
-- THE HOLE IT CLOSES, precisely. charge-later.ts mints a fresh randomUUID()
-- per run, and the unknown-outcome branch deliberately leaves conditional_status
-- alone. reserveChargeAttempt protects a KEY (it already refuses a replayed
-- conditional_charge key with a NULL intent id, attempts.ts::reserveChargeAttempt) but nothing
-- protects the PLEDGE. So a second run of the admin batch selects the same row,
-- still scheduled_for_charge, mints a new key, and charges the card again. It is
-- inert only because pledge_charging_enabled is false. The claim transitions the
-- row to 'charging' BEFORE Stripe is called, so an unknown outcome leaves it
-- where no second run can match it, and pledge_stale_charge_reservations()
-- already surfaces exactly that row with human_only = true.
--
-- THE CONCURRENCY STORY IN FULL: READ COMMITTED, SELECT ... FOR UPDATE, and the
-- guards re-asserted in the UPDATE's own WHERE. Every other writer of this row
-- already expresses its guard as a conditional UPDATE, so contenders serialize.
-- Modelled on claim_pledge_communications (20260812100302:108) with TWO
-- deliberate differences:
--
--   * A SINGLE ROW, so FOR UPDATE **WITHOUT** SKIP LOCKED. A contender should
--     BLOCK and then refuse, not silently see nothing. SKIP LOCKED on one row
--     would turn "somebody else is charging this" into "no such pledge", and
--     those need different sentences.
--   * A RETURNED REFUSAL CODE PER GUARD. The batch claim can answer in rows,
--     because zero rows means "nothing to do". Here zero rows would mean
--     fourteen different things, and the API envelope owes the fan or the
--     operator ONE honest sentence. So refusals are values, not an absence, and
--     not exceptions either: a refusal is not an error, and raising would make
--     every caller parse a message.
--
-- CHARGING IS OFF (R7) AND THIS FUNCTION SHIPS WITH NO CALLER THAT CAN SUCCEED.
-- It is wired into chargeLaterPledge so that P7's flip changes a config value
-- rather than a code path, and it refuses at the switch every single time. The
-- honest sentence for the PR is: the claim exists, is wired, and cannot succeed.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The attempt budget, as an admin setting rather than a constant in SQL.
--
-- Guard 9 has had nowhere to read its ceiling from: podcast_pledges.conditional_charge_attempt_count
-- has been incremented since 20260407000003 and is COMPARED TO NOTHING anywhere
-- in the repo. So an off-session charge could be retried without limit, and each
-- decline is a signal to the issuer that makes the next one likelier to fail.
--
-- 3 is provisional and deliberately small. A conditional charge is off-session,
-- and attempts.ts::isDefinitiveStripeDecline already draws the line where a
-- decline proves no money moved; three attempts inside the 7-day grace window is
-- enough to cure a temporary hold without walking a card through a dozen
-- refusals. Raising it is a row edit by an admin, not a deploy, which is the
-- choice P3 made for maxAttempts and the reason it is a settings row here too.
--
-- ON CONFLICT DO NOTHING for the reason 20260812100101 gives: if an operator has
-- already set a value this migration must not stomp it, and if the row is
-- missing the reader below refuses to charge at all.
-- ----------------------------------------------------------------------------
INSERT INTO public.app_configs (key, value)
VALUES ('pledge_charge_settings', '{"maxAttempts": 3}')
ON CONFLICT (key) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. The claim.
--
-- THE FIFTEEN REFUSAL CODES, IN THE ORDER THEY ARE EVALUATED. The order is a
-- contract (pgTAP pins it) because a row failing three guards must always report
-- the same one, and the one it reports has to be the one an operator can act on.
-- The ladder is grouped, and each group's precedence has a reason:
--
--   A. CANNOT BE EVALUATED
--        1  pledge_not_found
--
--   B. THE PLATFORM IS NOT CHARGING
--        2  charging_disabled
--      Before every per-pledge guard, so that while R7 holds, an otherwise
--      perfect pledge reports exactly this. That refusal is the phase's headline
--      evidence, and it would be unreproducible if a pledge failing some earlier
--      guard reported something else.
--
--   C. ACTING WOULD DOUBLE-CHARGE, OR THE CHARGE IS ALREADY ACCOUNTED FOR
--        3  charge_already_settled
--        4  charge_outcome_unknown
--      First among the per-pledge guards because every other cause is a reason
--      to make the pledge chargeable, and doing that while one of these is true
--      is exactly how a card gets charged twice.
--
--   D. WE DO NOT HAVE VALID AUTHORIZATION FROM THIS PERSON RIGHT NOW
--        5  revocation_requested
--        6  reaffirmation_required
--        7  consent_missing
--        8  consent_superseded
--        9  consent_version_mismatch
--       10  consent_terms_mismatch
--      Ahead of eligibility, because an operator told "not eligible" will go and
--      make it eligible. Told "this backer asked us to stop" or "the terms moved
--      after they agreed", they will not. Ordered from the backer's own
--      instruction to increasingly specific integrity failures.
--
--   E. ORDINARY LIFECYCLE ELIGIBILITY
--       11  pledge_state_not_chargeable
--       12  pledge_window_closed
--       13  episode_not_confirmed
--      Last of these is the one an admin can actually fix, so it is reported
--      after the two nobody can.
--
--   F. THIS PLEDGE'S CHARGE HISTORY IS SPENT
--       14  attempt_budget_exhausted
--
--   G. ONLY KNOWABLE BY ATTEMPTING THE WRITE
--       15  attempt_key_conflict
--
-- THE RESERVATION AND THE TRANSITION HAPPEN IN ONE TRANSACTION. Today they are
-- two statements in TypeScript, so a crash between them leaves a 'charging' row
-- with no reservation or a reservation with a selectable row. Here the INSERT and
-- the UPDATE are in the same function body, so the mutex and the idempotency key
-- cannot disagree. reserveChargeAttempt stays in TypeScript for the 'setup'
-- purpose only, and its ChargeOutcomeUnknownError rule is preserved here as
-- refusal 4.
--
-- THE COUNTER IS INCREMENTED HERE TOO, by the same UPDATE. It used to be bumped
-- by an unconditional second statement in chargeLaterPledge, which is how it came
-- to be a number nothing enforced. The budget and the increment now sit in the
-- same place, so a spent budget is a fact the claim can see.
--
-- IT WRITES NO EVENT. later_charge_attempted belongs to the caller that knows
-- what Stripe said; an event written here would record an attempt that may never
-- reach Stripe at all.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_pledge_for_charge(
  p_pledge_id UUID,
  p_attempt_key TEXT,
  p_consent_id UUID,
  p_consent_text_version TEXT
)
RETURNS TABLE(
  claimed BOOLEAN,
  refusal_code TEXT,
  attempt_number INTEGER,
  send_later_amount_cents INTEGER,
  currency TEXT,
  stripe_customer_id TEXT,
  stripe_payment_method_id TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pledge public.podcast_pledges;
  v_switch TEXT;
  v_settings TEXT;
  v_max_attempts INT;
  v_snapshot JSONB;
  v_consent_version TEXT;
  v_reserved INT;
  v_updated INT;
  v_next_attempt INT;
BEGIN
  IF p_attempt_key IS NULL OR btrim(p_attempt_key) = '' THEN
    RAISE EXCEPTION 'claim_pledge_for_charge requires a non-empty attempt key'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- A. The row, locked, and the locking clause deliberately does not let a
  -- contender step over a row somebody else holds.
  --
  -- THE REST OF THAT EXPLANATION IS ABOVE THE CREATE AND HAS TO BE, for the
  -- reason 20260812100302:216-228 gives about its own body: pg_proc.prosrc
  -- contains the body INCLUDING ITS COMMENTS, and the pgTAP suite asserts the
  -- ABSENCE of that clause's skipping variant in prosrc as its pin on the clause
  -- never acquiring one. Naming it here makes that assertion permanently false,
  -- which is exactly what happened in this file's first draft.
  SELECT * INTO v_pledge
    FROM public.podcast_pledges
   WHERE id = p_pledge_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'pledge_not_found', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- B. Fail closed, INVERTING the direction drain_pledge_communications chose.
  -- That function degrades to a default retry budget on an unreadable settings
  -- row, and says so, because being wrong there costs an extra email. Being
  -- wrong here costs somebody's money, so anything unreadable means NOT
  -- CHARGING: a missing switch row, a value that is not exactly 'true', a
  -- missing settings row, or a settings row whose maxAttempts cannot be read.
  --
  -- The switch is compared AS TEXT rather than cast to boolean. app_configs.value
  -- is TEXT and a hand-edited row is exactly the circumstance in which a cast
  -- would raise 22P02 -- and an exception path is a thing that can be got wrong,
  -- while a text comparison has no failure mode at all. Anything that is not
  -- 'true' is off, which is the same rule services/appConfig/pledgeGating.ts
  -- applies on the TypeScript side.
  SELECT value INTO v_switch FROM app_configs WHERE key = 'pledge_charging_enabled';

  IF COALESCE(lower(btrim(v_switch)), '') <> 'true' THEN
    RETURN QUERY SELECT false, 'charging_disabled', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  SELECT value INTO v_settings FROM app_configs WHERE key = 'pledge_charge_settings';

  BEGIN
    v_max_attempts := (v_settings::jsonb->>'maxAttempts')::int;
  EXCEPTION WHEN invalid_text_representation THEN
    v_max_attempts := NULL;
  END;

  IF v_max_attempts IS NULL OR v_max_attempts < 1 THEN
    RAISE WARNING
      'claim_pledge_for_charge: app_configs.pledge_charge_settings has no readable maxAttempts; refusing to charge';
    RETURN QUERY SELECT false, 'charging_disabled', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- C. Anything that would double-charge.
  --
  -- 'charging' reports SETTLED rather than unknown, and the distinction is worth
  -- stating: from the point of view of a would-be second charger the pledge's
  -- charge is already accounted for by whoever holds it. charge_outcome_unknown
  -- is reserved for the case that needs a HUMAN -- a reservation that was written
  -- before a Stripe call and never learned its outcome. A 'charging' row that is
  -- genuinely stuck reaches that human through
  -- pledge_stale_charge_reservations(), which flags it human_only.
  IF v_pledge.conditional_status IN ('charged', 'charging', 'refunded')
     OR v_pledge.status = 'refunded' THEN
    RETURN QUERY SELECT false, 'charge_already_settled', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- attempts.ts::reserveChargeAttempt's rule, moved to where the pledge rather than the key is
  -- visible: Stripe's idempotency keys expire in about 24 hours, so replaying one
  -- is a SECOND CHARGE, and we cannot tell from here whether the first succeeded.
  IF EXISTS (
    SELECT 1
      FROM public.podcast_pledge_charge_attempts a
     WHERE a.pledge_id = p_pledge_id
       AND a.purpose = 'conditional_charge'
       AND a.status = 'reserved'
       AND a.stripe_intent_id IS NULL
  ) THEN
    RETURN QUERY SELECT false, 'charge_outcome_unknown', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- D. Valid authorization, from this person, right now.
  IF v_pledge.revocation_requested_at IS NOT NULL THEN
    RETURN QUERY SELECT false, 'revocation_requested', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  IF v_pledge.reaffirmation_required_at IS NOT NULL THEN
    RETURN QUERY SELECT false, 'reaffirmation_required', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  IF v_pledge.current_consent_id IS NULL THEN
    RETURN QUERY SELECT false, 'consent_missing', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- The caller names the consent it read. If the pointer has moved since, the
  -- terms the caller is charging under are not the operative ones. A NULL
  -- argument lands here too, and correctly: a caller that cannot name the
  -- operative consent is not charging under it.
  IF v_pledge.current_consent_id IS DISTINCT FROM p_consent_id THEN
    RETURN QUERY SELECT false, 'consent_superseded', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  SELECT k.consent_render_snapshot, k.consent_text_version
    INTO v_snapshot, v_consent_version
    FROM public.podcast_pledge_consents k
   WHERE k.id = v_pledge.current_consent_id;

  -- Unreachable while the composite foreign key
  -- podcast_pledges_current_consent_pledge_fkey stands: a non-null pointer must
  -- reference a consent row belonging to this very pledge. Handled anyway,
  -- because the fail-closed answer to "the artifact is gone" is not to charge.
  IF NOT FOUND THEN
    RAISE WARNING
      'claim_pledge_for_charge: pledge % points at consent % which does not exist',
      p_pledge_id, v_pledge.current_consent_id;
    RETURN QUERY SELECT false, 'consent_missing', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  IF v_consent_version IS DISTINCT FROM p_consent_text_version THEN
    RETURN QUERY SELECT false, 'consent_version_mismatch', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- GUARD 8. The comparison IS the assertion, which is why no charge-time
  -- snapshot column was added: podcast_pledge_consents is immutable by trigger
  -- and REVOKE, so it is already the frozen side, and the pledge's own columns
  -- are the mutable one. If they disagree, the money about to move is not the
  -- money the backer agreed to.
  --
  -- COMPARED AS TEXT, deliberately. Casting the snapshot's values to int or uuid
  -- would let a malformed snapshot raise 22P02 from inside a money path, turning
  -- a refusal into an exception; `->>` cannot fail, and every deviation --
  -- including a missing key, which yields NULL -- becomes a mismatch. That is the
  -- fail-closed direction.
  --
  -- THE EIN IS COMPARED, not just the name. 20260812100204 added
  -- recipient_organization_ein_snapshot precisely because the EIN, not the display
  -- name, is what identifies the charity in the recipient-of-record chain: two
  -- organizations can share a name and a remittance cannot. Legacy rows carry NULL
  -- on both sides, and NULL IS NOT DISTINCT FROM NULL, so adding it costs those
  -- rows nothing.
  --
  -- WHAT IS NOT COMPARED, and why each is safe:
  --   is_public   -- P2 clears the consent pointer on any material redraft, and
  --                  is_public is in that set, so a change to it lands on
  --                  consent_missing above rather than here.
  --   currency    -- the snapshot does not carry it. Every row holds 'usd', and
  --                  inventing a comparand for a column with one value would be
  --                  a guard that cannot fail.
  --   the nominee -- the snapshot does not carry it either, and it does not need
  --                  to: the composite FK means this consent belongs to THIS
  --                  pledge, so "the nominee matches" is true by construction.
  --   send_now_amount_cents, split_now_percent, split_later_percent -- all three ARE
  --                  in the snapshot and all three are 0/0/100 on every row D1
  --                  admits, so comparing them adds a clause that cannot
  --                  distinguish anything. If a send-now leg ever becomes
  --                  representable again they belong here, and that change is the
  --                  reminder.
  --   expires_at  -- in the snapshot, and NOT comparable this way. The snapshot holds
  --                  the value formatConsentDate rendered (a display string), while
  --                  the column is timestamptz, so a ::text comparison would mismatch
  --                  every row and turn guard 8 into a blanket refusal. The drift it
  --                  would be looking for is already asserted twice over: the expiry
  --                  DATE is interpolated into the hashed consent preimage, so moving
  --                  it requires a new consent row (which moves the pointer, and
  --                  guard 7 or 8's assignment check sees that), and the window
  --                  itself is checked against the live column by guard 12.
  --   consent_text, consent_text_version -- both in the snapshot, and neither belongs
  --                  in this comparison. consent_text_version is compared against the
  --                  CONSENT ROW's own column a few statements above, which is the
  --                  authoritative copy; the snapshot's is a duplicate of it. And
  --                  consent_text is the artifact the hash protects, so comparing it
  --                  to itself proves nothing this function needs.
  --
  -- ONE CAUSE THIS CODE CANNOT DISTINGUISH, and it is a live seam rather than a
  -- hypothetical. If the pledge's beneficiary_assignment_id is NULL while the
  -- snapshot carries an id, the honest cause is usually not drift at all: it is a
  -- pledge written before anything populated that column. 20260812100402 backfills
  -- LEGACY rows, and the draft path has to write it for NEW ones (Track B) or every
  -- post-migration pledge refuses here. It is deliberately NOT a sixteenth refusal
  -- code: the fifteen are the cross-track contract Track B maps by name, and from
  -- this function's standpoint both cases are the same fact -- the live columns do
  -- not match the frozen artifact. The distinction is about WHY, so it belongs in
  -- the operator's first move, which the function comment names.
  IF (v_snapshot->>'total_amount_cents')      IS DISTINCT FROM v_pledge.total_amount_cents::text
  OR (v_snapshot->>'earmark_cents')           IS DISTINCT FROM v_pledge.earmark_cents::text
  OR (v_snapshot->>'fee_cents')               IS DISTINCT FROM v_pledge.fee_cents::text
  OR (v_snapshot->>'send_later_amount_cents') IS DISTINCT FROM v_pledge.send_later_amount_cents::text
  OR (v_snapshot->>'beneficiary_assignment_id') IS DISTINCT FROM v_pledge.beneficiary_assignment_id::text
  OR (v_snapshot->>'recipient_organization_name') IS DISTINCT FROM v_pledge.recipient_organization_name_snapshot
  OR (v_snapshot->>'beneficiary_ein') IS DISTINCT FROM v_pledge.recipient_organization_ein_snapshot THEN
    RETURN QUERY SELECT false, 'consent_terms_mismatch', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- E. Ordinary eligibility.
  --
  -- The pair, and then the two columns the caller is about to hand to Stripe. A
  -- legal pair does not prove a card is on file: arming is what writes those
  -- columns, and a row that reached (confirmed, active) without them is corrupt
  -- rather than chargeable. Returning them as NULL would have the caller ask
  -- Stripe to charge nobody.
  IF NOT (v_pledge.status = 'confirmed'
          AND v_pledge.conditional_status IN ('active', 'scheduled_for_charge'))
     OR v_pledge.stripe_customer_id IS NULL
     OR v_pledge.stripe_payment_method_id IS NULL
     OR COALESCE(v_pledge.send_later_amount_cents, 0) <= 0 THEN
    RETURN QUERY SELECT false, 'pledge_state_not_chargeable', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- The deadline is checked HERE, where money moves, and not only by the sweeper.
  -- expire_overdue_podcast_pledges is a display reconciler that runs once a day;
  -- a pledge whose window closed an hour ago is still (confirmed, active) and
  -- must not be charged on the strength of a label nobody has updated yet.
  IF v_pledge.expires_at IS NULL OR v_pledge.expires_at <= NOW() THEN
    RETURN QUERY SELECT false, 'pledge_window_closed', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- THE FACT, never the staging marker. conditional_status =
  -- 'scheduled_for_charge' is derived from this and is recomputable; a marker
  -- left behind by a since-revoked confirmation would otherwise authorize a
  -- charge for an episode that did not ship.
  IF NOT public.nomination_episode_confirmed(v_pledge.podcast_id, v_pledge.nominee_profile_id) THEN
    RETURN QUERY SELECT false, 'episode_not_confirmed', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- F. Strictly less than, so the budget is spent exactly rather than truncated
  -- by one: with maxAttempts = 3 the third attempt happens at a count of 2 and
  -- takes it to 3.
  IF COALESCE(v_pledge.conditional_charge_attempt_count, 0) >= v_max_attempts THEN
    RETURN QUERY SELECT false, 'attempt_budget_exhausted', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- G. Reserve the key. ON CONFLICT DO NOTHING rather than an exception handler:
  -- the conflict is expected traffic, not an error, and an exception handler here
  -- would open a subtransaction on the money path for a case that is not
  -- exceptional. The conflict target names the COLUMN it infers from, which resolves
  -- to podcast_pledge_charge_attempts_attempt_key_key; that inference is what keeps
  -- DO NOTHING from silently swallowing some future unique constraint on this table.
  --
  -- A conflict here means the key is already reserved -- by this pledge or by
  -- another. The dangling-reservation case for THIS pledge has already been
  -- refused as charge_outcome_unknown above, so what reaches here is a caller
  -- reusing a key that has been resolved, or colliding with a different pledge's.
  -- Either way the caller must mint a new key rather than proceed.
  INSERT INTO public.podcast_pledge_charge_attempts (pledge_id, purpose, attempt_key)
  VALUES (p_pledge_id, 'conditional_charge', p_attempt_key)
  ON CONFLICT (attempt_key) DO NOTHING;

  GET DIAGNOSTICS v_reserved = ROW_COUNT;

  IF v_reserved = 0 THEN
    RETURN QUERY SELECT false, 'attempt_key_conflict', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  v_next_attempt := COALESCE(v_pledge.conditional_charge_attempt_count, 0) + 1;

  -- The transition, with the guards re-asserted in its own WHERE. The row is held
  -- FOR UPDATE, so this cannot fail to match; it is written this way anyway because
  -- that is the property the whole design rests on, and a guard that is only true
  -- because of a lock somewhere above it is a guard a later edit can quietly remove.
  --
  -- WHAT IS RE-ASSERTED HERE, precisely, because an earlier revision of this comment
  -- claimed "every mutable guard" and that was not true:
  --
  --   re-asserted -- the pair, the window, the revocation flag, the reaffirmation
  --     flag, the consent pointer, the attempt budget, AND the
  --     episode-confirmation fact. The fact is a read of ANOTHER table that this
  --     function holds no lock on, so a concurrent revocation of the confirmation
  --     could in principle commit between the guard above and this statement.
  --     Including it closes that window for the UPDATE itself.
  --
  --   NOT re-asserted, and it does not need to be -- guard 8's snapshot comparison.
  --     Both of its sides are already immovable at this point: the frozen side lives
  --     in podcast_pledge_consents, which is immutable by trigger AND by REVOKE, and
  --     the mutable side is this row, which we hold FOR UPDATE. Restating six
  --     comparisons here would add no property and would give the two copies a way
  --     to disagree.
  UPDATE public.podcast_pledges
     SET conditional_status = 'charging',
         conditional_charge_attempt_count = v_next_attempt,
         updated_at = NOW()
   WHERE id = p_pledge_id
     AND status = 'confirmed'
     AND conditional_status IN ('active', 'scheduled_for_charge')
     AND expires_at > NOW()
     AND revocation_requested_at IS NULL
     AND reaffirmation_required_at IS NULL
     AND current_consent_id = p_consent_id
     AND COALESCE(conditional_charge_attempt_count, 0) < v_max_attempts
     AND public.nomination_episode_confirmed(podcast_id, nominee_profile_id);

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  -- THIS BRANCH HAS EXACTLY ONE LEGITIMATE CAUSE, and an earlier revision of this
  -- comment called the whole thing unreachable while the block above the UPDATE
  -- explained precisely how it can be reached. Both cannot be true.
  --
  -- Every other term in that WHERE is either fixed for the transaction (NOW(),
  -- v_max_attempts, p_consent_id) or lives on the row we hold FOR UPDATE, so no
  -- other writer can move it. THE EPISODE-CONFIRMATION FACT IS THE EXCEPTION: it is
  -- a read of nomination_episode_confirmations, a table this function locks nothing
  -- in, and under READ COMMITTED an admin's revocation of that confirmation can
  -- commit between guard E's read and this statement. That is a real race with a
  -- real actor, not a corrupted invariant.
  --
  -- So the recovery is to re-read the fact and, if it is now false, REFUSE with the
  -- code that describes what happened. Raising there would answer a legitimate race
  -- with a P0001 outside the fifteen-code contract -- a 500 for the caller where a
  -- refusal existed before this UPDATE gained the predicate.
  --
  -- ANY OTHER ZERO-ROW OUTCOME STILL RAISES, and refusing would be the wrong
  -- fail-safe for a specific reason: the attempt row has already been inserted.
  -- Returning a refusal would commit that reservation with no intent id attached,
  -- which is exactly the shape guard C reads as charge_outcome_unknown, so the
  -- pledge would be poisoned for every future claim and an operator would be sent to
  -- reconcile a Stripe call that never happened. RAISE aborts the transaction, so
  -- the reservation and the transition roll back together.
  --
  -- The raise carries the default P0001: P4 mints PLD04 and nothing else, and this
  -- one is a bug signal rather than a refusal anything branches on.
  --
  -- THE REFUSAL PATH MUST DELETE ITS OWN RESERVATION FIRST, and this is the part
  -- that is easy to get wrong: a plain RETURN here would COMMIT the row inserted a
  -- few statements ago, leaving a 'reserved' conditional_charge attempt with a NULL
  -- intent id -- the exact shape guard C reads as charge_outcome_unknown. The race
  -- would then poison the pledge permanently and send an operator to reconcile a
  -- Stripe call that never happened, which is the same harm the RAISE below exists
  -- to avoid. Only ever this transaction's own row is removed: v_reserved is 1 by
  -- the time control reaches here (a conflict returned earlier), so this attempt_key
  -- names a row nothing outside this transaction has seen.
  IF v_updated = 0 THEN
    IF NOT public.nomination_episode_confirmed(v_pledge.podcast_id, v_pledge.nominee_profile_id) THEN
      DELETE FROM public.podcast_pledge_charge_attempts
       WHERE attempt_key = p_attempt_key
         AND pledge_id = p_pledge_id
         AND purpose = 'conditional_charge'
         AND status = 'reserved'
         AND stripe_intent_id IS NULL;

      RETURN QUERY SELECT false, 'episode_not_confirmed', NULL::int, NULL::int, NULL::text, NULL::text, NULL::text;
      RETURN;
    END IF;

    RAISE EXCEPTION
      'claim_pledge_for_charge: pledge % passed every guard and the locked transition matched no row, with its episode still confirmed; refusing to leave a reservation behind',
      p_pledge_id;
  END IF;

  RETURN QUERY SELECT
    true,
    NULL::text,
    v_next_attempt,
    v_pledge.send_later_amount_cents,
    v_pledge.currency,
    v_pledge.stripe_customer_id,
    v_pledge.stripe_payment_method_id;
END;
$$;

-- REVOKE FROM PUBLIC strips the implicit grant EVERY role inherits, including
-- service_role, which is the only identity that will ever call this. The re-grant
-- is mandatory, exactly as 20260612200000:89-92 spells out.
REVOKE ALL ON FUNCTION public.claim_pledge_for_charge(UUID, TEXT, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pledge_for_charge(UUID, TEXT, UUID, TEXT) TO service_role;

COMMENT ON FUNCTION public.claim_pledge_for_charge(UUID, TEXT, UUID, TEXT) IS
  'THE ONLY authorization to move money on a pledge. Takes the row FOR UPDATE '
  '(no SKIP LOCKED: a contender blocks then refuses) and, in one transaction, '
  'verifies the charging switch, the absence of a settled or in-flight charge, '
  'the backer''s standing authorization, the pair, the window, the '
  'episode-confirmation FACT and the attempt budget, then reserves the attempt '
  'key AND transitions the pair to (confirmed, charging). Returns '
  '(claimed, refusal_code, attempt_number, amount, currency, customer, payment '
  'method) so the caller need not read the row again after the lock is released. '
  'Refuses rather than raises. WHAT AN OPERATOR DOES WITH EACH REFUSAL: '
  'pledge_not_found, check the id. charging_disabled, the platform switch is off '
  'or its settings are unreadable, which is the expected answer until P7. '
  'charge_already_settled, nothing -- the charge is charged, refunded, or held by '
  'another run; if that run is stuck, pledge_stale_charge_reservations lists it. '
  'charge_outcome_unknown, establish at Stripe whether money moved and correct by '
  'hand; never replay the key. revocation_requested, the backer asked to stop, so '
  'stop. reaffirmation_required, ask the backer to affirm again and do NOT tell '
  'them their card failed. consent_missing / consent_superseded / '
  'consent_version_mismatch, the pledge needs a fresh affirmation. '
  'consent_terms_mismatch, the pledge''s money or beneficiary no longer matches the '
  'consent it cites: investigate, and do NOT reconcile by editing the pledge to fit. '
  'CHECK beneficiary_assignment_id FIRST -- a NULL column against a snapshot that '
  'carries an id means the pledge was written before anything populated that column, '
  'which is a different cause from genuine drift and has a different fix. '
  'pledge_state_not_chargeable, the pair, the saved card or the amount is not '
  'chargeable. pledge_window_closed, the pledge lapsed. episode_not_confirmed, '
  'confirm the episode if it shipped. attempt_budget_exhausted, stop retrying and '
  'talk to the backer. attempt_key_conflict, mint a new attempt key.';
