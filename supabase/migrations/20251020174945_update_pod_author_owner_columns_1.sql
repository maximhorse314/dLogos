-- Part 1: Add new columns and create index for backfill
-- This migration is safe and fast (< 10 seconds, no data processing)

-- Step 1: Add new temporary columns with jsonb type
ALTER TABLE public.podcasts
  ADD COLUMN IF NOT EXISTS author_new jsonb,
  ADD COLUMN IF NOT EXISTS owner_new jsonb;

-- Step 2: Create partial index for fast backfill queries
-- Note: Using regular CREATE INDEX (not CONCURRENTLY) since columns are newly added
-- and all NULL, making index creation fast with minimal table locking
CREATE INDEX IF NOT EXISTS idx_podcasts_author_new_null 
  ON public.podcasts (id) 
  WHERE author_new IS NULL;
