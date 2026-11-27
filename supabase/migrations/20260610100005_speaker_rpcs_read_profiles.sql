-- Migration: Speaker RPC family reads profiles (Phase 2 of reserved_profiles consolidation)
--
-- Functions recreated here:
--   1. get_podcast_nomination_votes  (was: 20260303000002_dynamic_field_taxonomy.sql)
--      Change: LEFT JOIN reserved_profiles rp → LEFT JOIN profiles pr
--      Additive: 'slug' key added to nominee JSONB (safe — characterization suite only
--      asserts individual keys, not exact object equality).
--
--   2. handle_x_profile_lookup  (was: 20250811233851_add_x_profile_lookup_functions.sql)
--      Change: post-consolidation self-contained logic — node_type is set from the
--      profile row's own x_follower_count instead of looking up reserved_profiles.
--      The async scrape branch (net.http_post) is preserved unchanged.
--
-- Functions confirmed DEAD (dropped, never recreated — excluded intentionally):
--   get_podcast_nominations_by_p_id  — dropped in 20251124174622, not recreated
--   get_podcast_nominations_by_ids   — dropped in 20251124174622, not recreated
--   get_enriched_podcast_data        — dropped in 20251124174622, not recreated
--   search_podcasts                  — dropped in 20251020174946, not recreated
--
-- update_profile_from_x_data: reads/writes profiles only (no reserved_profiles reference).
--   Excluded — no change needed.
--
-- DO NOT touch get_admin_seeding_overview or other RPCs that read reserved_profiles —
-- they are handled in later phase migrations.

-- ============================================================================
-- 1. get_podcast_nomination_votes
--    Source: 20260303000002_dynamic_field_taxonomy.sql lines 18-231
--    Change: LEFT JOIN reserved_profiles rp → LEFT JOIN profiles pr
--    Added: 'slug' key in nominee JSONB (additive — characterization asserts
--           individual keys only, not exact JSONB equality).
-- ============================================================================

DROP FUNCTION IF EXISTS get_podcast_nomination_votes(UUID, TEXT, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT);

CREATE OR REPLACE FUNCTION get_podcast_nomination_votes(
  p_podcast_id UUID DEFAULT NULL,
  p_x_handle TEXT DEFAULT NULL,
  p_voter_id UUID DEFAULT NULL,
  p_field TEXT DEFAULT NULL,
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
  p_include_votes_voter BOOLEAN DEFAULT TRUE,
  p_days INTEGER DEFAULT NULL,
  p_sort_votes_desc BOOLEAN DEFAULT TRUE,
  p_sort_by TEXT DEFAULT 'votes'
)
RETURNS TABLE (
  podcast_id UUID,
  x_handle TEXT,
  voter_id UUID,
  votes_count BIGINT,
  first_vote_at TIMESTAMPTZ,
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
  v_time_filter TIMESTAMP WITH TIME ZONE;
  v_sort_clause TEXT;
BEGIN
  -- Validate p_sort_by parameter
  IF p_sort_by NOT IN ('votes', 'created_at') THEN
    RAISE EXCEPTION 'p_sort_by must be either ''votes'' or ''created_at'', got: %', p_sort_by;
  END IF;

  -- Calculate time filter if p_days is provided (must be positive)
  IF p_days IS NOT NULL THEN
    IF p_days < 1 THEN
      RAISE EXCEPTION 'p_days must be a positive integer, got: %', p_days;
    END IF;
    v_time_filter := NOW() - (p_days || ' days')::INTERVAL;
  END IF;

  -- Determine sort clause based on p_sort_by
  IF p_sort_by = 'created_at' THEN
    v_sort_clause := 'first_vote_at DESC';
  ELSE
    v_sort_clause := 'votes_count ' || CASE WHEN p_sort_votes_desc THEN 'DESC' ELSE 'ASC' END;
  END IF;

  -- Calculate offset for nominations pagination
  v_nominations_offset := (p_nominations_page - 1) * p_nominations_per_page;

  -- Calculate offset for votes pagination
  v_votes_offset := (p_votes_page - 1) * p_votes_per_page;

  -- Build dynamic GROUP BY clause
  v_group_by_clause := '';
  IF p_group_by_podcast THEN
    v_group_by_clause := 'ns.podcast_id';
  END IF;
  IF p_group_by_x_handle THEN
    IF v_group_by_clause != '' THEN
      v_group_by_clause := v_group_by_clause || ', ';
    END IF;
    v_group_by_clause := v_group_by_clause || 'ns.x_handle';
  END IF;
  IF p_group_by_voter THEN
    IF v_group_by_clause != '' THEN
      v_group_by_clause := v_group_by_clause || ', ';
    END IF;
    v_group_by_clause := v_group_by_clause || 'ns.signer_id';
  END IF;

  -- If no grouping specified, count all as one aggregate
  IF v_group_by_clause = '' THEN
    v_group_by_clause := '1';
  END IF;

  -- Return aggregated nominations with vote counts
  RETURN QUERY
  EXECUTE format($sql$
    SELECT
      nom.podcast_id,
      nom.x_handle,
      nom.voter_id,
      nom.votes_count,
      nom.first_vote_at,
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
            'first_name', pr.first_name,
            'last_name', pr.last_name,
            'x_handle', pr.x_handle,
            'bio', pr.bio,
            'image_url', pr.image_url,
            'slug', pr.slug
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
        COUNT(*) AS votes_count,
        MIN(ns.created_at) AS first_vote_at
      FROM public.nomination_signatures ns
      WHERE
        ($10 IS NULL OR ns.podcast_id = $10) AND
        ($11 IS NULL OR LOWER(REPLACE(ns.x_handle, '@', '')) = LOWER(REPLACE($11, '@', ''))) AND
        ($12 IS NULL OR ns.signer_id = $12) AND
        ($16 IS NULL OR ns.field = $16) AND
        ($15 IS NULL OR ns.created_at >= $15)
      GROUP BY %s
      ORDER BY %s
      LIMIT $13
      OFFSET $14
    ) nom
    LEFT JOIN public.profiles pr
      ON LOWER(REPLACE(pr.x_handle, '@', '')) = LOWER(REPLACE(nom.x_handle, '@', ''))
    LEFT JOIN public.podcasts pod ON pod.id = nom.podcast_id
    LEFT JOIN public.profiles p ON p.id = nom.voter_id
    ORDER BY %s
  $sql$,
    CASE WHEN p_group_by_podcast THEN 'ns.podcast_id' ELSE 'NULL::uuid' END,
    CASE WHEN p_group_by_x_handle THEN 'ns.x_handle' ELSE 'NULL::text' END,
    CASE WHEN p_group_by_voter THEN 'ns.signer_id' ELSE 'NULL::uuid' END,
    v_group_by_clause,
    v_sort_clause,
    v_sort_clause
  )
  USING
    p_include_podcast,
    p_include_nominee,
    p_include_voter,
    p_include_votes,
    p_votes_page,
    p_votes_per_page,
    p_include_votes_podcast,
    p_include_votes_nominee,
    p_include_votes_voter,
    p_podcast_id,
    p_x_handle,
    p_voter_id,
    p_nominations_per_page,
    v_nominations_offset,
    v_time_filter,
    p_field;
END;
$$;

GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT) TO service_role;

-- ============================================================================
-- 2. handle_x_profile_lookup  (trigger on profiles, BEFORE INSERT OR UPDATE)
--    Source: 20250811233851_add_x_profile_lookup_functions.sql lines 8-94
--    Change: post-consolidation — node_type is resolved from NEW.x_follower_count
--    (already on the profiles row) instead of looking up reserved_profiles.
--    The async net.http_post scrape branch is preserved byte-for-byte.
-- ============================================================================

CREATE OR REPLACE FUNCTION handle_x_profile_lookup()
RETURNS TRIGGER AS $$
DECLARE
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

    -- Post-consolidation: scraped x_follower_count lives on the profiles row itself.
    -- Set node_type based on follower count immediately.  When followers are 0/unknown,
    -- default to 'fan' (safe default) and also fire the async scrape so the edge function
    -- can write the real count back via update_profile_from_x_data.
    IF COALESCE(NEW.x_follower_count, 0) >= 10000 THEN
      NEW.node_type := 'kol';
    ELSE
      -- fan is the safe default; scrape may later upgrade it
      NEW.node_type := 'fan';
      -- x_follower_count not yet confirmed — call the edge function to fetch X profile
      -- data asynchronously. The edge function now writes back to profiles directly.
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

    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger is already created (20250811233851); just recreating the function is sufficient.
-- Re-assert trigger existence defensively in case of fresh install ordering.
DROP TRIGGER IF EXISTS handle_x_profile_lookup_trigger ON profiles;
CREATE TRIGGER handle_x_profile_lookup_trigger
  BEFORE INSERT OR UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION handle_x_profile_lookup();

GRANT EXECUTE ON FUNCTION handle_x_profile_lookup() TO authenticated;
GRANT EXECUTE ON FUNCTION handle_x_profile_lookup() TO anon;
