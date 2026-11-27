-- Add has_warm_connection and warm_connection_details to get_podcast_votes function

DROP FUNCTION IF EXISTS get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN);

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
  field TEXT,
  has_warm_connection BOOLEAN,
  warm_connection_details TEXT,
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
    pnv.field,
    pnv.has_warm_connection,
    pnv.warm_connection_details,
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
          'image_url', voter.image_url
        )
      ELSE NULL
    END AS voter
  FROM public.podcast_nomination_votes pnv
  LEFT JOIN public.podcasts pod ON pod.id = pnv.podcast_id
  LEFT JOIN public.reserved_profiles rp ON rp.x_handle = pnv.x_handle
  LEFT JOIN public.profiles prof ON prof.x_handle = pnv.x_handle
  LEFT JOIN public.profiles voter ON voter.id = pnv.voter_id
  WHERE
    (p_podcast_id IS NULL OR pnv.podcast_id = p_podcast_id) AND
    (p_x_handle IS NULL OR pnv.x_handle = p_x_handle) AND
    (p_voter_id IS NULL OR pnv.voter_id = p_voter_id)
  ORDER BY pnv.created_at DESC
  LIMIT p_items_per_page
  OFFSET v_offset;
END;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN) TO service_role;
