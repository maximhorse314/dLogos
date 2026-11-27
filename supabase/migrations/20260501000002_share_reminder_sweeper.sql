-- BLD-1556: Share reminder sweeper
-- Finds signatures eligible for 48hr share reminder, calls edge function to send.
-- Runs every 2 hours via pg_cron. Window is 46-50hr to match cron interval.

CREATE EXTENSION IF NOT EXISTS pg_cron;

-- ============================================================================
-- Function: find and send share reminders in one shot
-- ============================================================================
CREATE OR REPLACE FUNCTION public.send_share_reminder_batch()
RETURNS TABLE(sent_count BIGINT, suppressed_count BIGINT, failed_count BIGINT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_project_id TEXT;
  v_environment TEXT;
  v_now TIMESTAMPTZ := NOW();
  -- 46-50hr window. Wider than cron interval (2hr) to catch any stragglers.
  v_window_start TIMESTAMPTZ := v_now - INTERVAL '50 hours';
  v_window_end TIMESTAMPTZ := v_now - INTERVAL '46 hours';
  v_sent BIGINT := 0;
  v_suppressed BIGINT := 0;
  v_failed BIGINT := 0;
  v_batch_limit INT := 50; -- cap per run to avoid edge function timeouts
  rec RECORD;
BEGIN
  -- Get config
  SELECT value INTO v_project_id FROM app_configs WHERE key = 'project_id';
  SELECT value INTO v_environment FROM app_configs WHERE key = 'environment';

  IF v_project_id IS NULL OR v_project_id = '' THEN
    RAISE WARNING 'project_id not found in app_configs, skipping share reminders';
    RETURN QUERY SELECT 0::BIGINT, 0::BIGINT, 0::BIGINT;
    RETURN;
  END IF;

  v_environment := COALESCE(v_environment, 'production');

  -- ======================================
  -- Nomination signatures
  -- ======================================
  FOR rec IN
    SELECT
      ns.id AS signature_id,
      'nomination' AS sig_type,
      ns.first_name,
      ns.email,
      ns.invite_code,
      ns.x_handle,
      ns.podcast_id,
      p.name AS podcast_name,
      p.slug AS podcast_slug,
      COALESCE(rp.first_name, rp.name, REPLACE(ns.x_handle, '@', '')) AS guest_name,
      ns.x_handle AS guest_handle,
      sig_counts.sig_count AS current_votes,
      pnm.nomination_status
    FROM nomination_signatures ns
    JOIN podcasts p ON p.id = ns.podcast_id
    LEFT JOIN reserved_profiles rp ON rp.x_handle = ns.x_handle
    LEFT JOIN podcast_nomination_metadata pnm
      ON pnm.podcast_id = ns.podcast_id AND pnm.x_handle = ns.x_handle
    LEFT JOIN share_reminder_emails sre
      ON sre.signature_id = ns.id AND sre.signature_type = 'nomination'
    -- Aggregate signature count for this nomination
    CROSS JOIN LATERAL (
      SELECT COUNT(*) AS sig_count
      FROM nomination_signatures ns2
      WHERE ns2.podcast_id = ns.podcast_id AND ns2.x_handle = ns.x_handle
    ) sig_counts
    WHERE ns.created_at BETWEEN v_window_start AND v_window_end
      AND ns.email IS NOT NULL AND ns.email != ''
      AND sre.id IS NULL -- not already reminded
    ORDER BY ns.created_at
    LIMIT v_batch_limit
  LOOP
    -- Suppress if nomination already scheduled/appeared
    IF rec.nomination_status IN ('scheduled', 'appeared') THEN
      INSERT INTO share_reminder_emails (signature_id, signature_type, email, status, suppression_reason)
      VALUES (rec.signature_id, 'nomination', rec.email, 'suppressed', 'nomination_' || rec.nomination_status);
      v_suppressed := v_suppressed + 1;
      CONTINUE;
    END IF;

    -- Send via edge function
    BEGIN
      PERFORM net.http_post(
        url := format('https://%s.supabase.co/functions/v1/share-reminder-email-sender', v_project_id),
        headers := '{"Content-Type": "application/json"}'::jsonb,
        body := jsonb_build_object(
          'signature_id', rec.signature_id,
          'signature_type', 'nomination',
          'email', rec.email,
          'first_name', rec.first_name,
          'guest_name', rec.guest_name,
          'guest_handle', rec.guest_handle,
          'podcast_name', rec.podcast_name,
          'podcast_slug', rec.podcast_slug,
          'podcast_id', rec.podcast_id,
          'x_handle', rec.x_handle,
          'invite_code', rec.invite_code,
          'current_votes', rec.current_votes,
          'environment', v_environment
        )
      );
      v_sent := v_sent + 1;
    EXCEPTION WHEN OTHERS THEN
      -- Log failure but don't block the batch
      INSERT INTO share_reminder_emails (signature_id, signature_type, email, status, suppression_reason)
      VALUES (rec.signature_id, 'nomination', rec.email, 'failed', SQLERRM);
      v_failed := v_failed + 1;
    END;
  END LOOP;

  -- ======================================
  -- Campaign signatures
  -- ======================================
  FOR rec IN
    SELECT
      cs.id AS signature_id,
      'campaign' AS sig_type,
      cs.first_name,
      cs.email,
      cs.invite_code,
      c.title AS campaign_name,
      c.slug AS campaign_slug,
      c.status AS campaign_status,
      c.signature_goal,
      sig_counts.sig_count AS current_votes
    FROM campaign_signatures cs
    JOIN campaigns c ON c.id = cs.campaign_id
    LEFT JOIN share_reminder_emails sre
      ON sre.signature_id = cs.id AND sre.signature_type = 'campaign'
    CROSS JOIN LATERAL (
      SELECT COUNT(*) AS sig_count
      FROM campaign_signatures cs2
      WHERE cs2.campaign_id = cs.campaign_id
    ) sig_counts
    WHERE cs.created_at BETWEEN v_window_start AND v_window_end
      AND cs.email IS NOT NULL AND cs.email != ''
      AND sre.id IS NULL
      AND c.deleted_at IS NULL
    ORDER BY cs.created_at
    LIMIT v_batch_limit
  LOOP
    -- Suppress if campaign completed/paused/archived or hit goal
    IF rec.campaign_status IN ('completed', 'paused', 'archived') THEN
      INSERT INTO share_reminder_emails (signature_id, signature_type, email, status, suppression_reason)
      VALUES (rec.signature_id, 'campaign', rec.email, 'suppressed', 'campaign_' || rec.campaign_status);
      v_suppressed := v_suppressed + 1;
      CONTINUE;
    END IF;

    IF rec.signature_goal IS NOT NULL AND rec.current_votes >= rec.signature_goal THEN
      INSERT INTO share_reminder_emails (signature_id, signature_type, email, status, suppression_reason)
      VALUES (rec.signature_id, 'campaign', rec.email, 'suppressed', 'goal_reached');
      v_suppressed := v_suppressed + 1;
      CONTINUE;
    END IF;

    -- Send via edge function
    BEGIN
      PERFORM net.http_post(
        url := format('https://%s.supabase.co/functions/v1/share-reminder-email-sender', v_project_id),
        headers := '{"Content-Type": "application/json"}'::jsonb,
        body := jsonb_build_object(
          'signature_id', rec.signature_id,
          'signature_type', 'campaign',
          'email', rec.email,
          'first_name', rec.first_name,
          'campaign_name', rec.campaign_name,
          'campaign_slug', rec.campaign_slug,
          'invite_code', rec.invite_code,
          'current_votes', rec.current_votes,
          'environment', v_environment
        )
      );
      v_sent := v_sent + 1;
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO share_reminder_emails (signature_id, signature_type, email, status, suppression_reason)
      VALUES (rec.signature_id, 'campaign', rec.email, 'failed', SQLERRM);
      v_failed := v_failed + 1;
    END;
  END LOOP;

  RETURN QUERY SELECT v_sent, v_suppressed, v_failed;
END;
$$;

-- Only service_role can run this
REVOKE ALL ON FUNCTION public.send_share_reminder_batch() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_share_reminder_batch() TO service_role;

-- Schedule: every 2 hours. Idempotent via cron.schedule upsert by jobname.
SELECT cron.schedule(
  'share_reminder_sweeper',
  '15 */2 * * *',
  $cron$
  SELECT public.send_share_reminder_batch();
  $cron$
);
