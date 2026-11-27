-- Migration: Retire every remaining reserved_profiles reader (Phase 8 — code + 7 RPCs)
--
-- After this migration, no public function references reserved_profiles in its body.
-- That clears the gate for DROP TABLE reserved_profiles in the next migration.
--
-- Temporary exception (intentional, handled in the drop migration):
--   pages/api/v2/profiles/research/[profileId].ts — bridge read left in place.
--
-- Functions rewritten here (all read reserved_profiles in their current prosrc):
--   1. call_nomination_signature_notifications
--      Trigger: AFTER INSERT on nomination_signatures
--      Was: reads rp for nominee first_name/last_name in notification payload
--      Now: reads profiles (rp rows were merged with profile_type='reserved')
--
--   2. call_podcast_nomination_votes_notifier
--      Trigger: AFTER INSERT on podcast_nomination_votes (legacy table)
--      Was: profiles first, then rp fallback for nominee metadata
--      Now: profiles only (rp rows are in profiles — no fallback needed)
--
--   3. call_kol_moments_slack_notifier
--      Trigger: AFTER INSERT on kol_moments
--      Was: profiles first, then rp fallback for KOL name
--      Now: profiles only
--
--   4. call_kol_moments_email_sender_webhook
--      Trigger: AFTER UPDATE on kol_moments
--      Was: profiles first, then rp fallback for KOL data jsonb
--      Now: profiles only
--
--   5. get_user_list
--      STABLE RPC (no trigger)
--      Was: LEFT JOIN profiles + LEFT JOIN reserved_profiles for name/image/bio/follower_count
--      Now: LEFT JOIN profiles only (profiles.x_follower_count covers the value)
--
--   6. get_user_by_x_handle
--      STABLE RPC (no trigger)
--      Was: UNION ALL profiles + reserved_profiles (with NOT EXISTS guard)
--      Now: profiles only
--
--   7. send_share_reminder_batch
--      SECURITY DEFINER RPC (no trigger)
--      Was: LEFT JOIN reserved_profiles rp ON rp.x_handle = ns.x_handle for guest_name
--      Now: LEFT JOIN profiles pr ON pr.x_handle = ns.x_handle for guest_name

-- ============================================================================
-- 1. call_nomination_signature_notifications
--    Trigger attachment: nomination_signatures_notification_hook
--    AFTER INSERT on nomination_signatures
--    SECURITY DEFINER
--    GRANTs: public, postgres, anon, authenticated, service_role (EXECUTE)
--
--    Change: reserved_profiles lookup for nominee first_name/last_name
--            → profiles lookup (defensive LOWER(TRIM) on both sides)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.call_nomination_signature_notifications()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
AS $function$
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

  -- Nominee data: profiles is the single source of truth for all handle rows
  -- (speaker profiles were consolidated here with profile_type='reserved').
  SELECT jsonb_build_object(
    'x_handle', NEW.x_handle,
    'first_name', pr.first_name,
    'last_name', pr.last_name
  ) INTO nominee_data
  FROM profiles pr
  WHERE LOWER(TRIM(LEADING '@' FROM pr.x_handle)) = normalized_handle
  LIMIT 1;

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
$function$;

GRANT EXECUTE ON FUNCTION public.call_nomination_signature_notifications() TO anon, authenticated, service_role;

-- ============================================================================
-- 2. call_podcast_nomination_votes_notifier
--    Trigger attachment: podcast_nomination_votes_notifier_trigger
--    AFTER INSERT on podcast_nomination_votes (legacy table)
--    SECURITY DEFINER
--    GRANTs: public, postgres, anon, authenticated, service_role (EXECUTE)
--
--    Change: "profiles first, then reserved_profiles fallback" for nominee
--            → profiles only (rp rows are in profiles)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.call_podcast_nomination_votes_notifier()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
AS $function$
DECLARE
  vote_data jsonb;
  podcast_data jsonb;
  voter_profile jsonb;
  nominee_profile jsonb;
  vote_count integer;
  project_id text;
  environment text;
BEGIN
  -- Only process INSERT operations (new votes)
  IF TG_OP != 'INSERT' THEN
    RETURN NEW;
  END IF;

  -- Get vote data (now includes podcast_id and x_handle directly)
  SELECT jsonb_build_object(
    'id', NEW.id,
    'podcast_id', NEW.podcast_id,
    'x_handle', NEW.x_handle,
    'source', NEW.source,
    'content_url', NEW.content_url,
    'comment', NEW.comment,
    'created_at', NEW.created_at
  ) INTO vote_data;

  -- Get podcast data
  SELECT jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'slug', p.slug,
    'image_url', p.image_url
  ) INTO podcast_data
  FROM public.podcasts p
  WHERE p.id = NEW.podcast_id;

  -- Get voter profile data
  SELECT jsonb_build_object(
    'id', pr.id,
    'first_name', pr.first_name,
    'last_name', pr.last_name,
    'x_handle', pr.x_handle,
    'email', pr.email,
    'image_url', pr.image_url
  ) INTO voter_profile
  FROM public.profiles pr
  WHERE pr.id = NEW.voter_id;

  -- Get nominee profile data from profiles only (profiles is the single
  -- source of truth for all handle rows, including speaker profiles).
  SELECT jsonb_build_object(
    'first_name', pr.first_name,
    'last_name', pr.last_name,
    'x_handle', pr.x_handle,
    'bio', pr.bio,
    'image_url', pr.image_url
  ) INTO nominee_profile
  FROM public.profiles pr
  WHERE pr.x_handle = NEW.x_handle
  LIMIT 1;

  -- Get current vote count for this nomination (podcast_id + x_handle combination)
  SELECT COUNT(*) INTO vote_count
  FROM public.podcast_nomination_votes pnv
  WHERE pnv.podcast_id = NEW.podcast_id
    AND pnv.x_handle = NEW.x_handle;

  -- Get project_id from app_configs
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  -- Get environment from app_configs
  SELECT c.value INTO environment
  FROM app_configs c
  WHERE c.key = 'environment';

  -- Default to 'development' if not configured
  IF environment IS NULL THEN
    environment := 'development';
  END IF;

  -- Call the Edge function to send Slack and email notification
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/podcast-nomination-votes-notifier', project_id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object(
      'type', TG_OP,
      'table', TG_TABLE_NAME,
      'schema', TG_TABLE_SCHEMA,
      'vote_data', vote_data,
      'podcast_data', podcast_data,
      'voter_profile', voter_profile,
      'nominee_profile', nominee_profile,
      'vote_count', vote_count,
      'environment', environment,
      'source', NEW.source
    )
  );

  RETURN NEW;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.call_podcast_nomination_votes_notifier() TO anon, authenticated, service_role;

-- ============================================================================
-- 3. call_kol_moments_slack_notifier
--    Trigger attachment: kol_moments_slack_notifier_insert
--    AFTER INSERT on kol_moments
--    SECURITY DEFINER
--    GRANTs: public, postgres, anon, authenticated, service_role (EXECUTE)
--
--    Change: "profiles first, then reserved_profiles fallback" for kol_name
--            → profiles only
-- ============================================================================

CREATE OR REPLACE FUNCTION public.call_kol_moments_slack_notifier()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
AS $function$
DECLARE
  profile_data jsonb;
  kol_name text;
  project_id text;
BEGIN
  -- Get profile data (fan who submitted the moment)
  SELECT jsonb_build_object(
    'first_name', p.first_name,
    'last_name', p.last_name,
    'email', p.email
  ) INTO profile_data
  FROM profiles p
  WHERE p.id = NEW.fan_id;

  -- Get KOL name from profiles only (profiles is the single source of
  -- truth for all handle rows, including speaker profiles).
  SELECT CONCAT(p.first_name, ' ', p.last_name) INTO kol_name
  FROM profiles p
  WHERE p.x_handle = NEW.x_handle
  LIMIT 1;

  -- Get project_id from app_configs where key = 'project_id'
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  -- send Slack notification
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/kol-moments-slack-notifier', project_id),
    body := jsonb_build_object(
      'type', TG_OP,
      'table', TG_TABLE_NAME,
      'schema', TG_TABLE_SCHEMA,
      'record', row_to_json(NEW)::jsonb,
      'kol_name', kol_name,
      'profile', profile_data
    )
  );

  RETURN NEW;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.call_kol_moments_slack_notifier() TO anon, authenticated, service_role;

-- ============================================================================
-- 4. call_kol_moments_email_sender_webhook
--    Trigger attachment: kol_moments_approved_email_update
--    AFTER UPDATE on kol_moments
--    SECURITY DEFINER
--    GRANTs: public, postgres, anon, authenticated, service_role (EXECUTE)
--
--    Change: "profiles first, then reserved_profiles fallback" for kol_data jsonb
--            → profiles only
-- ============================================================================

CREATE OR REPLACE FUNCTION public.call_kol_moments_email_sender_webhook()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
AS $function$
DECLARE
  fan_data jsonb;
  kol_data jsonb;
  project_id text;
  environment_value text;
BEGIN
  -- Get fan data
  SELECT jsonb_build_object(
    'first_name', p.first_name,
    'last_name', p.last_name,
    'email', p.email
  ) INTO fan_data
  FROM profiles p
  WHERE p.id = NEW.fan_id;

  -- Get KOL data from profiles only (profiles is the single source of
  -- truth for all handle rows, including speaker profiles).
  SELECT jsonb_build_object(
    'id', p.id,
    'first_name', p.first_name,
    'last_name', p.last_name,
    'x_handle', p.x_handle
  ) INTO kol_data
  FROM profiles p
  WHERE p.x_handle = NEW.x_handle
  LIMIT 1;

  -- Get project_id from app_configs where key = 'project_id'
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  -- Get environment from app_configs where key = 'environment'
  SELECT c.value INTO environment_value
  FROM app_configs c
  WHERE c.key = 'environment';

  -- only send emails for approved moments that were previously pending or rejected
  IF TG_OP = 'UPDATE' AND (OLD.status = 'pending' OR OLD.status = 'rejected') AND NEW.status = 'approved' THEN
    PERFORM net.http_post(
      url := format('https://%s.supabase.co/functions/v1/kol-moments-email-sender', project_id),
      body := jsonb_build_object(
        'type', TG_OP,
        'table', TG_TABLE_NAME,
        'schema', TG_TABLE_SCHEMA,
        'record', row_to_json(NEW)::jsonb,
        'fan_data', fan_data,
        'kol_data', kol_data,
        'environment', environment_value
      )
    );
  END IF;

  RETURN NEW;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.call_kol_moments_email_sender_webhook() TO anon, authenticated, service_role;

-- ============================================================================
-- 5. get_user_list
--    No trigger. STABLE RPC.
--    GRANTs: public, postgres, anon, authenticated, service_role (EXECUTE)
--
--    Change: LEFT JOIN reserved_profiles rp removed; COALESCE(p.col, rp.col)
--            → p.col directly. Also x_follower_count now comes from profiles
--            (migrated from rp during the consolidation).
--    Output shape: identical (same column names + types).
-- ============================================================================

DROP FUNCTION IF EXISTS public.get_user_list(text, integer, integer, integer);

CREATE OR REPLACE FUNCTION public.get_user_list(
  sort_by text DEFAULT 'votes_count'::text,
  period_days integer DEFAULT NULL::integer,
  items_per_page integer DEFAULT 10,
  current_page integer DEFAULT 1
)
RETURNS TABLE(
  x_handle character varying,
  first_name character varying,
  last_name character varying,
  image_url text,
  bio text,
  created_at timestamp with time zone,
  x_follower_count integer,
  pledge_amount numeric,
  podcasts_count bigint,
  votes_count bigint,
  votes_count_period bigint,
  latest_nomination_date timestamp with time zone
)
LANGUAGE plpgsql
STABLE
AS $function$
DECLARE
  period_start TIMESTAMPTZ;
BEGIN
  -- Calculate period start time (NULL means all time)
  period_start := CASE
    WHEN period_days IS NULL THEN NULL
    ELSE NOW() - (period_days || ' days')::INTERVAL
  END;

  RETURN QUERY
  WITH
  -- Total votes aggregation (all time)
  total_votes_agg AS (
    SELECT
      pnv.x_handle,
      COUNT(*) as total_votes,
      COUNT(DISTINCT pnv.podcast_id) as total_podcasts,
      MAX(pnv.created_at) as latest_nomination_date
    FROM podcast_nomination_votes pnv
    GROUP BY pnv.x_handle
  ),
  -- Period votes aggregation (only runs when period_start is set, uses composite index)
  -- When period_start IS NULL, this CTE returns 0 rows and we use total values instead
  period_votes_agg AS (
    SELECT
      pnv.x_handle,
      COUNT(*) as period_votes
    FROM podcast_nomination_votes pnv
    WHERE period_start IS NOT NULL AND pnv.created_at >= period_start
    GROUP BY pnv.x_handle
  ),
  user_profiles AS (
    -- Get profile information from profiles only (single source of truth
    -- for all handle rows, including speaker profiles with profile_type='reserved').
    SELECT
      tv.x_handle,
      tv.total_votes,
      tv.total_podcasts,
      tv.latest_nomination_date,
      -- If period_start is NULL, use total votes; otherwise use period votes
      CASE
        WHEN period_start IS NULL THEN tv.total_votes
        ELSE COALESCE(pv.period_votes, 0)
      END as period_votes,
      p.first_name::VARCHAR as first_name,
      p.last_name::VARCHAR as last_name,
      p.image_url as image_url,
      p.bio as bio,
      p.created_at,
      COALESCE(p.x_follower_count, 0) as x_follower_count
    FROM total_votes_agg tv
    LEFT JOIN period_votes_agg pv ON pv.x_handle = tv.x_handle
    LEFT JOIN profiles p ON p.x_handle = tv.x_handle
    -- Ensure we have at least basic profile data
    WHERE p.x_handle IS NOT NULL
  ),
  user_metrics AS (
    -- Add petition pledge amounts
    SELECT
      up.*,
      COALESCE(petition_metrics.pledge_amt, 0)::NUMERIC as pledge_amount
    FROM user_profiles up
    LEFT JOIN LATERAL (
      -- Get petition-related metrics for this user
      SELECT
        SUM(pet.current_amount) as pledge_amt
      FROM petitions pet
      INNER JOIN petition_speakers ps ON pet.id = ps.petition_id
      WHERE ps.x_handle = up.x_handle
        AND pet.deleted_at IS NULL
    ) petition_metrics ON true
  )
  -- Final selection with dynamic sorting
  SELECT
    um.x_handle::VARCHAR,
    um.first_name::VARCHAR,
    um.last_name::VARCHAR,
    um.image_url,
    um.bio,
    um.created_at,
    um.x_follower_count,
    um.pledge_amount,
    um.total_podcasts::BIGINT as podcasts_count,
    um.total_votes::BIGINT as votes_count,
    um.period_votes::BIGINT as votes_count_period,
    um.latest_nomination_date
  FROM user_metrics um
  ORDER BY
    CASE
      WHEN sort_by = 'votes_count' THEN um.total_votes::NUMERIC
      WHEN sort_by = 'votes_count_period' THEN um.period_votes::NUMERIC
      WHEN sort_by = 'popularity' THEN um.x_follower_count::NUMERIC
      ELSE 0
    END DESC,
    -- Secondary sort by total votes for consistent ordering
    um.total_votes DESC,
    um.x_handle ASC
  LIMIT items_per_page
  OFFSET (current_page - 1) * items_per_page;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_user_list(text, integer, integer, integer) TO anon, authenticated, service_role;

-- ============================================================================
-- 6. get_user_by_x_handle
--    No trigger. STABLE RPC.
--    GRANTs: public, postgres, anon, authenticated, service_role (EXECUTE)
--
--    Change: UNION ALL with reserved_profiles branch removed; profiles only.
--    Output shape: identical.
--    Note: the old function returned 0 for x_follower_count from the profiles
--    branch. profiles.x_follower_count is now populated (migrated from rp),
--    so we return the real value instead of the hardcoded 0.
-- ============================================================================

DROP FUNCTION IF EXISTS public.get_user_by_x_handle(text);

CREATE OR REPLACE FUNCTION public.get_user_by_x_handle(p_x_handle text)
RETURNS TABLE(
  x_handle character varying,
  first_name character varying,
  last_name character varying,
  image_url text,
  bio text,
  created_at timestamp with time zone,
  x_follower_count integer,
  total_pledge_amount numeric,
  total_podcasts_count bigint,
  total_votes_count bigint,
  latest_nomination_date timestamp with time zone
)
LANGUAGE plpgsql
STABLE
AS $function$
DECLARE
  formatted_handle TEXT;
BEGIN
  -- Normalize the x_handle format (ensure it starts with @)
  formatted_handle := CASE
    WHEN p_x_handle LIKE '@%' THEN p_x_handle
    ELSE '@' || p_x_handle
  END;

  RETURN QUERY
  WITH user_profile AS (
    -- Get profile from profiles only (single source of truth for all handle
    -- rows, including speaker profiles with profile_type='reserved').
    SELECT
      p.x_handle,
      p.first_name::VARCHAR as first_name,
      p.last_name::VARCHAR as last_name,
      p.image_url,
      p.bio,
      p.created_at,
      COALESCE(p.x_follower_count, 0) as x_follower_count
    FROM profiles p
    WHERE p.x_handle = formatted_handle
    LIMIT 1
  ),
  nominated_user AS (
    -- Get nomination data for the specific x_handle (using merged table)
    -- along with their latest nomination date
    SELECT
      pnv.x_handle,
      MAX(pnv.created_at) as latest_nomination_date
    FROM podcast_nomination_votes pnv
    WHERE pnv.x_handle = formatted_handle
    GROUP BY pnv.x_handle
  ),
  user_with_nominations AS (
    -- Combine profile data with nomination data
    SELECT
      up.x_handle,
      up.first_name,
      up.last_name,
      up.image_url,
      up.bio,
      up.created_at,
      up.x_follower_count,
      nu.latest_nomination_date
    FROM user_profile up
    LEFT JOIN nominated_user nu ON nu.x_handle = up.x_handle
  ),
  user_metrics AS (
    -- Get activity metrics for the user using get_user_activity_metrics
    SELECT
      uwn.*,
      COALESCE(metrics.total_pledge_amount, 0) as total_pledge_amount,
      COALESCE(metrics.total_podcasts_count, 0) as total_podcasts_count,
      COALESCE(metrics.total_votes_count, 0) as total_votes_count
    FROM user_with_nominations uwn
    LEFT JOIN LATERAL (
      SELECT * FROM get_user_activity_metrics(ARRAY[uwn.x_handle])
    ) metrics ON true
  )
  -- Final selection
  SELECT
    um.x_handle::VARCHAR,
    um.first_name::VARCHAR,
    um.last_name::VARCHAR,
    um.image_url,
    um.bio,
    um.created_at,
    um.x_follower_count,
    um.total_pledge_amount,
    um.total_podcasts_count,
    um.total_votes_count,
    um.latest_nomination_date
  FROM user_metrics um;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_user_by_x_handle(text) TO anon, authenticated, service_role;

-- ============================================================================
-- 7. send_share_reminder_batch
--    No trigger. SECURITY DEFINER RPC (search_path = 'public').
--    GRANTs: postgres, service_role only (EXECUTE)
--
--    Change: LEFT JOIN reserved_profiles rp ON rp.x_handle = ns.x_handle
--            → LEFT JOIN profiles pr ON pr.x_handle = ns.x_handle
--            COALESCE(rp.first_name, rp.name, ...) → COALESCE(pr.first_name, ...)
--    Note: reserved_profiles had a 'name' column; profiles does not — we use
--          first_name (same data, migrated during consolidation).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.send_share_reminder_batch()
RETURNS TABLE(sent_count bigint, suppressed_count bigint, failed_count bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
      -- Guest name from profiles (single source of truth for all handle rows,
      -- including speaker profiles with profile_type='reserved').
      COALESCE(pr.first_name, REPLACE(ns.x_handle, '@', '')) AS guest_name,
      ns.x_handle AS guest_handle,
      sig_counts.sig_count AS current_votes,
      pnm.nomination_status
    FROM nomination_signatures ns
    JOIN podcasts p ON p.id = ns.podcast_id
    LEFT JOIN profiles pr ON pr.x_handle = ns.x_handle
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
$function$;

GRANT EXECUTE ON FUNCTION public.send_share_reminder_batch() TO service_role;
