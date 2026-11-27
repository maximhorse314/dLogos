-- Create function to check if podcast name exists (case-insensitive)
-- Uses functional index on LOWER(name) for optimal performance
CREATE OR REPLACE FUNCTION check_podcast_name_exists(p_name TEXT)
RETURNS TABLE(name_exists BOOLEAN, podcast_name TEXT, podcast_id UUID)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_podcast_name TEXT;
  v_podcast_id UUID;
BEGIN
  -- Query using LOWER() to utilize the functional index
  SELECT name, id INTO v_podcast_name, v_podcast_id
  FROM public.podcasts
  WHERE LOWER(name) = LOWER(p_name)
  LIMIT 1;

  -- Return result
  IF v_podcast_id IS NOT NULL THEN
    RETURN QUERY SELECT TRUE, v_podcast_name, v_podcast_id;
  ELSE
    RETURN QUERY SELECT FALSE, NULL::TEXT, NULL::UUID;
  END IF;
END;
$$;

COMMENT ON FUNCTION check_podcast_name_exists(TEXT) IS 'Check if a podcast with the given name exists (case-insensitive). Uses functional index on LOWER(name) for fast lookups.';

