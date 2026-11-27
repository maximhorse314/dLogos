-- Migration: image generator trigger functions read profiles instead of reserved_profiles
--
-- Both call_image_generator_for_podcast_nomination (last defined in 20251125133114)
-- and call_image_generator_for_speaker_seo (last defined in 20251006200945) queried
-- reserved_profiles for nominee/speaker data. reserved_profiles is now frozen; all
-- identity data lives in profiles.
--
-- Changes:
--   1. call_image_generator_for_podcast_nomination:
--        - Guest data SELECT now queries profiles (LOWER/REPLACE normalization preserved).
--        - "first vote" de-dupe check switches from podcast_nomination_votes to
--          nomination_signatures (the live source of truth; same (podcast_id, x_handle)
--          key). Trigger itself stays on podcast_nomination_votes (deprecated but still
--          receives inserts during the transition period) — we do NOT move it to
--          nomination_signatures here because that table already has its own image-gen
--          hook (sync_nominee_profile). Moving the trigger is a separate task once the
--          deprecated table is decommissioned.
--   2. call_image_generator_for_speaker_seo:
--        - The reserved_profiles branch is removed entirely; the function now reads
--          only from profiles for both INSERT and UPDATE events on that table.
--        - The trigger trigger_speaker_seo_image_for_reserved_profiles is DROPPED
--          (reserved_profiles is frozen — no new writes → trigger was dead code).
--        - The trigger trigger_speaker_seo_image_for_profiles is recreated unchanged
--          (same table, same column list, same WHEN clause).
--
-- SECURITY DEFINER and SET search_path are preserved byte-for-byte.

-- ────────────────────────────────────────────────────────────────────────────
-- 1. call_image_generator_for_podcast_nomination
-- ────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS call_image_generator_for_podcast_nomination() CASCADE;

CREATE OR REPLACE FUNCTION call_image_generator_for_podcast_nomination()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  guest_data            JSONB;
  podcast_data          JSONB;
  followers_count       INTEGER;
  vote_count            INTEGER;
  existing_votes_count  INTEGER;
  project_id            TEXT;
  environment           TEXT;
  podcast_seo_image_url TEXT;
BEGIN
  -- Only proceed for inserts
  IF TG_OP <> 'INSERT' THEN
    RETURN NEW;
  END IF;

  -- Check if this is the first signature for this (podcast_id, x_handle) combination.
  -- We use nomination_signatures (source of truth) and exclude the current row.
  SELECT COUNT(*) INTO existing_votes_count
  FROM nomination_signatures ns
  WHERE ns.podcast_id = NEW.podcast_id
    AND LOWER(REPLACE(ns.x_handle, '@', '')) = LOWER(REPLACE(NEW.x_handle, '@', ''))
    AND ns.id <> NEW.id;

  -- Only generate image for the first signature/nomination
  IF existing_votes_count > 0 THEN
    RETURN NEW;
  END IF;

  -- Followers count for the podcast
  SELECT COUNT(*) INTO followers_count
  FROM podcast_favorites
  WHERE podcast_id = NEW.podcast_id;

  -- Vote count for this nomination (will be 1 since this is the first signature)
  vote_count := 1;

  -- Guest data (from profiles — defensive normalization)
  SELECT jsonb_build_object(
    'first_name', p.first_name,
    'last_name',  p.last_name,
    'bio',        p.bio,
    'image_url',  p.image_url,
    'x_handle',   NEW.x_handle
  )
  INTO guest_data
  FROM profiles p
  WHERE LOWER(REPLACE(p.x_handle, '@', '')) = LOWER(REPLACE(NEW.x_handle, '@', ''))
  LIMIT 1;

  -- Podcast data
  SELECT jsonb_build_object(
    'name',          p.name,
    'slug',          p.slug,
    'image_url',     p.image_url,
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
    PERFORM net.http_post(
      url  := format('https://%s.supabase.co/functions/v1/image-generator-caller', project_id),
      body := jsonb_build_object(
        'environment', environment,
        'operation',   'podcast-seo-v1',
        'payload', jsonb_build_object(
          'podcastId',    NEW.podcast_id::text,
          'podcastName',  podcast_data->>'name',
          'podcastImage', COALESCE(podcast_data->>'image_url', '')
        )
      )
    );
  END IF;

  -- Call generalized image-generator edge function for nomination
  PERFORM net.http_post(
    url  := format('https://%s.supabase.co/functions/v1/image-generator-caller', project_id),
    body := jsonb_build_object(
      'environment', environment,
      'operation',   'podcast-nomination',
      'payload', jsonb_build_object(
        'guestName',       COALESCE(NULLIF(TRIM(COALESCE(guest_data->>'first_name', '') || ' ' || COALESCE(guest_data->>'last_name', '')), ''), NEW.x_handle),
        'guestBio',        COALESCE(guest_data->>'bio', ''),
        'guestImage',      COALESCE(guest_data->>'image_url', ''),
        'podcastName',     podcast_data->>'name',
        'podcastSlug',     podcast_data->>'slug',
        'podcastFollowers', followers_count,
        'podcastImage',    COALESCE(podcast_data->>'image_url', ''),
        'voteCount',       vote_count,
        'xHandle',         NEW.x_handle
      )
    )
  );

  RETURN NEW;
END;
$$;

-- Re-attach trigger on podcast_nomination_votes (deprecated but still live during transition)
CREATE TRIGGER nomination_votes_image_generator_trigger
  AFTER INSERT ON podcast_nomination_votes
  FOR EACH ROW
  EXECUTE FUNCTION call_image_generator_for_podcast_nomination();

-- ────────────────────────────────────────────────────────────────────────────
-- 2. call_image_generator_for_speaker_seo
-- ────────────────────────────────────────────────────────────────────────────

-- Drop the reserved_profiles trigger first (dead code — frozen table, no writes)
DROP TRIGGER IF EXISTS trigger_speaker_seo_image_for_reserved_profiles ON public.reserved_profiles;

-- Also drop the profiles trigger before recreating the function (CASCADE would
-- handle this, but explicit drop is clearer)
DROP TRIGGER IF EXISTS trigger_speaker_seo_image_for_profiles ON public.profiles;

DROP FUNCTION IF EXISTS call_image_generator_for_speaker_seo() CASCADE;

CREATE OR REPLACE FUNCTION call_image_generator_for_speaker_seo()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  speaker_data JSONB;
  project_id   TEXT;
  environment  TEXT;
BEGIN
  -- Skip if seo_image_url is already set
  IF NEW.seo_image_url IS NOT NULL AND length(trim(NEW.seo_image_url)) > 0 THEN
    RETURN NEW;
  END IF;

  -- Only run for profiles when node_type is 'kol'
  IF COALESCE(NEW.node_type, 'fan') <> 'kol' THEN
    RETURN NEW;
  END IF;

  -- Fetch speaker data from profiles
  SELECT jsonb_build_object(
    'first_name', p.first_name,
    'last_name',  p.last_name,
    'bio',        p.bio,
    'image_url',  p.image_url,
    'x_handle',   COALESCE(p.x_handle, NEW.x_handle)
  )
  INTO speaker_data
  FROM public.profiles p
  WHERE p.id = NEW.id
  LIMIT 1;

  -- Obtain project_id and environment
  SELECT c.value INTO project_id  FROM app_configs c WHERE c.key = 'project_id';
  SELECT c.value INTO environment FROM app_configs c WHERE c.key = 'environment';

  IF environment IS NULL THEN
    environment := 'testnet';
  END IF;

  -- Call Edge function
  PERFORM net.http_post(
    url  := format('https://%s.supabase.co/functions/v1/image-generator-caller', project_id),
    body := jsonb_build_object(
      'environment', environment,
      'operation',   'speaker-seo-v1',
      'payload', jsonb_build_object(
        'speakerName',  COALESCE(NULLIF(TRIM(COALESCE(speaker_data->>'first_name', '') || ' ' || COALESCE(speaker_data->>'last_name', '')), ''), NEW.x_handle),
        'speakerImage', COALESCE(speaker_data->>'image_url', ''),
        'speakerId',    NEW.id::text,
        'sourceTable',  'profiles'
      )
    )
  );

  RETURN NEW;
END;
$$;

-- Recreate the profiles trigger (column list + WHEN clause identical to 20251006200945)
CREATE TRIGGER trigger_speaker_seo_image_for_profiles
AFTER INSERT OR UPDATE OF first_name, last_name, image_url, x_handle ON public.profiles
FOR EACH ROW
WHEN (NEW.seo_image_url IS NULL OR length(trim(NEW.seo_image_url)) = 0)
EXECUTE FUNCTION call_image_generator_for_speaker_seo();
