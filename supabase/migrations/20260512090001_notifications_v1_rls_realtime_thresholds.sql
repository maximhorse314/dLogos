-- Migration: Notifications v1 — RLS, realtime, thresholds seed.

-- 1. RLS policies on public.notifications.
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notifications_select_self ON public.notifications;
CREATE POLICY notifications_select_self ON public.notifications
  FOR SELECT TO authenticated
  USING ("to" = (SELECT auth.uid()));

DROP POLICY IF EXISTS notifications_update_self ON public.notifications;
CREATE POLICY notifications_update_self ON public.notifications
  FOR UPDATE TO authenticated
  USING ("to" = (SELECT auth.uid()))
  WITH CHECK ("to" = (SELECT auth.uid()));

-- 2. Realtime publication + replica identity.
-- Idempotent: skip if already a member of the publication.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;

ALTER TABLE public.notifications REPLICA IDENTITY FULL;

-- 3. Seed admin-editable milestone thresholds. Stored as text holding JSON
-- so admins can edit via a generic app_configs editor without a code deploy.
INSERT INTO public.app_configs (key, value)
VALUES (
  'nomination_milestone_thresholds',
  '[5,10,15,20,30,40,50,75,100,1000]'
)
ON CONFLICT (key) DO NOTHING;
