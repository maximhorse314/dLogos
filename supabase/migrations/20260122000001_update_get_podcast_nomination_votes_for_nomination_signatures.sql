-- Update get_podcast_nomination_votes function to use nomination_signatures table instead of podcast_nomination_votes
-- This migration aligns the function with the data migration from votes to signatures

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

  -- Validate p_field parameter if provided
  IF p_field IS NOT NULL AND p_field NOT IN ('Bio', 'History', 'Econ', 'Math', 'Physics', 'AI', 'Other') THEN
    RAISE EXCEPTION 'p_field must be one of Bio, History, Econ, Math, Physics, AI, Other, got: %', p_field;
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
    -- Normalize x_handle comparison to handle @ prefix and case differences
    LEFT JOIN public.reserved_profiles rp
      ON LOWER(REPLACE(rp.x_handle, '@', '')) = LOWER(REPLACE(nom.x_handle, '@', ''))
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

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT) TO service_role;

-- Add comment explaining the function
COMMENT ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT) IS
'Retrieves aggregated podcast nomination votes (signatures) from nomination_signatures table with pagination and conditional joins. Updated to use nomination_signatures instead of podcast_nomination_votes.';
