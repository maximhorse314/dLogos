-- reference seo images
ALTER TABLE public.podcast_nomination 
ADD COLUMN image_url TEXT;

-- trigger function to call the image generator when a new nomination is added
CREATE FUNCTION call_podcast_nomination_image_generator()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  podcast_data JSONB;
  guest_data JSONB;
  followers_count INTEGER;
  vote_count INTEGER;
BEGIN
  -- Only proceed for inserts
  IF TG_OP != 'INSERT' THEN
    RETURN NEW;
  END IF;

  -- Skip if image_url is already set
  IF NEW.image_url IS NOT NULL AND length(trim(NEW.image_url)) > 0 THEN
    RETURN NEW;
  END IF;

  -- Require base host to be configured as a DB secret
  /* IF current_setting('app.image_generator_base_url', true) IS NULL
     OR length(trim(current_setting('app.image_generator_base_url', true))) = 0 THEN
    RAISE WARNING 'Image generator base URL not configured. Set app.image_generator_base_url to e.g. 147.182.251.84:3000';
    RETURN NEW;
  END IF; */

  -- Get followers count
  SELECT COUNT(*) INTO followers_count
  FROM public.podcast_favorites 
  WHERE podcast_id = NEW.podcast_id;

  -- Get vote count for this nomination (minimum of 1)
  SELECT GREATEST(COUNT(*), 1) INTO vote_count
  FROM public.podcast_nomination_votes pnv
  WHERE pnv.nomination_id = NEW.id;

  -- Fetch guest data from reserved_profiles
  SELECT jsonb_build_object(
    'first_name', rp.first_name,
    'last_name', rp.last_name,
    'bio', rp.bio,
    'image_url', rp.image_url,
    'x_handle', NEW.x_handle
  )
  INTO guest_data
  FROM public.reserved_profiles rp
  WHERE rp.x_handle = NEW.x_handle
  LIMIT 1;

  -- Fetch podcast data
  SELECT jsonb_build_object(
    'name', p.name,
    'image_url', p.image_url
  )
  INTO podcast_data
  FROM public.podcasts p
  WHERE p.id = NEW.podcast_id
  LIMIT 1;

  -- Make HTTP request to external image generation service
  PERFORM net.http_post(
    url := 'http://147.182.251.84:3000/generate/podcast-nomination',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object(
      'guestName',
        COALESCE(
          NULLIF(
            TRIM(
              COALESCE(guest_data->>'first_name', '') || ' ' || COALESCE(guest_data->>'last_name', '')
            ),
            ''
          ),
          NEW.x_handle
        ),
      'guestBio', COALESCE(guest_data->>'bio', ''),
      'guestImage', COALESCE(NEW.image_url, guest_data->>'image_url', ''),
      'podcastName', podcast_data->>'name',
      'podcastFollowers', followers_count,
      'podcastImage', podcast_data->>'image_url',
      'voteCount', vote_count,
      'nominationId', NEW.id::text
    )
  );

  RETURN NEW;
END;
$$;

-- Create trigger to call the image generator function on INSERT
CREATE TRIGGER nomination_image_generator_trigger
  AFTER INSERT ON public.podcast_nomination
  FOR EACH ROW
  EXECUTE FUNCTION call_podcast_nomination_image_generator();

-- Drop and recreate the get_podcast_nominations_by_ids function to include the image_url
DROP FUNCTION IF EXISTS get_podcast_nominations_by_ids(UUID[]);

CREATE FUNCTION get_podcast_nominations_by_ids(p_nomination_ids UUID[])
RETURNS TABLE (
  id UUID,
  podcast_id UUID,
  nominator_id UUID,
  x_handle TEXT,
  why_nominated TEXT,
  status TEXT,
  image_url TEXT, -- added field
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  vote_count BIGINT,
  nominee_profile JSONB,
  nominator_profile JSONB,
  votes JSONB
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  WITH target_nomination AS (
    SELECT 
      pn.id,
      pn.podcast_id,
      pn.nominator_id,
      pn.x_handle,
      pn.why_nominated,
      pn.status,
      pn.image_url, -- added field
      pn.created_at,
      pn.updated_at,
      COALESCE(COUNT(pnv.id), 0) AS vote_count,
      -- Build nominee_profile JSONB object with username
      CASE 
        WHEN pr.first_name IS NOT NULL OR pr.last_name IS NOT NULL OR pr.bio IS NOT NULL OR pr.image_url IS NOT NULL OR rp.first_name IS NOT NULL OR rp.last_name IS NOT NULL OR rp.bio IS NOT NULL OR rp.image_url IS NOT NULL THEN
          jsonb_build_object(
            'id', COALESCE(pr.id::text, ''),
            'first_name', COALESCE(pr.first_name, rp.first_name),
            'last_name', COALESCE(pr.last_name, rp.last_name),
            'username', pr.username,
            'x_handle', pn.x_handle,
            'bio', COALESCE(pr.bio, rp.bio),
            'image_url', COALESCE(pr.image_url, rp.image_url),
            'email', pr.email,
            'created_at', COALESCE(pr.created_at, rp.created_at, pn.created_at),
            'updated_at', COALESCE(pr.updated_at, rp.updated_at, pn.updated_at)
          )
        ELSE NULL
      END AS nominee_profile,
      -- Build nominator_profile JSONB object with username
      CASE 
        WHEN nominator_pr.id IS NOT NULL THEN
          jsonb_build_object(
            'id', nominator_pr.id,
            'first_name', nominator_pr.first_name,
            'last_name', nominator_pr.last_name,
            'username', nominator_pr.username,
            'x_handle', nominator_pr.x_handle,
            'bio', nominator_pr.bio,
            'image_url', nominator_pr.image_url,
            'email', nominator_pr.email,
            'created_at', nominator_pr.created_at,
            'updated_at', nominator_pr.updated_at
          )
        ELSE NULL
      END AS nominator_profile
    FROM public.podcast_nomination pn
    LEFT JOIN public.podcast_nomination_votes pnv ON pn.id = pnv.nomination_id
    LEFT JOIN public.profiles pr ON LOWER(pn.x_handle) = LOWER(pr.x_handle)
    LEFT JOIN public.reserved_profiles rp ON LOWER(pn.x_handle) = LOWER(rp.x_handle)
    LEFT JOIN public.profiles nominator_pr ON pn.nominator_id = nominator_pr.id
    WHERE pn.id = ANY(p_nomination_ids)
    GROUP BY pn.id, pn.podcast_id, pn.nominator_id, pn.x_handle, pn.why_nominated, pn.status, pn.image_url, pn.created_at, pn.updated_at,
             pr.id, pr.first_name, pr.last_name, pr.username, pr.bio, pr.image_url, pr.email, pr.created_at, pr.updated_at,
             rp.first_name, rp.last_name, rp.bio, rp.image_url, rp.created_at, rp.updated_at,
             nominator_pr.id, nominator_pr.first_name, nominator_pr.last_name, nominator_pr.username, nominator_pr.x_handle, 
             nominator_pr.bio, nominator_pr.image_url, nominator_pr.email, nominator_pr.created_at, nominator_pr.updated_at
  ),
  
  voter_data AS (
    SELECT 
      tn.*,
      -- Build votes array with proper structure including username in voter_profile and comment
      COALESCE(
        jsonb_agg(
          DISTINCT jsonb_build_object(
            'id', pnv.id,
            'nomination_id', pnv.nomination_id,
            'voter_id', pnv.voter_id,
            'comment', pnv.comment,
            'created_at', pnv.created_at,
            'updated_at', pnv.updated_at,
            'source', pnv.source,
            'content_url', pnv.content_url,
            'voter_profile', CASE 
              WHEN p.id IS NOT NULL THEN
                jsonb_build_object(
                  'id', p.id,
                  'first_name', p.first_name,
                  'last_name', p.last_name,
                  'username', p.username,
                  'x_handle', p.x_handle,
                  'bio', p.bio,
                  'image_url', p.image_url,
                  'email', p.email,
                  'created_at', p.created_at,
                  'updated_at', p.updated_at
                )
              ELSE NULL
            END
          )
        ) FILTER (WHERE pnv.id IS NOT NULL),
        '[]'::jsonb
      ) AS votes
    FROM target_nomination tn
    LEFT JOIN public.podcast_nomination_votes pnv ON tn.id = pnv.nomination_id
    LEFT JOIN public.profiles p ON pnv.voter_id = p.id
    GROUP BY tn.id, tn.podcast_id, tn.nominator_id, tn.x_handle, tn.why_nominated, tn.status, 
             tn.image_url, tn.created_at, tn.updated_at, tn.vote_count, tn.nominee_profile, tn.nominator_profile
  )
  SELECT 
    vd.id,
    vd.podcast_id,
    vd.nominator_id,
    vd.x_handle,
    vd.why_nominated,
    vd.status,
    vd.image_url,  -- added field
    vd.created_at,
    vd.updated_at,
    vd.vote_count,
    vd.nominee_profile,
    vd.nominator_profile,
    vd.votes
  FROM voter_data vd;
END;
$$;


-- Drop and recreate the get_podcast_nominations_by_p_id function to include image_url
DROP FUNCTION IF EXISTS get_podcast_nominations_by_p_id(UUID, INTEGER);

CREATE FUNCTION get_podcast_nominations_by_p_id(p_podcast_id UUID, nomination_limit INTEGER DEFAULT NULL)
RETURNS TABLE (
  id UUID,
  podcast_id UUID,
  nominator_id UUID,
  x_handle TEXT,
  why_nominated TEXT,
  status TEXT,
  image_url TEXT, -- NEW FIELD
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  vote_count BIGINT,
  nominee_profile JSONB,
  nominator_profile JSONB,
  votes JSONB
)
LANGUAGE plpgsql
AS $$
DECLARE
  nomination_ids_array UUID[];
BEGIN
  -- Get ordered nomination IDs for the podcast
  WITH ordered_nomination_ids AS (
    SELECT 
      pn.id,
      COALESCE(COUNT(pnv.id), 0) AS vote_count,
      pn.created_at
    FROM public.podcast_nomination pn
    LEFT JOIN public.podcast_nomination_votes pnv ON pn.id = pnv.nomination_id
    WHERE pn.podcast_id = p_podcast_id
    GROUP BY pn.id, pn.created_at
    ORDER BY vote_count DESC, pn.created_at DESC
    LIMIT CASE WHEN nomination_limit IS NULL THEN NULL ELSE nomination_limit END
  )
  SELECT array_agg(ordered_nomination_ids.id ORDER BY ordered_nomination_ids.vote_count DESC, ordered_nomination_ids.created_at DESC)
  INTO nomination_ids_array
  FROM ordered_nomination_ids;
  
  -- Return nominations in the same order
  RETURN QUERY
  SELECT n.*
  FROM get_podcast_nominations_by_ids(nomination_ids_array) n
  ORDER BY n.vote_count DESC, n.created_at DESC;
END;
$$;

-- Drop and recreate get_nominated_podcasts_by_x_handle function to handle image_url field
DROP FUNCTION IF EXISTS get_nominated_podcasts_by_x_handle(TEXT, INTEGER, INTEGER);

CREATE FUNCTION get_nominated_podcasts_by_x_handle(
  p_x_handle TEXT,
  items_per_page INTEGER DEFAULT 12,
  current_page INTEGER DEFAULT 1
)
RETURNS TABLE (
  nomination_id UUID,
  podcast_id UUID,
  nominator_id UUID,
  x_handle TEXT,
  why_nominated TEXT,
  status TEXT,
  image_url TEXT, -- add the new image_url field
  nomination_created_at TIMESTAMPTZ,
  nomination_updated_at TIMESTAMPTZ,
  vote_count BIGINT,
  -- Podcast details
  podcast_name TEXT,
  podcast_slug TEXT,
  podcast_description TEXT,
  podcast_image_url TEXT,
  podcast_total_episodes_count INTEGER,
  podcast_itunes_id INTEGER,
  podcast_genres TEXT[],
  podcast_popularity_rank INTEGER,
  podcast_created_at TIMESTAMPTZ,
  podcast_updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    pn.id as nomination_id,
    pn.podcast_id,
    pn.nominator_id,
    pn.x_handle,
    pn.why_nominated,
    pn.status,
    pn.image_url, -- add the new image_url field
    pn.created_at as nomination_created_at,
    pn.updated_at as nomination_updated_at,
    COALESCE(COUNT(pnv.id), 0) as vote_count,
    -- Podcast details
    p.name as podcast_name,
    p.slug as podcast_slug,
    p.description as podcast_description,
    p.image_url as podcast_image_url,
    p.total_episodes_count as podcast_total_episodes_count,
    p.itunes_id as podcast_itunes_id,
    p.genres as podcast_genres,
    p.popularity_rank as podcast_popularity_rank,
    p.created_at as podcast_created_at,
    p.updated_at as podcast_updated_at
  FROM podcast_nomination pn
  INNER JOIN podcasts p ON pn.podcast_id = p.id
  LEFT JOIN podcast_nomination_votes pnv ON pn.id = pnv.nomination_id
  WHERE pn.x_handle = p_x_handle
  GROUP BY 
    pn.id, pn.podcast_id, pn.nominator_id, pn.x_handle, pn.why_nominated, pn.status,
    pn.image_url, -- added field
    pn.created_at, pn.updated_at, 
    p.name, p.slug, p.description, p.image_url, p.total_episodes_count,
    p.itunes_id, p.genres, p.popularity_rank, p.created_at, p.updated_at
  ORDER BY vote_count DESC, pn.created_at DESC
  LIMIT items_per_page OFFSET (current_page - 1) * items_per_page;
END;
$$;
