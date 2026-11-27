-- Add B-tree index on LOWER(name) for efficient case-insensitive duplicate checking
-- This complements the existing trigram index which is optimized for similarity searches
CREATE INDEX IF NOT EXISTS idx_podcasts_name_lower 
ON public.podcasts (LOWER(name));

COMMENT ON INDEX idx_podcasts_name_lower IS 'B-tree index for efficient case-insensitive exact name lookups and duplicate detection';

