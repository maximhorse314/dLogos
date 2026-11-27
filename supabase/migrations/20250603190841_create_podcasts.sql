CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Create podcasts table
CREATE TABLE public.podcasts (
  taddy_id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  genres TEXT[] DEFAULT '{}',
  image_url TEXT,
  total_episodes_count INTEGER DEFAULT 0,
  itunes_id INTEGER,
  popularity_rank INTEGER,
  hash TEXT,
  children_hash TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Create podcast_episodes table
CREATE TABLE public.podcast_episodes (
  taddy_id UUID PRIMARY KEY,
  podcast_id UUID NOT NULL REFERENCES public.podcasts(taddy_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  date_published INTEGER,
  duration INTEGER, -- duration in seconds
  audio_url TEXT,
  image_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Create podcast_nomination table
CREATE TABLE public.podcast_nomination (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES public.podcasts(taddy_id) ON DELETE CASCADE,
  nominator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  why_nominated TEXT,
  status TEXT NOT NULL CHECK (status IN ('appeared', 'accepted')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Create podcast_nomination_votes table
CREATE TABLE public.podcast_nomination_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nomination_id UUID NOT NULL REFERENCES public.podcast_nomination(id) ON DELETE CASCADE,
  voter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(nomination_id, voter_id) -- Prevent duplicate votes from the same user
);

-- Create podcast_favorites table
CREATE TABLE public.podcast_favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES public.podcasts(taddy_id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(podcast_id, profile_id) -- Prevent duplicate favorites from the same user
);

-- Create index on itunes_id for faster lookups
CREATE INDEX idx_podcasts_itunes_id ON public.podcasts(itunes_id);

-- Create index on genres for array queries
CREATE INDEX idx_podcasts_genres ON public.podcasts USING GIN(genres);

-- Create indexes for podcast_episodes
CREATE INDEX idx_podcast_episodes_podcast_id ON public.podcast_episodes(podcast_id);

-- Create indexes for podcast_nomination
CREATE INDEX idx_podcast_nomination_podcast_id ON public.podcast_nomination(podcast_id);
CREATE INDEX idx_podcast_nomination_nominator_id ON public.podcast_nomination(nominator_id);
CREATE INDEX idx_podcast_nomination_x_handle ON public.podcast_nomination(x_handle);
CREATE INDEX idx_podcast_nomination_status ON public.podcast_nomination(status);

-- Create indexes for podcast_nomination_votes
CREATE INDEX idx_podcast_nomination_votes_nomination_id ON public.podcast_nomination_votes(nomination_id);
CREATE INDEX idx_podcast_nomination_votes_voter_id ON public.podcast_nomination_votes(voter_id);

-- Create indexes for podcast_favorites
CREATE INDEX idx_podcast_favorites_podcast_id ON public.podcast_favorites(podcast_id);
CREATE INDEX idx_podcast_favorites_profile_id ON public.podcast_favorites(profile_id);

-- Create trigram indexes for similarity search
CREATE INDEX idx_podcasts_name_trgm ON public.podcasts USING gin(name gin_trgm_ops);
CREATE INDEX idx_podcasts_description_trgm ON public.podcasts USING gin(description gin_trgm_ops);

-- Create updated_at trigger for podcasts
CREATE TRIGGER update_podcasts_updated_at
  BEFORE UPDATE ON public.podcasts
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Create updated_at trigger for podcast_episodes
CREATE TRIGGER update_podcast_episodes_updated_at
  BEFORE UPDATE ON public.podcast_episodes
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Create updated_at trigger for podcast_nomination
CREATE TRIGGER update_podcast_nomination_updated_at
  BEFORE UPDATE ON public.podcast_nomination
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Create updated_at trigger for podcast_nomination_votes
CREATE TRIGGER update_podcast_nomination_votes_updated_at
  BEFORE UPDATE ON public.podcast_nomination_votes
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Create updated_at trigger for podcast_favorites
CREATE TRIGGER update_podcast_favorites_updated_at
  BEFORE UPDATE ON public.podcast_favorites
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-----------------------------------------------------------------------------
-- RPC Functions for Podcast Operations

/*
Function: generate_unique_podcast_slug
Description: Generates a URL-friendly unique slug from a podcast name, ensuring no duplicates exist
Input: podcast_name (TEXT) - The podcast name to convert to slug
Output: TEXT - A unique URL-friendly slug

Example Input: "The Joe Rogan Experience"
Example Output: "the-joe-rogan-experience"

Example Input: "Tech Talk" (if already exists)
Example Output: "tech-talk-1"

Usage: Called internally by save_podcast_to_database when creating new podcasts
*/
-- Function to generate unique slug for a podcast
CREATE OR REPLACE FUNCTION generate_unique_podcast_slug(podcast_name TEXT)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  base_slug TEXT;
  unique_slug TEXT;
  counter INTEGER := 1;
  slug_exists BOOLEAN;
BEGIN
  -- Create base slug from podcast name
  -- Split into words and limit to 10 words if necessary
  WITH words AS (
    SELECT unnest(string_to_array(trim(podcast_name), ' ')) AS word
  ),
  limited_words AS (
    SELECT array_agg(word) AS word_array
    FROM (
      SELECT word
      FROM words
      LIMIT 10
    ) t
  )
  SELECT array_to_string(word_array, ' ')
  INTO base_slug
  FROM limited_words;
  
  -- Convert to URL-friendly format
  base_slug := lower(regexp_replace(base_slug, '[^a-z0-9]+', '-', 'gi'));
  base_slug := regexp_replace(base_slug, '^-+|-+$', '', 'g');
  
  unique_slug := base_slug;
  
  -- Check if slug exists and increment counter if needed
  LOOP
    SELECT EXISTS(
      SELECT 1 FROM public.podcasts WHERE slug = unique_slug
    ) INTO slug_exists;
    
    IF NOT slug_exists THEN
      EXIT;
    END IF;
    
    unique_slug := base_slug || '-' || counter;
    counter := counter + 1;
  END LOOP;
  
  RETURN unique_slug;
END;
$$;

/*
Function: save_podcast_to_database
Description: Saves or updates a podcast in the database. Creates new podcast if taddy_id doesn't exist,
             or updates existing podcast if hash is different.
Input: Podcast details including taddy_id, name, description, image_url, total_episodes_count, itunes_id, genres, hash
Output: Complete podcast record with all fields

Example Input: 
  p_taddy_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
  p_name: 'The Joe Rogan Experience'
  p_description: 'Long form conversations...'
  p_image_url: 'https://example.com/podcast.jpg'
  p_total_episodes_count: 2000
  p_itunes_id: 360084272
  p_genres: ['Comedy', 'Society & Culture']
  p_hash: 'abc123hash'
  p_children_hash: 'abc123childrenhash'

Example Output:
{
  taddy_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  name: 'The Joe Rogan Experience',
  slug: 'the-joe-rogan-experience',
  description: 'Long form conversations...',
  genres: ['Comedy', 'Society & Culture'],
  image_url: 'https://example.com/podcast.jpg',
  total_episodes_count: 2000,
  itunes_id: 360084272,
  hash: 'abc123hash',
  children_hash: 'abc123childrenhash',
  created_at: '2023-10-15T10:30:00Z',
  updated_at: '2023-10-15T10:30:00Z',
}

Usage: Called by batch_save_and_enrich_podcasts or directly to save individual podcasts
*/
-- Function to save or update podcast in database
CREATE OR REPLACE FUNCTION save_podcast_to_database(
  p_taddy_id UUID,
  p_name TEXT,
  p_description TEXT DEFAULT NULL,
  p_image_url TEXT DEFAULT NULL,
  p_total_episodes_count INTEGER DEFAULT 0,
  p_itunes_id INTEGER DEFAULT NULL,
  p_genres TEXT[] DEFAULT '{}',
  p_popularity_rank INTEGER DEFAULT NULL,
  p_hash TEXT DEFAULT NULL,
  p_children_hash TEXT DEFAULT NULL
)
RETURNS TABLE (
  taddy_id UUID,
  name TEXT,
  slug TEXT,
  description TEXT,
  genres TEXT[],
  image_url TEXT,
  total_episodes_count INTEGER,
  itunes_id INTEGER,
  popularity_rank INTEGER,
  hash TEXT,
  children_hash TEXT,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE
)
LANGUAGE plpgsql
AS $$
DECLARE
  new_slug TEXT;
  existing_slug TEXT;
BEGIN
  -- Get existing slug if podcast exists, otherwise generate new one
  SELECT pod.slug INTO existing_slug
  FROM public.podcasts pod
  WHERE pod.taddy_id = p_taddy_id;
  
  IF existing_slug IS NULL THEN
    new_slug := generate_unique_podcast_slug(p_name);
  ELSE
    new_slug := existing_slug;
  END IF;
  
  -- Use UPSERT to avoid race conditions
  INSERT INTO public.podcasts (
    taddy_id, name, slug, description, genres,
    image_url, total_episodes_count, itunes_id, popularity_rank, hash, children_hash
  ) VALUES (
    p_taddy_id, p_name, new_slug, p_description, p_genres,
    p_image_url, p_total_episodes_count, p_itunes_id, p_popularity_rank, p_hash, p_children_hash
  )
  ON CONFLICT ON CONSTRAINT podcasts_pkey 
  DO UPDATE SET 
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    image_url = EXCLUDED.image_url,
    total_episodes_count = EXCLUDED.total_episodes_count,
    itunes_id = EXCLUDED.itunes_id,
    genres = EXCLUDED.genres,
    popularity_rank = EXCLUDED.popularity_rank,
    hash = EXCLUDED.hash,
    children_hash = EXCLUDED.children_hash,
    updated_at = timezone('utc'::text, now())
  WHERE 
    -- Only update if hash is different or if existing hash is null and new hash is provided
    podcasts.hash IS DISTINCT FROM EXCLUDED.hash;
  
  -- Return the podcast (either newly created or updated)
  RETURN QUERY
  SELECT pod.taddy_id, pod.name, pod.slug, pod.description, pod.genres, 
         pod.image_url, pod.total_episodes_count, pod.itunes_id, 
         pod.popularity_rank, pod.hash, pod.children_hash, pod.created_at, pod.updated_at
  FROM public.podcasts pod
  WHERE pod.taddy_id = p_taddy_id;
END;
$$;

/*
Function: get_podcast_nominations_by_p_id
Description: Retrieves individual nominations for a specific podcast ordered by vote count (highest first).
             Uses get_podcast_nominations_by_ids internally for efficient batch retrieval while avoiding code duplication.
Input: 
  p_podcast_id (UUID) - The podcast ID to get nominations for
  nomination_limit (INTEGER) - Maximum number of nominations to return (NULL for no limit)
Output: Table of individual nominations with vote counts, nominee details, why_nominated, and votes array

Example Input: 
  p_podcast_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
  nomination_limit: 3

Example Output:
[
  {
    id: 'nom-uuid-1',
    podcast_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    nominator_id: 'user-uuid-1',
    x_handle: '@elonmusk',
    why_nominated: 'Would love to hear his insights on the future of technology and space exploration',
    status: 'accepted',
    created_at: '2023-10-15T10:30:00Z',
    updated_at: '2023-10-15T10:30:00Z',
    vote_count: 247,
    nominee_profile: {
      id: 'profile-uuid-1',
      first_name: 'Elon',
      last_name: 'Musk',
      username: 'elonmusk',
      x_handle: '@elonmusk',
      bio: 'CEO of Tesla and SpaceX',
      image_url: 'https://example.com/elon.jpg',
      email: 'elon@example.com',
      created_at: '2023-10-15T10:30:00Z',
      updated_at: '2023-10-15T10:30:00Z'
    },
    nominator_profile: {
      id: 'user-uuid-1',
      first_name: 'John',
      last_name: 'Smith',
      username: 'johnsmith',
      x_handle: '@johnsmith',
      bio: 'Tech enthusiast',
      image_url: 'https://example.com/john.jpg',
      email: 'john@example.com',
      created_at: '2023-10-15T10:30:00Z',
      updated_at: '2023-10-15T10:30:00Z'
    },
    votes: [
      {
        id: 'vote-uuid-1',
        nomination_id: 'nom-uuid-1',
        voter_id: 'user-uuid-2',
        created_at: '2023-10-15T11:00:00Z',
        updated_at: '2023-10-15T11:00:00Z',
        voter_profile: {
          id: 'user-uuid-2',
          first_name: 'John',
          last_name: 'Smith',
          username: 'johnsmith',
          x_handle: '@johnsmith',
          bio: 'Tech enthusiast',
          image_url: 'https://example.com/john.jpg',
          email: 'john@example.com',
          created_at: '2023-10-15T11:00:00Z',
          updated_at: '2023-10-15T11:00:00Z'
        }
      },
      {
        id: 'vote-uuid-2',
        nomination_id: 'nom-uuid-1',
        voter_id: 'user-uuid-3',
        created_at: '2023-10-12T14:20:00Z',
        updated_at: '2023-10-12T14:20:00Z',
        voter_profile: {
          id: 'user-uuid-3',
          first_name: 'Alice',
          last_name: 'Johnson',
          username: 'alicej',
          x_handle: '@alicej',
          bio: 'Product Manager',
          image_url: 'https://example.com/alice.jpg',
          email: 'alice@example.com',
          created_at: '2023-10-12T14:20:00Z',
          updated_at: '2023-10-12T14:20:00Z'
        }
      }
    ]
  },
  {
    id: 'nom-uuid-2',
    podcast_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    nominator_id: 'user-uuid-2',
    x_handle: '@sama',
    why_nominated: 'His insights on AI and entrepreneurship would be invaluable',
    status: 'appeared',
    created_at: '2023-10-14T15:20:00Z',
    updated_at: '2023-10-14T15:20:00Z',
    vote_count: 156,
    nominee_profile: {
      id: 'profile-uuid-2',
      first_name: 'Sam',
      last_name: 'Altman',
      username: 'sama',
      x_handle: '@sama',
      bio: 'CEO of OpenAI',
      image_url: 'https://example.com/sam.jpg',
      email: 'sam@example.com',
      created_at: '2023-10-14T15:20:00Z',
      updated_at: '2023-10-14T15:20:00Z'
    },
    nominator_profile: {
      id: 'user-uuid-2',
      first_name: 'Jane',
      last_name: 'Doe',
      username: 'janedoe',
      x_handle: '@janedoe',
      bio: 'AI Researcher',
      image_url: 'https://example.com/jane.jpg',
      email: 'jane@example.com',
      created_at: '2023-10-14T15:20:00Z',
      updated_at: '2023-10-14T15:20:00Z'
    },
    votes: [
      {
        id: 'vote-uuid-3',
        nomination_id: 'nom-uuid-2',
        voter_id: 'user-uuid-4',
        created_at: '2023-10-14T15:20:00Z',
        updated_at: '2023-10-14T15:20:00Z',
        voter_profile: {
          id: 'user-uuid-4',
          first_name: 'Jane',
          last_name: 'Doe',
          username: 'janedoe',
          x_handle: '@janedoe',
          bio: 'AI Researcher',
          image_url: 'https://example.com/jane.jpg',
          email: 'jane@example.com',
          created_at: '2023-10-14T15:20:00Z',
          updated_at: '2023-10-14T15:20:00Z'
        }
      }
    ]
  }
]

Usage: Called by get_enriched_podcast_data or directly to get individual podcast nominations with complete details.
       Leverages get_podcast_nominations_by_ids for efficient batch retrieval while maintaining proper ordering and limiting.
       Aligns with PodcastNomination interface in podcast.ts
*/
-- Function to get nominations for a podcast ordered by vote count
CREATE OR REPLACE FUNCTION get_podcast_nominations_by_p_id(p_podcast_id UUID, nomination_limit INTEGER DEFAULT NULL)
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

/*
Function: get_podcast_nominations_by_ids
Description: Retrieves multiple nominations by their IDs with nominee details from profiles or reserved_profiles,
             and includes all votes for each nomination with detailed voter information.
Input: 
  p_nomination_ids (UUID[]) - Array of nomination IDs to get details for
Output: Table of nomination records with vote count, nominee details, why_nominated, and votes array

Example Input: 
  p_nomination_ids: ['nom-uuid-1', 'nom-uuid-2']

Example Output:
[
  {
    id: 'nom-uuid-1',
    podcast_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    nominator_id: 'user-uuid-1',
    x_handle: '@elonmusk',
    why_nominated: 'Would love to hear his insights on the future of technology and space exploration',
    status: 'accepted',
    created_at: '2023-10-15T10:30:00Z',
    updated_at: '2023-10-15T10:30:00Z',
    vote_count: 247,
    nominee_profile: {
      id: 'profile-uuid-1',
      first_name: 'Elon',
      last_name: 'Musk',
      username: 'elonmusk',
      x_handle: '@elonmusk',
      bio: 'CEO of Tesla and SpaceX',
      image_url: 'https://example.com/elon.jpg',
      email: 'elon@example.com',
      created_at: '2023-10-15T10:30:00Z',
      updated_at: '2023-10-15T10:30:00Z'
    },
    nominator_profile: {
      id: 'user-uuid-1',
      first_name: 'John',
      last_name: 'Smith',
      username: 'johnsmith',
      x_handle: '@johnsmith',
      bio: 'Tech enthusiast',
      image_url: 'https://example.com/john.jpg',
      email: 'john@example.com',
      created_at: '2023-10-15T10:30:00Z',
      updated_at: '2023-10-15T10:30:00Z'
    },
    votes: [
      {
        id: 'vote-uuid-1',
        nomination_id: 'nom-uuid-1',
        voter_id: 'user-uuid-2',
        created_at: '2023-10-15T11:00:00Z',
        updated_at: '2023-10-15T11:00:00Z',
        voter_profile: {
          id: 'user-uuid-2',
          first_name: 'John',
          last_name: 'Smith',
          username: 'johnsmith',
          x_handle: '@johnsmith',
          bio: 'Tech enthusiast',
          image_url: 'https://example.com/john.jpg',
          email: 'john@example.com',
          created_at: '2023-10-15T11:00:00Z',
          updated_at: '2023-10-15T11:00:00Z'
        }
      },
      {
        id: 'vote-uuid-2',
        nomination_id: 'nom-uuid-1',
        voter_id: 'user-uuid-3',
        created_at: '2023-10-12T14:20:00Z',
        updated_at: '2023-10-12T14:20:00Z',
        voter_profile: {
          id: 'user-uuid-3',
          first_name: 'Alice',
          last_name: 'Johnson',
          username: 'alicej',
          x_handle: '@alicej',
          bio: 'Product Manager',
          image_url: 'https://example.com/alice.jpg',
          email: 'alice@example.com',
          created_at: '2023-10-12T14:20:00Z',
          updated_at: '2023-10-12T14:20:00Z'
        }
      }
    ]
  },
  {
    id: 'nom-uuid-2',
    podcast_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    nominator_id: 'user-uuid-2',
    x_handle: '@sama',
    why_nominated: 'His insights on AI and entrepreneurship would be invaluable',
    status: 'appeared',
    created_at: '2023-10-14T15:20:00Z',
    updated_at: '2023-10-14T15:20:00Z',
    vote_count: 156,
    nominee_profile: {
      id: 'profile-uuid-2',
      first_name: 'Sam',
      last_name: 'Altman',
      username: 'sama',
      x_handle: '@sama',
      bio: 'CEO of OpenAI',
      image_url: 'https://example.com/sam.jpg',
      email: 'sam@example.com',
      created_at: '2023-10-14T15:20:00Z',
      updated_at: '2023-10-14T15:20:00Z'
    },
    nominator_profile: {
      id: 'user-uuid-2',
      first_name: 'Jane',
      last_name: 'Doe',
      username: 'janedoe',
      x_handle: '@janedoe',
      bio: 'AI Researcher',
      image_url: 'https://example.com/jane.jpg',
      email: 'jane@example.com',
      created_at: '2023-10-14T15:20:00Z',
      updated_at: '2023-10-14T15:20:00Z'
    },
    votes: [
      {
        id: 'vote-uuid-3',
        nomination_id: 'nom-uuid-2',
        voter_id: 'user-uuid-4',
        created_at: '2023-10-14T15:20:00Z',
        updated_at: '2023-10-14T15:20:00Z',
        voter_profile: {
          id: 'user-uuid-4',
          first_name: 'Jane',
          last_name: 'Doe',
          username: 'janedoe',
          x_handle: '@janedoe',
          bio: 'AI Researcher',
          image_url: 'https://example.com/jane.jpg',
          email: 'jane@example.com',
          created_at: '2023-10-14T15:20:00Z',
          updated_at: '2023-10-14T15:20:00Z'
        }
      }
    ]
  }
]

Usage: Called directly to get multiple nomination details by nomination IDs with voter information.
       Used by get_podcast_nominations_by_p_id for efficient batch retrieval.
       Aligns with PodcastNomination interface in podcast.ts
*/
-- Function to get multiple nominations by IDs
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

/*
Function: get_podcast_followers_count
Description: Returns the total number of users who have favorited a specific podcast
Input: p_podcast_id (UUID) - The podcast ID to count followers for
Output: BIGINT - Number of followers/favorites

Example Input: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
Example Output: 15420

Usage: Called by get_enriched_podcast_data or directly to get follower count
*/
-- Function to get followers count for a podcast
CREATE OR REPLACE FUNCTION get_podcast_followers_count(p_podcast_id UUID)
RETURNS BIGINT
LANGUAGE plpgsql
AS $$
DECLARE
  followers_count BIGINT;
BEGIN
  SELECT COUNT(*)
  INTO followers_count
  FROM public.podcast_favorites
  WHERE podcast_id = p_podcast_id;
  
  RETURN COALESCE(followers_count, 0);
END;
$$;

/*
Function: get_enriched_podcast_data
Description: Retrieves complete podcast information including top nominations and follower counts
             for multiple podcasts. This is an optimized function for getting enriched data.
Input: 
  p_podcast_ids (UUID[]) - Array of podcast IDs to retrieve data for
  nomination_limit (INTEGER) - Maximum number of nominations to return per podcast (NULL for no limit)
Output: Table of enriched podcast data with top_nominees as JSONB array and followers_count

Example Input: 
  p_podcast_ids: ['a1b2c3d4-e5f6-7890-abcd-ef1234567890', 'b2c3d4e5-f6g7-8901-bcde-f23456789012']
  nomination_limit: 5

Example Output:
[
  {
    taddy_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    name: 'The Joe Rogan Experience',
    slug: 'the-joe-rogan-experience',
    description: 'Long form conversations...',
    genres: ['Comedy', 'Society & Culture'],
    image_url: 'https://example.com/podcast.jpg',
    total_episodes_count: 2000,
    itunes_id: 360084272,
    hash: 'abc123',
    children_hash: null,
    created_at: '2023-10-15T10:30:00Z',
    updated_at: '2023-10-15T10:30:00Z',
    top_nominees: [
      {
        id: 'nom-uuid-1',
        podcast_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
        nominator_id: 'user-uuid-1',
        x_handle: '@elonmusk',
        why_nominated: 'Would love to hear his insights on the future of technology and space exploration',
        status: 'accepted',
        vote_count: 247,
        nominee_profile: {
          id: 'profile-uuid-1',
          first_name: 'Elon',
          last_name: 'Musk',
          username: 'elonmusk',
          x_handle: '@elonmusk',
          bio: 'CEO of Tesla and SpaceX',
          image_url: 'https://example.com/elon.jpg',
          email: 'elon@example.com',
          created_at: '2023-10-15T10:30:00Z',
          updated_at: '2023-10-15T10:30:00Z'
        },
        nominator_profile: {
          id: 'user-uuid-1',
          first_name: 'John',
          last_name: 'Smith',
          username: 'johnsmith',
          x_handle: '@johnsmith',
          bio: 'Tech enthusiast',
          image_url: 'https://example.com/john.jpg',
          email: 'john@example.com',
          created_at: '2023-10-15T10:30:00Z',
          updated_at: '2023-10-15T10:30:00Z'
        },
        votes: [...],
        created_at: '2023-10-15T10:30:00Z',
        updated_at: '2023-10-15T10:30:00Z'
      }
    ],
    followers_count: 15420
  }
]

Usage: Primary function for API endpoints to get complete podcast data with nominations and metrics
*/
-- Function to get enriched podcast data with nominees and followers
CREATE OR REPLACE FUNCTION get_enriched_podcast_data(p_podcast_ids UUID[], nomination_limit INTEGER DEFAULT NULL)
RETURNS TABLE (
  taddy_id UUID,
  name TEXT,
  slug TEXT,
  description TEXT,
  genres TEXT[],
  image_url TEXT,
  total_episodes_count INTEGER,
  itunes_id INTEGER,
  popularity_rank INTEGER,
  hash TEXT,
  children_hash TEXT,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  top_nominees JSONB,
  followers_count BIGINT
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  WITH input_order AS (
    SELECT id, ordinality as input_position
    FROM unnest(p_podcast_ids) WITH ORDINALITY AS t(id, ordinality)
  ),
  podcast_data AS (
    SELECT 
      pod.taddy_id,
      pod.name,
      pod.slug,
      pod.description,
      pod.genres,
      pod.image_url,
      pod.total_episodes_count,
      pod.itunes_id,
      pod.popularity_rank,
      pod.hash,
      pod.children_hash,
      pod.created_at,
      pod.updated_at,
      io.input_position
    FROM public.podcasts pod
    INNER JOIN input_order io ON pod.taddy_id = io.id
  ),
  nominees_data AS (
    SELECT 
      pd.taddy_id,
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
      SELECT * FROM get_podcast_nominations_by_p_id(pd.taddy_id, nomination_limit)
    ) n ON true
    GROUP BY pd.taddy_id
  ),
  followers_data AS (
    SELECT 
      pd.taddy_id,
      get_podcast_followers_count(pd.taddy_id) AS followers_count
    FROM podcast_data pd
  )
  SELECT 
    pd.taddy_id AS taddy_id,
    pd.name AS name,
    pd.slug AS slug,
    pd.description AS description,
    pd.genres AS genres,
    pd.image_url AS image_url,
    pd.total_episodes_count AS total_episodes_count,
    pd.itunes_id AS itunes_id,
    pd.popularity_rank AS popularity_rank,
    pd.hash AS hash,
    pd.children_hash AS children_hash,
    pd.created_at AS created_at,
    pd.updated_at AS updated_at,
    nd.top_nominees AS top_nominees,
    fd.followers_count AS followers_count
  FROM podcast_data pd
  LEFT JOIN nominees_data nd ON pd.taddy_id = nd.taddy_id
  LEFT JOIN followers_data fd ON pd.taddy_id = fd.taddy_id
  ORDER BY pd.input_position;
END;
$$;

/*
Function: batch_save_and_enrich_podcasts
Description: Efficiently saves multiple podcasts and returns enriched data in a single operation.
             Handles both new podcasts and updates based on hash comparison.
Input: 
  podcast_data (JSONB[]) - Array of podcast objects with required fields
  nomination_limit (INTEGER) - Maximum number of nominations to return per podcast (NULL for no limit)
Output: Table of enriched podcast data with top_nominees and followers_count

Example Input: 
[
  {
    "taddy_id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    "name": "The Joe Rogan Experience",
    "description": "Long form conversations...",
    "image_url": "https://example.com/podcast.jpg",
    "total_episodes_count": 2000,
    "itunes_id": 360084272,
    "genres": ["Comedy", "Society & Culture"],
    "hash": "abc123hash",
    "children_hash": "abc123childrenhash"
  },
  {
    "taddy_id": "b2c3d4e5-f6g7-8901-bcde-f23456789012",
    "name": "Tech Talk Weekly",
    "description": "Weekly tech discussions...",
    "image_url": "https://example.com/tech.jpg",
    "total_episodes_count": 150,
    "itunes_id": 123456789,
    "genres": ["Technology"],
    "hash": "def456hash",
    "children_hash": "def456childrenhash"
  }
]

Example Output: Same format as get_enriched_podcast_data but for all saved podcasts

Usage: Primary function for bulk podcast operations, typically called from API endpoints
       that need to save multiple podcasts from external sources and return complete data
*/
-- Function to batch save podcasts and return enriched data
CREATE OR REPLACE FUNCTION batch_save_and_enrich_podcasts(podcast_data JSONB[], nomination_limit INTEGER DEFAULT NULL)
RETURNS TABLE (
  taddy_id UUID,
  name TEXT,
  slug TEXT,
  description TEXT,
  genres TEXT[],
  image_url TEXT,
  total_episodes_count INTEGER,
  itunes_id INTEGER,
  popularity_rank INTEGER,
  hash TEXT,
  children_hash TEXT,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  top_nominees JSONB,
  followers_count BIGINT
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
    PERFORM save_podcast_to_database(
      (podcast_item->>'taddy_id')::UUID,
      podcast_item->>'name',
      podcast_item->>'description',
      podcast_item->>'image_url',
      COALESCE((podcast_item->>'total_episodes_count')::INTEGER, 0),
      (podcast_item->>'itunes_id')::INTEGER,
      CASE 
        WHEN podcast_item->'genres' IS NOT NULL 
        THEN ARRAY(SELECT jsonb_array_elements_text(podcast_item->'genres'))
        ELSE '{}'::TEXT[]
      END,
      (podcast_item->>'popularity_rank')::INTEGER,
      podcast_item->>'hash',
      podcast_item->>'children_hash'
    );
    
    saved_podcast_ids := saved_podcast_ids || ARRAY[(podcast_item->>'taddy_id')::UUID];
  END LOOP;
  
  -- Return enriched data for all saved podcasts
  RETURN QUERY
  SELECT 
    epd.taddy_id,
    epd.name,
    epd.slug,
    epd.description,
    epd.genres,
    epd.image_url,
    epd.total_episodes_count,
    epd.itunes_id,
    epd.popularity_rank,
    epd.hash,
    epd.children_hash,
    epd.created_at,
    epd.updated_at,
    epd.top_nominees,
    epd.followers_count
  FROM get_enriched_podcast_data(saved_podcast_ids, nomination_limit) epd;
END;
$$;

/*
Function: search_podcasts
Description: Searches for podcasts by name and description using PostgreSQL's trigram similarity search (% operator).
             Orders results by relevance score first, then by popularity rank (TOP_200 before TOP_1000), then by creation date.
Input: 
  p_search_term (TEXT) - The search term to match against podcast names and descriptions
  p_limit (INTEGER) - Maximum number of results to return (defaults to 100)
Output: Table of podcasts with relevance scores

Example Input: 
  p_search_term: 'joe rogan'
  p_limit: 20

Example Output:
[
  {
    taddy_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    name: 'The Joe Rogan Experience',
    slug: 'the-joe-rogan-experience',
    description: 'Long form conversations hosted by comedian Joe Rogan...',
    genres: ['Comedy', 'Society & Culture'],
    image_url: 'https://example.com/jre.jpg',
    total_episodes_count: 2156,
    itunes_id: 360084272,
    hash: 'abc123hash',
    children_hash: 'abc123childrenhash',
    created_at: '2023-10-15T10:30:00Z',
    updated_at: '2023-10-15T10:30:00Z',
    relevance_score: 0.85
  },
  {
    taddy_id: 'b2c3d4e5-f6g7-8901-bcde-fg2345678901',
    name: 'Joe Schmo Show',
    slug: 'joe-schmo-show',
    description: 'Weekly discussions about everyday life...',
    genres: ['Comedy'],
    image_url: 'https://example.com/schmo.jpg',
    total_episodes_count: 156,
    itunes_id: 123456789,
    hash: 'def456hash',
    children_hash: 'def456childrenhash',
    created_at: '2023-09-10T08:15:00Z',
    updated_at: '2023-09-10T08:15:00Z',
    relevance_score: 0.45
  }
]

Usage: Called by the API to search for podcasts using trigram similarity
*/
CREATE OR REPLACE FUNCTION search_podcasts(
  p_search_term TEXT,
  p_limit INTEGER DEFAULT 100
)
RETURNS TABLE (
  taddy_id UUID,
  name TEXT,
  slug TEXT,
  description TEXT,
  genres TEXT[],
  image_url TEXT,
  total_episodes_count INTEGER,
  itunes_id INTEGER,
  popularity_rank INTEGER,
  hash TEXT,
  children_hash TEXT,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  relevance_score REAL
)
LANGUAGE plpgsql
AS $$
BEGIN
  -- Set the similarity threshold (optional, defaults to 0.3)
  -- Lower values return more results
  -- PERFORM set_limit(0.1);
  
  RETURN QUERY
  WITH similarity_scores AS (
    SELECT 
      p.*,
      -- Calculate similarity scores for name and description
      similarity(p.name, p_search_term) AS name_similarity,
      CASE 
        WHEN p.description IS NOT NULL 
        THEN similarity(p.description, p_search_term)
        ELSE 0
      END AS description_similarity
    FROM public.podcasts p
    WHERE 
      -- Use the % operator for trigram similarity search
      p.name % p_search_term 
      OR (p.description IS NOT NULL AND p.description % p_search_term)
  )
  SELECT 
    ss.taddy_id,
    ss.name,
    ss.slug,
    ss.description,
    ss.genres,
    ss.image_url,
    ss.total_episodes_count,
    ss.itunes_id,
    ss.popularity_rank,
    ss.hash,
    ss.children_hash,
    ss.created_at,
    ss.updated_at,
    -- Combine scores with name having higher weight
    GREATEST(ss.name_similarity * 0.7 + ss.description_similarity * 0.3, ss.name_similarity)::REAL AS relevance_score
  FROM similarity_scores ss
  ORDER BY 
    relevance_score DESC,
    -- Sort by numeric popularity_rank (200 before 1000)
    COALESCE(ss.popularity_rank, 999999) ASC,
    ss.created_at DESC
  LIMIT p_limit;
END;
$$;
