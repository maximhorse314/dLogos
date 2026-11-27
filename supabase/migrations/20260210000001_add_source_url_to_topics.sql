-- Migration: Add source_url column to topics table
-- Description: Tracks the original URL where a topic/question was sourced from (e.g. X post)

ALTER TABLE public.topics ADD COLUMN source_url TEXT;

COMMENT ON COLUMN public.topics.source_url IS 'Original URL where this topic/question was sourced from (e.g. X post)';

CREATE INDEX idx_topics_source_url ON public.topics(source_url) WHERE source_url IS NOT NULL;
