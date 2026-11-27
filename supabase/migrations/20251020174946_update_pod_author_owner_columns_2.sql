-- Part 2: Swap columns and update functions
-- IMPORTANT: Only run this AFTER backfill is complete!
-- Verify completion by running: SELECT COUNT(*) FROM podcasts WHERE author_new IS NULL;
-- Should return 0 before proceeding.

-- Step 1: Swap columns (atomic operation, no table rewrite)
-- First, drop the old columns
ALTER TABLE public.podcasts
  DROP COLUMN author,
  DROP COLUMN owner;

-- Rename new columns to original names
ALTER TABLE public.podcasts
  RENAME COLUMN author_new TO author;

ALTER TABLE public.podcasts
  RENAME COLUMN owner_new TO owner;

-- Step 2: Set defaults on the renamed columns
ALTER TABLE public.podcasts
  ALTER COLUMN author SET DEFAULT '{}'::jsonb,
  ALTER COLUMN owner SET DEFAULT '{}'::jsonb;

-- Step 3: Clean up the backfill index (no longer needed after migration)
-- Note: Using regular DROP INDEX (not CONCURRENTLY) to avoid transaction issues
-- Index drop is fast and this migration already has brief table locks from column operations
DROP INDEX IF EXISTS idx_podcasts_author_new_null;

-- updated rpc with author and owner types as jsonb 
DROP FUNCTION IF EXISTS save_podcast_to_database;
CREATE OR REPLACE FUNCTION save_podcast_to_database(
  p_name TEXT,
  p_itunes_id INTEGER,
  p_description TEXT DEFAULT NULL,
  p_image_url TEXT DEFAULT NULL,
  p_total_episodes_count INTEGER DEFAULT 0,
  p_categories TEXT[] DEFAULT '{}',
  p_website_url TEXT DEFAULT NULL,
  p_author_name TEXT DEFAULT NULL,
  p_author_email TEXT DEFAULT NULL,
  p_feed_url TEXT DEFAULT NULL,
  p_original_feed_url TEXT DEFAULT NULL,
  p_link TEXT DEFAULT NULL,
  p_language TEXT DEFAULT 'en',
  p_host TEXT DEFAULT NULL,
  p_owner_name TEXT DEFAULT NULL,
  p_owner_email TEXT DEFAULT NULL,
  p_feed_last_updated_time INTEGER DEFAULT NULL,
  p_last_http_status INTEGER DEFAULT 0,
  p_is_dead BOOLEAN DEFAULT false,
  p_content_type TEXT DEFAULT NULL,
  p_newest_episode_pub_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
  p_oldest_episode_pub_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
  p_pi_popularity_score INTEGER DEFAULT 0,
  p_pi_priority_score INTEGER DEFAULT -1,
  p_pi_update_frequency INTEGER DEFAULT 0,
  p_pi_chash TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  slug TEXT,
  description TEXT,
  categories TEXT[],
  image_url TEXT,
  total_episodes_count INTEGER,
  itunes_id INTEGER,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  website_url TEXT,
  author JSONB,
  feed_url TEXT,
  original_feed_url TEXT,
  link TEXT,
  language TEXT,
  host TEXT,
  owner JSONB,
  feed_last_updated_time INTEGER,
  last_http_status INTEGER,
  is_dead BOOLEAN,
  content_type TEXT,
  newest_episode_pub_at TIMESTAMP WITH TIME ZONE,
  oldest_episode_pub_at TIMESTAMP WITH TIME ZONE,
  pi_popularity_score INTEGER,
  pi_priority_score INTEGER,
  pi_update_frequency INTEGER,
  pi_chash TEXT
)
LANGUAGE plpgsql
AS $$
DECLARE
  new_slug TEXT;
  podcast_id UUID;
  existing_podcast_id UUID;
BEGIN
  SELECT pod.id INTO existing_podcast_id
  FROM public.podcasts pod
  WHERE pod.itunes_id = p_itunes_id;
  
  IF existing_podcast_id IS NOT NULL THEN
    UPDATE public.podcasts SET 
      name = p_name,
      description = p_description,
      image_url = p_image_url,
      total_episodes_count = p_total_episodes_count,
      categories = p_categories,
      website_url = p_website_url,
      author = CASE 
        WHEN p_author_name IS NOT NULL OR p_author_email IS NOT NULL THEN
          jsonb_build_object(
            'name', COALESCE(p_author_name, ''),
            'email', COALESCE(p_author_email, '')
          )
        ELSE '{}'::jsonb
      END,
      feed_url = p_feed_url,
      original_feed_url = p_original_feed_url,
      link = p_link,
      language = p_language,
      host = p_host,
      owner = CASE 
        WHEN p_owner_name IS NOT NULL OR p_owner_email IS NOT NULL THEN
          jsonb_build_object(
            'name', COALESCE(p_owner_name, ''),
            'email', COALESCE(p_owner_email, '')
          )
        ELSE '{}'::jsonb
      END,
      feed_last_updated_time = p_feed_last_updated_time,
      last_http_status = p_last_http_status,
      is_dead = p_is_dead,
      content_type = p_content_type,
      newest_episode_pub_at = p_newest_episode_pub_at,
      oldest_episode_pub_at = p_oldest_episode_pub_at,
      pi_popularity_score = p_pi_popularity_score,
      pi_priority_score = p_pi_priority_score,
      pi_update_frequency = p_pi_update_frequency,
      pi_chash = p_pi_chash,
      updated_at = now()
    WHERE podcasts.id = existing_podcast_id;
    
    RETURN QUERY
    SELECT pod.id, pod.name, pod.slug, pod.description, pod.categories,
           pod.image_url, pod.total_episodes_count, pod.itunes_id,
           pod.created_at, pod.updated_at, pod.website_url, pod.author,
           pod.feed_url, pod.original_feed_url, pod.link, pod.language,
           pod.host, pod.owner, pod.feed_last_updated_time, pod.last_http_status,
           pod.is_dead, pod.content_type, pod.newest_episode_pub_at,
           pod.oldest_episode_pub_at, pod.pi_popularity_score,
           pod.pi_priority_score, pod.pi_update_frequency, pod.pi_chash
    FROM public.podcasts pod
    WHERE pod.id = existing_podcast_id;
  ELSE
    new_slug := generate_unique_podcast_slug(p_name);
    
    INSERT INTO public.podcasts (
      name, slug, description, categories,
      image_url, total_episodes_count, itunes_id, website_url, author,
      feed_url, original_feed_url, link, language, host, owner,
      feed_last_updated_time, last_http_status, is_dead, content_type,
      newest_episode_pub_at, oldest_episode_pub_at, pi_popularity_score,
      pi_priority_score, pi_update_frequency, pi_chash
    ) VALUES (
      p_name, new_slug, p_description, p_categories,
      p_image_url, p_total_episodes_count, p_itunes_id, p_website_url,
      CASE 
        WHEN p_author_name IS NOT NULL OR p_author_email IS NOT NULL THEN
          jsonb_build_object(
            'name', COALESCE(p_author_name, ''),
            'email', COALESCE(p_author_email, '')
          )
        ELSE '{}'::jsonb
      END,
      p_feed_url, p_original_feed_url, p_link, p_language, p_host,
      CASE 
        WHEN p_owner_name IS NOT NULL OR p_owner_email IS NOT NULL THEN
          jsonb_build_object(
            'name', COALESCE(p_owner_name, ''),
            'email', COALESCE(p_owner_email, '')
          )
        ELSE '{}'::jsonb
      END,
      p_feed_last_updated_time, p_last_http_status, p_is_dead, p_content_type,
      p_newest_episode_pub_at, p_oldest_episode_pub_at, p_pi_popularity_score,
      p_pi_priority_score, p_pi_update_frequency, p_pi_chash
    )
    RETURNING podcasts.id INTO podcast_id;
    
    RETURN QUERY
    SELECT pod.id, pod.name, pod.slug, pod.description, pod.categories,
           pod.image_url, pod.total_episodes_count, pod.itunes_id,
           pod.created_at, pod.updated_at, pod.website_url, pod.author,
           pod.feed_url, pod.original_feed_url, pod.link, pod.language,
           pod.host, pod.owner, pod.feed_last_updated_time, pod.last_http_status,
           pod.is_dead, pod.content_type, pod.newest_episode_pub_at,
           pod.oldest_episode_pub_at, pod.pi_popularity_score,
           pod.pi_priority_score, pod.pi_update_frequency, pod.pi_chash
    FROM public.podcasts pod
    WHERE pod.id = podcast_id;
  END IF;
END;
$$;
-- updated rpc with author and owner types as jsonb 
DROP FUNCTION IF EXISTS get_enriched_podcast_data;
CREATE OR REPLACE FUNCTION get_enriched_podcast_data(p_podcast_ids UUID[], nomination_limit INTEGER DEFAULT NULL)
RETURNS TABLE (
  id UUID,
  name TEXT,
  slug TEXT,
  description TEXT,
  categories TEXT[],
  image_url TEXT,
  total_episodes_count INTEGER,
  itunes_id INTEGER,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  website_url TEXT,
  author JSONB, -- updated to JSONB
  feed_url TEXT,
  original_feed_url TEXT,
  link TEXT,
  language TEXT,
  host TEXT,
  owner JSONB, -- updated to JSONB
  feed_last_updated_time INTEGER,
  last_http_status INTEGER,
  is_dead BOOLEAN,
  content_type TEXT,
  newest_episode_pub_at TIMESTAMP WITH TIME ZONE,
  oldest_episode_pub_at TIMESTAMP WITH TIME ZONE,
  pi_popularity_score INTEGER,
  pi_priority_score INTEGER,
  pi_update_frequency INTEGER,
  pi_chash TEXT,
  top_nominees JSONB,
  followers_count BIGINT,
  nomination_comments_count BIGINT,
  vote_comments_count BIGINT
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  WITH input_order AS (
    SELECT t.id, ordinality AS input_position
    FROM unnest(p_podcast_ids) WITH ORDINALITY AS t(id, ordinality)
  ),
  podcast_data AS (
    SELECT 
      pod.id,
      pod.name,
      pod.slug,
      pod.description,
      pod.categories,
      pod.image_url,
      pod.total_episodes_count,
      pod.itunes_id,
      pod.created_at,
      pod.updated_at,
      pod.website_url,
      pod.author,
      pod.feed_url,
      pod.original_feed_url,
      pod.link,
      pod.language,
      pod.host,
      pod.owner,
      pod.feed_last_updated_time,
      pod.last_http_status,
      pod.is_dead,
      pod.content_type,
      pod.newest_episode_pub_at,
      pod.oldest_episode_pub_at,
      pod.pi_popularity_score,
      pod.pi_priority_score,
      pod.pi_update_frequency,
      pod.pi_chash,
      io.input_position
    FROM public.podcasts pod
    INNER JOIN input_order io ON pod.id = io.id
  ),
  nominees_data AS (
    SELECT 
      pd.id,
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'id', n.id,
            'podcast_id', n.podcast_id,
            'nominator_id', n.nominator_id,
            'x_handle', n.x_handle,
            'why_nominated', n.why_nominated,
            'status', n.status,
            'created_at', n.created_at,
            'updated_at', n.updated_at,
            'vote_count', n.vote_count,
            'nominee_profile', n.nominee_profile,
            'nominator_profile', n.nominator_profile,
            'votes', n.votes
          )
          ORDER BY n.vote_count DESC, n.created_at DESC
        ) FILTER (WHERE n.id IS NOT NULL),
        '[]'::jsonb
      ) AS top_nominees
    FROM podcast_data pd
    LEFT JOIN LATERAL (
      SELECT * FROM get_podcast_nominations_by_p_id(pd.id, nomination_limit)
    ) n ON true
    GROUP BY pd.id
  ),
  followers_data AS (
    SELECT 
      pd.id,
      get_podcast_followers_count(pd.id) AS followers_count
    FROM podcast_data pd
  ),
  nomination_comments_data AS (
    SELECT 
      pd.id,
      COUNT(pn.id) AS nomination_comments_count
    FROM podcast_data pd
    LEFT JOIN public.podcast_nomination pn ON pd.id = pn.podcast_id 
      AND pn.why_nominated IS NOT NULL 
      AND TRIM(pn.why_nominated) != ''
    GROUP BY pd.id
  ),
  vote_comments_data AS (
    SELECT 
      pd.id,
      COUNT(pnv.id) AS vote_comments_count
    FROM podcast_data pd
    LEFT JOIN public.podcast_nomination pn ON pd.id = pn.podcast_id
    LEFT JOIN public.podcast_nomination_votes pnv ON pn.id = pnv.nomination_id
      AND pnv.comment IS NOT NULL 
      AND TRIM(pnv.comment) != ''
    GROUP BY pd.id
  )
  SELECT 
    pd.id AS id,
    pd.name AS name,
    pd.slug AS slug,
    pd.description AS description,
    pd.categories AS categories,
    pd.image_url AS image_url,
    pd.total_episodes_count AS total_episodes_count,
    pd.itunes_id AS itunes_id,
    pd.created_at AS created_at,
    pd.updated_at AS updated_at,
    pd.website_url AS website_url,
    pd.author AS author,
    pd.feed_url AS feed_url,
    pd.original_feed_url AS original_feed_url,
    pd.link AS link,
    pd.language AS language,
    pd.host AS host,
    pd.owner AS owner,
    pd.feed_last_updated_time AS feed_last_updated_time,
    pd.last_http_status AS last_http_status,
    pd.is_dead AS is_dead,
    pd.content_type AS content_type,
    pd.newest_episode_pub_at AS newest_episode_pub_at,
    pd.oldest_episode_pub_at AS oldest_episode_pub_at,
    pd.pi_popularity_score AS pi_popularity_score,
    pd.pi_priority_score AS pi_priority_score,
    pd.pi_update_frequency AS pi_update_frequency,
    pd.pi_chash AS pi_chash,
    nd.top_nominees AS top_nominees,
    fd.followers_count AS followers_count,
    ncd.nomination_comments_count AS nomination_comments_count,
    vcd.vote_comments_count AS vote_comments_count
  FROM podcast_data pd
  LEFT JOIN nominees_data nd ON pd.id = nd.id
  LEFT JOIN followers_data fd ON pd.id = fd.id
  LEFT JOIN nomination_comments_data ncd ON pd.id = ncd.id
  LEFT JOIN vote_comments_data vcd ON pd.id = vcd.id
  ORDER BY pd.input_position;
END;
$$;

-- drop old search_podcasts function
DROP FUNCTION IF EXISTS search_podcasts;

-- updated rpc with author and owner types as jsonb 
DROP FUNCTION IF EXISTS batch_save_and_enrich_podcasts;
CREATE OR REPLACE FUNCTION batch_save_and_enrich_podcasts(podcast_data JSONB[], nomination_limit INTEGER DEFAULT NULL)
RETURNS TABLE (
  id UUID,
  name TEXT,
  slug TEXT,
  description TEXT,
  categories TEXT[],
  image_url TEXT,
  total_episodes_count INTEGER,
  itunes_id INTEGER,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  website_url TEXT,
  author JSONB, -- updated to JSONB
  feed_url TEXT,
  original_feed_url TEXT,
  link TEXT,
  language TEXT,
  host TEXT,
  owner JSONB, -- updated to JSONB
  feed_last_updated_time INTEGER,
  last_http_status INTEGER,
  is_dead BOOLEAN,
  content_type TEXT,
  newest_episode_pub_at TIMESTAMP WITH TIME ZONE,
  oldest_episode_pub_at TIMESTAMP WITH TIME ZONE,
  pi_popularity_score INTEGER,
  pi_priority_score INTEGER,
  pi_update_frequency INTEGER,
  pi_chash TEXT,
  top_nominees JSONB,
  followers_count BIGINT,
  nomination_comments_count BIGINT,
  vote_comments_count BIGINT
)
LANGUAGE plpgsql
AS $$
DECLARE
  podcast_item JSONB;
  saved_podcast_ids UUID[] := '{}';
BEGIN
  -- Save each podcast and collect IDs
  FOREACH podcast_item IN ARRAY podcast_data
  LOOP
    DECLARE
      podcast_id UUID;
    BEGIN
      -- Save podcast and get the returned podcast ID
      SELECT sp.id INTO podcast_id FROM save_podcast_to_database(
        podcast_item->>'name',
        (podcast_item->>'itunes_id')::INTEGER,
        podcast_item->>'description',
        podcast_item->>'image_url',
        COALESCE((podcast_item->>'total_episodes_count')::INTEGER, 0),
        CASE 
          WHEN podcast_item->'categories' IS NOT NULL 
          THEN ARRAY(SELECT jsonb_array_elements_text(podcast_item->'categories'))
          ELSE '{}'::TEXT[]
        END,
        podcast_item->>'website_url',
        podcast_item->>'author_name',
        podcast_item->>'author_email',
        podcast_item->>'feed_url',
        podcast_item->>'original_feed_url',
        podcast_item->>'link',
        COALESCE(podcast_item->>'language', 'en'),
        podcast_item->>'host',
        podcast_item->>'owner_name',
        podcast_item->>'owner_email',
        (podcast_item->>'feed_last_updated_time')::INTEGER,
        COALESCE((podcast_item->>'last_http_status')::INTEGER, 0),
        COALESCE((podcast_item->>'is_dead')::BOOLEAN, false),
        podcast_item->>'content_type',
        (podcast_item->>'newest_episode_pub_at')::TIMESTAMP WITH TIME ZONE,
        (podcast_item->>'oldest_episode_pub_at')::TIMESTAMP WITH TIME ZONE,
        COALESCE((podcast_item->>'pi_popularity_score')::INTEGER, 0),
        COALESCE((podcast_item->>'pi_priority_score')::INTEGER, -1),
        COALESCE((podcast_item->>'pi_update_frequency')::INTEGER, 0),
        podcast_item->>'pi_chash'
      ) sp;
      
      saved_podcast_ids := saved_podcast_ids || ARRAY[podcast_id];
    END;
  END LOOP;
  
  -- Return enriched data for all saved podcasts
  RETURN QUERY
  SELECT 
    epd.id,
    epd.name,
    epd.slug,
    epd.description,
    epd.categories,
    epd.image_url,
    epd.total_episodes_count,
    epd.itunes_id,
    epd.created_at,
    epd.updated_at,
    epd.website_url,
    epd.author,
    epd.feed_url,
    epd.original_feed_url,
    epd.link,
    epd.language,
    epd.host,
    epd.owner,
    epd.feed_last_updated_time,
    epd.last_http_status,
    epd.is_dead,
    epd.content_type,
    epd.newest_episode_pub_at,
    epd.oldest_episode_pub_at,
    epd.pi_popularity_score,
    epd.pi_priority_score,
    epd.pi_update_frequency,
    epd.pi_chash,
    epd.top_nominees,
    epd.followers_count,
    epd.nomination_comments_count,
    epd.vote_comments_count
  FROM get_enriched_podcast_data(saved_podcast_ids, nomination_limit) epd;
END;
$$;

-- updated rpc with author and owner types as jsonb 
DROP FUNCTION IF EXISTS get_nominated_podcasts_by_x_handle;
CREATE OR REPLACE FUNCTION get_nominated_podcasts_by_x_handle(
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
  podcast_categories TEXT[],
  podcast_website_url TEXT,
  podcast_author JSONB, -- updated to JSONB
  podcast_feed_url TEXT,
  podcast_language TEXT,
  podcast_host TEXT,
  podcast_pi_popularity_score INTEGER,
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
    p.categories as podcast_categories,
    p.website_url as podcast_website_url,
    p.author as podcast_author,
    p.feed_url as podcast_feed_url,
    p.language as podcast_language,
    p.host as podcast_host,
    p.pi_popularity_score as podcast_pi_popularity_score,
    p.created_at as podcast_created_at,
    p.updated_at as podcast_updated_at
  FROM podcast_nomination pn
  INNER JOIN podcasts p ON pn.podcast_id = p.id
  LEFT JOIN podcast_nomination_votes pnv ON pn.id = pnv.nomination_id
  WHERE pn.x_handle = p_x_handle
  GROUP BY 
    pn.id, pn.podcast_id, pn.nominator_id, pn.x_handle, pn.why_nominated, pn.status,
    pn.created_at, pn.updated_at,
    p.name, p.slug, p.description, p.image_url, p.total_episodes_count,
    p.itunes_id, p.categories, p.website_url, p.author, p.feed_url, p.language,
    p.host, p.pi_popularity_score, p.created_at, p.updated_at
  ORDER BY vote_count DESC, pn.created_at DESC
  LIMIT items_per_page OFFSET (current_page - 1) * items_per_page;
END;
$$;

-- updated rpc with author and owner types as jsonb 
DROP FUNCTION IF EXISTS batch_update_podcasts;
CREATE OR REPLACE FUNCTION batch_update_podcasts(podcasts_data JSONB)
RETURNS TABLE(updated_count INTEGER, failed_count INTEGER) 
LANGUAGE plpgsql
AS $$
DECLARE
  podcast_item JSONB;
  updated INTEGER := 0;
  failed INTEGER := 0;
BEGIN
  -- Loop through each podcast in the array
  FOR podcast_item IN SELECT * FROM jsonb_array_elements(podcasts_data)
  LOOP
    BEGIN
      UPDATE public.podcasts SET
        name = COALESCE((podcast_item->>'name')::TEXT, name),
        description = COALESCE((podcast_item->>'description')::TEXT, description),
        feed_url = COALESCE((podcast_item->>'feed_url')::TEXT, feed_url),
        original_feed_url = COALESCE((podcast_item->>'original_feed_url')::TEXT, original_feed_url),
        feed_last_updated_time = COALESCE((podcast_item->>'feed_last_updated_time')::INTEGER, feed_last_updated_time),
        link = COALESCE((podcast_item->>'link')::TEXT, link),
        last_http_status = COALESCE((podcast_item->>'last_http_status')::INTEGER, last_http_status),
        is_dead = COALESCE((podcast_item->>'is_dead')::BOOLEAN, is_dead),
        total_episodes_count = COALESCE((podcast_item->>'total_episodes_count')::INTEGER, total_episodes_count),
        content_type = COALESCE((podcast_item->>'content_type')::TEXT, content_type),
        author = COALESCE(podcast_item->'author', author), -- No need to cast, both are JSONB
        owner = COALESCE(podcast_item->'owner', owner), -- No need to cast, both are JSONB
        image_url = COALESCE((podcast_item->>'image_url')::TEXT, image_url),
        newest_episode_pub_at = COALESCE((podcast_item->>'newest_episode_pub_at')::TIMESTAMPTZ, newest_episode_pub_at),
        language = COALESCE((podcast_item->>'language')::TEXT, language),
        oldest_episode_pub_at = COALESCE((podcast_item->>'oldest_episode_pub_at')::TIMESTAMPTZ, oldest_episode_pub_at),
        pi_popularity_score = COALESCE((podcast_item->>'pi_popularity_score')::INTEGER, pi_popularity_score),
        pi_priority_score = COALESCE((podcast_item->>'pi_priority_score')::INTEGER, pi_priority_score),
        pi_update_frequency = COALESCE((podcast_item->>'pi_update_frequency')::INTEGER, pi_update_frequency),
        pi_chash = COALESCE((podcast_item->>'pi_chash')::TEXT, pi_chash),
        host = COALESCE((podcast_item->>'host')::TEXT, host),
        categories = CASE 
          WHEN podcast_item->'categories' IS NOT NULL 
          THEN ARRAY(SELECT jsonb_array_elements_text(podcast_item->'categories'))
          ELSE categories
        END
      WHERE itunes_id = (podcast_item->>'itunes_id')::INTEGER;
      
      IF FOUND THEN
        updated := updated + 1;
      END IF;
      
    EXCEPTION WHEN OTHERS THEN
      failed := failed + 1;
      -- Optionally log the error
      RAISE WARNING 'Failed to update podcast with itunes_id %: %', 
        (podcast_item->>'itunes_id')::INTEGER, SQLERRM;
    END;
  END LOOP;
  
  RETURN QUERY SELECT updated, failed;
END;
$$;
