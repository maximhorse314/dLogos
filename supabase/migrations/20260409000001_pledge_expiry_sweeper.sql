-- ============================================================================
-- Phase 2: silent pledge expiry sweeper.
--
-- When a pledge's 90-day conditional window closes without the episode
-- shipping, we need to:
--   1. Flip conditional_status from 'active'/'scheduled_for_charge' to 'expired'
--   2. Emit a later_charge_expired event for the timeline
--
-- No money moves — the send_now portion was already captured and disbursed
-- independently (the Phase 3 disbursement track handles that), and the
-- send_later portion was only ever a saved payment method; nothing to
-- refund. This sweep is pure state transition.
--
-- Runs daily at 13:00 UTC via pg_cron. The schedule is deliberately off-peak
-- so it doesn't contend with real-time webhook load during the fan's evening.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.expire_overdue_podcast_pledges()
RETURNS TABLE(expired_count BIGINT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_expired_ids UUID[];
BEGIN
  -- 1. Flip conditional_status on every pledge whose expires_at has passed
  --    and whose conditional leg is still alive. We capture the affected IDs
  --    in one shot so we can emit one event per pledge without a second
  --    select.
  WITH updated AS (
    UPDATE public.podcast_pledges
    SET
      conditional_status = 'expired',
      latest_error_message = NULL,
      updated_at = v_now
    WHERE expires_at < v_now
      AND conditional_status IN ('active', 'scheduled_for_charge')
    RETURNING id
  )
  SELECT COALESCE(array_agg(id), ARRAY[]::UUID[]) INTO v_expired_ids FROM updated;

  -- 2. Emit a later_charge_expired event per pledge so the backer timeline on
  --    /pledges shows the transition. Silent — no email, no webhook, no
  --    Stripe call. The send-now disbursement track is independent and keeps
  --    flowing as normal.
  IF array_length(v_expired_ids, 1) > 0 THEN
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
      'Later charge expired — episode did not ship within the conditional window.',
      'system',
      NULL,
      jsonb_build_object('expired_at', v_now)
    FROM unnest(v_expired_ids) AS id;
  END IF;

  RETURN QUERY SELECT COALESCE(array_length(v_expired_ids, 1), 0)::BIGINT;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_overdue_podcast_pledges() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_overdue_podcast_pledges() TO service_role;

-- ------------------------------------------------------------------
-- Schedule: run every day at 13:00 UTC. Idempotent — cron.schedule
-- upserts by jobname, so re-running this migration is safe.
-- ------------------------------------------------------------------
SELECT cron.schedule(
  'pledge_expiry_sweeper',
  '0 13 * * *',
  $cron$
  SELECT public.expire_overdue_podcast_pledges();
  $cron$
);
