-- Add seo_image_url column to podcasts table
ALTER TABLE podcasts ADD COLUMN seo_image_url TEXT;

-- Update the function to handle podcast SEO image generation
CREATE OR REPLACE FUNCTION call_image_generator_for_podcast_nomination()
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
  environment TEXT;
  podcast_seo_image_url TEXT;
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
    'image_url', p.image_url,
    'seo_image_url', p.seo_image_url
  )
  INTO podcast_data
  FROM podcasts p
  WHERE p.id = NEW.podcast_id
  LIMIT 1;

  -- Obtain project_id for Edge function URL
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  -- Get environment from app_configs
  SELECT c.value INTO environment
  FROM app_configs c
  WHERE c.key = 'environment';

  -- Default to 'testnet' if not configured
  IF environment IS NULL THEN
    environment := 'testnet';
  END IF;

  -- Check if podcast needs SEO image generation
  podcast_seo_image_url := podcast_data->>'seo_image_url';
  IF podcast_seo_image_url IS NULL OR length(trim(podcast_seo_image_url)) = 0 THEN
    -- Call image generator for podcast SEO image
    PERFORM net.http_post(
      url := format('https://%s.supabase.co/functions/v1/image-generator-caller', project_id),
      body := jsonb_build_object(
        'environment', environment,
        'operation', 'podcast-seo-v1',
        'payload', jsonb_build_object(
          'podcastId', NEW.podcast_id::text,
          'podcastName', podcast_data->>'name',
          'podcastImage', COALESCE(podcast_data->>'image_url', '')
        )
      )
    );
  END IF;

  -- Call generalized image-generator edge function
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/image-generator-caller', project_id),
    body := jsonb_build_object(
      'environment', environment,
      'operation', 'podcast-nomination',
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
