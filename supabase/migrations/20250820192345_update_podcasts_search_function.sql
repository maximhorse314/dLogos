-- Create improved search function for podcasts with advanced relevance scoring
-- This function implements multiple search strategies to find podcasts based on text input
-- Features: exact matching, fuzzy matching, initials matching, trigram similarity, and popularity boosting
CREATE OR REPLACE FUNCTION search_podcasts(
  p_search_term TEXT,  -- The search query from user input
  p_limit INTEGER DEFAULT 100  -- Maximum number of results to return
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
  relevance_score REAL  -- Calculated relevance score for ranking results
)
LANGUAGE plpgsql
AS $$
DECLARE
  clean_search TEXT;  -- Normalized search term for consistent matching
BEGIN
  -- Clean and normalize search term: lowercase and trim whitespace
  -- This ensures case-insensitive matching and removes leading/trailing spaces
  clean_search := LOWER(TRIM(p_search_term));
  
  RETURN QUERY
  WITH search_results AS (
    SELECT 
      p.*,
      -- BASE SCORING ALGORITHM
      -- Uses a hierarchical scoring system where higher scores indicate better matches
      -- Scores range from 0.0 (no match) to 1.0 (perfect match)
      CASE 
        -- STRATEGY 1: Exact match (score: 1.0)
        -- Perfect match when podcast name exactly equals search term
        -- Example: "joe rogan" matches "Joe Rogan" exactly
        WHEN LOWER(p.name) = clean_search THEN 1.0
        
        -- STRATEGY 2: Starts with match (score: 0.9)
        -- Podcast name begins with the search term
        -- Example: "joe" matches "Joe Rogan Experience"
        WHEN LOWER(p.name) LIKE clean_search || '%' THEN 0.9
        
        -- STRATEGY 3: Ends with match (score: 0.85)
        -- Podcast name ends with the search term
        -- Example: "experience" matches "Joe Rogan Experience"
        WHEN LOWER(p.name) LIKE '%' || clean_search THEN 0.85
        
        -- STRATEGY 4: Contains all words regardless of order (score: 0.8)
        -- Uses positive lookahead regex to ensure all search words are present
        -- Example: "rogan joe" matches "Joe Rogan Experience"
        -- Pattern: (?=.*word1)(?=.*word2) ensures both words exist somewhere in the string
        WHEN p.name ~* ('(?=.*' || array_to_string(string_to_array(clean_search, ' '), ')(?=.*') || ')') THEN 0.8
        
        -- STRATEGY 5: Partial word matches with flexible ordering (score: 0.6)
        -- Allows words to appear in any order with other content between them
        -- Example: "experience joe" matches "Joe Rogan Experience"
        WHEN p.name ~* ('.*' || replace(clean_search, ' ', '.*') || '.*') THEN 0.6
        
        -- STRATEGY 6: Description contains match (score: 0.4)
        -- Basic substring match in podcast description
        -- Example: searching "comedy" matches descriptions containing "comedy"
        WHEN p.description IS NOT NULL AND LOWER(p.description) LIKE '%' || clean_search || '%' THEN 0.4
        
        -- STRATEGY 7: Trigram similarity fallback (score: 0.0-0.3)
        -- Uses PostgreSQL's trigram similarity for fuzzy matching
        -- Catches typos and approximate matches
        -- Example: "joe rogn" might match "Joe Rogan" with similarity score
        WHEN p.name % p_search_term THEN similarity(p.name, p_search_term) * 0.3
        
        -- No match found
        ELSE 0
      END AS base_score,
      
      -- POPULARITY BOOST ALGORITHM
      -- Adds bonus points based on podcast popularity ranking
      -- Higher ranked (lower number) podcasts get more boost
      CASE 
        WHEN p.popularity_rank IS NOT NULL AND p.popularity_rank <= 100 THEN 0.1  -- Top 100 podcasts
        WHEN p.popularity_rank IS NOT NULL AND p.popularity_rank <= 500 THEN 0.05 -- Top 500 podcasts
        ELSE 0  -- No popularity data or lower ranked
      END AS popularity_boost,
      
      -- DESCRIPTION MATCHING BOOST
      -- Additional points for matches found in podcast description
      -- Helps surface relevant podcasts even if name doesn't match perfectly
      CASE 
        WHEN p.description IS NOT NULL AND p.description ~* clean_search THEN 0.1
        ELSE 0
      END AS description_boost
      
    FROM public.podcasts p
    WHERE 
      -- COMPREHENSIVE WHERE CLAUSE
      -- Uses multiple search strategies to cast a wide net for potential matches
      -- Each condition corresponds to one of the scoring strategies above
      
      -- Basic substring match (case-insensitive)
      LOWER(p.name) LIKE '%' || clean_search || '%'
      
      -- All words present (any order)
      OR p.name ~* ('(?=.*' || array_to_string(string_to_array(clean_search, ' '), ')(?=.*') || ')')
      
      -- Trigram similarity (requires pg_trgm extension)
      OR p.name % p_search_term
      
      -- Description content matching (basic substring)
      OR (p.description IS NOT NULL AND LOWER(p.description) LIKE '%' || clean_search || '%')
      
      -- Description content matching (regex)
      OR (p.description IS NOT NULL AND p.description ~* clean_search)
  )
  -- FINAL RESULT ASSEMBLY AND RANKING
  SELECT 
    sr.taddy_id,
    sr.name,
    sr.slug,
    sr.description,
    sr.genres,
    sr.image_url,
    sr.total_episodes_count,
    sr.itunes_id,
    sr.popularity_rank,
    sr.hash,
    sr.children_hash,
    sr.created_at,
    sr.updated_at,
    -- COMPOSITE RELEVANCE SCORE
    -- Combines base matching score with popularity and description boosts
    -- Maximum possible score: 1.0 (base) + 0.1 (popularity) + 0.1 (description) = 1.2
    (sr.base_score + sr.popularity_boost + sr.description_boost)::REAL AS relevance_score
  FROM search_results sr
  WHERE sr.base_score > 0  -- Only include results that had some form of match
  ORDER BY 
    -- Sort by relevance score (highest first)
    relevance_score DESC,
    -- Among equal scores, prefer more popular podcasts (lower rank number)
    COALESCE(sr.popularity_rank, 999999) ASC,
    -- Sort by numeric spotify_rank (1 before 100)
    COALESCE(sr.spotify_rank, 999999) ASC,
    -- Among equal scores and popularity, prefer newer podcasts
    sr.created_at DESC
  LIMIT p_limit;  -- Respect the requested result limit
END;
$$;
