-- Add spotify_rank column to podcasts table
ALTER TABLE podcasts ADD COLUMN spotify_rank INTEGER;

-- Update search_podcasts function to include spotify_rank in ordering
CREATE OR REPLACE FUNCTION search_podcasts(
  p_search_term TEXT,
  p_limit INTEGER DEFAULT 100
)
RETURNS TABLE (
  taddy_id UUID,
  name TEXT,
  slug TEXT,
  description TEXT,
  genres TEXT[],
  image_url TEXT,
  total_episodes_count INTEGER,
  itunes_id INTEGER,
  popularity_rank INTEGER,
  hash TEXT,
  children_hash TEXT,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  relevance_score REAL
)
LANGUAGE plpgsql
AS $$
BEGIN
  -- Set the similarity threshold (optional, defaults to 0.3)
  -- Lower values return more results
  -- PERFORM set_limit(0.1);
  
  RETURN QUERY
  WITH similarity_scores AS (
    SELECT 
      p.*,
      -- Calculate similarity scores for name and description
      similarity(p.name, p_search_term) AS name_similarity,
      CASE 
        WHEN p.description IS NOT NULL 
        THEN similarity(p.description, p_search_term)
        ELSE 0
      END AS description_similarity
    FROM public.podcasts p
    WHERE 
      -- Use the % operator for trigram similarity search
      p.name % p_search_term 
      OR (p.description IS NOT NULL AND p.description % p_search_term)
  )
  SELECT 
    ss.taddy_id,
    ss.name,
    ss.slug,
    ss.description,
    ss.genres,
    ss.image_url,
    ss.total_episodes_count,
    ss.itunes_id,
    ss.popularity_rank,
    ss.hash,
    ss.children_hash,
    ss.created_at,
    ss.updated_at,
    -- Combine scores with name having higher weight
    GREATEST(ss.name_similarity * 0.7 + ss.description_similarity * 0.3, ss.name_similarity)::REAL AS relevance_score
  FROM similarity_scores ss
  ORDER BY 
    relevance_score DESC,
    -- Sort by numeric popularity_rank (200 before 1000)
    COALESCE(ss.popularity_rank, 999999) ASC,
    -- Sort by numeric spotify_rank (1 before 100)
    COALESCE(ss.spotify_rank, 999999) ASC,
    ss.created_at DESC
  LIMIT p_limit;
END;
$$;
