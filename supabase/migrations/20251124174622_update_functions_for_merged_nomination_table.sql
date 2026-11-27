-- Migration: Update functions to work with merged podcast_nomination_votes table
-- This migration updates all RPC functions to work with the new merged table structure

-- Drop old functions that are no longer needed after table merge
DROP FUNCTION IF EXISTS get_podcast_nominations_by_p_id(UUID, INTEGER);
DROP FUNCTION IF EXISTS get_podcast_nominations_by_ids(UUID[]);
DROP FUNCTION IF EXISTS get_nominated_podcasts_by_x_handle(TEXT, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS get_enriched_podcast_data(UUID[], INTEGER);
DROP FUNCTION IF EXISTS batch_save_and_enrich_podcasts(JSONB[], INTEGER);
DROP FUNCTION IF EXISTS get_podcast_counts(UUID[]);

-- New: supports flexible DISTINCT clause via boolean parameters
-- Examples:
--   (true, true, true): COUNT(DISTINCT (podcast_id, x_handle, voter_id)) - unique votes (default)
--   (true, true, false): COUNT(DISTINCT (podcast_id, x_handle)) - unique nominations
--   (false, true, false): COUNT(DISTINCT x_handle) - unique nominees
--   (true, false, false): COUNT(DISTINCT podcast_id) - unique podcasts
--   (false, false, true): COUNT(DISTINCT voter_id) - unique voters
--   (false, false, false): COUNT(*) - total votes

DROP FUNCTION IF EXISTS get_podcast_nomination_votes_count(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN);
CREATE OR REPLACE FUNCTION get_podcast_nomination_votes_count(
  p_podcast_id UUID DEFAULT NULL,
  p_x_handle TEXT DEFAULT NULL,
  p_voter_id UUID DEFAULT NULL,
  p_distinct_podcast BOOLEAN DEFAULT TRUE,
  p_distinct_x_handle BOOLEAN DEFAULT TRUE,
  p_distinct_voter BOOLEAN DEFAULT TRUE
)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  -- Optimization: (true, true, true) and (false, false, false) produce same result
  -- due to unique constraint on (podcast_id, x_handle, voter_id)
  IF (p_distinct_podcast AND p_distinct_x_handle AND p_distinct_voter) OR
     (NOT p_distinct_podcast AND NOT p_distinct_x_handle AND NOT p_distinct_voter) THEN
    -- Count all rows - equivalent to counting unique (podcast_id, x_handle, voter_id) tuples
    RETURN (SELECT COUNT(*) FROM public.podcast_nomination_votes pnv
      WHERE (p_podcast_id IS NULL OR pnv.podcast_id = p_podcast_id) 
        AND (p_x_handle IS NULL OR pnv.x_handle = p_x_handle) 
        AND (p_voter_id IS NULL OR pnv.voter_id = p_voter_id));
  END IF;

  -- Count distinct combinations for partial distinct cases
  RETURN (
    SELECT COUNT(DISTINCT 
      CASE 
        WHEN p_distinct_podcast AND p_distinct_x_handle 
          THEN ROW(pnv.podcast_id, pnv.x_handle, NULL)::TEXT
        WHEN p_distinct_podcast AND p_distinct_voter 
          THEN ROW(pnv.podcast_id, NULL, pnv.voter_id)::TEXT
        WHEN p_distinct_x_handle AND p_distinct_voter 
          THEN ROW(NULL, pnv.x_handle, pnv.voter_id)::TEXT
        WHEN p_distinct_podcast 
          THEN ROW(pnv.podcast_id, NULL, NULL)::TEXT
        WHEN p_distinct_x_handle 
          THEN ROW(NULL, pnv.x_handle, NULL)::TEXT
        WHEN p_distinct_voter 
          THEN ROW(NULL, NULL, pnv.voter_id)::TEXT
      END
    )
    FROM public.podcast_nomination_votes pnv
    WHERE 
      (p_podcast_id IS NULL OR pnv.podcast_id = p_podcast_id) AND
      (p_x_handle IS NULL OR pnv.x_handle = p_x_handle) AND
      (p_voter_id IS NULL OR pnv.voter_id = p_voter_id)
  );
END;
$$;

-- Update get_podcast_engagement_metrics to use updated function signatures
DROP FUNCTION IF EXISTS get_podcast_engagement_metrics(UUID[]);
CREATE OR REPLACE FUNCTION get_podcast_engagement_metrics(p_podcast_ids UUID[])
RETURNS JSON
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  result JSON;
BEGIN
  -- Get metrics for all podcast IDs using existing functions and inline queries
  SELECT json_agg(
    json_build_object(
      'podcast_id', podcast_id,
      'followers_count', COALESCE(followers_count, 0),
      'nominations_count', COALESCE(nominations_count, 0),
      'votes_count', COALESCE(votes_count, 0)
    )
  ) INTO result
  FROM (
    SELECT 
      podcast_id,
      -- Use existing function to get followers count
      get_podcast_followers_count(podcast_id) AS followers_count,
      -- Use existing function to get nominations count (unique podcast_id + x_handle combinations)
      get_podcast_nomination_votes_count(podcast_id, NULL, NULL, true, true, false) AS nominations_count,
      -- Use existing function to get votes count
      get_podcast_nomination_votes_count(podcast_id, NULL, NULL) AS votes_count
    FROM unnest(p_podcast_ids) AS podcast_id
  ) metrics;
  
  RETURN COALESCE(result, '[]'::json);
END;
$$;

-- Get podcast votes with pagination
CREATE OR REPLACE FUNCTION get_podcast_votes(
  p_podcast_id UUID DEFAULT NULL,
  p_x_handle TEXT DEFAULT NULL,
  p_voter_id UUID DEFAULT NULL,
  p_current_page INTEGER DEFAULT 1,
  p_items_per_page INTEGER DEFAULT 10,
  p_include_podcast BOOLEAN DEFAULT TRUE,
  p_include_nominee BOOLEAN DEFAULT TRUE,
  p_include_voter BOOLEAN DEFAULT TRUE
)
RETURNS TABLE (
  id UUID,
  podcast_id UUID,
  voter_id UUID,
  x_handle TEXT,
  comment TEXT,
  source TEXT,
  content_url TEXT,
  image_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  -- conditional details
  podcast JSONB,
  nominee JSONB,
  voter JSONB
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_offset INTEGER;
BEGIN
  -- Calculate offset for pagination
  v_offset := (p_current_page - 1) * p_items_per_page;
  
  RETURN QUERY
  SELECT 
    pnv.id,
    pnv.podcast_id,
    pnv.voter_id,
    pnv.x_handle,
    pnv.comment,
    pnv.source,
    pnv.content_url,
    pnv.image_url,
    pnv.created_at,
    pnv.updated_at,
    -- Conditionally include podcast details
    CASE 
      WHEN p_include_podcast THEN
        jsonb_build_object(
          'id', pod.id,
          'name', pod.name,
          'slug', pod.slug,
          'image_url', pod.image_url,
          'description', pod.description
        )
      ELSE NULL
    END AS podcast,
    -- Conditionally include nominee details
    CASE 
      WHEN p_include_nominee THEN
        jsonb_build_object(
          'first_name', COALESCE(prof.first_name, rp.first_name),
          'last_name', COALESCE(prof.last_name, rp.last_name),
          'x_handle', pnv.x_handle,
          'bio', COALESCE(prof.bio, rp.bio),
          'image_url', COALESCE(prof.image_url, rp.image_url)
        )
      ELSE NULL
    END AS nominee,
    -- Conditionally include voter details
    CASE 
      WHEN p_include_voter THEN
        jsonb_build_object(
          'first_name', voter.first_name,
          'last_name', voter.last_name,
          'x_handle', voter.x_handle,
          'email', voter.email,
          'bio', voter.bio,
          'image_url', voter.image_url,
          'website', voter.website,
          'username', voter.username
        )
      ELSE NULL
    END AS voter
  FROM public.podcast_nomination_votes pnv
  LEFT JOIN public.profiles voter ON voter.id = pnv.voter_id
  LEFT JOIN public.podcasts pod ON pod.id = pnv.podcast_id
  LEFT JOIN public.profiles prof ON prof.x_handle = pnv.x_handle
  LEFT JOIN public.reserved_profiles rp ON rp.x_handle = pnv.x_handle AND prof.id IS NULL
  WHERE 
    (p_podcast_id IS NULL OR pnv.podcast_id = p_podcast_id) AND
    (p_x_handle IS NULL OR pnv.x_handle = p_x_handle) AND
    (p_voter_id IS NULL OR pnv.voter_id = p_voter_id)
  ORDER BY pnv.created_at DESC
  LIMIT p_items_per_page
  OFFSET v_offset;
END;
$$;

-- Get podcast nomination votes with nominee profiles and voter details
CREATE OR REPLACE FUNCTION get_podcast_nomination_votes(
  p_podcast_id UUID DEFAULT NULL,
  p_x_handle TEXT DEFAULT NULL,
  p_voter_id UUID DEFAULT NULL,
  p_group_by_podcast BOOLEAN DEFAULT TRUE,
  p_group_by_x_handle BOOLEAN DEFAULT TRUE,
  p_group_by_voter BOOLEAN DEFAULT TRUE,
  p_nominations_page INTEGER DEFAULT 1,
  p_nominations_per_page INTEGER DEFAULT 10,
  p_votes_page INTEGER DEFAULT 1,
  p_votes_per_page INTEGER DEFAULT 10,
  p_include_podcast BOOLEAN DEFAULT TRUE,
  p_include_nominee BOOLEAN DEFAULT TRUE,
  p_include_voter BOOLEAN DEFAULT TRUE,
  p_include_votes BOOLEAN DEFAULT TRUE,
  p_include_votes_podcast BOOLEAN DEFAULT TRUE,
  p_include_votes_nominee BOOLEAN DEFAULT TRUE,
  p_include_votes_voter BOOLEAN DEFAULT TRUE
)
RETURNS TABLE (
  podcast_id UUID,
  x_handle TEXT,
  voter_id UUID,
  votes_count BIGINT,
  -- conditional details
  podcast JSONB,
  nominee JSONB,
  voter JSONB,
  votes JSONB
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_nominations_offset INTEGER;
  v_votes_offset INTEGER;
  v_group_by_clause TEXT;
  v_query TEXT;
BEGIN
  -- Calculate offset for nominations pagination
  v_nominations_offset := (p_nominations_page - 1) * p_nominations_per_page;
  
  -- Calculate offset for votes pagination
  v_votes_offset := (p_votes_page - 1) * p_votes_per_page;
  
  -- Build dynamic GROUP BY clause
  v_group_by_clause := '';
  IF p_group_by_podcast THEN
    v_group_by_clause := 'pnv.podcast_id';
  END IF;
  IF p_group_by_x_handle THEN
    IF v_group_by_clause != '' THEN
      v_group_by_clause := v_group_by_clause || ', ';
    END IF;
    v_group_by_clause := v_group_by_clause || 'pnv.x_handle';
  END IF;
  IF p_group_by_voter THEN
    IF v_group_by_clause != '' THEN
      v_group_by_clause := v_group_by_clause || ', ';
    END IF;
    v_group_by_clause := v_group_by_clause || 'pnv.voter_id';
  END IF;
  
  -- If no grouping specified, count all as one aggregate
  IF v_group_by_clause = '' THEN
    v_group_by_clause := '1'; -- GROUP BY constant for total aggregate
  END IF;
  
  -- Return aggregated nominations with vote counts
  RETURN QUERY
  EXECUTE format($sql$
    SELECT 
      nom.podcast_id,
      nom.x_handle,
      nom.voter_id,
      nom.votes_count,
      CASE 
        WHEN $1 THEN
          jsonb_build_object(
            'id', pod.id,
            'name', pod.name,
            'slug', pod.slug,
            'image_url', pod.image_url,
            'description', pod.description
          )
        ELSE NULL
      END AS podcast,
      CASE 
        WHEN $2 THEN
          jsonb_build_object(
            'first_name', rp.first_name,
            'last_name', rp.last_name,
            'x_handle', rp.x_handle,
            'bio', rp.bio,
            'image_url', rp.image_url
          )
        ELSE NULL
      END AS nominee,
      CASE 
        WHEN $3 THEN
          jsonb_build_object(
            'id', p.id,
            'first_name', p.first_name,
            'last_name', p.last_name,
            'x_handle', p.x_handle,
            'bio', p.bio,
            'image_url', p.image_url,
            'email', p.email
          )
        ELSE NULL
      END AS voter,
      CASE 
        WHEN $4 THEN
          (
            SELECT jsonb_agg(voter_data)
            FROM (
              SELECT * FROM get_podcast_votes(
                nom.podcast_id, 
                nom.x_handle, 
                nom.voter_id,
                $5, 
                $6, 
                $7, 
                $8, 
                $9
              )
            ) AS voter_data
          )
        ELSE NULL
      END AS votes
    FROM (
      SELECT 
        %s AS podcast_id,
        %s AS x_handle,
        %s AS voter_id,
        COUNT(*) AS votes_count
      FROM public.podcast_nomination_votes pnv
      WHERE 
        ($10 IS NULL OR pnv.podcast_id = $10) AND
        ($11 IS NULL OR pnv.x_handle = $11) AND
        ($12 IS NULL OR pnv.voter_id = $12)
      GROUP BY %s
      ORDER BY votes_count DESC
      LIMIT $13
      OFFSET $14
    ) nom
    LEFT JOIN public.reserved_profiles rp ON rp.x_handle = nom.x_handle
    LEFT JOIN public.podcasts pod ON pod.id = nom.podcast_id
    LEFT JOIN public.profiles p ON p.id = nom.voter_id
    ORDER BY nom.votes_count DESC
  $sql$,
    -- SELECT clause for podcast_id
    CASE WHEN p_group_by_podcast THEN 'pnv.podcast_id' ELSE 'NULL::uuid' END,
    -- SELECT clause for x_handle
    CASE WHEN p_group_by_x_handle THEN 'pnv.x_handle' ELSE 'NULL::text' END,
    -- SELECT clause for voter_id
    CASE WHEN p_group_by_voter THEN 'pnv.voter_id' ELSE 'NULL::uuid' END,
    -- GROUP BY clause
    v_group_by_clause
  )
  USING 
    p_include_podcast,           -- $1
    p_include_nominee,           -- $2
    p_include_voter,             -- $3
    p_include_votes,             -- $4
    p_votes_page,                -- $5
    p_votes_per_page,            -- $6
    p_include_votes_podcast,     -- $7
    p_include_votes_nominee,     -- $8
    p_include_votes_voter,       -- $9
    p_podcast_id,                -- $10
    p_x_handle,                  -- $11
    p_voter_id,                  -- $12
    p_nominations_per_page,      -- $13
    v_nominations_offset;        -- $14
END;
$$;

-- Drop old get_kol_activity_metrics functions (both array and single text versions)
DROP FUNCTION IF EXISTS get_kol_activity_metrics(TEXT[]);

-- Get user activity metrics (refactored from get_kol_activity_metrics)
CREATE OR REPLACE FUNCTION get_user_activity_metrics(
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
  -- Get user activity metrics for multiple x_handles, preserving input order
  RETURN QUERY
  SELECT 
    handles.x_handle,
    COALESCE(petition_metrics.pledge_amount, 0)::NUMERIC as total_pledge_amount,
    COALESCE(podcast_metrics.podcasts_count, 0) as total_podcasts_count,
    COALESCE(podcast_metrics.votes_count, 0) as total_votes_count
  FROM 
    unnest(p_x_handles) WITH ORDINALITY AS handles(x_handle, ord)
  LEFT JOIN LATERAL (
    -- Get petition-related metrics for this user
    SELECT 
      SUM(p.current_amount) as pledge_amount
    FROM petitions p
    INNER JOIN petition_speakers ps ON p.id = ps.petition_id
    WHERE ps.x_handle = handles.x_handle
      AND p.deleted_at IS NULL
  ) petition_metrics ON true
  LEFT JOIN LATERAL (
    -- Get podcast nomination and vote metrics for this user (using merged table)
    SELECT 
      COUNT(DISTINCT pnv.podcast_id) as podcasts_count,
      COUNT(*) as votes_count
    FROM podcast_nomination_votes pnv
    WHERE pnv.x_handle = handles.x_handle
  ) podcast_metrics ON true
  ORDER BY handles.ord;
END;
$$;

-- Drop old get_kols_list function
DROP FUNCTION IF EXISTS get_kols_list(TEXT, INTEGER, INTEGER);

-- Update get_user_list function (renamed from get_kols_list)
CREATE OR REPLACE FUNCTION get_user_list(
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
  WITH nominated_users AS (
    -- Get all unique x_handles that have been nominated for podcasts (using merged table)
    -- along with podcast metrics
    SELECT 
      pnv.x_handle,
      COUNT(DISTINCT pnv.podcast_id) as total_podcasts_count,
      COUNT(*) as total_votes_count,
      MAX(pnv.created_at) as latest_nomination_date
    FROM podcast_nomination_votes pnv
    GROUP BY pnv.x_handle
  ),
  user_profiles AS (
    -- Get profile information with priority: profiles table > reserved_profiles table
    SELECT 
      nu.x_handle,
      nu.total_podcasts_count,
      nu.total_votes_count,
      nu.latest_nomination_date,
      -- Use profiles data if available, otherwise fall back to reserved_profiles
      COALESCE(p.first_name, rp.first_name)::VARCHAR as first_name,
      COALESCE(p.last_name, rp.last_name)::VARCHAR as last_name,
      COALESCE(p.image_url, rp.image_url) as image_url,
      COALESCE(p.bio, rp.bio) as bio,
      p.created_at, -- Only available from profiles table
      COALESCE(rp.x_follower_count, 0) as x_follower_count
    FROM nominated_users nu
    LEFT JOIN profiles p ON p.x_handle = nu.x_handle
    LEFT JOIN reserved_profiles rp ON rp.x_handle = nu.x_handle
    -- Ensure we have at least basic profile data from either source
    WHERE (p.x_handle IS NOT NULL OR rp.x_handle IS NOT NULL)
  ),
  user_metrics AS (
    -- Add petition pledge amounts
    SELECT 
      up.*,
      COALESCE(petition_metrics.pledge_amount, 0)::NUMERIC as total_pledge_amount
    FROM user_profiles up
    LEFT JOIN LATERAL (
      -- Get petition-related metrics for this user
      SELECT 
        SUM(p.current_amount) as pledge_amount
      FROM petitions p
      INNER JOIN petition_speakers ps ON p.id = ps.petition_id
      WHERE ps.x_handle = up.x_handle
        AND p.deleted_at IS NULL
    ) petition_metrics ON true
  )
  -- Final selection with dynamic sorting
  SELECT 
    um.x_handle::VARCHAR,
    um.first_name::VARCHAR,
    um.last_name::VARCHAR,
    um.image_url,
    um.bio,
    um.created_at,
    um.x_follower_count,
    um.total_pledge_amount,
    um.total_podcasts_count,
    um.total_votes_count,
    um.latest_nomination_date
  FROM user_metrics um
  ORDER BY 
    CASE 
      WHEN sort_by = 'podcasts_count' THEN um.total_podcasts_count::NUMERIC
      WHEN sort_by = 'x_follower_count' THEN um.x_follower_count::NUMERIC
      ELSE 0 -- Default case for non-numeric sorts
    END DESC,
    CASE 
      WHEN sort_by = 'latest_nomination' THEN um.latest_nomination_date
      ELSE NULL
    END DESC NULLS LAST,
    -- Secondary sort by x_handle for consistent ordering
    um.x_handle ASC
  LIMIT items_per_page
  OFFSET (current_page - 1) * items_per_page;
END;
$$;

-- Drop old get_kol_by_x_handle function
DROP FUNCTION IF EXISTS get_kol_by_x_handle(TEXT);

-- Create get_user_by_x_handle function (renamed from get_kol_by_x_handle)
CREATE OR REPLACE FUNCTION get_user_by_x_handle(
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
      AND NOT EXISTS (
        SELECT 1 FROM profiles p 
        WHERE p.x_handle = formatted_handle
      )
  ),
  user_profile AS (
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
  nominated_user AS (
    -- Get nomination data for the specific x_handle (using merged table)
    -- along with their latest nomination date
    SELECT 
      pnv.x_handle,
      MAX(pnv.created_at) as latest_nomination_date
    FROM podcast_nomination_votes pnv
    WHERE pnv.x_handle = formatted_handle
    GROUP BY pnv.x_handle
  ),
  user_with_nominations AS (
    -- Combine profile data with nomination data
    SELECT 
      up.x_handle,
      up.first_name,
      up.last_name,
      up.image_url,
      up.bio,
      up.created_at,
      up.x_follower_count,
      nu.latest_nomination_date
    FROM user_profile up
    LEFT JOIN nominated_user nu ON nu.x_handle = up.x_handle
  ),
  user_metrics AS (
    -- Get activity metrics for the user using get_user_activity_metrics
    SELECT 
      uwn.*,
      COALESCE(metrics.total_pledge_amount, 0) as total_pledge_amount,
      COALESCE(metrics.total_podcasts_count, 0) as total_podcasts_count,
      COALESCE(metrics.total_votes_count, 0) as total_votes_count
    FROM user_with_nominations uwn
    LEFT JOIN LATERAL (
      SELECT * FROM get_user_activity_metrics(ARRAY[uwn.x_handle])
    ) metrics ON true
  )
  -- Final selection
  SELECT 
    um.x_handle::VARCHAR,
    um.first_name::VARCHAR,
    um.last_name::VARCHAR,
    um.image_url,
    um.bio,
    um.created_at,
    um.x_follower_count,
    um.total_pledge_amount,
    um.total_podcasts_count,
    um.total_votes_count,
    um.latest_nomination_date
  FROM user_metrics um;
END;
$$;

-- Get KOL activity feed (activities where KOL is the subject - receives votes and favorites)
CREATE OR REPLACE FUNCTION get_kol_activity_feed(
  p_x_handle TEXT,
  current_page INT DEFAULT 1,
  items_per_page INT DEFAULT 10
)
RETURNS TABLE (
  activity_type TEXT,
  activity_timestamp TIMESTAMPTZ,
  activity_id UUID,
  comment TEXT,
  podcast_title TEXT,
  podcast_slug TEXT,
  podcast_image_url TEXT,
  voter_first_name TEXT,
  voter_last_name TEXT,
  voter_username TEXT,
  voter_x_handle TEXT,
  voter_image_url TEXT,
  fan_first_name TEXT,
  fan_last_name TEXT,
  fan_username TEXT,
  fan_x_handle TEXT,
  fan_image_url TEXT,
  total_count BIGINT
) LANGUAGE SQL STABLE AS $$

WITH activity_union AS (
  -- Podcast nomination votes received (where KOL is the nominee)
  SELECT 
    'podcast_nomination_vote' as activity_type,
    pnv.created_at as activity_timestamp,
    pnv.id as activity_id,
    pnv.comment,
    pod.name as podcast_title,
    pod.slug as podcast_slug,
    pod.image_url as podcast_image_url,
    voter.first_name as voter_first_name,
    voter.last_name as voter_last_name,
    voter.username as voter_username,
    voter.x_handle as voter_x_handle,
    voter.image_url as voter_image_url,
    NULL::TEXT as fan_first_name,
    NULL::TEXT as fan_last_name,
    NULL::TEXT as fan_username,
    NULL::TEXT as fan_x_handle,
    NULL::TEXT as fan_image_url
  FROM podcast_nomination_votes pnv
  JOIN podcasts pod ON pnv.podcast_id = pod.id
  LEFT JOIN profiles voter ON voter.id = pnv.voter_id
  WHERE pnv.x_handle = p_x_handle

  UNION ALL

  -- Speaker favorites received (when fans favorite this KOL as a speaker)
  SELECT 
    'speaker_favorite' as activity_type,
    sf.created_at as activity_timestamp,
    sf.id as activity_id,
    sf.comment,
    NULL::TEXT as podcast_title,
    NULL::TEXT as podcast_slug,
    NULL::TEXT as podcast_image_url,
    NULL::TEXT as voter_first_name,
    NULL::TEXT as voter_last_name,
    NULL::TEXT as voter_username,
    NULL::TEXT as voter_x_handle,
    NULL::TEXT as voter_image_url,
    fan.first_name as fan_first_name,
    fan.last_name as fan_last_name,
    fan.username as fan_username,
    fan.x_handle as fan_x_handle,
    fan.image_url as fan_image_url
  FROM speaker_favorites sf
  LEFT JOIN profiles fan ON fan.id = sf.profile_id
  WHERE sf.x_handle = p_x_handle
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
  pa.activity_id,
  pa.comment,
  pa.podcast_title,
  pa.podcast_slug,
  pa.podcast_image_url,
  pa.voter_first_name,
  pa.voter_last_name,
  pa.voter_username,
  pa.voter_x_handle,
  pa.voter_image_url,
  pa.fan_first_name,
  pa.fan_last_name,
  pa.fan_username,
  pa.fan_x_handle,
  pa.fan_image_url,
  ta.total_count
FROM paginated_activities pa
CROSS JOIN total_activities ta
ORDER BY pa.activity_timestamp DESC;

$$;

-- Update get_user_activity_feed function to work with merged table structure
DROP FUNCTION IF EXISTS get_user_activity_feed(UUID, INTEGER, INTEGER);
CREATE FUNCTION get_user_activity_feed(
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
  why_nominated TEXT,
  comment TEXT,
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
    NULL::TEXT as why_nominated,
    NULL::TEXT as comment,
    pb.id as activity_id
  FROM petition_backers pb
  JOIN petitions p ON pb.petition_id = p.id
  WHERE pb.backer_id = user_id
    AND p.deleted_at IS NULL

  UNION ALL

  -- Podcast favorite activities
  SELECT 
    'podcast_favorite' as activity_type,
    pf.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    NULL::TEXT as petition_title,
    NULL::TEXT as petition_description,
    NULL::TEXT as petition_slug,
    pod.name as podcast_title,
    pod.slug as podcast_slug,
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
    NULL::TEXT as petition_image_url,
    pod.image_url as podcast_image_url,
    NULL::TEXT as why_nominated,
    NULL::TEXT as comment,
    pf.id as activity_id
  FROM podcast_favorites pf
  JOIN podcasts pod ON pf.podcast_id = pod.id
  WHERE pf.profile_id = user_id

  UNION ALL

  -- Podcast nomination vote activities
  SELECT 
    'podcast_nomination_vote' as activity_type,
    pnv.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    NULL::TEXT as petition_title,
    NULL::TEXT as petition_description,
    NULL::TEXT as petition_slug,
    pod.name as podcast_title,
    pod.slug as podcast_slug,
    COALESCE(prof.first_name, rp.first_name) as nominee_first_name,
    COALESCE(prof.last_name, rp.last_name) as nominee_last_name,
    COALESCE(prof.username, rp.x_handle) as nominee_username,
    pnv.x_handle as nominee_x_handle,
    COALESCE(prof.image_url, rp.image_url) as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    NULL::TEXT as petition_image_url,
    pod.image_url as podcast_image_url,
    NULL::TEXT as why_nominated,
    pnv.comment,
    pnv.id as activity_id
  FROM podcast_nomination_votes pnv
  JOIN podcasts pod ON pnv.podcast_id = pod.id
  LEFT JOIN profiles prof ON prof.x_handle = pnv.x_handle
  LEFT JOIN reserved_profiles rp ON rp.x_handle = pnv.x_handle AND prof.id IS NULL
  WHERE pnv.voter_id = user_id

  UNION ALL

  -- Speaker favorite activities
  SELECT 
    'speaker_favorite' as activity_type,
    sf.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    NULL::TEXT as petition_title,
    NULL::TEXT as petition_description,
    NULL::TEXT as petition_slug,
    NULL::TEXT as podcast_title,
    NULL::TEXT as podcast_slug,
    COALESCE(prof.first_name, rp.first_name) as nominee_first_name,
    COALESCE(prof.last_name, rp.last_name) as nominee_last_name,
    COALESCE(prof.username, rp.x_handle) as nominee_username,
    sf.x_handle as nominee_x_handle,
    COALESCE(prof.image_url, rp.image_url) as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    NULL::TEXT as petition_image_url,
    NULL::TEXT as podcast_image_url,
    NULL::TEXT as why_nominated,
    NULL::TEXT as comment,
    sf.id as activity_id
  FROM speaker_favorites sf
  LEFT JOIN profiles prof ON prof.x_handle = sf.x_handle
  LEFT JOIN reserved_profiles rp ON rp.x_handle = sf.x_handle AND prof.id IS NULL
  WHERE sf.profile_id = user_id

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
    NULL::TEXT as why_nominated,
    NULL::TEXT as comment,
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
  pa.why_nominated,
  pa.comment,
  ta.total_count
FROM paginated_activities pa
CROSS JOIN total_activities ta
ORDER BY pa.activity_timestamp DESC;

$$;

-- Grant execute permissions to authenticated users
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes_count(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_engagement_metrics(UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_activity_metrics(TEXT[]) TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_list(TEXT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_by_x_handle(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_activity_feed(UUID, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION get_kol_activity_feed(TEXT, INTEGER, INTEGER) TO authenticated;

-- Grant execute permissions to service_role
GRANT EXECUTE ON FUNCTION get_user_activity_metrics(TEXT[]) TO service_role;
GRANT EXECUTE ON FUNCTION get_user_list(TEXT, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION get_user_by_x_handle(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION get_user_activity_feed(UUID, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION get_kol_activity_feed(TEXT, INTEGER, INTEGER) TO service_role;

-- Grant execute permissions to anonymous users for public access
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes_count(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_engagement_metrics(UUID[]) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN) TO anon;
GRANT EXECUTE ON FUNCTION get_user_activity_metrics(TEXT[]) TO anon;
GRANT EXECUTE ON FUNCTION get_user_list(TEXT, INTEGER, INTEGER) TO anon;
GRANT EXECUTE ON FUNCTION get_user_by_x_handle(TEXT) TO anon;
GRANT EXECUTE ON FUNCTION get_user_activity_feed(UUID, INTEGER, INTEGER) TO anon;
GRANT EXECUTE ON FUNCTION get_kol_activity_feed(TEXT, INTEGER, INTEGER) TO anon;

-- Trigger function for podcast nomination votes notifier (refactored for merged table)
CREATE OR REPLACE FUNCTION call_podcast_nomination_votes_notifier()
RETURNS trigger AS
$$
DECLARE
  vote_data jsonb;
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

  -- Get vote data (now includes podcast_id and x_handle directly)
  SELECT jsonb_build_object(
    'id', NEW.id,
    'podcast_id', NEW.podcast_id,
    'x_handle', NEW.x_handle,
    'source', NEW.source,
    'content_url', NEW.content_url,
    'comment', NEW.comment,
    'created_at', NEW.created_at
  ) INTO vote_data;

  -- Get podcast data
  SELECT jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'slug', p.slug,
    'image_url', p.image_url
  ) INTO podcast_data
  FROM public.podcasts p
  WHERE p.id = NEW.podcast_id;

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

  -- Get nominee profile data (prefer profiles, fallback to reserved_profiles)
  -- First, try to get from profiles table
  SELECT jsonb_build_object(
    'first_name', pr.first_name,
    'last_name', pr.last_name,
    'x_handle', pr.x_handle,
    'bio', pr.bio,
    'image_url', pr.image_url
  ) INTO nominee_profile
  FROM public.profiles pr
  WHERE pr.x_handle = NEW.x_handle
  LIMIT 1;

  -- If not found in profiles, get from reserved_profiles
  IF nominee_profile IS NULL THEN
    SELECT jsonb_build_object(
      'first_name', rp.first_name,
      'last_name', rp.last_name,
      'x_handle', rp.x_handle,
      'bio', rp.bio,
      'image_url', rp.image_url
    ) INTO nominee_profile
    FROM public.reserved_profiles rp
    WHERE rp.x_handle = NEW.x_handle
    LIMIT 1;
  END IF;

  -- Get current vote count for this nomination (podcast_id + x_handle combination)
  SELECT COUNT(*) INTO vote_count
  FROM public.podcast_nomination_votes pnv
  WHERE pnv.podcast_id = NEW.podcast_id
    AND pnv.x_handle = NEW.x_handle;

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
