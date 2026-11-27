-- Migration: Notifications v1 — indexes
-- Three indexes on public.notifications to support the /notifications list
-- endpoint, the unread badge count, and dedupe of milestone rows under
-- concurrent inserts.
--
-- Not using CONCURRENTLY because Supabase CI wraps migrations in a
-- transaction (see 20260416030000_add_podcasts_seed_signal_partial_index.sql
-- for the same constraint). public.notifications is small (~one row per
-- user per signed nomination), so a brief DDL lock during creation is fine.

CREATE INDEX IF NOT EXISTS notifications_to_created_at_idx
  ON public.notifications ("to", created_at DESC);

CREATE INDEX IF NOT EXISTS notifications_to_unread_idx
  ON public.notifications ("to")
  WHERE read = false;

CREATE UNIQUE INDEX IF NOT EXISTS notifications_milestone_unique
  ON public.notifications (
    "to",
    (metadata->>'podcast_id'),
    (metadata->>'x_handle'),
    (metadata->>'threshold')
  )
  WHERE type = 'NOMINATION_MILESTONE';
