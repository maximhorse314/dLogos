-- Migration: Refactor get_podcast_nomination_votes_count to support time window filtering
-- Adds optional p_days parameter to filter nominations/votes within a specified number of days

-- Drop existing function (signature is changing)
DROP FUNCTION IF EXISTS get_podcast_nomination_votes_count(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN);

-- Recreate function with new time window parameter
-- Examples:
--   (true, true, true): COUNT(DISTINCT (podcast_id, x_handle, voter_id)) - unique votes (default)
--   (true, true, false): COUNT(DISTINCT (podcast_id, x_handle)) - unique nominations
--   (false, true, false): COUNT(DISTINCT x_handle) - unique nominees
--   (true, false, false): COUNT(DISTINCT podcast_id) - unique podcasts
--   (false, false, true): COUNT(DISTINCT voter_id) - unique voters
--   (false, false, false): COUNT(*) - total votes
--
-- Time window filtering:
--   p_days = NULL: no time filtering (all records)
--   p_days = 1: nominations/votes from the last 1 day
--   p_days = 7: nominations/votes from the last 7 days
--   p_days = 30: nominations/votes from the last 30 days

CREATE OR REPLACE FUNCTION get_podcast_nomination_votes_count(
  p_podcast_id UUID DEFAULT NULL,
  p_x_handle TEXT DEFAULT NULL,
  p_voter_id UUID DEFAULT NULL,
  p_distinct_podcast BOOLEAN DEFAULT TRUE,
  p_distinct_x_handle BOOLEAN DEFAULT TRUE,
  p_distinct_voter BOOLEAN DEFAULT TRUE,
  p_days INTEGER DEFAULT NULL  -- Optional: filter by created_at within last N days
)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_time_filter TIMESTAMP WITH TIME ZONE;
BEGIN
  -- Calculate time filter if p_days is provided (must be positive)
  IF p_days IS NOT NULL THEN
    IF p_days < 1 THEN
      RAISE EXCEPTION 'p_days must be a positive integer, got: %', p_days;
    END IF;
    v_time_filter := NOW() - (p_days || ' days')::INTERVAL;
  END IF;

  -- Optimization: (true, true, true) and (false, false, false) produce same result
  -- due to unique constraint on (podcast_id, x_handle, voter_id)
  IF (p_distinct_podcast AND p_distinct_x_handle AND p_distinct_voter) OR
     (NOT p_distinct_podcast AND NOT p_distinct_x_handle AND NOT p_distinct_voter) THEN
    -- Count all rows - equivalent to counting unique (podcast_id, x_handle, voter_id) tuples
    RETURN (SELECT COUNT(*) FROM public.podcast_nomination_votes pnv
      WHERE (p_podcast_id IS NULL OR pnv.podcast_id = p_podcast_id) 
        AND (p_x_handle IS NULL OR pnv.x_handle = p_x_handle) 
        AND (p_voter_id IS NULL OR pnv.voter_id = p_voter_id)
        AND (v_time_filter IS NULL OR pnv.created_at >= v_time_filter));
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
      (p_voter_id IS NULL OR pnv.voter_id = p_voter_id) AND
      (v_time_filter IS NULL OR pnv.created_at >= v_time_filter)
  );
END;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes_count(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes_count(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes_count(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER) TO service_role;

-- Drop existing get_podcast_nomination_votes function (signature is changing)
DROP FUNCTION IF EXISTS get_podcast_nomination_votes(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN);

-- Recreate get_podcast_nomination_votes with new time window parameter
-- Time window filtering:
--   p_days = NULL: no time filtering (all records)
--   p_days = 1: nominations/votes from the last 1 day
--   p_days = 7: nominations/votes from the last 7 days
--   p_days = 30: nominations/votes from the last 30 days
-- Sort order:
--   p_sort_votes_desc = TRUE (default): ORDER BY votes_count DESC (highest first)
--   p_sort_votes_desc = FALSE: ORDER BY votes_count ASC (lowest first)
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
  p_include_votes_voter BOOLEAN DEFAULT TRUE,
  p_days INTEGER DEFAULT NULL,  -- Optional: filter by created_at within last N days
  p_sort_votes_desc BOOLEAN DEFAULT TRUE  -- Sort order: TRUE = DESC (default), FALSE = ASC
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
  v_time_filter TIMESTAMP WITH TIME ZONE;
  v_sort_direction TEXT;
BEGIN
  -- Calculate time filter if p_days is provided (must be positive)
  IF p_days IS NOT NULL THEN
    IF p_days < 1 THEN
      RAISE EXCEPTION 'p_days must be a positive integer, got: %', p_days;
    END IF;
    v_time_filter := NOW() - (p_days || ' days')::INTERVAL;
  END IF;

  -- Determine sort direction
  v_sort_direction := CASE WHEN p_sort_votes_desc THEN 'DESC' ELSE 'ASC' END;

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
        ($12 IS NULL OR pnv.voter_id = $12) AND
        ($15 IS NULL OR pnv.created_at >= $15)
      GROUP BY %s
      ORDER BY votes_count %s
      LIMIT $13
      OFFSET $14
    ) nom
    LEFT JOIN public.reserved_profiles rp ON rp.x_handle = nom.x_handle
    LEFT JOIN public.podcasts pod ON pod.id = nom.podcast_id
    LEFT JOIN public.profiles p ON p.id = nom.voter_id
    -- The outer ORDER BY ensures the final result maintains the correct order
    ORDER BY nom.votes_count %s
  $sql$,
    -- SELECT clause for podcast_id
    CASE WHEN p_group_by_podcast THEN 'pnv.podcast_id' ELSE 'NULL::uuid' END,
    -- SELECT clause for x_handle
    CASE WHEN p_group_by_x_handle THEN 'pnv.x_handle' ELSE 'NULL::text' END,
    -- SELECT clause for voter_id
    CASE WHEN p_group_by_voter THEN 'pnv.voter_id' ELSE 'NULL::uuid' END,
    -- GROUP BY clause
    v_group_by_clause,
    -- ORDER BY direction (inner)
    v_sort_direction,
    -- ORDER BY direction (outer)
    v_sort_direction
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
    v_nominations_offset,        -- $14
    v_time_filter;               -- $15
END;
$$;

-- Grant execute permissions for get_podcast_nomination_votes
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN) TO service_role;
