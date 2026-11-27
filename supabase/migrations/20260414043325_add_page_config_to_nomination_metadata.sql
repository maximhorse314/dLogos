-- Add page_config column to podcast_nomination_metadata table
-- Stores per-nomination page layout config (section order + visibility).
-- NULL means "use default layout" — no data migration needed for existing rows.

ALTER TABLE public.podcast_nomination_metadata
  ADD COLUMN IF NOT EXISTS page_config JSONB DEFAULT NULL;

COMMENT ON COLUMN public.podcast_nomination_metadata.page_config IS
'Per-nomination page layout config. Shape: { sections: [{ id, visible, order }] }. NULL means use default layout.';
