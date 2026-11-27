-- Migration: Add 'source' column to podcasts table
-- This migration adds a source field to track how podcasts were added to the platform

BEGIN;

-- Add source column to podcasts table
ALTER TABLE public.podcasts 
ADD COLUMN source TEXT NOT NULL DEFAULT 'external';

-- Add check constraint to ensure valid source values
ALTER TABLE public.podcasts 
ADD CONSTRAINT podcasts_source_check 
CHECK (source IN ('manual', 'external', 'rss', 'api', 'batch_import'));

-- Add comment to the column for documentation
COMMENT ON COLUMN public.podcasts.source IS 'Source of how the podcast was added: manual (admin UI), external (scraped), rss (RSS import), api (external API), batch_import (bulk upload)';

-- Create index for source column for faster filtering
CREATE INDEX idx_podcasts_source ON public.podcasts(source);

-- Update existing podcasts to have 'external' source (since they were imported)
-- This is already handled by the DEFAULT value, but being explicit
UPDATE public.podcasts 
SET source = 'external' 
WHERE source IS NULL;

COMMIT;
