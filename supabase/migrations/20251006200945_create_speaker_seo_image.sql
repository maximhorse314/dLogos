ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS seo_image_url TEXT;

ALTER TABLE public.reserved_profiles
    ADD COLUMN IF NOT EXISTS seo_image_url TEXT;

CREATE OR REPLACE FUNCTION call_image_generator_for_speaker_seo()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  speaker_data JSONB;
  project_id TEXT;
  environment TEXT;
  table_name TEXT := TG_TABLE_NAME;
BEGIN
  -- Skip if image_url is already set
  IF NEW.seo_image_url IS NOT NULL AND length(trim(NEW.seo_image_url)) > 0 THEN
    RETURN NEW;
  END IF;

  -- Enforce table-specific preconditions
  IF table_name = 'profiles' THEN
    -- Only run for profiles when node_type is 'kol'
    IF COALESCE(NEW.node_type, 'fan') <> 'kol' THEN
      RETURN NEW;
    END IF;
  ELSIF table_name = 'reserved_profiles' THEN
    -- Only run for reserved_profiles when x_follower_count > 10,000
    IF COALESCE(NEW.x_follower_count, 0) <= 10000 THEN
      RETURN NEW;
    END IF;
  ELSE
    -- Unknown table, do nothing
    RETURN NEW;
  END IF;

  -- Fetch speaker data dynamically based on which table triggered
  IF table_name = 'profiles' THEN
    SELECT jsonb_build_object(
      'first_name', p.first_name,
      'last_name', p.last_name,
      'bio', p.bio,
      'image_url', p.image_url,
      'x_handle', COALESCE(p.x_handle, NEW.x_handle)
    )
    INTO speaker_data
    FROM public.profiles p
    WHERE p.id = NEW.id
    LIMIT 1;

  ELSIF table_name = 'reserved_profiles' THEN
    SELECT jsonb_build_object(
      'first_name', rp.first_name,
      'last_name', rp.last_name,
      'bio', rp.bio,
      'image_url', rp.image_url,
      'x_handle', COALESCE(rp.x_handle, NEW.x_handle)
    )
    INTO speaker_data
    FROM public.reserved_profiles rp
    WHERE rp.id = NEW.id
    LIMIT 1;

    -- fallback by handle if not found by id
    IF speaker_data IS NULL THEN
      SELECT jsonb_build_object(
        'first_name', rp.first_name,
        'last_name', rp.last_name,
        'bio', rp.bio,
        'image_url', rp.image_url,
        'x_handle', NEW.x_handle
      )
      INTO speaker_data
      FROM public.reserved_profiles rp
      WHERE lower(rp.x_handle) = lower(NEW.x_handle)
      LIMIT 1;
    END IF;
  END IF;

  -- Obtain project_id and environment
  SELECT c.value INTO project_id FROM app_configs c WHERE c.key = 'project_id';
  SELECT c.value INTO environment FROM app_configs c WHERE c.key = 'environment';

  IF environment IS NULL THEN
    environment := 'testnet';
  END IF;

  -- Call Edge function
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/image-generator-caller', project_id),
    body := jsonb_build_object(
      'environment', environment,
      'operation', 'speaker-seo-v1',
      'payload', jsonb_build_object(
        'speakerName', COALESCE(NULLIF(TRIM(COALESCE(speaker_data->>'first_name', '') || ' ' || COALESCE(speaker_data->>'last_name', '')), ''), NEW.x_handle),
        'speakerImage', COALESCE(speaker_data->>'image_url', ''),
        'speakerId', NEW.id::text,
        'sourceTable', table_name
      )
    )
  );

  RETURN NEW;
END;
$$;

-- Triggers when either profiles or reserved_profiles is updated
CREATE TRIGGER trigger_speaker_seo_image_for_profiles
AFTER INSERT OR UPDATE OF first_name, last_name, image_url, x_handle ON public.profiles
FOR EACH ROW
WHEN (NEW.seo_image_url IS NULL OR length(trim(NEW.seo_image_url)) = 0)
EXECUTE FUNCTION call_image_generator_for_speaker_seo();

CREATE TRIGGER trigger_speaker_seo_image_for_reserved_profiles
AFTER INSERT OR UPDATE OF first_name, last_name, image_url, x_handle ON public.reserved_profiles
FOR EACH ROW
WHEN (NEW.seo_image_url IS NULL OR length(trim(NEW.seo_image_url)) = 0)
EXECUTE FUNCTION call_image_generator_for_speaker_seo();
