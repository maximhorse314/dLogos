-- Add comment column to podcast_nomination_votes table
-- This allows users to add comments when they vote for podcast nominations

ALTER TABLE public.podcast_nomination_votes 
ADD COLUMN comment TEXT;
