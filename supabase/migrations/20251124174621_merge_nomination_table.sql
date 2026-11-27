-- Migration: Merge podcast_nomination into podcast_nomination_votes
-- This migration consolidates the two tables by moving nomination data directly into votes

-- Step 1: Add new columns to podcast_nomination_votes
ALTER TABLE public.podcast_nomination_votes
ADD COLUMN podcast_id uuid,
ADD COLUMN x_handle text,
ADD COLUMN image_url text;

-- Step 2: Migrate data from podcast_nomination to podcast_nomination_votes
UPDATE public.podcast_nomination_votes pnv
SET 
  podcast_id = pn.podcast_id,
  x_handle = pn.x_handle,
  image_url = pn.image_url
FROM public.podcast_nomination pn
WHERE pnv.nomination_id = pn.id;

-- Step 3: Make new columns NOT NULL (after data migration)
ALTER TABLE public.podcast_nomination_votes
ALTER COLUMN podcast_id SET NOT NULL,
ALTER COLUMN x_handle SET NOT NULL;

-- Step 4: Drop the foreign key constraint and unique constraint on nomination_id
ALTER TABLE public.podcast_nomination_votes
DROP CONSTRAINT IF EXISTS podcast_nomination_votes_nomination_id_fkey,
DROP CONSTRAINT IF EXISTS podcast_nomination_votes_nomination_id_voter_id_key;

-- Step 5: Drop the nomination_id column
ALTER TABLE public.podcast_nomination_votes
DROP COLUMN nomination_id;

-- Step 6: Add new foreign key constraint for podcast_id
ALTER TABLE public.podcast_nomination_votes
ADD CONSTRAINT podcast_nomination_votes_podcast_id_fkey 
FOREIGN KEY (podcast_id) REFERENCES podcasts(id) ON DELETE CASCADE;

-- Step 7: Add unique constraint to prevent duplicate votes
-- A voter can only vote once per (podcast_id, x_handle) combination
ALTER TABLE public.podcast_nomination_votes
ADD CONSTRAINT podcast_nomination_votes_podcast_id_x_handle_voter_id_key 
UNIQUE (podcast_id, x_handle, voter_id);

-- Step 8: Drop old indexes on podcast_nomination_votes
DROP INDEX IF EXISTS idx_podcast_nomination_votes_nomination_id;

-- Step 9: Add new indexes for performance
CREATE INDEX IF NOT EXISTS idx_podcast_nomination_votes_podcast_id 
ON public.podcast_nomination_votes USING btree (podcast_id);

CREATE INDEX IF NOT EXISTS idx_podcast_nomination_votes_x_handle 
ON public.podcast_nomination_votes USING btree (x_handle);

CREATE INDEX IF NOT EXISTS idx_podcast_nomination_votes_podcast_id_x_handle 
ON public.podcast_nomination_votes USING btree (podcast_id, x_handle);

CREATE INDEX IF NOT EXISTS idx_podcast_nomination_votes_created_at 
ON public.podcast_nomination_votes USING btree (created_at);

-- Step 10: Drop the podcast_nomination table (automatically drops triggers, indexes, and constraints)
DROP TABLE IF EXISTS public.podcast_nomination CASCADE;

-- Step 11: Expand allowed values for source column
ALTER TABLE public.podcast_nomination_votes
DROP CONSTRAINT IF EXISTS podcast_nomination_votes_source_check;

ALTER TABLE public.podcast_nomination_votes
ADD CONSTRAINT podcast_nomination_votes_source_check 
CHECK (source = ANY (ARRAY['app'::text, 'x'::text, 'admin'::text, 'reddit'::text, 'threads'::text, 'facebook'::text, 'discord'::text]));

-- Step 12: Add comment to document the merged table structure
COMMENT ON TABLE public.podcast_nomination_votes IS 
'Merged table containing podcast nominations and their votes. Each row represents a vote for a specific guest (x_handle) to appear on a podcast.';

COMMENT ON COLUMN public.podcast_nomination_votes.podcast_id IS 
'The podcast being nominated for';

COMMENT ON COLUMN public.podcast_nomination_votes.x_handle IS 
'The Twitter/X handle of the guest being nominated';

COMMENT ON COLUMN public.podcast_nomination_votes.image_url IS 
'AI-generated image URL for this nomination';

COMMENT ON COLUMN public.podcast_nomination_votes.voter_id IS 
'The user who cast this vote';

COMMENT ON COLUMN public.podcast_nomination_votes.comment IS 
'Optional comment explaining why this guest should appear';

COMMENT ON COLUMN public.podcast_nomination_votes.source IS 
'Source of the vote. Allowed values: app, x (Twitter/X), admin, reddit, threads, facebook, discord';

COMMENT ON COLUMN public.podcast_nomination_votes.content_url IS 
'URL to related content (e.g., tweet URL if source is x)';
