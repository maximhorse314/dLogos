-- Profile-keyed nomination read RPCs (general-purpose nominations PR 1).
-- Additive p_nominee_profile_id / p_speaker_profile_id params (DEFAULT NULL);
-- get_podcast_nomination_votes also switches nominee join to the FK and groups
-- by (nominee_profile_id, x_handle) so X-less nominees resolve and don't
-- collapse into one NULL group. RETURNS shapes unchanged; old positional
-- callers unaffected (params appended last).
-- Sources copied: 20260610100009 (get_podcast_votes), 20260610100005
-- (get_podcast_nomination_votes), 20260401000002 (get_topics_with_stats),
-- 20260107180000 (get_nomination_shares_count), 20260107213233
-- (get_nomination_page_views).

-- ============================================================================
-- 1. get_podcast_votes
--    Source: 20260610100009_get_podcast_votes_reads_profiles.sql
--    Change: append p_nominee_profile_id UUID DEFAULT NULL; filter on it.
-- ============================================================================

DROP FUNCTION IF EXISTS get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN);

CREATE OR REPLACE FUNCTION public.get_podcast_votes(
  p_podcast_id       UUID    DEFAULT NULL,
  p_x_handle         TEXT    DEFAULT NULL,
  p_voter_id         UUID    DEFAULT NULL,
  p_current_page     INTEGER DEFAULT 1,
  p_items_per_page   INTEGER DEFAULT 10,
  p_include_podcast  BOOLEAN DEFAULT TRUE,
  p_include_nominee  BOOLEAN DEFAULT TRUE,
  p_include_voter    BOOLEAN DEFAULT TRUE,
  p_nominee_profile_id UUID  DEFAULT NULL          -- NEW (appended last)
)
RETURNS TABLE (
  id                     UUID,
  podcast_id             UUID,
  voter_id               UUID,
  x_handle               TEXT,
  comment                TEXT,
  field                  TEXT,
  has_warm_connection    BOOLEAN,
  warm_connection_details TEXT,
  source                 TEXT,
  content_url            TEXT,
  image_url              TEXT,
  created_at             TIMESTAMP WITH TIME ZONE,
  updated_at             TIMESTAMP WITH TIME ZONE,
  -- conditional details
  podcast                JSONB,
  nominee                JSONB,
  voter                  JSONB
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_offset INTEGER;
BEGIN
  v_offset := (p_current_page - 1) * p_items_per_page;

  RETURN QUERY
  SELECT
    ns.id,
    ns.podcast_id,
    ns.signer_id           AS voter_id,
    ns.x_handle,
    ns.comment,
    ns.field,
    ns.has_warm_connection,
    ns.warm_connection_details,
    ns.source,
    ns.content_url,
    ns.image_url,
    ns.created_at,
    ns.updated_at,
    -- Conditionally include podcast details.
    CASE
      WHEN p_include_podcast THEN
        jsonb_build_object(
          'id',          pod.id,
          'name',        pod.name,
          'slug',        pod.slug,
          'image_url',   pod.image_url,
          'description', pod.description
        )
      ELSE NULL
    END AS podcast,
    -- Conditionally include nominee details.
    -- Joins profiles via ns.nominee_profile_id (phase-4 FK) when available,
    -- with a defensive handle-based fallback for any rows not yet migrated.
    CASE
      WHEN p_include_nominee THEN
        jsonb_build_object(
          'first_name', COALESCE(nom.first_name,
                          nom_fb.first_name),
          'last_name',  COALESCE(nom.last_name,
                          nom_fb.last_name),
          'x_handle',   ns.x_handle,
          'bio',        COALESCE(nom.bio,
                          nom_fb.bio),
          'image_url',  COALESCE(nom.image_url,
                          nom_fb.image_url)
        )
      ELSE NULL
    END AS nominee,
    -- Conditionally include voter details.
    CASE
      WHEN p_include_voter THEN
        jsonb_build_object(
          'first_name', voter.first_name,
          'last_name',  voter.last_name,
          'x_handle',   voter.x_handle,
          'email',      voter.email,
          'bio',        voter.bio,
          'image_url',  voter.image_url
        )
      ELSE NULL
    END AS voter
  FROM public.nomination_signatures ns
  -- Primary nominee join via the new FK (fast, uses the profiles PK index).
  LEFT JOIN public.profiles nom
    ON nom.id = ns.nominee_profile_id
  -- Defensive fallback join via handle normalization for any rows whose
  -- nominee_profile_id is not yet populated (should be 0 post-migration).
  LEFT JOIN public.profiles nom_fb
    ON nom.id IS NULL
   AND LOWER(REPLACE(nom_fb.x_handle, '@', '')) = LOWER(REPLACE(ns.x_handle, '@', ''))
  LEFT JOIN public.podcasts pod   ON pod.id  = ns.podcast_id
  LEFT JOIN public.profiles voter ON voter.id = ns.signer_id
  WHERE
    (p_podcast_id IS NULL OR ns.podcast_id = p_podcast_id)
    AND (p_x_handle IS NULL
         OR LOWER(REPLACE(ns.x_handle, '@', '')) = LOWER(REPLACE(p_x_handle, '@', '')))
    AND (p_voter_id IS NULL OR ns.signer_id = p_voter_id)
    AND (p_nominee_profile_id IS NULL OR ns.nominee_profile_id = p_nominee_profile_id)
  ORDER BY ns.created_at DESC
  LIMIT  p_items_per_page
  OFFSET v_offset;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, UUID)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, UUID) IS
'Retrieves podcast nomination signatures (votes) from nomination_signatures with '
'pagination and conditional joins. Nominee data sourced from profiles '
'(via nominee_profile_id FK, with defensive handle fallback). '
'Updated in phase 4 of the profiles-consolidation rollout to remove the '
'reserved_profiles join. Updated for general-purpose nominations PR 1 to accept '
'p_nominee_profile_id, letting callers filter by the nominee FK directly '
'(required for X-less nominees, which have no x_handle to filter on).';

-- ============================================================================
-- 2. get_podcast_nomination_votes
--    Source: 20260610100005_speaker_rpcs_read_profiles.sql lines 34-248
--    Change: append p_nominee_profile_id; group by (nominee_profile_id,
--    x_handle) instead of x_handle alone; nominee join switches from handle
--    equality to the FK; nested get_podcast_votes call passes the FK through.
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
  p_sort_by TEXT DEFAULT 'votes',
  p_nominee_profile_id UUID DEFAULT NULL           -- NEW (appended last)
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
    v_group_by_clause := v_group_by_clause || 'ns.nominee_profile_id, ns.x_handle';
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
                $9,
                nom.nominee_profile_id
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
        %s AS nominee_profile_id,
        COUNT(*) AS votes_count,
        MIN(ns.created_at) AS first_vote_at
      FROM public.nomination_signatures ns
      WHERE
        ($10 IS NULL OR ns.podcast_id = $10) AND
        ($11 IS NULL OR LOWER(REPLACE(ns.x_handle, '@', '')) = LOWER(REPLACE($11, '@', ''))) AND
        ($17 IS NULL OR ns.nominee_profile_id = $17) AND
        ($12 IS NULL OR ns.signer_id = $12) AND
        ($16 IS NULL OR ns.field = $16) AND
        ($15 IS NULL OR ns.created_at >= $15)
      GROUP BY %s
      ORDER BY %s
      LIMIT $13
      OFFSET $14
    ) nom
    LEFT JOIN public.profiles pr
      ON pr.id = nom.nominee_profile_id
    LEFT JOIN public.podcasts pod ON pod.id = nom.podcast_id
    LEFT JOIN public.profiles p ON p.id = nom.voter_id
    ORDER BY %s
  $sql$,
    CASE WHEN p_group_by_podcast THEN 'ns.podcast_id' ELSE 'NULL::uuid' END,
    CASE WHEN p_group_by_x_handle THEN 'ns.x_handle' ELSE 'NULL::text' END,
    CASE WHEN p_group_by_voter THEN 'ns.signer_id' ELSE 'NULL::uuid' END,
    CASE WHEN p_group_by_x_handle THEN 'ns.nominee_profile_id' ELSE 'NULL::uuid' END,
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
    p_field,
    p_nominee_profile_id;
END;
$$;

GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT, UUID) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_nomination_votes(UUID, TEXT, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, BOOLEAN, TEXT, UUID) TO service_role;

-- ============================================================================
-- 3. get_topics_with_stats
--    Source: 20260401000002_update_topics_rpc_add_source.sql
--    Change: append p_speaker_profile_id; filter on it alongside the existing
--    p_speaker_x_handle filter.
-- ============================================================================

DROP FUNCTION IF EXISTS get_topics_with_stats(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, UUID);

CREATE OR REPLACE FUNCTION get_topics_with_stats(
  p_nomination_id UUID DEFAULT NULL,
  p_podcast_id UUID DEFAULT NULL,
  p_speaker_x_handle TEXT DEFAULT NULL,
  p_type TEXT DEFAULT NULL,
  p_sort TEXT DEFAULT 'most_upvoted',
  p_trending_days INTEGER DEFAULT 7,
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0,
  p_user_id UUID DEFAULT NULL,
  p_speaker_profile_id UUID DEFAULT NULL           -- NEW (appended last)
)
RETURNS TABLE (
  id UUID,
  type TEXT,
  title TEXT,
  description TEXT,
  nomination_id UUID,
  podcast_id UUID,
  speaker_x_handle TEXT,
  creator_id UUID,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  votes_count BIGINT,
  votes_count_period BIGINT,
  comments_count BIGINT,
  has_voted BOOLEAN,
  creator JSONB,
  source TEXT
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  trending_cutoff TIMESTAMP WITH TIME ZONE;
BEGIN
  trending_cutoff := NOW() - (p_trending_days || ' days')::INTERVAL;

  RETURN QUERY
  WITH topic_stats AS (
    SELECT
      t.id,
      t.type,
      t.title,
      t.description,
      t.nomination_id,
      t.podcast_id,
      t.speaker_x_handle,
      t.creator_id,
      t.created_at,
      t.updated_at,
      t.source,
      COALESCE(COUNT(DISTINCT tv.id), 0) AS votes_count,
      COALESCE(COUNT(DISTINCT tv.id) FILTER (WHERE tv.created_at >= trending_cutoff), 0) AS votes_count_period,
      COALESCE((SELECT COUNT(*) FROM public.topic_comments tc WHERE tc.topic_id = t.id), 0) AS comments_count,
      CASE
        WHEN p_user_id IS NOT NULL THEN
          EXISTS (SELECT 1 FROM public.topic_votes uv WHERE uv.topic_id = t.id AND uv.voter_id = p_user_id)
        ELSE FALSE
      END AS has_voted,
      jsonb_build_object(
        'id', p.id,
        'first_name', p.first_name,
        'last_name', p.last_name,
        'x_handle', p.x_handle,
        'image_url', p.image_url,
        'username', p.username
      ) AS creator
    FROM public.topics t
    LEFT JOIN public.topic_votes tv ON t.id = tv.topic_id
    LEFT JOIN public.profiles p ON t.creator_id = p.id
    WHERE
      (p_nomination_id IS NULL OR t.nomination_id = p_nomination_id)
      AND (p_podcast_id IS NULL OR t.podcast_id = p_podcast_id)
      AND (p_speaker_x_handle IS NULL OR LOWER(t.speaker_x_handle) = LOWER(p_speaker_x_handle))
      AND (p_speaker_profile_id IS NULL OR t.speaker_profile_id = p_speaker_profile_id)
      AND (p_type IS NULL OR t.type = p_type)
    GROUP BY t.id, t.type, t.title, t.description, t.nomination_id, t.podcast_id,
             t.speaker_x_handle, t.creator_id, t.created_at, t.updated_at, t.source,
             p.id, p.first_name, p.last_name, p.x_handle, p.image_url, p.username
  )
  SELECT
    ts.id,
    ts.type,
    ts.title,
    ts.description,
    ts.nomination_id,
    ts.podcast_id,
    ts.speaker_x_handle,
    ts.creator_id,
    ts.created_at,
    ts.updated_at,
    ts.votes_count,
    ts.votes_count_period,
    ts.comments_count,
    ts.has_voted,
    ts.creator,
    ts.source
  FROM topic_stats ts
  ORDER BY
    CASE p_sort
      WHEN 'most_upvoted' THEN ts.votes_count
      WHEN 'trending' THEN ts.votes_count_period
      ELSE 0
    END DESC,
    CASE p_sort
      WHEN 'most_recent' THEN EXTRACT(EPOCH FROM ts.created_at)
      ELSE 0
    END DESC,
    ts.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$$;

-- ============================================================================
-- 4a. get_nomination_shares_count
--     Source: 20260107180000_create_nomination_shares.sql lines 72-105
--     Change: append p_nominee_profile_id; filter on it alongside x_handle.
-- ============================================================================

DROP FUNCTION IF EXISTS get_nomination_shares_count(UUID, TEXT, TEXT, UUID, INTEGER);

CREATE OR REPLACE FUNCTION get_nomination_shares_count(
  p_podcast_id UUID DEFAULT NULL,
  p_x_handle TEXT DEFAULT NULL,
  p_platform TEXT DEFAULT NULL,
  p_sharer_id UUID DEFAULT NULL,
  p_days INTEGER DEFAULT NULL,
  p_nominee_profile_id UUID DEFAULT NULL           -- NEW
)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  result_count BIGINT;
  date_filter TIMESTAMP WITH TIME ZONE;
BEGIN
  -- Calculate date filter if days provided
  IF p_days IS NOT NULL THEN
    date_filter := NOW() - (p_days || ' days')::INTERVAL;
  END IF;

  SELECT COUNT(DISTINCT id) INTO result_count
  FROM public.nomination_shares
  WHERE
    (p_podcast_id IS NULL OR podcast_id = p_podcast_id)
    AND (p_x_handle IS NULL OR LOWER(x_handle) = LOWER(p_x_handle))
    AND (p_nominee_profile_id IS NULL OR nominee_profile_id = p_nominee_profile_id)
    AND (p_platform IS NULL OR platform = p_platform)
    AND (p_sharer_id IS NULL OR sharer_id = p_sharer_id)
    AND (date_filter IS NULL OR created_at >= date_filter);

  RETURN COALESCE(result_count, 0);
END;
$$;

COMMENT ON FUNCTION get_nomination_shares_count IS 'Get count of shares for a nomination with optional filters for podcast, x_handle, platform, sharer, and time period';

-- ============================================================================
-- 4b. get_nomination_page_views
--     Source: 20260107213233_add_page_views_to_nomination_metadata.sql
--     lines 48-69
--     Change: p_x_handle becomes optional; append p_nominee_profile_id;
--     match on either key (FK takes precedence when both are absent-safe).
-- ============================================================================

DROP FUNCTION IF EXISTS get_nomination_page_views(UUID, TEXT);

CREATE OR REPLACE FUNCTION get_nomination_page_views(
  p_podcast_id UUID,
  p_x_handle TEXT DEFAULT NULL,
  p_nominee_profile_id UUID DEFAULT NULL
)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  result_count BIGINT;
BEGIN
  SELECT page_views_count INTO result_count
  FROM public.podcast_nomination_metadata
  WHERE podcast_id = p_podcast_id
    AND (
      (p_nominee_profile_id IS NOT NULL AND nominee_profile_id = p_nominee_profile_id)
      OR (p_nominee_profile_id IS NULL AND p_x_handle IS NOT NULL AND LOWER(x_handle) = LOWER(p_x_handle))
    );

  RETURN COALESCE(result_count, 0);
END;
$$;

COMMENT ON FUNCTION get_nomination_page_views IS
'Returns the current page view count for a nomination';
