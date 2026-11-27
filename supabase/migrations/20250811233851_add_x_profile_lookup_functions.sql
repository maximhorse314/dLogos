-- Migration: Create X handle search and node type update functionality
-- This migration adds:
-- 1. Trigger function to handle X handle changes
-- 2. Edge function integration for Apify API calls
-- 3. Automatic node type determination based on follower count

-- Create function to handle X profile lookup and node type update
CREATE OR REPLACE FUNCTION handle_x_profile_lookup()
RETURNS TRIGGER AS $$
DECLARE
  follower_count integer;
  new_node_type text;
  reserved_profile_exists boolean;
  clean_x_handle text;
  project_id text;
  supabase_url text;
BEGIN
  -- Only proceed if x_handle changed and new x_handle is not null
  IF (TG_OP = 'INSERT' AND NEW.x_handle IS NOT NULL) OR 
     (TG_OP = 'UPDATE' AND OLD.x_handle IS DISTINCT FROM NEW.x_handle AND NEW.x_handle IS NOT NULL) THEN
    
    -- Clean the x_handle (ensure it starts with @)
    IF NEW.x_handle LIKE '@%' THEN
      clean_x_handle := NEW.x_handle;
    ELSE
      clean_x_handle := '@' || NEW.x_handle;
    END IF;
    
    -- Update the cleaned x_handle
    NEW.x_handle := clean_x_handle;
    
    -- Check if x_handle already exists in reserved_profiles
    SELECT EXISTS(
      SELECT 1 FROM reserved_profiles 
      WHERE x_handle = clean_x_handle
    ) INTO reserved_profile_exists;
    
    IF reserved_profile_exists THEN
      -- Get follower count from existing reserved profile
      SELECT COALESCE(x_follower_count, 0)
      FROM reserved_profiles 
      WHERE x_handle = clean_x_handle
      INTO follower_count;
      
      -- Determine node type based on follower count (using 10,000 as threshold from constants)
      IF COALESCE(follower_count, 0) >= 10000 THEN
        new_node_type := 'kol';
      ELSE
        new_node_type := 'fan';
      END IF;
      
      -- Update the node_type in the current row
      NEW.node_type := new_node_type;
    ELSE
      -- X handle not found in reserved_profiles
      -- Call the edge function to fetch X profile data asynchronously
      BEGIN
        -- Get project ID from app_configs table
        SELECT value INTO project_id
        FROM app_configs 
        WHERE key = 'project_id'
        LIMIT 1;
        
        -- Construct Supabase URL from project ID
        IF project_id IS NOT NULL THEN
          supabase_url := 'https://' || project_id || '.supabase.co';
          
          -- Call x-profile-fetcher edge function
          PERFORM net.http_post(
            url := supabase_url || '/functions/v1/x-profile-fetcher',
            headers := jsonb_build_object(
              'Content-Type', 'application/json'
            ),
            body := jsonb_build_object(
              'x_handle', clean_x_handle,
              'profile_id', NEW.id::text
            )
          );
        ELSE
          RAISE WARNING 'Project ID not found in app_configs table for x_handle: %', clean_x_handle;
        END IF;
      EXCEPTION
        WHEN OTHERS THEN
          -- Log error but don't fail the trigger
          RAISE WARNING 'Failed to call x-profile-fetcher for handle %: %', clean_x_handle, SQLERRM;
      END;
      
      -- No need to set defaults - table defaults will apply (node_type = 'fan')
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create function to update profile after X data is fetched
CREATE OR REPLACE FUNCTION update_profile_from_x_data(
  p_profile_id uuid,
  p_x_handle text,
  p_follower_count integer
)
RETURNS void AS $$
DECLARE
  new_node_type text;
BEGIN
  -- Determine node type based on follower count
  IF COALESCE(p_follower_count, 0) >= 10000 THEN
    new_node_type := 'kol';
  ELSE
    new_node_type := 'fan';
  END IF;
  
  -- Update the profiles table with follower count and node type
  UPDATE profiles 
  SET 
    node_type = new_node_type,
    updated_at = now()
  WHERE id = p_profile_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger to call the function before INSERT or UPDATE on profiles
DROP TRIGGER IF EXISTS handle_x_profile_lookup_trigger ON profiles;
CREATE TRIGGER handle_x_profile_lookup_trigger
  BEFORE INSERT OR UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION handle_x_profile_lookup();

-- Grant necessary permissions
GRANT EXECUTE ON FUNCTION handle_x_profile_lookup() TO authenticated;
GRANT EXECUTE ON FUNCTION handle_x_profile_lookup() TO anon;
GRANT EXECUTE ON FUNCTION update_profile_from_x_data(uuid, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION update_profile_from_x_data(uuid, text, integer) TO service_role;

-- How this system works:
-- 1. When x_handle is updated in profiles table, the trigger fires
-- 2. If x_handle exists in reserved_profiles, use existing x_follower_count data
-- 3. If not found, call x-profile-fetcher edge function to fetch data from Apify
-- 4. The edge function will:
--    - Fetch X profile data via Apify API
--    - Save to reserved_profiles table with x_follower_count
--    - Update profiles table via update_profile_from_x_data function
-- 
-- Note: Make sure the project_id is configured in the app_configs table:
-- INSERT INTO app_configs (key, value) VALUES ('project_id', 'your-supabase-project-id');


------------------------------------------------------------------------------
-- Create RPC function to get KOL activity metrics (Version 1)
-- This function calculates comprehensive KOL metrics in a single database operation
-- 
-- Differences from the original get_kol_activity_metrics():
-- - Returns total_podcasts_count instead of total_petitions_count
-- - total_podcasts_count: Number of distinct podcasts the KOL was nominated for
-- - total_petitions_count (original): Number of petitions where KOL is a speaker
DROP FUNCTION IF EXISTS get_kol_activity_metrics(text);

CREATE OR REPLACE FUNCTION get_kol_activity_metrics(
  p_x_handle TEXT
)
RETURNS TABLE (
  total_pledge_amount NUMERIC,
  total_podcasts_count BIGINT,
  total_votes_count BIGINT
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  -- Get KOL activity metrics in a single query with CTEs for performance
  RETURN QUERY
  WITH petition_metrics AS (
    -- Get petition-related metrics for this KOL
    SELECT 
      COALESCE(SUM(p.current_amount), 0) as pledge_amount
    FROM petitions p
    INNER JOIN petition_speakers ps ON p.id = ps.petition_id
    WHERE ps.x_handle = p_x_handle
      AND p.deleted_at IS NULL
  ),
  podcast_metrics AS (
    -- Get podcast nomination and vote metrics for this KOL
    SELECT 
      COUNT(DISTINCT pn.podcast_id) as podcasts_count,
      COALESCE(COUNT(pnv.id), 0) as votes_count
    FROM podcast_nomination pn
    LEFT JOIN podcast_nomination_votes pnv ON pn.id = pnv.nomination_id
    WHERE pn.x_handle = p_x_handle
  )
  SELECT 
    pm.pledge_amount::NUMERIC as total_pledge_amount,
    pcm.podcasts_count as total_podcasts_count,
    pcm.votes_count as total_votes_count
  FROM petition_metrics pm
  CROSS JOIN podcast_metrics pcm;
END;
$$;

-- Grant permissions to the function
GRANT EXECUTE ON FUNCTION get_kol_activity_metrics TO authenticated;
GRANT EXECUTE ON FUNCTION get_kol_activity_metrics TO service_role;
GRANT EXECUTE ON FUNCTION get_kol_activity_metrics TO anon;

------------------------------------------------------------------------------
-- Create RPC function to get list of KOLs with comprehensive metrics and sorting
-- 
-- This function returns a list of Key Opinion Leaders (KOLs) sorted by various metrics:
-- - number of podcasts that the KOL was nominated for
-- - X (Twitter) follower count  
-- - most recent date the KOL was nominated across all podcasts
--
-- Data Sources and Priority:
-- 1. Primary source: profiles table (takes precedence if x_handle exists)
-- 2. Fallback source: reserved_profiles table (used when x_handle not in profiles)
-- 
-- Returned Fields:
-- - Profile information: first_name, last_name, image_url, x_handle, bio, x_follower_count
-- - created_at: Only available from profiles table (null for reserved_profiles only)
-- - Metrics from get_kol_activity_metrics():
--   * total_pledge_amount: Sum of current_amount from petitions where KOL is speaker
--   * total_podcasts_count: Number of distinct podcasts the KOL was nominated for
--   * total_votes_count: Total votes received across all podcast nominations
-- - latest_nomination_date: Most recent nomination date across all podcasts
--
-- Sorting Options (sort_by parameter):
-- - 'podcasts_count': Sort by number of podcasts nominated for (DESC)
-- - 'x_follower_count': Sort by X follower count (DESC) 
-- - 'latest_nomination': Sort by most recent nomination date (DESC)
--
-- Performance Considerations:
-- - Uses CTEs for efficient data aggregation
-- - Joins only necessary tables based on available nominations
-- - Indexes recommended on: podcast_nomination(x_handle), reserved_profiles(x_handle)
--
-- Usage Examples:
-- SELECT * FROM get_kols_list('podcasts_count', 50, 1);    -- First 50 by podcast count (page 1)
-- SELECT * FROM get_kols_list('x_follower_count', 20, 1);  -- First 20 by followers (page 1)
-- SELECT * FROM get_kols_list('latest_nomination', 10, 2); -- Second page of 10 most recently nominated
--
CREATE OR REPLACE FUNCTION get_kols_list(
  sort_by TEXT DEFAULT 'podcasts_count',  -- Sort criteria: 'podcasts_count', 'x_follower_count', 'latest_nomination'
  items_per_page INTEGER DEFAULT 50,      -- Number of items per page
  current_page INTEGER DEFAULT 1          -- Current page number (1-based)
)
RETURNS TABLE (
  x_handle VARCHAR,
  first_name VARCHAR,
  last_name VARCHAR,
  image_url TEXT,
  bio TEXT,
  created_at TIMESTAMPTZ,
  x_follower_count INTEGER,
  total_pledge_amount NUMERIC,
  total_podcasts_count BIGINT,
  total_votes_count BIGINT,
  latest_nomination_date TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  RETURN QUERY
  WITH nominated_kols AS (
    -- Get all unique x_handles that have been nominated for podcasts
    -- along with their latest nomination date and podcast count
    SELECT 
      pn.x_handle,
      COUNT(DISTINCT pn.podcast_id) as podcasts_count,
      MAX(pn.created_at) as latest_nomination_date
    FROM podcast_nomination pn
    GROUP BY pn.x_handle
  ),
  kol_profiles AS (
    -- Get profile information with priority: profiles table > reserved_profiles table
    SELECT 
      nk.x_handle,
      nk.podcasts_count,
      nk.latest_nomination_date,
      -- Use profiles data if available, otherwise fall back to reserved_profiles
      COALESCE(p.first_name, rp.first_name)::VARCHAR as first_name,
      COALESCE(p.last_name, rp.last_name)::VARCHAR as last_name,
      COALESCE(p.image_url, rp.image_url) as image_url,
      COALESCE(p.bio, rp.bio) as bio,
      p.created_at, -- Only available from profiles table
      COALESCE(rp.x_follower_count, 0) as x_follower_count
    FROM nominated_kols nk
    LEFT JOIN profiles p ON p.x_handle = nk.x_handle
    LEFT JOIN reserved_profiles rp ON rp.x_handle = nk.x_handle
    -- Ensure we have at least basic profile data from either source
    WHERE (p.x_handle IS NOT NULL OR rp.x_handle IS NOT NULL)
      -- Filter out fans: only include KOLs
      AND (p.node_type = 'kol' OR COALESCE(rp.x_follower_count, 0) >= 10000)
  ),
  kol_metrics AS (
    -- Get activity metrics for each KOL using the existing function
    SELECT 
      kp.*,
      metrics.total_pledge_amount,
      metrics.total_podcasts_count,
      metrics.total_votes_count
    FROM kol_profiles kp
    CROSS JOIN LATERAL get_kol_activity_metrics(kp.x_handle) as metrics
  )
  -- Final selection with dynamic sorting
  SELECT 
    km.x_handle::VARCHAR,
    km.first_name::VARCHAR,
    km.last_name::VARCHAR,
    km.image_url,
    km.bio,
    km.created_at,
    km.x_follower_count,
    km.total_pledge_amount,
    km.total_podcasts_count,
    km.total_votes_count,
    km.latest_nomination_date
  FROM kol_metrics km
  ORDER BY 
    CASE 
      WHEN sort_by = 'podcasts_count' THEN km.total_podcasts_count::NUMERIC
      WHEN sort_by = 'x_follower_count' THEN km.x_follower_count::NUMERIC
      ELSE 0 -- Default case for non-numeric sorts
    END DESC,
    CASE 
      WHEN sort_by = 'latest_nomination' THEN km.latest_nomination_date
      ELSE NULL
    END DESC NULLS LAST,
    -- Secondary sort by x_handle for consistent ordering
    km.x_handle ASC
  LIMIT items_per_page
  OFFSET (current_page - 1) * items_per_page;
END;
$$;

-- Grant permissions to the function
GRANT EXECUTE ON FUNCTION get_kols_list TO authenticated;
GRANT EXECUTE ON FUNCTION get_kols_list TO service_role;
GRANT EXECUTE ON FUNCTION get_kols_list TO anon;

--
-- Function: get_kol_by_x_handle
-- Description: Returns a single KOL profile with complete metrics by x_handle
-- Parameters:
--   - p_x_handle: The Twitter handle to look up (with or without @)
-- Returns: Single row with complete KOL profile and metrics data
--
-- This function returns detailed information for a specific KOL by their x_handle,
-- including KOLs who exist in profiles/reserved_profiles but have no podcast nominations.
--
-- Performance Considerations:
-- - Uses efficient CTEs with UNION ALL for data aggregation
-- - Leverages existing get_kol_activity_metrics function
-- - Indexes recommended on: podcast_nomination(x_handle), reserved_profiles(x_handle), profiles(x_handle)
-- - Handles cases where KOL exists but has no nominations (returns zeros for nomination metrics)
-- - Uses UNION ALL instead of FULL OUTER JOIN for PostgreSQL compatibility
--
-- Usage Examples:
-- SELECT * FROM get_kol_by_x_handle('@elonmusk');  -- Get Elon Musk's KOL profile
-- SELECT * FROM get_kol_by_x_handle('sama');       -- Get Sam Altman's KOL profile (without @)
--
CREATE OR REPLACE FUNCTION get_kol_by_x_handle(
  p_x_handle TEXT  -- The x_handle to look up
)
RETURNS TABLE (
  x_handle VARCHAR,
  first_name VARCHAR,
  last_name VARCHAR,
  image_url TEXT,
  bio TEXT,
  created_at TIMESTAMPTZ,
  x_follower_count INTEGER,
  total_pledge_amount NUMERIC,
  total_podcasts_count BIGINT,
  total_votes_count BIGINT,
  latest_nomination_date TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  formatted_handle TEXT;
BEGIN
  -- Normalize the x_handle format (ensure it starts with @)
  formatted_handle := CASE 
    WHEN p_x_handle LIKE '@%' THEN p_x_handle
    ELSE '@' || p_x_handle
  END;

  RETURN QUERY
  WITH profile_data AS (
    -- Get profile from profiles table if it exists
    SELECT 
      p.x_handle,
      p.first_name::VARCHAR as first_name,
      p.last_name::VARCHAR as last_name,
      p.image_url,
      p.bio,
      p.created_at,
      0 as x_follower_count, -- profiles table doesn't have follower count
      'profiles' as source_table
    FROM profiles p
    WHERE p.x_handle = formatted_handle
      AND p.node_type = 'kol'
    
    UNION ALL
    
    -- Get profile from reserved_profiles table if not in profiles table
    SELECT 
      rp.x_handle,
      rp.first_name::VARCHAR as first_name,
      rp.last_name::VARCHAR as last_name,
      rp.image_url,
      rp.bio,
      NULL as created_at, -- reserved_profiles doesn't have created_at
      COALESCE(rp.x_follower_count, 0) as x_follower_count,
      'reserved_profiles' as source_table
    FROM reserved_profiles rp
    WHERE rp.x_handle = formatted_handle
      AND COALESCE(rp.x_follower_count, 0) >= 10000
      AND NOT EXISTS (
        SELECT 1 FROM profiles p 
        WHERE p.x_handle = formatted_handle AND p.node_type = 'kol'
      )
  ),
  kol_profile AS (
    -- Select the best profile data (profiles takes priority over reserved_profiles)
    SELECT 
      pd.x_handle,
      pd.first_name,
      pd.last_name,
      pd.image_url,
      pd.bio,
      pd.created_at,
      pd.x_follower_count
    FROM profile_data pd
    ORDER BY CASE WHEN pd.source_table = 'profiles' THEN 1 ELSE 2 END
    LIMIT 1
  ),
  nominated_kol AS (
    -- Get nomination data for the specific x_handle
    -- along with their latest nomination date
    SELECT 
      pn.x_handle,
      MAX(pn.created_at) as latest_nomination_date
    FROM podcast_nomination pn
    WHERE pn.x_handle = formatted_handle
    GROUP BY pn.x_handle
  ),
  kol_with_nominations AS (
    -- Combine profile data with nomination data
    SELECT 
      kp.x_handle,
      kp.first_name,
      kp.last_name,
      kp.image_url,
      kp.bio,
      kp.created_at,
      kp.x_follower_count,
      nk.latest_nomination_date
    FROM kol_profile kp
    LEFT JOIN nominated_kol nk ON nk.x_handle = kp.x_handle
  ),
  kol_metrics AS (
    -- Get activity metrics for the KOL using the existing function
    SELECT 
      kwn.*,
      metrics.total_pledge_amount,
      metrics.total_podcasts_count,
      metrics.total_votes_count
    FROM kol_with_nominations kwn
    CROSS JOIN LATERAL get_kol_activity_metrics(kwn.x_handle) as metrics
  )
  -- Final selection
  SELECT 
    km.x_handle::VARCHAR,
    km.first_name::VARCHAR,
    km.last_name::VARCHAR,
    km.image_url,
    km.bio,
    km.created_at,
    km.x_follower_count,
    km.total_pledge_amount,
    km.total_podcasts_count,
    km.total_votes_count,
    km.latest_nomination_date
  FROM kol_metrics km;
END;
$$;


-- Grant permissions to the function
GRANT EXECUTE ON FUNCTION get_kol_by_x_handle TO authenticated;
GRANT EXECUTE ON FUNCTION get_kol_by_x_handle TO service_role;
GRANT EXECUTE ON FUNCTION get_kol_by_x_handle TO anon;
