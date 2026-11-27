-- Migration: Replace direct HTTP call with generalized edge function for image generation
DROP TRIGGER IF EXISTS nomination_image_generator_trigger ON podcast_nomination;

DROP FUNCTION IF EXISTS call_podcast_nomination_image_generator();

CREATE FUNCTION call_image_generator_for_podcast_nomination()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  guest_data JSONB;
  podcast_data JSONB;
  followers_count INTEGER;
  vote_count INTEGER;
  project_id TEXT;
BEGIN
  -- Only proceed for inserts
  IF TG_OP <> 'INSERT' THEN
    RETURN NEW;
  END IF;

  -- Skip if image_url is already set
  IF NEW.image_url IS NOT NULL AND length(trim(NEW.image_url)) > 0 THEN
    RETURN NEW;
  END IF;

  -- Followers count for the podcast
  SELECT COUNT(*) INTO followers_count
  FROM podcast_favorites 
  WHERE podcast_id = NEW.podcast_id;

  -- Vote count for this nomination (minimum of 1)
  SELECT GREATEST(COUNT(*), 1) INTO vote_count
  FROM podcast_nomination_votes pnv
  WHERE pnv.nomination_id = NEW.id;

  -- Guest data (from reserved_profiles)
  SELECT jsonb_build_object(
    'first_name', rp.first_name,
    'last_name', rp.last_name,
    'bio', rp.bio,
    'image_url', rp.image_url,
    'x_handle', NEW.x_handle
  )
  INTO guest_data
  FROM reserved_profiles rp
  WHERE lower(rp.x_handle) = lower(NEW.x_handle)
  LIMIT 1;

  -- Podcast data
  SELECT jsonb_build_object(
    'name', p.name,
    'image_url', p.image_url
  )
  INTO podcast_data
  FROM podcasts p
  WHERE p.id = NEW.podcast_id
  LIMIT 1;

  -- Obtain project_id for Edge function URL
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  -- Call generalized image-generator edge function
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/image-generator-caller', project_id),
    body := jsonb_build_object(
      'operation', 'podcast_nomination',
      'payload', jsonb_build_object(
        'guestName', COALESCE(NULLIF(TRIM(COALESCE(guest_data->>'first_name', '') || ' ' || COALESCE(guest_data->>'last_name', '')), ''), NEW.x_handle),
        'guestBio', COALESCE(guest_data->>'bio', ''),
        'guestImage', COALESCE(guest_data->>'image_url', ''),
        'podcastName', podcast_data->>'name',
        'podcastFollowers', followers_count,
        'podcastImage', COALESCE(podcast_data->>'image_url', ''),
        'voteCount', vote_count,
        'nominationId', NEW.id::text
      )
    )
  );
  RETURN NEW;
END;
$$;

-- Recreate trigger to call the new function on INSERT
CREATE TRIGGER nomination_image_generator_trigger
  AFTER INSERT ON podcast_nomination
  FOR EACH ROW
  EXECUTE FUNCTION call_image_generator_for_podcast_nomination();


