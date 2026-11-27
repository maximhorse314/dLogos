-- ============================================================================
-- Pledging P4: the three set-based writers that sit around the claim.
--
--   revoke_pledge                        D6, and the revoke-vs-charge race
--   stage_pledges_for_confirmed_episode  the staging marker, DERIVED
--   cancel_pending_pledge_reminders      the first producer of a status the
--                                        schema has admitted since P3 and
--                                        nothing has ever written
--
-- All three are SECURITY DEFINER with service-role-only EXECUTE, all three are
-- idempotent, and none of them writes an event or a communication. That last
-- point is deliberate and it is the same reading cancelLaterChargeForUser
-- already carries in its own comment (lib/pledging/service.ts): the revocation
-- is the operative write and the event is a record OF it. An event written
-- inside these transactions would make a bookkeeping failure ROLL BACK a
-- revocation, and the route would then tell a fan their revocation failed about
-- a pledge that is revoked. That is the worst sentence the endpoint can emit, so
-- the audit row and the receipt stay with the caller.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. cancel_pending_pledge_reminders -- retiring a dormant email whose premise
--    stopped being true.
--
-- WHY THIS FUNCTION IS THE WHOLE TIME-TRIGGERED EMAIL DESIGN. P4 owes three
-- renewal reminders and an expiry notice, all fired on a clock. Nothing in SQL
-- or Deno can produce one, because the content is RENDERED IN THE NEXT APP and
-- frozen onto the row (D10, and 20260812100301's header explains why re-typing a
-- body in PL/pgSQL is the anti-pattern). So a time-triggered email looks like it
-- needs pg_cron plus an Edge Function plus an authenticated internal route.
--
-- It does not. podcast_pledge_communications.next_attempt_at is NOT NULL DEFAULT
-- NOW() and the claim's due predicate is `status = 'pending' AND next_attempt_at
-- <= NOW()` (20260812100302:145-146), so A FUTURE-DATED PENDING ROW SITS DORMANT
-- AND THEN SENDS ITSELF. And status has admitted 'canceled' since P3 with
-- nothing producing it: that is the slot for retiring a dormant row whose premise
-- expired. This function is that producer, and there is exactly one of it so
-- three callers cannot drift.
--
-- WHICH ROWS, and the two kinds are treated differently on purpose:
--
--   pledge_renewal_reminder -- ALWAYS cancelable. A reminder says "your window
--     closes on <date>, renew it". Once the pledge has revoked, lapsed, renewed
--     or had its episode confirmed, that sentence is either false or moot.
--
--   pledge_expired -- cancelable ONLY when the pledge can no longer reach the
--     moment the notice is dated to. This distinction is load-bearing, because
--     THE EXPIRY SWEEPER ITSELF CALLS THIS FUNCTION: a rule that canceled the
--     expiry notice unconditionally would have the sweeper suppress the one email
--     it is making true, and the backer would never learn their pledge lapsed and
--     nothing was charged.
--
--     THE EXEMPTION IS `p.status <> 'expired'`, AND IT HAS TO BE THAT RATHER THAN A
--     DATE COMPARISON. An earlier revision of this function relied on the notice
--     being dated at or after expires_at, so that at sweep time the deadline-moved
--     clause would not match. That reasoning silently depended on TRACK C's
--     SCHEDULING MARGIN: date the notice an hour BEFORE expires_at, which is an
--     entirely reasonable thing for a scheduler to do, and the sweeper would cancel
--     the very notice it had just made true. The property is structural now: a
--     pledge whose status IS 'expired' never has its expiry notice canceled,
--     whatever the dates say, and the sweeper writes that status BEFORE it calls
--     this function.
--
--     SEAM FOR TRACK C: the scheduler may date the expiry notice at, before or
--     after expires_at without breaking the sweep. What it must not do is enqueue
--     one for a pledge that has already expired and expect this function to retire
--     it.
--
--     The other clauses cover the ways the notice becomes untrue instead: the
--     pledge went terminal by revocation, a charge or a refund; or a RENEWAL moved
--     expires_at past the notice's own moment, leaving a row dated to a deadline
--     that no longer exists. Comparing against next_attempt_at rather than
--     recomputing a deadline is what keeps that clause independent of when Track C
--     fires it.
--
-- status = 'pending' ONLY. A row in 'sending' is held by a drainer that is about
-- to write its outcome, and stealing it would race that write; 'accepted',
-- 'failed', 'suppressed' and 'canceled' are terminal and rewriting one would be
-- rewriting history.
--
-- THE REASON GOES IN suppression_reason, not last_error. Both are mutable, and
-- the content-frozen trigger permits either. suppression_reason is already the
-- fan-rendered "why this was never attempted" (20260812100301:486-489), and a
-- canceled reminder is exactly that; last_error means a delivery FAILED, and
-- calling a deliberate cancellation an error would put a false word on a
-- readable record.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_pending_pledge_reminders(
  p_pledge_id UUID,
  p_reason TEXT
)
RETURNS TABLE(canceled_count BIGINT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count BIGINT;
BEGIN
  WITH cancelable AS (
    SELECT c.id
      FROM public.podcast_pledge_communications c
      JOIN public.podcast_pledges p ON p.id = c.pledge_id
     WHERE c.pledge_id = p_pledge_id
       AND c.status = 'pending'
       AND (
         c.kind = 'pledge_renewal_reminder'
         OR (
           c.kind = 'pledge_expired'
           -- The structural exemption. A pledge that HAS expired keeps its expiry
           -- notice, whatever the dates say, so the sweeper cannot suppress the one
           -- email it just made true. See the header: this must not be a date
           -- comparison, because that would depend on Track C's scheduling margin.
           AND p.status <> 'expired'
           AND (
                p.status IN ('canceled', 'refunded')
             OR p.conditional_status IN ('canceled', 'charged', 'refunded')
             OR (p.expires_at IS NOT NULL AND c.next_attempt_at < p.expires_at)
           )
         )
       )
  ), updated AS (
    UPDATE public.podcast_pledge_communications c
       SET status = 'canceled',
           suppression_reason = COALESCE(NULLIF(btrim(p_reason), ''), 'the pledge changed'),
           updated_at = NOW()
      FROM cancelable
     WHERE c.id = cancelable.id
    RETURNING c.id
  )
  SELECT COUNT(*) INTO v_count FROM updated;

  RETURN QUERY SELECT COALESCE(v_count, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_pending_pledge_reminders(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_pending_pledge_reminders(UUID, TEXT) TO service_role;

COMMENT ON FUNCTION public.cancel_pending_pledge_reminders(UUID, TEXT) IS
  'THE ONLY producer of podcast_pledge_communications.status = ''canceled''. '
  'Retires a pledge''s DORMANT (pending, future-dated) reminder rows once their '
  'premise stops being true, which is how P4 gets time-triggered email with no '
  'cron, no Edge Function and no new secret: a future-dated pending row sends '
  'itself, and this is how one is called off. Renewal reminders are always '
  'cancelable. The expiry notice is cancelable ONLY when the pledge has NOT expired '
  'AND either went terminal some other way or had a renewal move expires_at past '
  'the notice''s own date. That has-not-expired clause is structural rather than a '
  'date comparison, because the expiry sweeper calls this function: a date rule '
  'would suppress the very notice the sweep makes true the moment a scheduler dated '
  'one any margin before the deadline. Never touches a '
  '''sending'' row (a drainer holds it) or a terminal one (that would rewrite '
  'history). Callers: the expiry sweeper in SQL, and TypeScript on revocation, '
  'renewal and episode confirmation.';

-- ----------------------------------------------------------------------------
-- 2. stage_pledges_for_confirmed_episode -- the marker, derived from the fact.
--
-- Spec 5.2 says episode confirmation stops writing pledge rows entirely. Taken
-- literally that removes scheduled_for_charge's only writer, and TWO things read
-- it: fetchReleaseQueue (lib/pledging/service.ts) and the charge-later batch's
-- eligible filter, with PledgesAdminSection rendering the result. So the marker
-- stays and becomes DERIVED: the fact is the authority, this function projects it
-- onto the rows an operator looks at, and claim_pledge_for_charge reads the fact
-- rather than the marker.
--
-- IDEMPOTENT BY CONSTRUCTION, not by a flag. It matches (confirmed, active) and
-- writes scheduled_for_charge, so a second run finds nothing left to move. A
-- pledge that arrives AFTER the confirmation is fixed by calling it again, which
-- is the property that makes a missed pledge a re-run rather than an incident.
--
-- GUARDED ON THE FACT, so it cannot be used as a general "stage these" hammer: if
-- the confirmation has been revoked, this stages nothing and returns 0. Returning
-- 0 rather than raising is deliberate -- an admin un-confirming and then
-- re-running a staging job should get "nothing to do", not an error.
--
-- THE NOMINEE MATCH IS EXACT, mirroring nomination_episode_confirmed's own rule:
-- a podcast-level confirmation stages podcast-level pledges only. Anything looser
-- would stage every guest's backers off one episode.
--
-- It writes ONLY conditional_status and updated_at. release_verified_at,
-- release_verified_by and episode_url on podcast_pledges are now derived
-- duplicates of the fact row; the dashboard timeline reads them, so Track B keeps
-- writing them from the route and their consolidation is logged as debt rather
-- than performed on a table this phase is already reshaping.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.stage_pledges_for_confirmed_episode(
  p_podcast_id UUID,
  p_nominee_profile_id UUID
)
RETURNS TABLE(staged_count BIGINT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count BIGINT;
BEGIN
  IF NOT public.nomination_episode_confirmed(p_podcast_id, p_nominee_profile_id) THEN
    RETURN QUERY SELECT 0::bigint;
    RETURN;
  END IF;

  WITH staged AS (
    UPDATE public.podcast_pledges p
       SET conditional_status = 'scheduled_for_charge',
           updated_at = NOW()
     WHERE p.podcast_id = p_podcast_id
       AND (
         (p_nominee_profile_id IS NULL AND p.nominee_profile_id IS NULL)
         OR p.nominee_profile_id = p_nominee_profile_id
       )
       AND p.status = 'confirmed'
       AND p.conditional_status = 'active'
    RETURNING p.id
  )
  SELECT COUNT(*) INTO v_count FROM staged;

  RETURN QUERY SELECT COALESCE(v_count, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.stage_pledges_for_confirmed_episode(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.stage_pledges_for_confirmed_episode(UUID, UUID) TO service_role;

COMMENT ON FUNCTION public.stage_pledges_for_confirmed_episode(UUID, UUID) IS
  'Projects a live episode confirmation onto the pledges it covers, moving '
  '(confirmed, active) to (confirmed, scheduled_for_charge). The marker is an '
  'OPERATOR-VISIBLE DERIVATION, not an authorization: fetchReleaseQueue and the '
  'charge-later batch filter read it, while claim_pledge_for_charge reads '
  'nomination_episode_confirmed instead, so a revoked confirmation cannot leave '
  'behind a marker that still authorizes a charge. Guarded on the fact and '
  'idempotent, so a re-run is always safe and a pledge that arrived after the '
  'confirmation is fixed by calling it again. Returns 0 rather than raising when '
  'the confirmation is absent or revoked.';

-- ----------------------------------------------------------------------------
-- 3. revoke_pledge -- D6, and the one window where a revocation cannot simply
--    take the row.
--
-- Both axes go to 'canceled', which is spec 5.1's reading: the PLEDGE is revoked,
-- not merely its conditional leg. cancelLaterChargeForUser writes only
-- conditional_status today and leaves status = 'confirmed', which is why staging
-- holds two (confirmed, canceled) rows and why a revoked pledge could keep
-- reading as confirmed on any surface that looks at one column.
--
-- NEVER GATED ON EITHER KILL-SWITCH. A paused platform must still let a fan
-- revoke: the switches stop us from taking money, and this is the function that
-- stops money being taken. Gating it would mean an operator pausing pledging also
-- froze every backer's ability to withdraw, which is the opposite of what a pause
-- is for.
--
-- THE RACE, and why the flag exists. A revocation and a claim both take the row
-- FOR UPDATE, so BEFORE a claim they simply serialize and the first writer wins
-- with no flag needed -- D6's "revocation wins" is a property of the lock, not of
-- an ordering anyone has to arrange. The flag is for the window AFTER a
-- successful claim: the row is (confirmed, charging), Stripe is in flight, and
-- asserting (canceled, canceled) then would be a lie about money that may already
-- have moved. So this function records the REQUEST and refuses the transition, and
-- the charge-outcome handler honours it (a decline goes straight to canceled,
-- nothing moved; a success records an anomaly for a human, with the refund itself
-- deferred to P7).
--
-- WHAT IS REVOCABLE: (confirmed, active), (confirmed, scheduled_for_charge) and
-- (confirmed, failed).
--   * scheduled_for_charge is included deliberately. cancelLaterChargeForUser
--     requires 'active' today, so confirming an episode currently closes the
--     revocation window silently. D6's guard 7 assumes a revocation can arrive
--     later and win, and the whole point of the fact table is that a revocation
--     racing a confirmation loses nothing.
--   * failed is included because R2 keeps a curable decline counting publicly for
--     up to seven days. A backer looking at a pledge that says "we could not
--     charge your card" must be able to end it rather than wait out a grace
--     period they never asked for.
--   * (pending, none) is NOT revocable: a draft affirmed nothing and saved no
--     card, so there is nothing to revoke, and the draft path already reuses or
--     replaces it.
--
-- ALREADY-CANCELED IS AN IDEMPOTENT SUCCESS, not a refusal. A double-submitted
-- revoke, or a retry after a lost response, must not tell a fan "we could not do
-- that" about a pledge that is revoked.
--
-- p_reason IS REQUIRED FOR AN ADMIN AND OPTIONAL FOR A BACKER, and its durable
-- home is the caller's event row and the mandatory email, not this row. R1's
-- admin-close revokes every open pledge on a nomination and the closure reason has
-- to travel with each one, so the database refuses an unexplained admin
-- revocation. A backer needs no reason to withdraw. The reason is not stored here
-- because the audit row belongs to the caller for the reason given at the top of
-- this file.
--
-- p_actor_profile_id IS CURRENTLY READ BY NOTHING IN THIS FUNCTION, and saying so
-- is better than leaving a reader to discover it. Its durable home is the same
-- place p_reason's is: the caller's podcast_pledge_events row, whose actor_id is
-- where every other pledge event records who acted. It is in this signature so that
-- the operative write and its audit row are called with ONE description of the
-- actor rather than two that can disagree.
--
-- It is deliberately NOT validated NOT NULL. Requiring it would make a revocation
-- fail for any caller that legitimately has no profile id, and a revocation that
-- refuses is the one failure this function must never invent -- "revoke any time" is
-- promised in the hashed consent, on /terms and on /privacy. An unread parameter is
-- a smaller cost than a spurious refusal on that path. If a future audit column on
-- podcast_pledges wants the actor, this is the value it reads.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.revoke_pledge(
  p_pledge_id UUID,
  p_actor_profile_id UUID,
  p_actor_type TEXT,
  p_reason TEXT
)
RETURNS TABLE(revoked BOOLEAN, refusal_code TEXT, revocation_requested BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pledge public.podcast_pledges;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  -- A caller bug, not a refusal: the refusal codes are things an operator or a fan
  -- can be told, and "the server passed a nonsense actor type" is neither.
  IF p_actor_type IS NULL OR p_actor_type NOT IN ('user', 'admin') THEN
    RAISE EXCEPTION 'revoke_pledge: p_actor_type must be ''user'' or ''admin'', got %',
      COALESCE(p_actor_type, 'NULL')
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_actor_type = 'admin' AND COALESCE(btrim(p_reason), '') = '' THEN
    RAISE EXCEPTION 'revoke_pledge: an admin revocation must carry a reason'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT * INTO v_pledge
    FROM public.podcast_pledges
   WHERE id = p_pledge_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'pledge_not_found', false;
    RETURN;
  END IF;

  IF v_pledge.status = 'canceled' AND v_pledge.conditional_status = 'canceled' THEN
    RETURN QUERY SELECT true, NULL::text, false;
    RETURN;
  END IF;

  IF v_pledge.conditional_status = 'charging' THEN
    UPDATE public.podcast_pledges
       SET revocation_requested_at = COALESCE(revocation_requested_at, v_now),
           updated_at = v_now
     WHERE id = p_pledge_id;

    RETURN QUERY SELECT false, 'charge_in_flight', true;
    RETURN;
  END IF;

  IF NOT (v_pledge.status = 'confirmed'
          AND v_pledge.conditional_status IN ('active', 'scheduled_for_charge', 'failed')) THEN
    RETURN QUERY SELECT false, 'pledge_not_revocable', false;
    RETURN;
  END IF;

  -- ONE timestamp across every column, for the reason cancelLaterChargeForUser
  -- gives: two NOW() reads could land either side of a second or of UTC midnight,
  -- and the revocation confirmation states the revocation DATE back to the backer.
  -- A receipt naming a different day from the row it describes reads as
  -- carelessness in a dispute.
  --
  -- revocation_requested_at is written on the success path too, so the record
  -- shows the request was made and not only that the pledge ended. COALESCE keeps
  -- the EARLIEST request: a fan who asked during a charge and again afterwards
  -- asked first at the earlier moment.
  UPDATE public.podcast_pledges
     SET status = 'canceled',
         conditional_status = 'canceled',
         cancelled_at = COALESCE(cancelled_at, v_now),
         revocation_requested_at = COALESCE(revocation_requested_at, v_now),
         updated_at = v_now
   WHERE id = p_pledge_id
     AND status = 'confirmed'
     AND conditional_status IN ('active', 'scheduled_for_charge', 'failed');

  IF NOT FOUND THEN
    RAISE WARNING
      'revoke_pledge: pledge % was revocable under its lock and the transition matched no row; refusing',
      p_pledge_id;
    RETURN QUERY SELECT false, 'pledge_not_revocable', false;
    RETURN;
  END IF;

  RETURN QUERY SELECT true, NULL::text, true;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_pledge(UUID, UUID, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_pledge(UUID, UUID, TEXT, TEXT) TO service_role;

COMMENT ON FUNCTION public.revoke_pledge(UUID, UUID, TEXT, TEXT) IS
  'D6''s whole-pledge revocation: BOTH axes to ''canceled'', plus cancelled_at '
  'and revocation_requested_at, under FOR UPDATE. Revocable from (confirmed, '
  'active), (confirmed, scheduled_for_charge) and (confirmed, failed); a '
  'canceled pledge returns an idempotent success so a double-submit never tells '
  'a fan their revocation failed. NEVER gated on either kill-switch -- a paused '
  'platform must still let a backer withdraw. Refusals: pledge_not_found; '
  'pledge_not_revocable (a draft or an already-terminal pledge); charge_in_flight, '
  'which SETS revocation_requested_at, returns revocation_requested = true and '
  'does NOT transition, because money may already have moved and the '
  'charge-outcome handler finishes the job. revocation_requested reports whether '
  'THIS call put the request on the record, so it is true on success as well. '
  'Writes no event and no receipt: the operative write must never be rolled back '
  'by a bookkeeping failure, so the caller owns both. That is also why '
  'p_actor_profile_id is read by nothing here -- the actor belongs in the caller''s '
  'event row (actor_id), and the parameter is in this signature so the write and its '
  'audit row are called with ONE description of who acted. It is deliberately not '
  'required, because a revocation must never refuse for a reason like that.';
