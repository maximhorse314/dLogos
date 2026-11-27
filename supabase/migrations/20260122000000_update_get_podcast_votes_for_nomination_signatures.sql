-- Update get_podcast_votes function to use nomination_signatures table instead of podcast_nomination_votes
-- This migration aligns the function with the data migration from votes to signatures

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
    ns.id,
    ns.podcast_id,
    ns.signer_id AS voter_id,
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
          'x_handle', ns.x_handle,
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
  FROM public.nomination_signatures ns
  LEFT JOIN public.podcasts pod ON pod.id = ns.podcast_id
  LEFT JOIN public.reserved_profiles rp ON LOWER(REPLACE(rp.x_handle, '@', '')) = LOWER(REPLACE(ns.x_handle, '@', ''))
  LEFT JOIN public.profiles prof ON LOWER(REPLACE(prof.x_handle, '@', '')) = LOWER(REPLACE(ns.x_handle, '@', ''))
  LEFT JOIN public.profiles voter ON voter.id = ns.signer_id
  WHERE
    (p_podcast_id IS NULL OR ns.podcast_id = p_podcast_id) AND
    (p_x_handle IS NULL OR LOWER(REPLACE(ns.x_handle, '@', '')) = LOWER(REPLACE(p_x_handle, '@', ''))) AND
    (p_voter_id IS NULL OR ns.signer_id = p_voter_id)
  ORDER BY ns.created_at DESC
  LIMIT p_items_per_page
  OFFSET v_offset;
END;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN) TO anon;
GRANT EXECUTE ON FUNCTION get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN) TO service_role;

-- Add comment explaining the function
COMMENT ON FUNCTION get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN) IS
'Retrieves podcast nomination signatures (votes) from nomination_signatures table with pagination and conditional joins. Updated to use nomination_signatures instead of podcast_nomination_votes.';
