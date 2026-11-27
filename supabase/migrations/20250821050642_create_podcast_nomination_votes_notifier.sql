-- Add source column to podcast_nomination_votes table with check constraint
ALTER TABLE public.podcast_nomination_votes 
ADD COLUMN source TEXT DEFAULT 'app' CHECK (source IN ('app', 'x')),
ADD COLUMN content_url TEXT;

-- Function to call the podcast-nomination-votes-notifier Edge function
CREATE OR REPLACE FUNCTION call_podcast_nomination_votes_notifier()
RETURNS trigger AS
$$
DECLARE
  vote_data jsonb;
  nomination_data jsonb;
  podcast_data jsonb;
  voter_profile jsonb;
  nominee_profile jsonb;
  vote_count integer;
  project_id text;
  environment text;
BEGIN
  -- Only process INSERT operations (new votes)
  IF TG_OP != 'INSERT' THEN
    RETURN NEW;
  END IF;

  -- Get vote data
  SELECT jsonb_build_object(
    'id', NEW.id,
    'source', NEW.source,
    'content_url', NEW.content_url,
    'created_at', NEW.created_at
  ) INTO vote_data;

  -- Get nomination data (including x_handle)
  SELECT jsonb_build_object(
    'id', pn.id,
    'podcast_id', pn.podcast_id,
    'x_handle', pn.x_handle,
    'why_nominated', pn.why_nominated
  ) INTO nomination_data
  FROM public.podcast_nomination pn
  WHERE pn.id = NEW.nomination_id;

  -- Get podcast data
  SELECT jsonb_build_object(
    'name', p.name,
    'slug', p.slug
  ) INTO podcast_data
  FROM public.podcasts p
  WHERE p.taddy_id = (nomination_data->>'podcast_id')::uuid;

  -- Get voter profile data
  SELECT jsonb_build_object(
    'id', pr.id,
    'first_name', pr.first_name,
    'last_name', pr.last_name,
    'x_handle', pr.x_handle,
    'email', pr.email,
    'image_url', pr.image_url
  ) INTO voter_profile
  FROM public.profiles pr
  WHERE pr.id = NEW.voter_id;

  -- Get nominee profile data (from reserved_profiles only)
  SELECT jsonb_build_object(
    'id', rp.id,
    'first_name', rp.first_name,
    'last_name', rp.last_name,
    'x_handle', rp.x_handle,
    'bio', rp.bio,
    'image_url', rp.image_url
  ) INTO nominee_profile
  FROM public.reserved_profiles rp
  WHERE rp.x_handle = (nomination_data->>'x_handle');

  -- Get current vote count for this nomination
  SELECT COUNT(*) INTO vote_count
  FROM public.podcast_nomination_votes pnv
  WHERE pnv.nomination_id = NEW.nomination_id;

  -- Get project_id from app_configs
  SELECT c.value INTO project_id
  FROM app_configs c
  WHERE c.key = 'project_id';

  -- Get environment from app_configs
  SELECT c.value INTO environment
  FROM app_configs c
  WHERE c.key = 'environment';

  -- Default to 'development' if not configured
  IF environment IS NULL THEN
    environment := 'development';
  END IF;

  -- Call the Edge function to send Slack and email notification
  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/podcast-nomination-votes-notifier', project_id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object(
      'type', TG_OP,
      'table', TG_TABLE_NAME,
      'schema', TG_TABLE_SCHEMA,
      'vote_data', vote_data,
      'nomination_data', nomination_data,
      'podcast_data', podcast_data,
      'voter_profile', voter_profile,
      'nominee_profile', nominee_profile,
      'vote_count', vote_count,
      'environment', environment,
      'source', NEW.source
    )
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger on podcast_nomination_votes table
CREATE TRIGGER podcast_nomination_votes_notifier_trigger
  AFTER INSERT ON public.podcast_nomination_votes
  FOR EACH ROW
  EXECUTE FUNCTION call_podcast_nomination_votes_notifier();

-- Function to get multiple nominations by IDs - Recreate the function to include the missing fields (source, content_url)
CREATE OR REPLACE FUNCTION get_podcast_nominations_by_ids(p_nomination_ids UUID[])
RETURNS TABLE (
  id UUID,
  podcast_id UUID,
  nominator_id UUID,
  x_handle TEXT,
  why_nominated TEXT,
  status TEXT,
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
    GROUP BY pn.id, pn.podcast_id, pn.nominator_id, pn.x_handle, pn.why_nominated,
             pn.status, pn.created_at, pn.updated_at,
             pr.id, pr.first_name, pr.last_name, pr.username, pr.bio, pr.image_url, pr.email, pr.created_at, pr.updated_at,
             rp.first_name, rp.last_name, rp.bio, rp.image_url, rp.created_at, rp.updated_at,
             nominator_pr.id, nominator_pr.first_name, nominator_pr.last_name, nominator_pr.username, nominator_pr.x_handle, 
             nominator_pr.bio, nominator_pr.image_url, nominator_pr.email, nominator_pr.created_at, nominator_pr.updated_at
  ),
  
  voter_data AS (
    SELECT 
      tn.*,
      -- Build votes array with proper structure including username in voter_profile
      COALESCE(
        jsonb_agg(
          DISTINCT jsonb_build_object(
            'id', pnv.id,
            'nomination_id', pnv.nomination_id,
            'voter_id', pnv.voter_id,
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
             tn.created_at, tn.updated_at, tn.vote_count, tn.nominee_profile, tn.nominator_profile
  )
  SELECT 
    vd.id,
    vd.podcast_id,
    vd.nominator_id,
    vd.x_handle,
    vd.why_nominated,
    vd.status,
    vd.created_at,
    vd.updated_at,
    vd.vote_count,
    vd.nominee_profile,
    vd.nominator_profile,
    vd.votes
  FROM voter_data vd;
END;
$$;