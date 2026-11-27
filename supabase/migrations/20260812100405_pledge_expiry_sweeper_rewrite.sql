-- ============================================================================
-- Pledging P4: the expiry sweeper, rewritten. Four changes, each with a reason.
--
--   1. BOTH AXES. It writes conditional_status = 'expired' today and leaves
--      status = 'confirmed', which is why staging holds 10 (confirmed, expired)
--      rows and why a lapsed pledge still reads as confirmed on any surface that
--      looks at one column. Spec 5.1: the PLEDGE lapsed, not merely its leg.
--   2. 'failed' JOINS THE SWEEP SET. R2 keeps a curable declined charge counting
--      publicly so a transient decline does not make a public total flap. That
--      concession is only bounded if something eventually terminalizes the
--      pledge, and this is that something. Without it, a decline that never cures
--      overstates the pot forever.
--   3. 'charging' IS DELIBERATELY OUT OF IT. A charge in flight must never be
--      expired out from under Stripe: the row is the mutex, and expiring it would
--      free a second run to charge the same card while the first is unresolved.
--      A charge that never reports is surfaced by
--      pledge_stale_charge_reservations() for a human, which is the correct
--      handling and not this function's job.
--   4. R8: THE EM DASH IN THE EVENT DESCRIPTION GOES. 20260409000001:62 writes
--      'Later charge expired -- episode did not ship within the conditional
--      window.' into podcast_pledge_events.description, and
--      components/pledges/PledgesDashboard.tsx renders that column VERBATIM to
--      the backer. So it is a live d7 violation on a fan-facing surface rather
--      than a comment, and the fix belongs at the writer. The table is
--      append-only, enforced twice, so HISTORY CANNOT BE EDITED: rows already
--      written keep their dash and Track C render-maps that exact string on the
--      dashboard. Two small pieces, one seam, stated at both ends.
--
-- IT STAYS A DISPLAY RECONCILER, NOT THE AUTHORITY. It runs once a day at 13:00
-- UTC, so between the deadline and the sweep a lapsed pledge still reads
-- (confirmed, active). claim_pledge_for_charge therefore checks expires_at
-- itself, where money moves, rather than trusting a label nobody has updated yet.
--
-- CREATE OR REPLACE with the SIGNATURE UNCHANGED, on purpose: the pg_cron entry
-- created in 20260409000001 calls expire_overdue_podcast_pledges() by name and
-- keeps working, so this file schedules nothing and re-runs cleanly. Changing the
-- return type would have required a DROP, and a DROP would have taken the cron
-- job's body out from under it.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.expire_overdue_podcast_pledges()
RETURNS TABLE(expired_count BIGINT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_expired_ids UUID[];
  v_pledge_id UUID;
BEGIN
  -- One statement captures the ids so the events below need no second select,
  -- and so the set the events describe is exactly the set that moved.
  --
  -- status = 'confirmed' is asserted as well as the conditional leg. The old
  -- version matched on the leg alone, which under the pair CHECK could only ever
  -- select confirmed rows anyway; saying it out loud keeps this writer's output
  -- closed over the admitted set even if some future pair is added with one of
  -- these conditional values.
  --
  -- latest_error_message is cleared, preserving the original behaviour, and the
  -- consequence is now larger than it was: a swept 'failed' pledge loses the
  -- human string that explained its decline. That is deliberate. The row's
  -- CURRENT error after a lapse is nothing, the pledge was not charged, and the
  -- decline history stays in podcast_pledge_events where later_charge_failed
  -- recorded it.
  WITH updated AS (
    UPDATE public.podcast_pledges p
       SET status = 'expired',
           conditional_status = 'expired',
           latest_error_message = NULL,
           updated_at = v_now
     WHERE p.expires_at < v_now
       AND p.status = 'confirmed'
       AND p.conditional_status IN ('active', 'scheduled_for_charge', 'failed')
    RETURNING p.id
  )
  SELECT COALESCE(array_agg(id), ARRAY[]::UUID[]) INTO v_expired_ids FROM updated;

  IF array_length(v_expired_ids, 1) > 0 THEN
    -- One event per pledge so the backer's timeline shows the transition. Silent
    -- in the sense the original meant: no Stripe call and no synchronous email.
    -- The expiry NOTICE is not sent from here and never could be -- content is
    -- rendered in the Next app (D10) -- it is a dormant outbox row enqueued at
    -- affirmation whose next_attempt_at is this moment, so it sends itself.
    INSERT INTO public.podcast_pledge_events (
      pledge_id,
      event_type,
      description,
      actor_type,
      actor_id,
      payload
    )
    SELECT
      id,
      'later_charge_expired',
      'Later charge expired. The episode did not ship within the conditional window.',
      'system',
      NULL,
      jsonb_build_object('expired_at', v_now, 'both_axes_written', true)
    FROM unnest(v_expired_ids) AS id;

    -- Call off the dormant renewal reminders, which now describe a window that
    -- has closed. The expiry notice SURVIVES this call, and the reason is
    -- structural rather than incidental: cancel_pending_pledge_reminders exempts
    -- the expiry notice whenever the pledge's status IS 'expired', and the UPDATE
    -- above has already written that status.
    --
    -- SO THE ORDER IS LOAD-BEARING. Calling the canceller before the status write
    -- would suppress the one email this sweep makes true. An earlier revision of
    -- both functions rested that property on the notice being dated at or after
    -- expires_at instead, which quietly made it Track C's scheduling margin to get
    -- right: an expiry notice dated an hour early would have been cancelled here.
    --
    -- A LOOP because the function is keyed by pledge, and it is the honest cost
    -- of having ONE implementation that three callers share rather than a
    -- set-based copy here that could drift from it. The sweep is daily and its
    -- set is small.
    FOREACH v_pledge_id IN ARRAY v_expired_ids LOOP
      PERFORM public.cancel_pending_pledge_reminders(
        v_pledge_id,
        'the pledge window closed before the episode shipped'
      );
    END LOOP;
  END IF;

  RETURN QUERY SELECT COALESCE(array_length(v_expired_ids, 1), 0)::BIGINT;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_overdue_podcast_pledges() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_overdue_podcast_pledges() TO service_role;

COMMENT ON FUNCTION public.expire_overdue_podcast_pledges() IS
  'The daily lapse sweep. Moves BOTH axes to ''expired'' for confirmed pledges '
  'past expires_at whose conditional leg is active, scheduled_for_charge or '
  'failed, writes one later_charge_expired event each, and calls '
  'cancel_pending_pledge_reminders to retire their dormant renewal reminders. THE '
  'EXPIRY NOTICE SURVIVES AND SENDS ITSELF, because that function exempts it '
  'whenever the pledge''s status is ''expired'' and this one writes that status '
  'FIRST -- the ordering inside the body is load-bearing. ''charging'' is NOT swept: a '
  'charge in flight must never be expired out from under Stripe, and a stuck one '
  'is surfaced by pledge_stale_charge_reservations for a human. This is a '
  'DISPLAY RECONCILER and not the deadline''s authority -- it runs once a day, so '
  'claim_pledge_for_charge checks expires_at itself where money moves. Its event '
  'description no longer contains an em dash (R8); rows written before this '
  'migration keep theirs, because podcast_pledge_events is append-only, and the '
  'dashboard render-maps that historical string.';
