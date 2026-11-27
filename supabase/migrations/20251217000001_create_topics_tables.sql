-- Migration: Create topics, topic_votes, and topic_comments tables
-- Description: Implements the topics/questions feature for podcast nominations

--------------------------------------------------------------------------------
-- TABLE: topics
-- Description: Stores topics (statements) and questions for podcast nominations
--------------------------------------------------------------------------------
CREATE TABLE public.topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL CHECK (type IN ('statement', 'question')),
  title TEXT NOT NULL,
  description TEXT, -- optional, primarily for statements
  nomination_id UUID REFERENCES public.podcast_nomination_votes(id) ON DELETE CASCADE,
  podcast_id UUID REFERENCES public.podcasts(id) ON DELETE CASCADE,
  speaker_x_handle TEXT, -- optional link to a speaker
  creator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Add comments
COMMENT ON TABLE public.topics IS 'Stores topics (statements) and questions for podcast nominations';
COMMENT ON COLUMN public.topics.type IS 'Type of topic: statement or question';
COMMENT ON COLUMN public.topics.title IS 'The topic title or question text';
COMMENT ON COLUMN public.topics.description IS 'Optional description for statement topics';
COMMENT ON COLUMN public.topics.nomination_id IS 'Optional link to a specific nomination (podcast + guest pairing)';
COMMENT ON COLUMN public.topics.podcast_id IS 'Optional link to a podcast (without specific guest)';
COMMENT ON COLUMN public.topics.speaker_x_handle IS 'Optional link to a speaker by their X handle';
COMMENT ON COLUMN public.topics.creator_id IS 'The user who created this topic';

--------------------------------------------------------------------------------
-- TABLE: topic_votes
-- Description: Tracks upvotes on topics (one vote per user per topic)
--------------------------------------------------------------------------------
CREATE TABLE public.topic_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  voter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(topic_id, voter_id) -- Prevent duplicate votes
);

-- Add comments
COMMENT ON TABLE public.topic_votes IS 'Tracks upvotes on topics (one vote per user per topic)';
COMMENT ON COLUMN public.topic_votes.topic_id IS 'The topic being upvoted';
COMMENT ON COLUMN public.topic_votes.voter_id IS 'The user who cast the vote';

--------------------------------------------------------------------------------
-- TABLE: topic_comments
-- Description: Comments on topics with single-level replies
--------------------------------------------------------------------------------
CREATE TABLE public.topic_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.topic_comments(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Add constraint: parent_id can only reference top-level comments (single-level replies)
-- This is enforced via a trigger since CHECK constraints can't reference other rows
CREATE OR REPLACE FUNCTION check_topic_comment_single_level()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.parent_id IS NOT NULL THEN
    -- Check if the parent comment has a parent (would make this a 3rd level)
    IF EXISTS (SELECT 1 FROM public.topic_comments WHERE id = NEW.parent_id AND parent_id IS NOT NULL) THEN
      RAISE EXCEPTION 'Replies to replies are not allowed (single-level threading only)';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER enforce_topic_comment_single_level
  BEFORE INSERT OR UPDATE ON public.topic_comments
  FOR EACH ROW
  EXECUTE FUNCTION check_topic_comment_single_level();

-- Add comments
COMMENT ON TABLE public.topic_comments IS 'Comments on topics with single-level replies';
COMMENT ON COLUMN public.topic_comments.topic_id IS 'The topic being commented on';
COMMENT ON COLUMN public.topic_comments.parent_id IS 'NULL for top-level comments, references parent for replies';
COMMENT ON COLUMN public.topic_comments.author_id IS 'The user who wrote this comment';
COMMENT ON COLUMN public.topic_comments.content IS 'The comment text';

--------------------------------------------------------------------------------
-- INDEXES
--------------------------------------------------------------------------------

-- Topics indexes
CREATE INDEX idx_topics_created_at ON public.topics USING btree (created_at DESC);
CREATE INDEX idx_topics_type ON public.topics USING btree (type);
CREATE INDEX idx_topics_nomination_id ON public.topics USING btree (nomination_id) WHERE nomination_id IS NOT NULL;
CREATE INDEX idx_topics_podcast_id ON public.topics USING btree (podcast_id) WHERE podcast_id IS NOT NULL;
CREATE INDEX idx_topics_speaker_x_handle ON public.topics USING btree (speaker_x_handle) WHERE speaker_x_handle IS NOT NULL;
CREATE INDEX idx_topics_creator_id ON public.topics USING btree (creator_id);

-- Topic votes indexes
CREATE INDEX idx_topic_votes_topic_id ON public.topic_votes USING btree (topic_id);
CREATE INDEX idx_topic_votes_voter_id ON public.topic_votes USING btree (voter_id);
CREATE INDEX idx_topic_votes_created_at ON public.topic_votes USING btree (created_at DESC);

-- Topic comments indexes
CREATE INDEX idx_topic_comments_topic_id ON public.topic_comments USING btree (topic_id);
CREATE INDEX idx_topic_comments_parent_id ON public.topic_comments USING btree (parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX idx_topic_comments_author_id ON public.topic_comments USING btree (author_id);
CREATE INDEX idx_topic_comments_created_at ON public.topic_comments USING btree (created_at DESC);

--------------------------------------------------------------------------------
-- TRIGGERS: updated_at
--------------------------------------------------------------------------------

CREATE TRIGGER update_topics_updated_at
  BEFORE UPDATE ON public.topics
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_topic_votes_updated_at
  BEFORE UPDATE ON public.topic_votes
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_topic_comments_updated_at
  BEFORE UPDATE ON public.topic_comments
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

--------------------------------------------------------------------------------
-- ROW LEVEL SECURITY (RLS) POLICIES
--------------------------------------------------------------------------------

-- Enable RLS on all tables
ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topic_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topic_comments ENABLE ROW LEVEL SECURITY;

-- Topics policies
CREATE POLICY "Anyone can view topics"
  ON public.topics FOR SELECT
  USING (true);

CREATE POLICY "Authenticated users can create topics"
  ON public.topics FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND creator_id IN (
      SELECT id FROM public.profiles 
      WHERE supabase_user_id = auth.uid() 
         OR dynamic_user_id::text = (auth.jwt() ->> 'dynamic_user_id')
    )
  );

CREATE POLICY "Users can update their own topics"
  ON public.topics FOR UPDATE
  USING (
    creator_id IN (
      SELECT id FROM public.profiles 
      WHERE supabase_user_id = auth.uid() 
         OR dynamic_user_id::text = (auth.jwt() ->> 'dynamic_user_id')
    )
  )
  WITH CHECK (
    creator_id IN (
      SELECT id FROM public.profiles 
      WHERE supabase_user_id = auth.uid() 
         OR dynamic_user_id::text = (auth.jwt() ->> 'dynamic_user_id')
    )
  );

CREATE POLICY "Users can delete their own topics"
  ON public.topics FOR DELETE
  USING (
    creator_id IN (
      SELECT id FROM public.profiles 
      WHERE supabase_user_id = auth.uid() 
         OR dynamic_user_id::text = (auth.jwt() ->> 'dynamic_user_id')
    )
  );

-- Topic votes policies
CREATE POLICY "Anyone can view topic votes"
  ON public.topic_votes FOR SELECT
  USING (true);

CREATE POLICY "Authenticated users can vote on topics"
  ON public.topic_votes FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND voter_id IN (
      SELECT id FROM public.profiles 
      WHERE supabase_user_id = auth.uid() 
         OR dynamic_user_id::text = (auth.jwt() ->> 'dynamic_user_id')
    )
  );

CREATE POLICY "Users can remove their own votes"
  ON public.topic_votes FOR DELETE
  USING (
    voter_id IN (
      SELECT id FROM public.profiles 
      WHERE supabase_user_id = auth.uid() 
         OR dynamic_user_id::text = (auth.jwt() ->> 'dynamic_user_id')
    )
  );

-- Topic comments policies
CREATE POLICY "Anyone can view topic comments"
  ON public.topic_comments FOR SELECT
  USING (true);

CREATE POLICY "Authenticated users can create comments"
  ON public.topic_comments FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND author_id IN (
      SELECT id FROM public.profiles 
      WHERE supabase_user_id = auth.uid() 
         OR dynamic_user_id::text = (auth.jwt() ->> 'dynamic_user_id')
    )
  );

CREATE POLICY "Users can update their own comments"
  ON public.topic_comments FOR UPDATE
  USING (
    author_id IN (
      SELECT id FROM public.profiles 
      WHERE supabase_user_id = auth.uid() 
         OR dynamic_user_id::text = (auth.jwt() ->> 'dynamic_user_id')
    )
  )
  WITH CHECK (
    author_id IN (
      SELECT id FROM public.profiles 
      WHERE supabase_user_id = auth.uid() 
         OR dynamic_user_id::text = (auth.jwt() ->> 'dynamic_user_id')
    )
  );

CREATE POLICY "Users can delete their own comments"
  ON public.topic_comments FOR DELETE
  USING (
    author_id IN (
      SELECT id FROM public.profiles 
      WHERE supabase_user_id = auth.uid() 
         OR dynamic_user_id::text = (auth.jwt() ->> 'dynamic_user_id')
    )
  );

--------------------------------------------------------------------------------
-- RPC FUNCTIONS
--------------------------------------------------------------------------------

/*
Function: get_topics_with_stats
Description: Retrieves topics with vote counts, comment counts, and creator info.
             Supports filtering by nomination, podcast, speaker, and type.
             Supports sorting by most_upvoted, trending (customizable period), and most_recent.
Input:
  p_nomination_id (UUID) - Optional filter by nomination
  p_podcast_id (UUID) - Optional filter by podcast
  p_speaker_x_handle (TEXT) - Optional filter by speaker
  p_type (TEXT) - Optional filter by type ('statement' or 'question')
  p_sort (TEXT) - Sort order: 'most_upvoted', 'trending', 'most_recent' (default: 'most_upvoted')
  p_trending_days (INTEGER) - Time window for trending calculation (default: 7)
  p_limit (INTEGER) - Max results to return (default: 50)
  p_offset (INTEGER) - Offset for pagination (default: 0)
  p_user_id (UUID) - Optional user ID to check if they've voted
Output: Table of topics with stats
*/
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
  creator JSONB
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
      -- Total vote count
      COALESCE(COUNT(DISTINCT tv.id), 0) AS votes_count,
      -- Votes in trending period
      COALESCE(COUNT(DISTINCT tv.id) FILTER (WHERE tv.created_at >= trending_cutoff), 0) AS votes_count_period,
      -- Comment count
      COALESCE((SELECT COUNT(*) FROM public.topic_comments tc WHERE tc.topic_id = t.id), 0) AS comments_count,
      -- Has user voted
      CASE 
        WHEN p_user_id IS NOT NULL THEN 
          EXISTS (SELECT 1 FROM public.topic_votes uv WHERE uv.topic_id = t.id AND uv.voter_id = p_user_id)
        ELSE FALSE
      END AS has_voted,
      -- Creator profile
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
             t.speaker_x_handle, t.creator_id, t.created_at, t.updated_at,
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
    ts.creator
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

/*
Function: get_topic_voters
Description: Get users who upvoted a specific topic with their profile info
Input:
  p_topic_id (UUID) - The topic to get voters for
  p_limit (INTEGER) - Max voters to return (default: 5)
Output: Table of voter profiles
*/
CREATE OR REPLACE FUNCTION get_topic_voters(
  p_topic_id UUID,
  p_limit INTEGER DEFAULT 5
)
RETURNS TABLE (
  id UUID,
  voter_id UUID,
  created_at TIMESTAMP WITH TIME ZONE,
  voter JSONB
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    tv.id,
    tv.voter_id,
    tv.created_at,
    jsonb_build_object(
      'id', p.id,
      'first_name', p.first_name,
      'last_name', p.last_name,
      'x_handle', p.x_handle,
      'image_url', p.image_url,
      'username', p.username
    ) AS voter
  FROM public.topic_votes tv
  JOIN public.profiles p ON tv.voter_id = p.id
  WHERE tv.topic_id = p_topic_id
  ORDER BY tv.created_at DESC
  LIMIT p_limit;
END;
$$;

/*
Function: get_topic_comments_thread
Description: Get comments for a topic with their replies (single-level threading)
Input:
  p_topic_id (UUID) - The topic to get comments for
  p_limit (INTEGER) - Max top-level comments to return (default: 50)
  p_offset (INTEGER) - Offset for pagination (default: 0)
Output: Table of comments with nested replies as JSONB
*/
CREATE OR REPLACE FUNCTION get_topic_comments_thread(
  p_topic_id UUID,
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  topic_id UUID,
  parent_id UUID,
  author_id UUID,
  content TEXT,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  author JSONB,
  replies JSONB
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  RETURN QUERY
  WITH top_level_comments AS (
    SELECT 
      tc.id,
      tc.topic_id,
      tc.parent_id,
      tc.author_id,
      tc.content,
      tc.created_at,
      tc.updated_at,
      jsonb_build_object(
        'id', p.id,
        'first_name', p.first_name,
        'last_name', p.last_name,
        'x_handle', p.x_handle,
        'image_url', p.image_url,
        'username', p.username
      ) AS author
    FROM public.topic_comments tc
    JOIN public.profiles p ON tc.author_id = p.id
    WHERE tc.topic_id = p_topic_id AND tc.parent_id IS NULL
    ORDER BY tc.created_at DESC
    LIMIT p_limit
    OFFSET p_offset
  ),
  replies_data AS (
    SELECT 
      r.parent_id,
      jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'topic_id', r.topic_id,
          'parent_id', r.parent_id,
          'author_id', r.author_id,
          'content', r.content,
          'created_at', r.created_at,
          'updated_at', r.updated_at,
          'author', jsonb_build_object(
            'id', rp.id,
            'first_name', rp.first_name,
            'last_name', rp.last_name,
            'x_handle', rp.x_handle,
            'image_url', rp.image_url,
            'username', rp.username
          )
        )
        ORDER BY r.created_at ASC
      ) AS replies
    FROM public.topic_comments r
    JOIN public.profiles rp ON r.author_id = rp.id
    WHERE r.parent_id IN (SELECT tlc.id FROM top_level_comments tlc)
    GROUP BY r.parent_id
  )
  SELECT 
    tlc.id,
    tlc.topic_id,
    tlc.parent_id,
    tlc.author_id,
    tlc.content,
    tlc.created_at,
    tlc.updated_at,
    tlc.author,
    COALESCE(rd.replies, '[]'::jsonb) AS replies
  FROM top_level_comments tlc
  LEFT JOIN replies_data rd ON tlc.id = rd.parent_id
  ORDER BY tlc.created_at DESC;
END;
$$;

/*
Function: get_trending_topics
Description: Get topics with the most votes in a customizable time period
Input:
  p_days (INTEGER) - Number of days to look back (default: 7)
  p_nomination_id (UUID) - Optional filter by nomination
  p_podcast_id (UUID) - Optional filter by podcast
  p_type (TEXT) - Optional filter by type
  p_limit (INTEGER) - Max results (default: 20)
Output: Table of trending topics with vote counts
*/
CREATE OR REPLACE FUNCTION get_trending_topics(
  p_days INTEGER DEFAULT 7,
  p_nomination_id UUID DEFAULT NULL,
  p_podcast_id UUID DEFAULT NULL,
  p_type TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 20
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
  votes_count_period BIGINT,
  votes_count_total BIGINT
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  cutoff_date TIMESTAMP WITH TIME ZONE;
BEGIN
  cutoff_date := NOW() - (p_days || ' days')::INTERVAL;
  
  RETURN QUERY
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
    COUNT(tv.id) FILTER (WHERE tv.created_at >= cutoff_date) AS votes_count_period,
    COUNT(tv.id) AS votes_count_total
  FROM public.topics t
  LEFT JOIN public.topic_votes tv ON t.id = tv.topic_id
  WHERE 
    (p_nomination_id IS NULL OR t.nomination_id = p_nomination_id)
    AND (p_podcast_id IS NULL OR t.podcast_id = p_podcast_id)
    AND (p_type IS NULL OR t.type = p_type)
  GROUP BY t.id, t.type, t.title, t.description, t.nomination_id, 
           t.podcast_id, t.speaker_x_handle, t.creator_id, t.created_at
  HAVING COUNT(tv.id) FILTER (WHERE tv.created_at >= cutoff_date) > 0
  ORDER BY votes_count_period DESC, t.created_at DESC
  LIMIT p_limit;
END;
$$;

/*
Function: get_topic_by_id
Description: Get a single topic by ID with all stats
Input:
  p_topic_id (UUID) - The topic ID
  p_user_id (UUID) - Optional user ID to check if they've voted
Output: Single topic record with stats
*/
CREATE OR REPLACE FUNCTION get_topic_by_id(
  p_topic_id UUID,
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
  comments_count BIGINT,
  has_voted BOOLEAN,
  creator JSONB
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  RETURN QUERY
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
    COALESCE(COUNT(DISTINCT tv.id), 0) AS votes_count,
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
  WHERE t.id = p_topic_id
  GROUP BY t.id, t.type, t.title, t.description, t.nomination_id, t.podcast_id, 
           t.speaker_x_handle, t.creator_id, t.created_at, t.updated_at,
           p.id, p.first_name, p.last_name, p.x_handle, p.image_url, p.username;
END;
$$;

