-- Migration: Notifications v1 — extend signature trigger.
-- Rebased on 20260120000004_fix_nomination_trigger_xhandle_match.sql.
-- Adds (a) sign-confirmation INSERT into public.notifications and
-- (b) a pg_net POST to a new edge function for milestone fan-out.
-- The sign-confirmation INSERT is single-row and cheap; milestone
-- fan-out is async via pg_net so the user's sign POST is not blocked.

CREATE OR REPLACE FUNCTION call_nomination_signature_notifications()
RETURNS TRIGGER AS $$
DECLARE
  project_id text;
  podcast_data jsonb;
  nominee_data jsonb;
  signature_count integer;
  referrer_name text;
  environment text;
  payload jsonb;
  normalized_handle text;

  -- v1 additions:
  recipient_auth_id uuid;
  computed_guest_name text;
  thresholds_arr int[];
BEGIN
  -- Get project_id from app_configs
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  IF project_id IS NULL OR project_id = '' THEN
    RAISE WARNING 'project_id not found in app_configs, skipping notifications';
    RETURN NEW;
  END IF;

  SELECT c.value INTO environment
  FROM app_configs c
  WHERE c.key = 'environment';

  IF environment IS NULL THEN
    environment := 'production';
  END IF;

  -- Podcast data
  SELECT jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'slug', p.slug
  ) INTO podcast_data
  FROM podcasts p
  WHERE p.id = NEW.podcast_id;

  -- Normalize x_handle for comparison
  normalized_handle := LOWER(TRIM(LEADING '@' FROM NEW.x_handle));

  -- Nominee data (from reserved_profiles, normalized handle)
  SELECT jsonb_build_object(
    'x_handle', NEW.x_handle,
    'first_name', xp.first_name,
    'last_name', xp.last_name
  ) INTO nominee_data
  FROM reserved_profiles xp
  WHERE LOWER(TRIM(LEADING '@' FROM xp.x_handle)) = normalized_handle;

  IF nominee_data IS NULL THEN
    nominee_data := jsonb_build_object(
      'x_handle', NEW.x_handle,
      'first_name', NULL,
      'last_name', NULL
    );
  END IF;

  -- Post-insert signature count for this (podcast_id, x_handle)
  SELECT COUNT(*) INTO signature_count
  FROM nomination_signatures ns
  WHERE ns.podcast_id = NEW.podcast_id AND ns.x_handle = NEW.x_handle;

  -- Referrer name
  IF NEW.referrer_code IS NOT NULL THEN
    SELECT CONCAT(ns.first_name, ' ', ns.last_name) INTO referrer_name
    FROM nomination_signatures ns
    WHERE ns.invite_code = NEW.referrer_code
    LIMIT 1;
  END IF;

  -- Payload reused for Slack/email/milestone HTTP calls
  payload := jsonb_build_object(
    'type', TG_OP,
    'table', TG_TABLE_NAME,
    'schema', TG_TABLE_SCHEMA,
    'record', row_to_json(NEW)::jsonb,
    'podcast_data', podcast_data,
    'nominee_data', nominee_data,
    'signature_count', signature_count,
    'referrer_name', referrer_name,
    'environment', environment
  );

  -- Existing: Slack notifier
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/nomination-signatures-slack-notifier', project_id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := payload
  );

  -- Existing: email sender
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/nomination-signatures-email-sender', project_id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := payload
  );

  -- === v1 additions below ===

  -- Map signer_id (profiles.id) -> auth.users.id via profiles.supabase_user_id.
  -- Skip in-app delivery for anonymous (NULL signer_id) or wallet-only
  -- (NULL supabase_user_id) profiles; they continue to receive Slack/email.
  IF NEW.signer_id IS NOT NULL THEN
    SELECT pr.supabase_user_id INTO recipient_auth_id
    FROM profiles pr
    WHERE pr.id = NEW.signer_id;
  END IF;

  computed_guest_name := NULLIF(
    TRIM(CONCAT(
      COALESCE(nominee_data->>'first_name', ''), ' ',
      COALESCE(nominee_data->>'last_name', '')
    )),
    ''
  );

  -- (A) Sign confirmation — single in-app row.
  IF recipient_auth_id IS NOT NULL THEN
    INSERT INTO public.notifications (type, severity, message, metadata, "from", "to")
    VALUES (
      'NOMINATION_SIGNED',
      'LOW',
      NULL,
      jsonb_build_object(
        'podcast_id',   NEW.podcast_id,
        'podcast_slug', podcast_data->>'slug',
        'podcast_name', podcast_data->>'name',
        'x_handle',     normalized_handle,
        'guest_name',   computed_guest_name
      ),
      NULL,                  -- override the from default (auth.uid())
      recipient_auth_id
    );
  END IF;

  -- (B) Milestone fan-out — async via pg_net.
  -- Short-circuit: bail before the JSON parse if signature_count is
  -- nowhere near a configured threshold (default lowest=5, highest=1000).
  -- If admins extend the threshold list above 1000, this literal must be
  -- bumped in a follow-up migration.
  IF signature_count >= 5 AND signature_count <= 1000 THEN
    SELECT array_agg((value)::int) INTO thresholds_arr
    FROM jsonb_array_elements_text(
      COALESCE(
        (SELECT c.value::jsonb FROM app_configs c
           WHERE c.key = 'nomination_milestone_thresholds'),
        '[5,10,15,20,30,40,50,75,100,1000]'::jsonb
      )
    );

    IF signature_count = ANY (thresholds_arr) THEN
      PERFORM net.http_post(
        url     := format(
          'https://%s.supabase.co/functions/v1/nomination-milestone-inapp-fanout',
          project_id),
        headers := '{"Content-Type": "application/json"}'::jsonb,
        body    := jsonb_build_object(
          'podcast_id',      NEW.podcast_id,
          'podcast_slug',    podcast_data->>'slug',
          'podcast_name',    podcast_data->>'name',
          'x_handle',        normalized_handle,
          'guest_name',      computed_guest_name,
          'threshold',       signature_count,
          'signature_count', signature_count,
          'environment',     environment
        )
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

COMMENT ON FUNCTION call_nomination_signature_notifications() IS
  'Trigger function: Slack + email + in-app notifications + milestone fan-out for nomination signatures (v1).';
