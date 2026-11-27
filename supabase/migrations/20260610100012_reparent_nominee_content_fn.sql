-- reparent_nominee_content_fn.sql
-- Single privileged helper that moves every nominee-keyed row across 8 content
-- tables (nomination_signatures + 7 content children) from one profile to another.
-- Called by all merge/claim code paths before deleting the vacated profile row.
--
-- SECURITY DEFINER — service_role only.  An open grant would let any caller move
-- content between arbitrary profiles; reparenting is a privileged merge operation.

CREATE OR REPLACE FUNCTION public.reparent_nominee_content(
  p_from_profile_id UUID,
  p_to_profile_id   UUID
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
BEGIN
  IF p_from_profile_id IS NULL OR p_to_profile_id IS NULL OR p_from_profile_id = p_to_profile_id THEN
    RAISE EXCEPTION 'reparent_nominee_content: distinct non-null profile ids required';
  END IF;

  -- Primary source-of-truth table
  UPDATE public.nomination_signatures        SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;

  -- 7 nomination-content children (ON DELETE RESTRICT FKs added in 100010)
  UPDATE public.nomination_videos            SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.nomination_catalysts         SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.nomination_updates           SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.podcast_nomination_metadata  SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.podcast_embedded_media       SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.nomination_shares            SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.podcast_nomination_research  SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;

  -- topics, pledges and boosts follow the person too
  -- (SET NULL FKs, but orphaning them would lose attribution)
  UPDATE public.topics            SET speaker_profile_id  = p_to_profile_id WHERE speaker_profile_id  = p_from_profile_id;
  UPDATE public.podcast_pledges   SET nominee_profile_id  = p_to_profile_id WHERE nominee_profile_id  = p_from_profile_id;
  UPDATE public.nomination_boosts SET nominee_profile_id  = p_to_profile_id WHERE nominee_profile_id  = p_from_profile_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reparent_nominee_content(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.reparent_nominee_content(UUID, UUID) TO service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- Fix: dead AND ns.id <> NEW.id guard in 100011 call_image_generator_for_podcast_nomination
-- This function filters using nomination_signatures to detect the "first vote"
-- before firing the image-generator. The guard `AND ns.id <> NEW.id` is dead code
-- because this trigger fires on podcast_nomination_votes (the deprecated table),
-- so NEW.id refers to a votes row — no signature will ever share that id.
-- Removing it makes the intent legible without changing behavior.
-- ─────────────────────────────────────────────────────────────────────────────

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
  -- We use nomination_signatures (source of truth); trigger fires on the deprecated
  -- podcast_nomination_votes table, so NEW.id is a votes row id — no guard needed.
  SELECT COUNT(*) INTO existing_votes_count
  FROM nomination_signatures ns
  WHERE ns.podcast_id = NEW.podcast_id
    AND LOWER(REPLACE(ns.x_handle, '@', '')) = LOWER(REPLACE(NEW.x_handle, '@', ''));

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
