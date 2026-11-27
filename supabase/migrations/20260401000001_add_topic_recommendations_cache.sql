-- Add source column to topics table to distinguish AI-seeded vs user-created
ALTER TABLE public.topics
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'user'
  CHECK (source IN ('user', 'ai'));

COMMENT ON COLUMN public.topics.source IS 'Origin of the topic: user-created or ai-seeded. First upvoter of an ai topic becomes its champion.';

-- Index for filtering by source
CREATE INDEX IF NOT EXISTS idx_topics_source ON public.topics (source);

-- Update get_topics_with_stats to return source column
-- CREATE OR REPLACE can't change the RETURNS TABLE shape, so drop first.
-- Prior signatures on different envs: {id, …, creator}, {id, …, is_featured, …, creator}.
-- The argument types are stable across versions, so this DROP matches either prior form.
DROP FUNCTION IF EXISTS get_topics_with_stats(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, UUID);

CREATE OR REPLACE FUNCTION get_topics_with_stats(
  p_nomination_id UUID DEFAULT NULL,
  p_podcast_id UUID DEFAULT NULL,
  p_speaker_x_handle TEXT DEFAULT NULL,
  p_type TEXT DEFAULT NULL,
  p_sort TEXT DEFAULT 'most_upvoted',
  p_trending_days INTEGER DEFAULT 7,
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0,
  p_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  type TEXT,
  title TEXT,
  description TEXT,
  nomination_id UUID,
  podcast_id UUID,
  speaker_x_handle TEXT,
  creator_id UUID,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  votes_count BIGINT,
  votes_count_period BIGINT,
  comments_count BIGINT,
  has_voted BOOLEAN,
  creator JSONB,
  source TEXT
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  trending_cutoff TIMESTAMP WITH TIME ZONE;
BEGIN
  trending_cutoff := NOW() - (p_trending_days || ' days')::INTERVAL;

  RETURN QUERY
  WITH topic_stats AS (
    SELECT
      t.id,
      t.type,
      t.title,
      t.description,
      t.nomination_id,
      t.podcast_id,
      t.speaker_x_handle,
      t.creator_id,
      t.created_at,
      t.updated_at,
      t.source,
      COALESCE(COUNT(DISTINCT tv.id), 0) AS votes_count,
      COALESCE(COUNT(DISTINCT tv.id) FILTER (WHERE tv.created_at >= trending_cutoff), 0) AS votes_count_period,
      COALESCE((SELECT COUNT(*) FROM public.topic_comments tc WHERE tc.topic_id = t.id), 0) AS comments_count,
      CASE
        WHEN p_user_id IS NOT NULL THEN
          EXISTS (SELECT 1 FROM public.topic_votes uv WHERE uv.topic_id = t.id AND uv.voter_id = p_user_id)
        ELSE FALSE
      END AS has_voted,
      jsonb_build_object(
        'id', p.id,
        'first_name', p.first_name,
        'last_name', p.last_name,
        'x_handle', p.x_handle,
        'image_url', p.image_url,
        'username', p.username
      ) AS creator
    FROM public.topics t
    LEFT JOIN public.topic_votes tv ON t.id = tv.topic_id
    LEFT JOIN public.profiles p ON t.creator_id = p.id
    WHERE
      (p_nomination_id IS NULL OR t.nomination_id = p_nomination_id)
      AND (p_podcast_id IS NULL OR t.podcast_id = p_podcast_id)
      AND (p_speaker_x_handle IS NULL OR LOWER(t.speaker_x_handle) = LOWER(p_speaker_x_handle))
      AND (p_type IS NULL OR t.type = p_type)
    GROUP BY t.id, t.type, t.title, t.description, t.nomination_id, t.podcast_id,
             t.speaker_x_handle, t.creator_id, t.created_at, t.updated_at, t.source,
             p.id, p.first_name, p.last_name, p.x_handle, p.image_url, p.username
  )
  SELECT
    ts.id,
    ts.type,
    ts.title,
    ts.description,
    ts.nomination_id,
    ts.podcast_id,
    ts.speaker_x_handle,
    ts.creator_id,
    ts.created_at,
    ts.updated_at,
    ts.votes_count,
    ts.votes_count_period,
    ts.comments_count,
    ts.has_voted,
    ts.creator,
    ts.source
  FROM topic_stats ts
  ORDER BY
    CASE p_sort
      WHEN 'most_upvoted' THEN ts.votes_count
      WHEN 'trending' THEN ts.votes_count_period
      ELSE 0
    END DESC,
    CASE p_sort
      WHEN 'most_recent' THEN EXTRACT(EPOCH FROM ts.created_at)
      ELSE 0
    END DESC,
    ts.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$$;
