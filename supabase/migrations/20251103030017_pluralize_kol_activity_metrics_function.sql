-- Drop the old version of the function (with different signature)
DROP FUNCTION IF EXISTS get_kol_activity_metrics;

CREATE OR REPLACE FUNCTION get_kol_activity_metrics(
  p_x_handles TEXT[]
)
RETURNS TABLE (
  x_handle TEXT,
  total_pledge_amount NUMERIC,
  total_podcasts_count BIGINT,
  total_votes_count BIGINT
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  -- Get KOL activity metrics for multiple x_handles, preserving input order
  RETURN QUERY
  SELECT 
    handles.x_handle,
    COALESCE(petition_metrics.pledge_amount, 0)::NUMERIC as total_pledge_amount,
    COALESCE(podcast_metrics.podcasts_count, 0) as total_podcasts_count,
    COALESCE(podcast_metrics.votes_count, 0) as total_votes_count
  FROM 
    unnest(p_x_handles) WITH ORDINALITY AS handles(x_handle, ord)
  LEFT JOIN LATERAL (
    -- Get petition-related metrics for this KOL
    SELECT 
      SUM(p.current_amount) as pledge_amount
    FROM petitions p
    INNER JOIN petition_speakers ps ON p.id = ps.petition_id
    WHERE ps.x_handle = handles.x_handle
      AND p.deleted_at IS NULL
  ) petition_metrics ON true
  LEFT JOIN LATERAL (
    -- Get podcast nomination and vote metrics for this KOL
    SELECT 
      COUNT(DISTINCT pn.podcast_id) as podcasts_count,
      COUNT(pnv.id) as votes_count
    FROM podcast_nomination pn
    LEFT JOIN podcast_nomination_votes pnv ON pn.id = pnv.nomination_id
    WHERE pn.x_handle = handles.x_handle
  ) podcast_metrics ON true
  ORDER BY handles.ord;
END;
$$;

-- Grant permissions to the function
GRANT EXECUTE ON FUNCTION get_kol_activity_metrics TO authenticated;
GRANT EXECUTE ON FUNCTION get_kol_activity_metrics TO service_role;
GRANT EXECUTE ON FUNCTION get_kol_activity_metrics TO anon;

------------------------------------------------------------------------------
-- Update get_kols_list function to use the new pluralized get_kol_activity_metrics
--
DROP FUNCTION IF EXISTS get_kols_list;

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
  all_handles AS (
    -- Collect all x_handles to fetch metrics in one call
    SELECT ARRAY_AGG(kp.x_handle ORDER BY kp.x_handle) as handles_array
    FROM kol_profiles kp
  ),
  kol_metrics AS (
    -- Get activity metrics for all KOLs in one function call
    SELECT 
      kp.*,
      metrics.total_pledge_amount,
      metrics.total_podcasts_count,
      metrics.total_votes_count
    FROM kol_profiles kp
    LEFT JOIN LATERAL (
      SELECT * FROM get_kol_activity_metrics(
        (SELECT handles_array FROM all_handles)
      ) AS m WHERE m.x_handle = kp.x_handle
    ) metrics ON true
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

------------------------------------------------------------------------------
-- Update get_kol_by_x_handle function to use the new pluralized get_kol_activity_metrics
--
DROP FUNCTION IF EXISTS get_kol_by_x_handle;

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
    -- Get activity metrics for the KOL using the pluralized function
    SELECT 
      kwn.*,
      COALESCE(metrics.total_pledge_amount, 0) as total_pledge_amount,
      COALESCE(metrics.total_podcasts_count, 0) as total_podcasts_count,
      COALESCE(metrics.total_votes_count, 0) as total_votes_count
    FROM kol_with_nominations kwn
    LEFT JOIN LATERAL (
      SELECT * FROM get_kol_activity_metrics(ARRAY[kwn.x_handle])
    ) metrics ON true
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
