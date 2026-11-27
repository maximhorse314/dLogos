-- Add page_config column to podcasts table
-- Stores per-podcast page layout configuration (section order, visibility, hero sub-section toggles)
-- NULL means "use default layout" — no data migration needed for existing podcasts

ALTER TABLE public.podcasts
  ADD COLUMN IF NOT EXISTS page_config JSONB DEFAULT NULL;
