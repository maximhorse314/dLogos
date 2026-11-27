-- Drop the dead notification triggers and the email_sending_job cron.
--
-- Each trigger below calls an edge function through pg_net (net.http_post). pg_net keeps every
-- response in net._http_response, and its TTL delete took 17.6% of database time. Side effects
-- (Slack, email, in-app, enrichment) move off database triggers to services and ops-runner
-- (supabase/functions/README.md).
--
-- Nothing served writes these tables any more: petitions, petition_signatures, podcast_moments,
-- kol_moments, campaign_signatures and podcast_nomination_votes have no writer in app/,
-- services/, ops-runner/ or the /admin routes; podcast_nomination_media was renamed to
-- podcast_embedded_media (deprecated). The speaker og:image is the server-drawn share card
-- `speaker.default`; nothing reads profiles.seo_image_url.
--
-- email_sending_job drains pgmq `email_queue`, which only petitions-schedule-trigger and
-- petitions-sign-trigger fill; both lose their only caller here.
--
-- The trigger functions stay, by decision: this migration drops triggers only.

DROP TRIGGER IF EXISTS petitions_schedule_hook ON public.petitions;

DROP TRIGGER IF EXISTS petitions_sign_hook ON public.petition_signatures;
DROP TRIGGER IF EXISTS signatures_slack_notifier_insert ON public.petition_signatures;
DROP TRIGGER IF EXISTS signatures_slack_notifier_update ON public.petition_signatures;
DROP TRIGGER IF EXISTS signatures_email_send_hook ON public.petition_signatures;

DROP TRIGGER IF EXISTS podcast_moments_slack_notifier_insert ON public.podcast_moments;
DROP TRIGGER IF EXISTS podcast_moments_approved_email_update ON public.podcast_moments;

DROP TRIGGER IF EXISTS kol_moments_slack_notifier_insert ON public.kol_moments;
DROP TRIGGER IF EXISTS kol_moments_approved_email_update ON public.kol_moments;

DROP TRIGGER IF EXISTS campaign_signatures_email_send_hook ON public.campaign_signatures;

-- 20251217180633 renames podcast_nomination_media to podcast_embedded_media. Where
-- 20260116000004 ran before the rename, the trigger moved with the table, so drop it from both.
-- DROP TRIGGER IF EXISTS still fails on a missing table (42P01), hence the guard.
DO $$
BEGIN
  IF to_regclass('public.podcast_nomination_media') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS nomination_media_notification_hook ON public.podcast_nomination_media;
  END IF;
END $$;
DROP TRIGGER IF EXISTS nomination_media_notification_hook ON public.podcast_embedded_media;

DROP TRIGGER IF EXISTS nomination_votes_image_generator_trigger ON public.podcast_nomination_votes;

DROP TRIGGER IF EXISTS trigger_speaker_seo_image_for_profiles ON public.profiles;

-- cron.unschedule raises when the job is missing, so the guard stays.
SELECT cron.unschedule('email_sending_job')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'email_sending_job');
