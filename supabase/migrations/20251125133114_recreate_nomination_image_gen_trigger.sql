-- Migration: Recreate nomination image generator trigger for merged table
-- The original trigger was on podcast_nomination which was dropped in the merge migration
-- Now we need to trigger on podcast_nomination_votes and only generate images for first votes

-- Drop the old function (if exists) and recreate with new logic
DROP FUNCTION IF EXISTS call_image_generator_for_podcast_nomination() CASCADE;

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
  existing_votes_count INTEGER;
  project_id TEXT;
  environment TEXT;
  podcast_seo_image_url TEXT;
BEGIN
  -- Only proceed for inserts
  IF TG_OP <> 'INSERT' THEN
    RETURN NEW;
  END IF;

  -- Check if this is the first vote for this (podcast_id, x_handle) combination
  -- We count existing votes EXCLUDING the current one (which hasn't been committed yet in AFTER trigger)
  SELECT COUNT(*) INTO existing_votes_count
  FROM podcast_nomination_votes pnv
  WHERE pnv.podcast_id = NEW.podcast_id
    AND lower(pnv.x_handle) = lower(NEW.x_handle)
    AND pnv.id <> NEW.id;

  -- Only generate image for the first vote/nomination
  IF existing_votes_count > 0 THEN
    RETURN NEW;
  END IF;

  -- Followers count for the podcast
  SELECT COUNT(*) INTO followers_count
  FROM podcast_favorites 
  WHERE podcast_id = NEW.podcast_id;

  -- Vote count for this nomination (will be 1 since this is the first vote)
  vote_count := 1;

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
    'slug', p.slug,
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

  -- Call generalized image-generator edge function for nomination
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
        'podcastSlug', podcast_data->>'slug',
        'podcastFollowers', followers_count,
        'podcastImage', COALESCE(podcast_data->>'image_url', ''),
        'voteCount', vote_count,
        'xHandle', NEW.x_handle
      )
    )
  );
  RETURN NEW;
END;
$$;

-- Create trigger on podcast_nomination_votes for new votes
CREATE TRIGGER nomination_votes_image_generator_trigger
  AFTER INSERT ON podcast_nomination_votes
  FOR EACH ROW
  EXECUTE FUNCTION call_image_generator_for_podcast_nomination();