-- Fix duplicate get_podcast_nomination_votes function causing overload ambiguity
-- Drop all versions and keep only the latest one with p_sort_by parameter

-- Drop all overloaded versions of the function
DROP FUNCTION IF EXISTS get_podcast_nomination_votes(
  UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN,
  INTEGER, INTEGER, INTEGER, INTEGER,
  BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN,
  INTEGER, BOOLEAN
);

DROP FUNCTION IF EXISTS get_podcast_nomination_votes(
  UUID, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN,
  INTEGER, INTEGER, INTEGER, INTEGER,
  BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN,
  INTEGER, BOOLEAN, TEXT
);

-- Recreate the function with all parameters including p_sort_by
CREATE OR REPLACE FUNCTION get_podcast_nomination_votes(
  p_podcast_id UUID DEFAULT NULL,
  p_x_handle TEXT DEFAULT NULL,
  p_voter_id UUID DEFAULT NULL,
  p_group_by_podcast BOOLEAN DEFAULT TRUE,
  p_group_by_x_handle BOOLEAN DEFAULT TRUE,
  p_group_by_voter BOOLEAN DEFAULT FALSE,
  p_nominations_page INTEGER DEFAULT 1,
  p_nominations_per_page INTEGER DEFAULT 10,
  p_votes_page INTEGER DEFAULT 1,
  p_votes_per_page INTEGER DEFAULT 10,
  p_include_podcast BOOLEAN DEFAULT TRUE,
  p_include_nominee BOOLEAN DEFAULT TRUE,
  p_include_voter BOOLEAN DEFAULT TRUE,
  p_include_votes BOOLEAN DEFAULT TRUE,
  p_include_votes_podcast BOOLEAN DEFAULT FALSE,
  p_include_votes_nominee BOOLEAN DEFAULT FALSE,
  p_include_votes_voter BOOLEAN DEFAULT FALSE,
  p_days INTEGER DEFAULT NULL,
  p_sort_votes_desc BOOLEAN DEFAULT TRUE,
  p_sort_by TEXT DEFAULT 'votes'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  result JSONB;
  nominations_offset INTEGER;
  votes_offset INTEGER;
  date_filter TIMESTAMP WITH TIME ZONE;
BEGIN
  nominations_offset := (p_nominations_page - 1) * p_nominations_per_page;
  votes_offset := (p_votes_page - 1) * p_votes_per_page;

  -- Calculate date filter if p_days is provided
  IF p_days IS NOT NULL THEN
    date_filter := NOW() - (p_days || ' days')::INTERVAL;
  END IF;

  WITH filtered_votes AS (
    SELECT
      v.id,
      v.podcast_id,
      v.x_handle,
      v.voter_id,
      v.comment,
      v.created_at,
      v.updated_at,
      v.source,
      v.content_url,
      v.image_url
    FROM podcast_nomination_votes v
    WHERE
      (p_podcast_id IS NULL OR v.podcast_id = p_podcast_id)
      AND (p_x_handle IS NULL OR v.x_handle = p_x_handle)
      AND (p_voter_id IS NULL OR v.voter_id = p_voter_id)
      AND (date_filter IS NULL OR v.created_at >= date_filter)
  ),

  grouped_nominations AS (
    SELECT
      CASE WHEN p_group_by_podcast THEN v.podcast_id ELSE NULL END as podcast_id,
      CASE WHEN p_group_by_x_handle THEN v.x_handle ELSE NULL END as x_handle,
      CASE WHEN p_group_by_voter THEN v.voter_id ELSE NULL END as voter_id,
      COUNT(*) as vote_count,
      MIN(v.created_at) as first_vote_at,
      MAX(v.created_at) as last_vote_at
    FROM filtered_votes v
    GROUP BY
      CASE WHEN p_group_by_podcast THEN v.podcast_id ELSE NULL END,
      CASE WHEN p_group_by_x_handle THEN v.x_handle ELSE NULL END,
      CASE WHEN p_group_by_voter THEN v.voter_id ELSE NULL END
  ),

  total_count AS (
    SELECT COUNT(*) as total FROM grouped_nominations
  ),

  paginated_nominations AS (
    SELECT
      gn.*,
      ROW_NUMBER() OVER (
        ORDER BY
          CASE
            WHEN p_sort_by = 'created_at' THEN
              CASE WHEN p_sort_votes_desc THEN gn.first_vote_at END
          END DESC NULLS LAST,
          CASE
            WHEN p_sort_by = 'created_at' THEN
              CASE WHEN NOT p_sort_votes_desc THEN gn.first_vote_at END
          END ASC NULLS LAST,
          CASE
            WHEN p_sort_by = 'votes' OR p_sort_by IS NULL THEN
              CASE WHEN p_sort_votes_desc THEN gn.vote_count END
          END DESC NULLS LAST,
          CASE
            WHEN p_sort_by = 'votes' OR p_sort_by IS NULL THEN
              CASE WHEN NOT p_sort_votes_desc THEN gn.vote_count END
          END ASC NULLS LAST,
          gn.first_vote_at DESC
      ) as row_num
    FROM grouped_nominations gn
  ),

  nominations_with_details AS (
    SELECT
      pn.podcast_id,
      pn.x_handle,
      pn.voter_id,
      pn.vote_count,
      pn.first_vote_at,
      pn.last_vote_at,
      CASE
        WHEN p_include_podcast AND pn.podcast_id IS NOT NULL THEN
          jsonb_build_object(
            'id', pod.id,
            'name', pod.name,
            'slug', pod.slug,
            'image_url', pod.image_url,
            'description', pod.description
          )
        ELSE NULL
      END as podcast,
      CASE
        WHEN p_include_nominee AND pn.x_handle IS NOT NULL THEN
          COALESCE(
            (SELECT jsonb_build_object(
              'id', rp.id,
              'first_name', rp.first_name,
              'last_name', rp.last_name,
              'x_handle', rp.x_handle,
              'bio', rp.bio,
              'image_url', rp.image_url
            ) FROM reserved_profiles rp WHERE rp.x_handle = pn.x_handle),
            jsonb_build_object('x_handle', pn.x_handle)
          )
        ELSE NULL
      END as nominee,
      CASE
        WHEN p_include_voter AND pn.voter_id IS NOT NULL THEN
          (SELECT jsonb_build_object(
            'id', pr.id,
            'first_name', pr.first_name,
            'last_name', pr.last_name,
            'username', pr.username,
            'x_handle', pr.x_handle,
            'image_url', pr.image_url
          ) FROM profiles pr WHERE pr.id = pn.voter_id)
        ELSE NULL
      END as voter
    FROM paginated_nominations pn
    LEFT JOIN podcasts pod ON pn.podcast_id = pod.id
    WHERE pn.row_num > nominations_offset
      AND pn.row_num <= nominations_offset + p_nominations_per_page
  ),

  nominations_with_votes AS (
    SELECT
      nwd.*,
      CASE
        WHEN p_include_votes THEN
          (
            SELECT jsonb_agg(vote_obj ORDER BY v.created_at DESC)
            FROM (
              SELECT
                v.*,
                jsonb_build_object(
                  'id', v.id,
                  'comment', v.comment,
                  'created_at', v.created_at,
                  'source', v.source,
                  'content_url', v.content_url,
                  'podcast', CASE
                    WHEN p_include_votes_podcast THEN
                      (SELECT jsonb_build_object(
                        'id', pod.id,
                        'name', pod.name,
                        'slug', pod.slug,
                        'image_url', pod.image_url
                      ) FROM podcasts pod WHERE pod.id = v.podcast_id)
                    ELSE NULL
                  END,
                  'nominee', CASE
                    WHEN p_include_votes_nominee THEN
                      COALESCE(
                        (SELECT jsonb_build_object(
                          'id', rp.id,
                          'first_name', rp.first_name,
                          'last_name', rp.last_name,
                          'x_handle', rp.x_handle,
                          'image_url', rp.image_url
                        ) FROM reserved_profiles rp WHERE rp.x_handle = v.x_handle),
                        jsonb_build_object('x_handle', v.x_handle)
                      )
                    ELSE NULL
                  END,
                  'voter', CASE
                    WHEN p_include_votes_voter THEN
                      (SELECT jsonb_build_object(
                        'id', pr.id,
                        'first_name', pr.first_name,
                        'last_name', pr.last_name,
                        'username', pr.username,
                        'x_handle', pr.x_handle,
                        'image_url', pr.image_url
                      ) FROM profiles pr WHERE pr.id = v.voter_id)
                    ELSE NULL
                  END
                ) as vote_obj
              FROM filtered_votes v
              WHERE
                (nwd.podcast_id IS NULL OR v.podcast_id = nwd.podcast_id)
                AND (nwd.x_handle IS NULL OR v.x_handle = nwd.x_handle)
                AND (nwd.voter_id IS NULL OR v.voter_id = nwd.voter_id)
              ORDER BY v.created_at DESC
              LIMIT p_votes_per_page
              OFFSET votes_offset
            ) v
          )
        ELSE NULL
      END as votes
    FROM nominations_with_details nwd
  )

  SELECT jsonb_build_object(
    'nominations', COALESCE(
      (SELECT jsonb_agg(
        jsonb_build_object(
          'podcast_id', nwv.podcast_id,
          'x_handle', nwv.x_handle,
          'voter_id', nwv.voter_id,
          'vote_count', nwv.vote_count,
          'first_vote_at', nwv.first_vote_at,
          'last_vote_at', nwv.last_vote_at,
          'podcast', nwv.podcast,
          'nominee', nwv.nominee,
          'voter', nwv.voter,
          'votes', nwv.votes
        )
      ) FROM nominations_with_votes nwv),
      '[]'::jsonb
    ),
    'pagination', jsonb_build_object(
      'total', (SELECT total FROM total_count),
      'page', p_nominations_page,
      'per_page', p_nominations_per_page,
      'total_pages', CEIL((SELECT total FROM total_count)::FLOAT / p_nominations_per_page)
    )
  ) INTO result;

  RETURN result;
END;
$$;
