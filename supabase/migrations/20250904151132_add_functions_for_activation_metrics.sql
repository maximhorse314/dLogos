-- Function to get the percentage of deep-linked profiles that have X handles
CREATE OR REPLACE FUNCTION get_x_linked_profiles_percentage()
RETURNS JSON
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  WITH deep_linked_accounts AS (
    SELECT 
      COUNT(*) as total_deep_linked,
      COUNT(x_handle) as with_x_handle
    FROM profiles 
    WHERE supabase_user_id IS NOT NULL 
       OR dynamic_user_id IS NOT NULL
  )
  SELECT json_build_object(
    'total_deep_linked_accounts', total_deep_linked,
    'accounts_with_x_handle', with_x_handle,
    'percentage_with_x_handle', 
    CASE 
      WHEN total_deep_linked = 0 THEN 0
      ELSE ROUND((with_x_handle::decimal / total_deep_linked::decimal) * 100, 2)
    END
  )
  FROM deep_linked_accounts;
$$;

-- Grant execute permission to service_role for n8n integration
GRANT EXECUTE ON FUNCTION get_x_linked_profiles_percentage() TO service_role;

-- Function to get the percentage of registered accounts that have at least one favorite podcast
CREATE OR REPLACE FUNCTION get_registered_accounts_with_favorite_podcasts_percentage()
RETURNS JSON
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  WITH registered_accounts AS (
    SELECT 
      COUNT(DISTINCT p.id) as total_registered,
      COUNT(DISTINCT pf.profile_id) as with_favorite_podcasts
    FROM profiles p
    LEFT JOIN podcast_favorites pf ON p.id = pf.profile_id
    WHERE p.supabase_user_id IS NOT NULL 
       OR p.dynamic_user_id IS NOT NULL
  )
  SELECT json_build_object(
    'total_registered_accounts', total_registered,
    'accounts_with_podcast_favorites', with_favorite_podcasts,
    'percentage_with_podcast_favorites', 
    CASE 
      WHEN total_registered = 0 THEN 0
      ELSE ROUND((with_favorite_podcasts::decimal / total_registered::decimal) * 100, 2)
    END
  )
  FROM registered_accounts;
$$;

-- Grant execute permission to service_role for n8n integration
GRANT EXECUTE ON FUNCTION get_registered_accounts_with_favorite_podcasts_percentage() TO service_role;

-- Function to get the percentage of registered accounts that have at least one favorite speaker
CREATE OR REPLACE FUNCTION get_registered_accounts_with_favorite_speakers_percentage()
RETURNS JSON
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  WITH registered_accounts AS (
    SELECT 
      COUNT(DISTINCT p.id) as total_registered,
      COUNT(DISTINCT sf.profile_id) as with_favorite_speakers
    FROM profiles p
    LEFT JOIN speaker_favorites sf ON p.id = sf.profile_id
    WHERE p.supabase_user_id IS NOT NULL 
       OR p.dynamic_user_id IS NOT NULL
  )
  SELECT json_build_object(
    'total_registered_accounts', total_registered,
    'accounts_with_speaker_favorites', with_favorite_speakers,
    'percentage_with_speaker_favorites', 
    CASE 
      WHEN total_registered = 0 THEN 0
      ELSE ROUND((with_favorite_speakers::decimal / total_registered::decimal) * 100, 2)
    END
  )
  FROM registered_accounts;
$$;

-- Grant execute permission to service_role for n8n integration
GRANT EXECUTE ON FUNCTION get_registered_accounts_with_favorite_speakers_percentage() TO service_role;

-- Function to get top 10 registered accounts sorted by most number of favorite podcasts
CREATE OR REPLACE FUNCTION get_top_registered_accounts_by_favorite_podcasts()
RETURNS JSON
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  WITH profiles_with_favorite_pods AS (
    SELECT 
      p.id,
      p.first_name,
      p.last_name,
      p.email,
      p.username,
      p.x_handle,
      COUNT(pf.id) AS favorite_podcasts_count
    FROM profiles p
    INNER JOIN podcast_favorites pf ON p.id = pf.profile_id
    WHERE p.supabase_user_id IS NOT NULL 
       OR p.dynamic_user_id IS NOT NULL
    GROUP BY p.id, p.first_name, p.last_name, p.email, p.username, p.x_handle
    ORDER BY favorite_podcasts_count DESC
    LIMIT 10
  )
  SELECT COALESCE(json_agg(
    json_build_object(
      'profile_id', id,
      'first_name', first_name,
      'last_name', last_name,
      'email', email,
      'x_handle', x_handle,
      'username', username, 
      'favorite_podcasts_count', favorite_podcasts_count
    )
  ), '[]'::json)
  FROM profiles_with_favorite_pods;
$$;

-- Grant execute permission to service_role for n8n integration
GRANT EXECUTE ON FUNCTION get_top_registered_accounts_by_favorite_podcasts() TO service_role;

-- Function to get top 10 registered accounts sorted by most number of favorite speakers
CREATE OR REPLACE FUNCTION get_top_registered_accounts_by_favorite_speakers()
RETURNS JSON
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  WITH profiles_with_favorite_speakers AS (
    SELECT 
      p.id,
      p.first_name,
      p.last_name,
      p.email,
      p.username,
      p.x_handle,
      COUNT(sf.id) AS favorite_speakers_count
    FROM profiles p
    INNER JOIN speaker_favorites sf ON p.id = sf.profile_id
    WHERE p.supabase_user_id IS NOT NULL 
       OR p.dynamic_user_id IS NOT NULL
    GROUP BY p.id, p.first_name, p.last_name, p.email, p.username, p.x_handle
    ORDER BY favorite_speakers_count DESC
    LIMIT 10
  )
  SELECT COALESCE(json_agg(
    json_build_object(
      'profile_id', id,
      'first_name', first_name,
      'last_name', last_name,
      'email', email,
      'username', username,
      'x_handle', x_handle,
      'favorite_speakers_count', favorite_speakers_count
    )
  ), '[]'::json)
  FROM profiles_with_favorite_speakers;
$$;

-- Grant execute permission to service_role for n8n integration
GRANT EXECUTE ON FUNCTION get_top_registered_accounts_by_favorite_speakers() TO service_role;
