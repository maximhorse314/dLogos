-- Migration: Update podcast tables to use 'id' instead of 'taddy_id'
-- This migration renames columns and updates foreign key references

BEGIN;

-- Step 1: Drop all foreign key constraints that reference podcasts.taddy_id
ALTER TABLE public.podcast_episodes DROP CONSTRAINT podcast_episodes_podcast_id_fkey;
ALTER TABLE public.podcast_nomination DROP CONSTRAINT podcast_nomination_podcast_id_fkey;
ALTER TABLE public.podcast_favorites DROP CONSTRAINT podcast_favorites_podcast_id_fkey;
ALTER TABLE public.podcast_moments DROP CONSTRAINT podcast_moments_podcast_id_fkey;
ALTER TABLE public.x_pod_conversations DROP CONSTRAINT x_pod_conversations_podcast_id_fkey;

-- Step 2: Drop primary key constraints
ALTER TABLE public.podcasts DROP CONSTRAINT podcasts_pkey;
ALTER TABLE public.podcast_episodes DROP CONSTRAINT podcast_episodes_pkey;

-- Step 3: Rename taddy_id columns to id
ALTER TABLE public.podcasts RENAME COLUMN taddy_id TO id;
ALTER TABLE public.podcast_episodes RENAME COLUMN taddy_id TO id;

-- Step 4: Add gen_random_uuid() defaults to id columns
ALTER TABLE public.podcasts ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.podcast_episodes ALTER COLUMN id SET DEFAULT gen_random_uuid();

-- Step 5: Re-add primary key constraints
ALTER TABLE public.podcasts ADD CONSTRAINT podcasts_pkey PRIMARY KEY (id);
ALTER TABLE public.podcast_episodes ADD CONSTRAINT podcast_episodes_pkey PRIMARY KEY (id);

-- Step 6: Re-add foreign key constraints
ALTER TABLE public.podcast_episodes 
  ADD CONSTRAINT podcast_episodes_podcast_id_fkey 
  FOREIGN KEY (podcast_id) REFERENCES public.podcasts(id) ON DELETE CASCADE;

ALTER TABLE public.podcast_nomination 
  ADD CONSTRAINT podcast_nomination_podcast_id_fkey 
  FOREIGN KEY (podcast_id) REFERENCES public.podcasts(id) ON DELETE CASCADE;

ALTER TABLE public.podcast_favorites 
  ADD CONSTRAINT podcast_favorites_podcast_id_fkey 
  FOREIGN KEY (podcast_id) REFERENCES public.podcasts(id) ON DELETE CASCADE;

ALTER TABLE public.podcast_moments 
  ADD CONSTRAINT podcast_moments_podcast_id_fkey 
  FOREIGN KEY (podcast_id) REFERENCES public.podcasts(id) ON DELETE CASCADE;

ALTER TABLE public.x_pod_conversations 
  ADD CONSTRAINT x_pod_conversations_podcast_id_fkey 
  FOREIGN KEY (podcast_id) REFERENCES public.podcasts(id) ON DELETE CASCADE;

-- Step 6.1: Add new columns to podcasts table
ALTER TABLE public.podcasts ADD COLUMN categories TEXT[] DEFAULT '{}';
ALTER TABLE public.podcasts ADD COLUMN rss_url TEXT;
ALTER TABLE public.podcasts ADD COLUMN website_url TEXT;
ALTER TABLE public.podcasts ADD COLUMN author JSON DEFAULT '{}';

-- Step 6.2: Add unique constraint to itunes_id column
ALTER TABLE public.podcasts ADD CONSTRAINT podcasts_itunes_id_unique UNIQUE (itunes_id);

-- Step 7: Update function save_podcast_to_database to use 'id' instead of 'taddy_id'
DROP FUNCTION IF EXISTS save_podcast_to_database;
CREATE OR REPLACE FUNCTION save_podcast_to_database(
  p_name TEXT,
  p_itunes_id INTEGER,
  p_description TEXT DEFAULT NULL,
  p_image_url TEXT DEFAULT NULL,
  p_total_episodes_count INTEGER DEFAULT 0,
  p_genres TEXT[] DEFAULT '{}',
  p_popularity_rank INTEGER DEFAULT NULL,
  p_hash TEXT DEFAULT NULL,
  p_children_hash TEXT DEFAULT NULL,
  p_rss_url TEXT DEFAULT NULL,
  p_author_name TEXT DEFAULT NULL,
  p_author_email TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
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
  rss_url TEXT,
  author JSON
)
LANGUAGE plpgsql
AS $$
DECLARE
  new_slug TEXT;
  podcast_id UUID;
  existing_podcast_id UUID;
BEGIN
  -- Check if podcast already exists by itunes_id
  SELECT pod.id INTO existing_podcast_id
  FROM public.podcasts pod
  WHERE pod.itunes_id = p_itunes_id;
  
  IF existing_podcast_id IS NOT NULL THEN
    -- Update existing podcast
    UPDATE public.podcasts SET 
      name = p_name,
      description = p_description,
      image_url = p_image_url,
      total_episodes_count = p_total_episodes_count,
      genres = p_genres,
      popularity_rank = p_popularity_rank,
      hash = p_hash,
      children_hash = p_children_hash,
      rss_url = p_rss_url,
      author = CASE 
        WHEN p_author_name IS NOT NULL OR p_author_email IS NOT NULL THEN
          jsonb_build_object(
            'name', COALESCE(p_author_name, ''),
            'email', COALESCE(p_author_email, '')
          )
        ELSE '{}'::jsonb
      END
    WHERE podcasts.id = existing_podcast_id;
    
    -- Return the updated podcast data
    RETURN QUERY
    SELECT pod.id, pod.name, pod.slug, pod.description, pod.genres,
           pod.image_url, pod.total_episodes_count, pod.itunes_id,
           pod.popularity_rank, pod.hash, pod.children_hash, 
           pod.created_at, pod.updated_at, pod.rss_url, pod.author
    FROM public.podcasts pod
    WHERE pod.id = existing_podcast_id;
  ELSE
    -- Generate new slug for new podcast
    new_slug := generate_unique_podcast_slug(p_name);
    
    -- Insert new podcast and get the generated ID
    INSERT INTO public.podcasts (
      name, slug, description, genres,
      image_url, total_episodes_count, itunes_id, popularity_rank, hash, children_hash,
      rss_url, author
    ) VALUES (
      p_name, new_slug, p_description, p_genres,
      p_image_url, p_total_episodes_count, p_itunes_id, p_popularity_rank, p_hash, p_children_hash,
      p_rss_url, 
      CASE 
        WHEN p_author_name IS NOT NULL OR p_author_email IS NOT NULL THEN
          jsonb_build_object(
            'name', COALESCE(p_author_name, ''),
            'email', COALESCE(p_author_email, '')
          )
        ELSE '{}'::jsonb
      END
    )
    RETURNING podcasts.id INTO podcast_id;
    
    -- Return the inserted podcast data
    RETURN QUERY
    SELECT pod.id, pod.name, pod.slug, pod.description, pod.genres,
           pod.image_url, pod.total_episodes_count, pod.itunes_id,
           pod.popularity_rank, pod.hash, pod.children_hash,
           pod.created_at, pod.updated_at, pod.rss_url, pod.author
    FROM public.podcasts pod
    WHERE pod.id = podcast_id;
  END IF;
END;
$$;

-- Step 8: Update function get_enriched_podcast_data to use 'id' instead of 'taddy_id'
DROP FUNCTION IF EXISTS get_enriched_podcast_data;
CREATE OR REPLACE FUNCTION get_enriched_podcast_data(p_podcast_ids UUID[], nomination_limit INTEGER DEFAULT NULL)
RETURNS TABLE (
  id UUID,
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
  rss_url TEXT,
  author JSON,
  top_nominees JSONB,
  followers_count BIGINT
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  WITH input_order AS (
    SELECT t.id, ordinality as input_position
    FROM unnest(p_podcast_ids) WITH ORDINALITY AS t(id, ordinality)
  ),
  podcast_data AS (
    SELECT 
      pod.id,
      pod.name,
      pod.slug,
      pod.description,
      pod.genres,
      pod.image_url,
      pod.total_episodes_count,
      pod.itunes_id,
      pod.popularity_rank,
      pod.hash,
      pod.children_hash,
      pod.created_at,
      pod.updated_at,
      pod.rss_url,
      pod.author,
      io.input_position
    FROM public.podcasts pod
    INNER JOIN input_order io ON pod.id = io.id
  ),
  nominees_data AS (
    SELECT 
      pd.id,
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'id', n.id,
            'podcast_id', n.podcast_id,
            'nominator_id', n.nominator_id,
            'x_handle', n.x_handle,
            'why_nominated', n.why_nominated,
            'status', n.status,
            'created_at', n.created_at,
            'updated_at', n.updated_at,
            'vote_count', n.vote_count,
            'nominee_profile', n.nominee_profile,
            'nominator_profile', n.nominator_profile,
            'votes', n.votes
          )
          ORDER BY n.vote_count DESC, n.created_at DESC
        ) FILTER (WHERE n.id IS NOT NULL),
        '[]'::jsonb
      ) AS top_nominees
    FROM podcast_data pd
    LEFT JOIN LATERAL (
      SELECT * FROM get_podcast_nominations_by_p_id(pd.id, nomination_limit)
    ) n ON true
    GROUP BY pd.id
  ),
  followers_data AS (
    SELECT 
      pd.id,
      get_podcast_followers_count(pd.id) AS followers_count
    FROM podcast_data pd
  )
  SELECT 
    pd.id AS id,
    pd.name AS name,
    pd.slug AS slug,
    pd.description AS description,
    pd.genres AS genres,
    pd.image_url AS image_url,
    pd.total_episodes_count AS total_episodes_count,
    pd.itunes_id AS itunes_id,
    pd.popularity_rank AS popularity_rank,
    pd.hash AS hash,
    pd.children_hash AS children_hash,
    pd.created_at AS created_at,
    pd.updated_at AS updated_at,
    pd.rss_url AS rss_url,
    pd.author AS author,
    nd.top_nominees AS top_nominees,
    fd.followers_count AS followers_count
  FROM podcast_data pd
  LEFT JOIN nominees_data nd ON pd.id = nd.id
  LEFT JOIN followers_data fd ON pd.id = fd.id
  ORDER BY pd.input_position;
END;
$$;

-- Step 9: Update function search_podcasts to use 'id' instead of 'taddy_id'
-- Create improved search function for podcasts with advanced relevance scoring
-- This function implements multiple search strategies to find podcasts based on text input
-- Features: exact matching, fuzzy matching, initials matching, trigram similarity, and popularity boosting
DROP FUNCTION IF EXISTS search_podcasts;
CREATE OR REPLACE FUNCTION search_podcasts(
  p_search_term TEXT,  -- The search query from user input
  p_limit INTEGER DEFAULT 100  -- Maximum number of results to return
)
RETURNS TABLE (
  id UUID,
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
  rss_url TEXT,
  author JSON,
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
      
      -- POPULARITY BOOST REMOVED
      -- No longer using popularity_rank for boosting
      0 AS popularity_boost,
      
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
    sr.id,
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
    sr.rss_url,
    sr.author,
    -- COMPOSITE RELEVANCE SCORE
    -- Combines base matching score with description boosts
    -- Maximum possible score: 1.0 (base) + 0.1 (description) = 1.1
    (sr.base_score + sr.popularity_boost + sr.description_boost)::REAL AS relevance_score
  FROM search_results sr
  WHERE sr.base_score > 0  -- Only include results that had some form of match
  ORDER BY 
    -- Sort by relevance score (highest first)
    relevance_score DESC,    
    -- Sort by numeric spotify_rank (1 before 100)
    COALESCE(sr.spotify_rank, 999999) ASC,
    -- Among equal scores and popularity, prefer newer podcasts
    sr.created_at DESC
  LIMIT p_limit;  -- Respect the requested result limit
END;
$$;

-- Step 10: Update any other functions that reference taddy_id
-- Update get_nominated_podcasts_by_x_handle function
CREATE OR REPLACE FUNCTION get_nominated_podcasts_by_x_handle(
  p_x_handle TEXT,
  items_per_page INTEGER DEFAULT 12,
  current_page INTEGER DEFAULT 1
)
RETURNS TABLE (
  nomination_id UUID,
  podcast_id UUID,
  nominator_id UUID,
  x_handle TEXT,
  why_nominated TEXT,
  status TEXT,
  nomination_created_at TIMESTAMPTZ,
  nomination_updated_at TIMESTAMPTZ,
  vote_count BIGINT,
  -- Podcast details
  podcast_name TEXT,
  podcast_slug TEXT,
  podcast_description TEXT,
  podcast_image_url TEXT,
  podcast_total_episodes_count INTEGER,
  podcast_itunes_id INTEGER,
  podcast_genres TEXT[],
  podcast_popularity_rank INTEGER,
  podcast_created_at TIMESTAMPTZ,
  podcast_updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    pn.id as nomination_id,
    pn.podcast_id,
    pn.nominator_id,
    pn.x_handle,
    pn.why_nominated,
    pn.status,
    pn.created_at as nomination_created_at,
    pn.updated_at as nomination_updated_at,
    COALESCE(COUNT(pnv.id), 0) as vote_count,
    -- Podcast details
    p.name as podcast_name,
    p.slug as podcast_slug,
    p.description as podcast_description,
    p.image_url as podcast_image_url,
    p.total_episodes_count as podcast_total_episodes_count,
    p.itunes_id as podcast_itunes_id,
    p.genres as podcast_genres,
    p.popularity_rank as podcast_popularity_rank,
    p.created_at as podcast_created_at,
    p.updated_at as podcast_updated_at
  FROM podcast_nomination pn
  INNER JOIN podcasts p ON pn.podcast_id = p.id
  LEFT JOIN podcast_nomination_votes pnv ON pn.id = pnv.nomination_id
  WHERE pn.x_handle = p_x_handle
  GROUP BY 
    pn.id, pn.podcast_id, pn.nominator_id, pn.x_handle, pn.why_nominated, pn.status,
    pn.created_at, pn.updated_at,
    p.name, p.slug, p.description, p.image_url, p.total_episodes_count,
    p.itunes_id, p.genres, p.popularity_rank, p.created_at, p.updated_at
  ORDER BY vote_count DESC, pn.created_at DESC
  LIMIT items_per_page OFFSET (current_page - 1) * items_per_page;
END;
$$;

-- Step 11: Update podcast moments trigger functions
CREATE OR REPLACE FUNCTION call_podcast_moments_slack_notifier()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  profile_data JSONB;
  podcast_title TEXT;
  project_id TEXT;
BEGIN
  -- Get profile data
  SELECT jsonb_build_object(
    'first_name', p.first_name,
    'last_name', p.last_name,
    'x_handle', p.x_handle,
    'email', p.email
  ) INTO profile_data
  FROM profiles p
  WHERE p.id = NEW.fan_id;

  -- Get podcast title
  SELECT p.name INTO podcast_title
  FROM podcasts p
  WHERE p.id = NEW.podcast_id;

  -- Get project_id from app_configs where key = 'project_id'
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  -- send Slack notification
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/podcast-moments-slack-notifier', project_id),
    body := jsonb_build_object(
      'type', TG_OP,
      'table', TG_TABLE_NAME,
      'schema', TG_TABLE_SCHEMA,
      'record', row_to_json(NEW),
      'profile', profile_data,
      'podcast_title', podcast_title
    )::jsonb,
    headers := '{"Content-Type": "application/json"}'
  );

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION call_podcast_moments_email_sender_webhook()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  profile_data JSONB;
  podcast_data JSONB;
  project_id TEXT;
  environment_value TEXT;
BEGIN
  -- Get profile data
  SELECT jsonb_build_object(
    'first_name', p.first_name,
    'last_name', p.last_name,
    'email', p.email
  ) INTO profile_data
  FROM profiles p
  WHERE p.id = NEW.fan_id;

  -- Get podcast data
  SELECT jsonb_build_object(
    'name', p.name,
    'slug', p.slug,
    'image_url', p.image_url
  ) INTO podcast_data
  FROM podcasts p
  WHERE p.id = NEW.podcast_id;

  -- Get project_id from app_configs where key = 'project_id'
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  -- Get environment from app_configs where key = 'environment'
  SELECT c.value INTO environment_value
  FROM app_configs c
  WHERE c.key = 'environment';

  -- only send emails for approved moments that were previously pending or rejected
  IF TG_OP = 'UPDATE' AND (OLD.status = 'pending' OR OLD.status = 'rejected') AND NEW.status = 'approved' THEN
    PERFORM net.http_post(
      url := format('https://%s.supabase.co/functions/v1/podcast-moments-email-sender', project_id),
      body := jsonb_build_object(
        'type', TG_OP,
        'table', TG_TABLE_NAME,
        'schema', TG_TABLE_SCHEMA,
        'record', row_to_json(NEW),
        'profile', profile_data,
        'podcast_data', podcast_data,
        'environment', environment_value
      )::jsonb,
      headers := '{"Content-Type": "application/json"}'
    );
  END IF;

  RETURN NEW;
END;
$$;

-- Step 12: Update podcast nomination votes trigger function
CREATE OR REPLACE FUNCTION call_podcast_nomination_votes_notifier()
RETURNS trigger AS
$$
DECLARE
  vote_data jsonb;
  nomination_data jsonb;
  podcast_data jsonb;
  voter_profile jsonb;
  nominee_profile jsonb;
  vote_count integer;
  project_id text;
  environment text;
BEGIN
  -- Only process INSERT operations (new votes)
  IF TG_OP != 'INSERT' THEN
    RETURN NEW;
  END IF;

  -- Get vote data
  SELECT jsonb_build_object(
    'id', NEW.id,
    'source', NEW.source,
    'content_url', NEW.content_url,
    'created_at', NEW.created_at
  ) INTO vote_data;

  -- Get nomination data (including x_handle)
  SELECT jsonb_build_object(
    'id', pn.id,
    'podcast_id', pn.podcast_id,
    'x_handle', pn.x_handle,
    'why_nominated', pn.why_nominated
  ) INTO nomination_data
  FROM public.podcast_nomination pn
  WHERE pn.id = NEW.nomination_id;

  -- Get podcast data
  SELECT jsonb_build_object(
    'name', p.name,
    'slug', p.slug
  ) INTO podcast_data
  FROM public.podcasts p
  WHERE p.id = (nomination_data->>'podcast_id')::uuid;

  -- Get voter profile data
  SELECT jsonb_build_object(
    'id', pr.id,
    'first_name', pr.first_name,
    'last_name', pr.last_name,
    'x_handle', pr.x_handle,
    'email', pr.email,
    'image_url', pr.image_url
  ) INTO voter_profile
  FROM public.profiles pr
  WHERE pr.id = NEW.voter_id;

  -- Get nominee profile data (from reserved_profiles only)
  SELECT jsonb_build_object(
    'id', rp.id,
    'first_name', rp.first_name,
    'last_name', rp.last_name,
    'x_handle', rp.x_handle,
    'bio', rp.bio,
    'image_url', rp.image_url
  ) INTO nominee_profile
  FROM public.reserved_profiles rp
  WHERE rp.x_handle = (nomination_data->>'x_handle');

  -- Get current vote count for this nomination
  SELECT COUNT(*) INTO vote_count
  FROM public.podcast_nomination_votes pnv
  WHERE pnv.nomination_id = NEW.nomination_id;

  -- Get project_id from app_configs
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  -- Get environment from app_configs
  SELECT c.value INTO environment
  FROM app_configs c
  WHERE c.key = 'environment';

  -- Default to 'development' if not configured
  IF environment IS NULL THEN
    environment := 'development';
  END IF;

  -- Call the Edge function to send Slack and email notification
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/podcast-nomination-votes-notifier', project_id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object(
      'type', TG_OP,
      'table', TG_TABLE_NAME,
      'schema', TG_TABLE_SCHEMA,
      'vote_data', vote_data,
      'nomination_data', nomination_data,
      'podcast_data', podcast_data,
      'voter_profile', voter_profile,
      'nominee_profile', nominee_profile,
      'vote_count', vote_count,
      'environment', environment,
      'source', NEW.source
    )
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Step 13: Update batch_save_and_enrich_podcasts function (if it exists)
/*
Function: batch_save_and_enrich_podcasts
Description: Efficiently saves multiple podcasts and returns enriched data in a single operation.
             Handles both new podcasts and updates based on hash comparison.
Input: 
  podcast_data (JSONB[]) - Array of podcast objects with required fields
  nomination_limit (INTEGER) - Maximum number of nominations to return per podcast (NULL for no limit)
Output: Table of enriched podcast data with top_nominees and followers_count

Example Input: 
[
  {
    "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    "name": "The Joe Rogan Experience",
    "description": "Long form conversations...",
    "image_url": "https://example.com/podcast.jpg",
    "total_episodes_count": 2000,
    "itunes_id": 360084272,
    "genres": ["Comedy", "Society & Culture"],
    "hash": "abc123hash",
    "children_hash": "abc123childrenhash"
  },
  {
    "id": "b2c3d4e5-f6g7-8901-bcde-f23456789012",
    "name": "Tech Talk Weekly",
    "description": "Weekly tech discussions...",
    "image_url": "https://example.com/tech.jpg",
    "total_episodes_count": 150,
    "itunes_id": 123456789,
    "genres": ["Technology"],
    "hash": "def456hash",
    "children_hash": "def456childrenhash"
  }
]

Example Output: Same format as get_enriched_podcast_data but for all saved podcasts

Usage: Primary function for bulk podcast operations, typically called from API endpoints
       that need to save multiple podcasts from external sources and return complete data
*/
-- Function to batch save podcasts and return enriched data
DROP FUNCTION IF EXISTS batch_save_and_enrich_podcasts;
CREATE OR REPLACE FUNCTION batch_save_and_enrich_podcasts(podcast_data JSONB[], nomination_limit INTEGER DEFAULT NULL)
RETURNS TABLE (
  id UUID,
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
  rss_url TEXT,
  author JSON,
  top_nominees JSONB,
  followers_count BIGINT
)
LANGUAGE plpgsql
AS $$
DECLARE
  podcast_item JSONB;
  saved_podcast_ids UUID[] := '{}';
BEGIN
  -- Save each podcast and collect IDs
  FOREACH podcast_item IN ARRAY podcast_data
  LOOP
    DECLARE
      podcast_id UUID;
    BEGIN
      -- Save podcast and get the returned podcast ID
      SELECT sp.id INTO podcast_id FROM save_podcast_to_database(
        podcast_item->>'name',
        (podcast_item->>'itunes_id')::INTEGER,
        podcast_item->>'description',
        podcast_item->>'image_url',
        COALESCE((podcast_item->>'total_episodes_count')::INTEGER, 0),
        CASE 
          WHEN podcast_item->'genres' IS NOT NULL 
          THEN ARRAY(SELECT jsonb_array_elements_text(podcast_item->'genres'))
          ELSE '{}'::TEXT[]
        END,
        (podcast_item->>'popularity_rank')::INTEGER,
        podcast_item->>'hash',
        podcast_item->>'children_hash',
        podcast_item->>'rss_url',
        podcast_item->>'author_name',
        podcast_item->>'author_email'
      ) sp;
      
      saved_podcast_ids := saved_podcast_ids || ARRAY[podcast_id];
    END;
  END LOOP;
  
  -- Return enriched data for all saved podcasts
  RETURN QUERY
  SELECT 
    epd.id,
    epd.name,
    epd.slug,
    epd.description,
    epd.genres,
    epd.image_url,
    epd.total_episodes_count,
    epd.itunes_id,
    epd.popularity_rank,
    epd.hash,
    epd.children_hash,
    epd.created_at,
    epd.updated_at,
    epd.rss_url,
    epd.author,
    epd.top_nominees,
    epd.followers_count
  FROM get_enriched_podcast_data(saved_podcast_ids, nomination_limit) epd;
END;
$$;

-- Step 14: Update get_user_activity_feed function to use 'id' instead of 'taddy_id'
CREATE OR REPLACE FUNCTION get_user_activity_feed(
  user_id UUID,
  current_page INT DEFAULT 1,
  items_per_page INT DEFAULT 10
)
RETURNS TABLE (
  activity_type TEXT,
  activity_timestamp TIMESTAMPTZ,
  amount DECIMAL,
  petition_title TEXT,
  petition_description TEXT,
  petition_slug TEXT,
  podcast_title TEXT,
  podcast_slug TEXT,
  nominee_first_name TEXT,
  nominee_last_name TEXT,
  nominee_username TEXT,
  nominee_x_handle TEXT,
  nominee_image_url TEXT,
  referred_signer_first_name TEXT,
  referred_signer_last_name TEXT,
  referred_signer_username TEXT,
  referred_signer_x_handle TEXT,
  referred_signer_image_url TEXT,
  petition_image_url TEXT,
  podcast_image_url TEXT,
  activity_id UUID,
  total_count BIGINT
) LANGUAGE SQL STABLE AS $$

WITH activity_union AS (
  -- Pledge activities
  SELECT 
    'pledge' as activity_type,
    pb.created_at as activity_timestamp,
    pb.amount,
    p.title as petition_title,
    p.description as petition_description,
    p.slug as petition_slug,
    NULL::TEXT as podcast_title,
    NULL::TEXT as podcast_slug,
    NULL::TEXT as nominee_first_name,
    NULL::TEXT as nominee_last_name,
    NULL::TEXT as nominee_username,
    NULL::TEXT as nominee_x_handle,
    NULL::TEXT as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    p.image_url as petition_image_url,
    NULL::TEXT as podcast_image_url,
    pb.id as activity_id
  FROM petition_backers pb
  JOIN petitions p ON pb.petition_id = p.id
  WHERE pb.backer_id = user_id
    AND p.deleted_at IS NULL

  UNION ALL

  -- Petition signing activities (no amount field)
  SELECT 
    'petition_signing' as activity_type,
    ps.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    p.title as petition_title,
    p.description as petition_description,
    p.slug as petition_slug,
    NULL::TEXT as podcast_title,
    NULL::TEXT as podcast_slug,
    NULL::TEXT as nominee_first_name,
    NULL::TEXT as nominee_last_name,
    NULL::TEXT as nominee_username,
    NULL::TEXT as nominee_x_handle,
    NULL::TEXT as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    p.image_url as petition_image_url,
    NULL::TEXT as podcast_image_url,
    ps.id as activity_id
  FROM petition_signatures ps
  JOIN petitions p ON ps.petition_id = p.id
  WHERE ps.signer_id = user_id
    AND p.deleted_at IS NULL

  UNION ALL

  -- Podcast nomination activities (nominations made by the user)
  SELECT 
    'podcast_nomination' as activity_type,
    pn.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    NULL::TEXT as petition_title,
    NULL::TEXT as petition_description,
    NULL::TEXT as petition_slug,
    pod.name as podcast_title,
    pod.slug as podcast_slug,
    COALESCE(prof.first_name, rp.first_name) as nominee_first_name,
    COALESCE(prof.last_name, rp.last_name) as nominee_last_name,
    COALESCE(prof.username, rp.x_handle) as nominee_username,
    pn.x_handle as nominee_x_handle,
    COALESCE(prof.image_url, rp.image_url) as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    NULL::TEXT as petition_image_url,
    pod.image_url as podcast_image_url,
    pn.id as activity_id
  FROM podcast_nomination pn
  JOIN podcasts pod ON pn.podcast_id = pod.id
  LEFT JOIN profiles prof ON prof.x_handle = pn.x_handle
  LEFT JOIN reserved_profiles rp ON rp.x_handle = pn.x_handle AND prof.id IS NULL
  WHERE pn.nominator_id = user_id

  UNION ALL

  -- Referral activities (people the user referred)
  SELECT 
    'referral' as activity_type,
    pr.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    p.title as petition_title,
    p.description as petition_description,
    p.slug as petition_slug,
    NULL::TEXT as podcast_title,
    NULL::TEXT as podcast_slug,
    NULL::TEXT as nominee_first_name,
    NULL::TEXT as nominee_last_name,
    NULL::TEXT as nominee_username,
    NULL::TEXT as nominee_x_handle,
    NULL::TEXT as nominee_image_url,
    ref_prof.first_name as referred_signer_first_name,
    ref_prof.last_name as referred_signer_last_name,
    ref_prof.username as referred_signer_username,
    ref_prof.x_handle as referred_signer_x_handle,
    ref_prof.image_url as referred_signer_image_url,
    p.image_url as petition_image_url,
    NULL::TEXT as podcast_image_url,
    pr.id as activity_id
  FROM petition_referrals pr
  JOIN petition_signatures ps_ref ON pr.referred_signature_id = ps_ref.id
  JOIN petition_signatures ps_referrer ON pr.referrer_signature_id = ps_referrer.id
  JOIN petitions p ON ps_ref.petition_id = p.id
  JOIN profiles ref_prof ON ps_ref.signer_id = ref_prof.id
  WHERE ps_referrer.signer_id = user_id
    AND p.deleted_at IS NULL
),

-- Get total count
total_activities AS (
  SELECT COUNT(*) as total_count
  FROM activity_union
),

-- Apply pagination
paginated_activities AS (
  SELECT *
  FROM activity_union
  ORDER BY activity_timestamp DESC
  LIMIT items_per_page
  OFFSET (current_page - 1) * items_per_page
)

-- Final result with total count
SELECT 
  pa.activity_type,
  pa.activity_timestamp,
  pa.amount,
  pa.petition_title,
  pa.petition_description,
  pa.petition_slug,
  pa.podcast_title,
  pa.podcast_slug,
  pa.nominee_first_name,
  pa.nominee_last_name,
  pa.nominee_username,
  pa.nominee_x_handle,
  pa.nominee_image_url,
  pa.referred_signer_first_name,
  pa.referred_signer_last_name,
  pa.referred_signer_username,
  pa.referred_signer_x_handle,
  pa.referred_signer_image_url,
  pa.petition_image_url,
  pa.podcast_image_url,
  pa.activity_id,
  ta.total_count
FROM paginated_activities pa
CROSS JOIN total_activities ta
ORDER BY pa.activity_timestamp DESC;

$$;

COMMIT;
