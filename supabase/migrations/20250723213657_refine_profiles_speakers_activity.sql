-- Add x_follower_count column to reserved_profiles table
ALTER TABLE reserved_profiles ADD COLUMN x_follower_count INTEGER DEFAULT 0;

-- Add node_type column to profiles table with check constraint
ALTER TABLE profiles ADD COLUMN node_type TEXT DEFAULT 'fan' CHECK (node_type IN ('fan', 'kol', 'org'));

-- Drop columns from petition_speakers table
ALTER TABLE petition_speakers DROP COLUMN IF EXISTS background;
ALTER TABLE petition_speakers DROP COLUMN IF EXISTS profile_id;

-- Add timestamp columns to petition_speakers table
ALTER TABLE petition_speakers ADD COLUMN created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL;
ALTER TABLE petition_speakers ADD COLUMN updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL;

-- Create trigger to automatically update updated_at column for petition_speakers
CREATE OR REPLACE TRIGGER update_petition_speakers_updated_at
    BEFORE UPDATE ON petition_speakers
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();


-- Function to generate unique usernames
CREATE OR REPLACE FUNCTION generate_unique_username(
    p_first_name TEXT DEFAULT NULL,
    p_last_name TEXT DEFAULT NULL
) RETURNS TEXT AS $$
DECLARE
    base_username TEXT;
    final_username TEXT;
    counter INTEGER := 1;
    username_exists BOOLEAN;
BEGIN
    -- Create base username from first and last name
    IF (p_first_name IS NULL OR TRIM(p_first_name) = '') AND 
       (p_last_name IS NULL OR TRIM(p_last_name) = '') THEN
        base_username := 'anonymous';
    ELSE
        -- Clean and sanitize the names
        base_username := LOWER(
            -- Remove/replace special characters and normalize
            REGEXP_REPLACE(
                COALESCE(NULLIF(TRIM(p_first_name), ''), '') || 
                CASE 
                    WHEN COALESCE(NULLIF(TRIM(p_first_name), ''), '') != '' AND 
                         COALESCE(NULLIF(TRIM(p_last_name), ''), '') != '' 
                    THEN '_' 
                    ELSE '' 
                END ||
                COALESCE(NULLIF(TRIM(p_last_name), ''), ''),
                '[^a-zA-Z0-9_]',  -- Replace any non-alphanumeric/underscore chars
                '',               -- Replace with empty string
                'g'               -- Global replacement
            )
        );
        
        -- If result is empty after processing, use anonymous
        IF base_username = '' OR base_username = '_' THEN
            base_username := 'anonymous';
        END IF;
        
        -- Remove leading/trailing underscores and collapse multiple underscores
        base_username := REGEXP_REPLACE(
            REGEXP_REPLACE(base_username, '^_+|_+$', '', 'g'),  -- Remove leading/trailing _
            '_+', '_', 'g'  -- Collapse multiple _ into single _
        );
        
        -- Final check for empty result
        IF base_username = '' THEN
            base_username := 'anonymous';
        END IF;
    END IF;
    
    -- First try the base username without counter
    final_username := base_username;
    
    -- Check if base username exists
    SELECT EXISTS(
        SELECT 1 FROM profiles WHERE username = final_username
    ) INTO username_exists;
    
    -- If base username exists, start adding counter from 1
    IF username_exists THEN
        counter := 1;
        LOOP
            final_username := base_username || '_' || counter;
            
            SELECT EXISTS(
                SELECT 1 FROM profiles WHERE username = final_username
            ) INTO username_exists;
            
            IF NOT username_exists THEN
                EXIT;
            END IF;
            
            counter := counter + 1;
        END LOOP;
    END IF;
    
    RETURN final_username;
END;
$$ LANGUAGE plpgsql;


-- Create function to get user pledge history (individual pledge data)
CREATE OR REPLACE FUNCTION get_user_pledge_history(
  user_id UUID,
  items_per_page INTEGER DEFAULT 10,
  current_page INTEGER DEFAULT 1
)
RETURNS TABLE (
  petition_id UUID,
  petition_title VARCHAR,
  petition_slug TEXT,
  petition_image_url TEXT,
  petition_status VARCHAR,
  pledge_amount NUMERIC,
  pledge_created_at TIMESTAMPTZ
) AS $$
DECLARE
  page_offset INTEGER;
BEGIN
  -- Calculate offset from current_page and items_per_page
  page_offset := (current_page - 1) * items_per_page;
  
  RETURN QUERY
  SELECT 
    p.id as petition_id,
    p.title as petition_title,
    p.slug as petition_slug,
    p.image_url as petition_image_url,
    p.status as petition_status,
    pb.amount as pledge_amount,
    pb.created_at as pledge_created_at
  FROM petition_backers pb
  INNER JOIN petitions p ON pb.petition_id = p.id
  WHERE pb.backer_id = user_id 
    AND pb.status = 'confirmed'
    AND p.deleted_at IS NULL
  ORDER BY pb.created_at DESC
  LIMIT items_per_page OFFSET page_offset;
END;
$$ LANGUAGE plpgsql STABLE;


-- Create function to get user pledge totals
CREATE OR REPLACE FUNCTION get_user_pledge_totals(user_id UUID)
RETURNS TABLE (
  total_pledge_amount NUMERIC,
  total_pledge_count BIGINT,
  total_petitions_count BIGINT
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    COALESCE(SUM(pb.amount), 0) as total_pledge_amount,
    COUNT(pb.id) as total_pledge_count,
    COUNT(DISTINCT pb.petition_id) as total_petitions_count
  FROM petition_backers pb
  INNER JOIN petitions p ON pb.petition_id = p.id
  WHERE pb.backer_id = user_id 
    AND pb.status = 'confirmed'
    AND p.deleted_at IS NULL;
END;
$$ LANGUAGE plpgsql STABLE;


-- Create function to get unified user activity feed
CREATE OR REPLACE FUNCTION get_user_activity_feed(
  user_id UUID,
  current_page INT DEFAULT 1,
  items_per_page INT DEFAULT 10
)
RETURNS TABLE (
  activity_type TEXT,
  activity_timestamp TIMESTAMPTZ,
  amount DECIMAL,
  petition_title TEXT,
  petition_description TEXT,
  petition_slug TEXT,
  podcast_title TEXT,
  podcast_slug TEXT,
  nominee_first_name TEXT,
  nominee_last_name TEXT,
  nominee_username TEXT,
  nominee_x_handle TEXT,
  nominee_image_url TEXT,
  referred_signer_first_name TEXT,
  referred_signer_last_name TEXT,
  referred_signer_username TEXT,
  referred_signer_x_handle TEXT,
  referred_signer_image_url TEXT,
  petition_image_url TEXT,
  podcast_image_url TEXT,
  activity_id UUID,
  total_count BIGINT
) LANGUAGE SQL STABLE AS $$

WITH activity_union AS (
  -- Pledge activities
  SELECT 
    'pledge' as activity_type,
    pb.created_at as activity_timestamp,
    pb.amount,
    p.title as petition_title,
    p.description as petition_description,
    p.slug as petition_slug,
    NULL::TEXT as podcast_title,
    NULL::TEXT as podcast_slug,
    NULL::TEXT as nominee_first_name,
    NULL::TEXT as nominee_last_name,
    NULL::TEXT as nominee_username,
    NULL::TEXT as nominee_x_handle,
    NULL::TEXT as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    p.image_url as petition_image_url,
    NULL::TEXT as podcast_image_url,
    pb.id as activity_id
  FROM petition_backers pb
  JOIN petitions p ON pb.petition_id = p.id
  WHERE pb.backer_id = user_id
    AND p.deleted_at IS NULL

  UNION ALL

  -- Petition signing activities (no amount field)
  SELECT 
    'petition_signing' as activity_type,
    ps.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    p.title as petition_title,
    p.description as petition_description,
    p.slug as petition_slug,
    NULL::TEXT as podcast_title,
    NULL::TEXT as podcast_slug,
    NULL::TEXT as nominee_first_name,
    NULL::TEXT as nominee_last_name,
    NULL::TEXT as nominee_username,
    NULL::TEXT as nominee_x_handle,
    NULL::TEXT as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    p.image_url as petition_image_url,
    NULL::TEXT as podcast_image_url,
    ps.id as activity_id
  FROM petition_signatures ps
  JOIN petitions p ON ps.petition_id = p.id
  WHERE ps.signer_id = user_id
    AND p.deleted_at IS NULL

  UNION ALL

  -- Podcast nomination activities (nominations made by the user)
  SELECT 
    'podcast_nomination' as activity_type,
    pn.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    NULL::TEXT as petition_title,
    NULL::TEXT as petition_description,
    NULL::TEXT as petition_slug,
    pod.name as podcast_title,
    pod.slug as podcast_slug,
    COALESCE(prof.first_name, rp.first_name) as nominee_first_name,
    COALESCE(prof.last_name, rp.last_name) as nominee_last_name,
    COALESCE(prof.username, rp.x_handle) as nominee_username,
    pn.x_handle as nominee_x_handle,
    COALESCE(prof.image_url, rp.image_url) as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    NULL::TEXT as petition_image_url,
    pod.image_url as podcast_image_url,
    pn.id as activity_id
  FROM podcast_nomination pn
  JOIN podcasts pod ON pn.podcast_id = pod.taddy_id
  LEFT JOIN profiles prof ON prof.x_handle = pn.x_handle
  LEFT JOIN reserved_profiles rp ON rp.x_handle = pn.x_handle AND prof.id IS NULL
  WHERE pn.nominator_id = user_id

  UNION ALL

  -- Referral activities (people the user referred)
  SELECT 
    'referral' as activity_type,
    pr.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    p.title as petition_title,
    p.description as petition_description,
    p.slug as petition_slug,
    NULL::TEXT as podcast_title,
    NULL::TEXT as podcast_slug,
    NULL::TEXT as nominee_first_name,
    NULL::TEXT as nominee_last_name,
    NULL::TEXT as nominee_username,
    NULL::TEXT as nominee_x_handle,
    NULL::TEXT as nominee_image_url,
    ref_prof.first_name as referred_signer_first_name,
    ref_prof.last_name as referred_signer_last_name,
    ref_prof.username as referred_signer_username,
    ref_prof.x_handle as referred_signer_x_handle,
    ref_prof.image_url as referred_signer_image_url,
    p.image_url as petition_image_url,
    NULL::TEXT as podcast_image_url,
    pr.id as activity_id
  FROM petition_referrals pr
  JOIN petition_signatures ps_ref ON pr.referred_signature_id = ps_ref.id
  JOIN petition_signatures ps_referrer ON pr.referrer_signature_id = ps_referrer.id
  JOIN petitions p ON ps_ref.petition_id = p.id
  JOIN profiles ref_prof ON ps_ref.signer_id = ref_prof.id
  WHERE ps_referrer.signer_id = user_id
    AND p.deleted_at IS NULL
),

-- Get total count
total_activities AS (
  SELECT COUNT(*) as total_count
  FROM activity_union
),

-- Apply pagination
paginated_activities AS (
  SELECT *
  FROM activity_union
  ORDER BY activity_timestamp DESC
  LIMIT items_per_page
  OFFSET (current_page - 1) * items_per_page
)

-- Final result with total count
SELECT 
  pa.activity_type,
  pa.activity_timestamp,
  pa.amount,
  pa.petition_title,
  pa.petition_description,
  pa.petition_slug,
  pa.podcast_title,
  pa.podcast_slug,
  pa.nominee_first_name,
  pa.nominee_last_name,
  pa.nominee_username,
  pa.nominee_x_handle,
  pa.nominee_image_url,
  pa.referred_signer_first_name,
  pa.referred_signer_last_name,
  pa.referred_signer_username,
  pa.referred_signer_x_handle,
  pa.referred_signer_image_url,
  pa.petition_image_url,
  pa.podcast_image_url,
  pa.activity_id,
  ta.total_count
FROM paginated_activities pa
CROSS JOIN total_activities ta
ORDER BY pa.activity_timestamp DESC;

$$;


-- Create function to get referred signatures for a user
CREATE OR REPLACE FUNCTION get_user_referred_signatures(
  user_id UUID,
  items_per_page INTEGER DEFAULT 10,
  current_page INTEGER DEFAULT 1
)
RETURNS TABLE (
  signature_id UUID,
  petition_id UUID,
  signer_id UUID,
  comment TEXT,
  signature_created_at TIMESTAMPTZ,
  signature_updated_at TIMESTAMPTZ,
  petition_title VARCHAR,
  petition_slug TEXT,
  petition_image_url TEXT,
  petition_status VARCHAR,
  signer_first_name TEXT,
  signer_last_name TEXT,
  signer_username TEXT,
  signer_email TEXT,
  signer_image_url TEXT,
  signer_x_handle TEXT,
  referral_created_at TIMESTAMPTZ
) LANGUAGE SQL STABLE AS $$

SELECT 
  ps_ref.id as signature_id,
  ps_ref.petition_id,
  ps_ref.signer_id,
  ps_ref.comment,
  ps_ref.created_at as signature_created_at,
  ps_ref.updated_at as signature_updated_at,
  p.title as petition_title,
  p.slug as petition_slug,
  p.image_url as petition_image_url,
  p.status as petition_status,
  prof.first_name as signer_first_name,
  prof.last_name as signer_last_name,
  prof.username as signer_username,
  prof.email as signer_email,
  prof.image_url as signer_image_url,
  prof.x_handle as signer_x_handle,
  pr.created_at as referral_created_at
FROM petition_referrals pr
JOIN petition_signatures ps_referrer ON pr.referrer_signature_id = ps_referrer.id
JOIN petition_signatures ps_ref ON pr.referred_signature_id = ps_ref.id
JOIN petitions p ON ps_ref.petition_id = p.id
JOIN profiles prof ON ps_ref.signer_id = prof.id
WHERE ps_referrer.signer_id = user_id
  AND p.deleted_at IS NULL
ORDER BY pr.created_at DESC
LIMIT items_per_page OFFSET (current_page - 1) * items_per_page;

$$; 

-- Create RPC function to get KOL activity metrics
-- This function calculates comprehensive KOL metrics in a single database operation

CREATE OR REPLACE FUNCTION get_kol_activity_metrics(
  p_x_handle TEXT
)
RETURNS TABLE (
  total_pledge_amount NUMERIC,
  total_petitions_count BIGINT,
  total_votes_count BIGINT
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  -- Get KOL activity metrics in a single query with CTEs for performance
  RETURN QUERY
  WITH petition_metrics AS (
    -- Get petition-related metrics for this KOL
    SELECT 
      COALESCE(SUM(p.current_amount), 0) as pledge_amount,
      COUNT(DISTINCT p.id) as petition_count
    FROM petitions p
    INNER JOIN petition_speakers ps ON p.id = ps.petition_id
    WHERE ps.x_handle = p_x_handle
      AND p.deleted_at IS NULL
  ),
  podcast_metrics AS (
    -- Get podcast nomination vote metrics for this KOL
    SELECT 
      COALESCE(COUNT(pnv.id), 0) as votes_count
    FROM podcast_nomination pn
    LEFT JOIN podcast_nomination_votes pnv ON pn.id = pnv.nomination_id
    WHERE pn.x_handle = p_x_handle
  )
  SELECT 
    pm.pledge_amount::NUMERIC as total_pledge_amount,
    pm.petition_count as total_petitions_count,
    pcm.votes_count as total_votes_count
  FROM petition_metrics pm
  CROSS JOIN podcast_metrics pcm;
END;
$$;

-- Grant permissions to the function
GRANT EXECUTE ON FUNCTION get_kol_activity_metrics TO authenticated;
GRANT EXECUTE ON FUNCTION get_kol_activity_metrics TO service_role;
GRANT EXECUTE ON FUNCTION get_kol_activity_metrics TO anon;

-- Add helpful comment
COMMENT ON FUNCTION get_kol_activity_metrics IS 'Calculates comprehensive KOL activity metrics including total pledge amount for petitions where they are speakers, total petition count, and total podcast nomination votes'; 

-- Create function to get KOL top supporters
-- This function returns a list of top supporters for a specific KOL based on signatures and referrals

CREATE OR REPLACE FUNCTION get_kol_top_supporters(
  p_x_handle TEXT,
  items_per_page INTEGER DEFAULT 10,
  current_page INTEGER DEFAULT 1
)
RETURNS TABLE (
  supporter_id UUID,
  first_name VARCHAR(255),
  last_name VARCHAR(255),
  x_handle VARCHAR(255),
  email VARCHAR(255),
  bio TEXT,
  image_url TEXT,
  website TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  is_public BOOLEAN,
  username VARCHAR(255),
  wallet_address TEXT,
  node_type TEXT,
  is_registered BOOLEAN,
  supabase_user_id UUID,
  dynamic_user_id UUID,
  total_support_count BIGINT,
  signatures_count BIGINT,
  referrals_count BIGINT
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  RETURN QUERY
  WITH kol_petitions AS (
    -- Get petition IDs where this KOL is a speaker
    SELECT DISTINCT p.id as petition_id
    FROM petitions p
    INNER JOIN petition_speakers ps ON p.id = ps.petition_id
    WHERE ps.x_handle = p_x_handle
      AND p.deleted_at IS NULL
  ),
  supporter_signatures AS (
    -- Count signatures for each supporter on KOL's petitions
    SELECT 
      ps.signer_id,
      COUNT(*) as signatures_count
    FROM petition_signatures ps
    INNER JOIN kol_petitions kp ON ps.petition_id = kp.petition_id
    GROUP BY ps.signer_id
  ),
  supporter_referrals AS (
    -- Count referrals made by each supporter for KOL's petitions
    SELECT 
      ps_referrer.signer_id,
      COUNT(*) as referrals_count
    FROM petition_referrals pr
    INNER JOIN petition_signatures ps_referrer ON pr.referrer_signature_id = ps_referrer.id
    INNER JOIN petition_signatures ps_referred ON pr.referred_signature_id = ps_referred.id
    INNER JOIN kol_petitions kp ON ps_referred.petition_id = kp.petition_id
    GROUP BY ps_referrer.signer_id
  ),
  top_supporters_data AS (
    -- Combine signatures and referrals, get top supporters
    SELECT 
      COALESCE(ss.signer_id, sr.signer_id) as supporter_id,
      COALESCE(ss.signatures_count, 0) as signatures_count,
      COALESCE(sr.referrals_count, 0) as referrals_count,
      COALESCE(ss.signatures_count, 0) + COALESCE(sr.referrals_count, 0) as total_count
    FROM supporter_signatures ss
    FULL OUTER JOIN supporter_referrals sr ON ss.signer_id = sr.signer_id
    WHERE COALESCE(ss.signatures_count, 0) + COALESCE(sr.referrals_count, 0) > 0
    ORDER BY total_count DESC, signatures_count DESC
    LIMIT items_per_page OFFSET (current_page - 1) * items_per_page
  )
  -- Return supporters with complete profile information
  SELECT 
    tsd.supporter_id,
    p.first_name,
    p.last_name,
    p.x_handle,
    p.email,
    p.bio,
    p.image_url,
    p.website,
    p.created_at,
    p.updated_at,
    p.is_public,
    p.username,
    p.wallet_address,
    p.node_type,
    CASE WHEN p.id IS NOT NULL THEN true ELSE false END as is_registered,
    p.supabase_user_id,
    p.dynamic_user_id,
    tsd.total_count as total_support_count,
    tsd.signatures_count,
    tsd.referrals_count
  FROM top_supporters_data tsd
  LEFT JOIN profiles p ON tsd.supporter_id = p.id
  ORDER BY tsd.total_count DESC, tsd.signatures_count DESC;
END;
$$;

-- Grant permissions to the function
GRANT EXECUTE ON FUNCTION get_kol_top_supporters TO authenticated;
GRANT EXECUTE ON FUNCTION get_kol_top_supporters TO service_role;
GRANT EXECUTE ON FUNCTION get_kol_top_supporters TO anon;

-- Add helpful comment
COMMENT ON FUNCTION get_kol_top_supporters IS 'Returns a list of top supporters for a KOL based on signatures and referrals on petitions where the KOL was nominated as speaker';

-- Create function to get podcasts where KOL was nominated
-- This function returns a list of podcast nominations with podcast details and vote counts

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
  INNER JOIN podcasts p ON pn.podcast_id = p.taddy_id
  LEFT JOIN podcast_nomination_votes pnv ON pn.id = pnv.nomination_id
  WHERE pn.x_handle = p_x_handle
  GROUP BY 
    pn.id, pn.podcast_id, pn.nominator_id, pn.x_handle, pn.why_nominated, pn.status,
    pn.created_at, pn.updated_at,
    p.name, p.slug, p.description, p.image_url, p.total_episodes_count,
    p.itunes_id, p.genres, p.popularity_rank, p.created_at, p.updated_at
  ORDER BY vote_count DESC, pn.created_at DESC
  LIMIT items_per_page OFFSET (current_page - 1) * items_per_page;
END;
$$;

-- Grant permissions to the function
GRANT EXECUTE ON FUNCTION get_nominated_podcasts_by_x_handle TO authenticated;
GRANT EXECUTE ON FUNCTION get_nominated_podcasts_by_x_handle TO service_role;
GRANT EXECUTE ON FUNCTION get_nominated_podcasts_by_x_handle TO anon;

-- Add helpful comment
COMMENT ON FUNCTION get_nominated_podcasts_by_x_handle IS 'Returns podcast nominations with podcast details and vote counts for a specific x_handle'; 

-- Create speaker_favorites table
CREATE TABLE speaker_favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  comment TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Create trigger to automatically update updated_at column for speaker_favorites
CREATE OR REPLACE TRIGGER update_speaker_favorites_updated_at
  BEFORE UPDATE ON speaker_favorites
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Add unique constraint to prevent duplicate favorites for the same profile and x_handle
ALTER TABLE speaker_favorites ADD CONSTRAINT speaker_favorites_profile_x_handle_unique 
  UNIQUE (profile_id, x_handle);

-- Add index for better query performance
CREATE INDEX idx_speaker_favorites_profile_id ON speaker_favorites(profile_id);
CREATE INDEX idx_speaker_favorites_x_handle ON speaker_favorites(x_handle);

-- Add helpful comment
COMMENT ON TABLE speaker_favorites IS 'Stores user favorites for speakers identified by their x_handle'; 


CREATE OR REPLACE FUNCTION get_favorite_speakers_by_profile(
  profile_uuid UUID,
  items_per_page INTEGER DEFAULT 10,
  current_page INTEGER DEFAULT 1
)
RETURNS TABLE (
    id UUID,
    profile_id UUID,
    comment TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    x_handle TEXT,
    speaker_first_name VARCHAR,
    speaker_last_name VARCHAR,
    speaker_image_url TEXT,
    speaker_bio TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        sf.id,
        sf.profile_id,
        sf.comment,
        sf.created_at,
        sf.updated_at,
        sf.x_handle,
        rp.first_name,
        rp.last_name,
        rp.image_url,
        rp.bio
    FROM speaker_favorites sf
    JOIN reserved_profiles rp
        ON sf.x_handle = rp.x_handle
    WHERE sf.profile_id = profile_uuid
    ORDER BY sf.created_at DESC
    LIMIT items_per_page OFFSET (current_page - 1) * items_per_page;
END;
$$ LANGUAGE plpgsql STABLE;

-- Create trigger function to automatically update username based on x_handle or name changes
CREATE OR REPLACE FUNCTION update_profiles_username()
RETURNS TRIGGER AS $$
DECLARE
    should_update_username BOOLEAN := FALSE;
BEGIN
    -- For INSERT operations, always update username
    IF TG_OP = 'INSERT' THEN
        should_update_username := TRUE;
    -- For UPDATE operations, only update if specific conditions are met
    ELSIF TG_OP = 'UPDATE' THEN
        -- Check if x_handle changed and NEW.x_handle is not null
        IF (NEW.x_handle IS NOT NULL AND TRIM(NEW.x_handle) != '' AND 
            NEW.x_handle IS DISTINCT FROM OLD.x_handle) THEN
            should_update_username := TRUE;
        -- Check if first_name or last_name changed (when x_handle is null or empty)
        ELSIF ((NEW.x_handle IS NULL OR TRIM(NEW.x_handle) = '') AND
               (NEW.first_name IS DISTINCT FROM OLD.first_name OR 
                NEW.last_name IS DISTINCT FROM OLD.last_name)) THEN
            should_update_username := TRUE;
        END IF;
    END IF;
    
    -- Update username only if conditions are met
    IF should_update_username THEN
        IF NEW.x_handle IS NOT NULL AND TRIM(NEW.x_handle) != '' THEN
            NEW.username := TRIM(REPLACE(NEW.x_handle, '@', ''));
        ELSE
            -- If x_handle is null or empty, generate username from first_name and last_name
            NEW.username := generate_unique_username(NEW.first_name, NEW.last_name);
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to automatically update username after insert or update
CREATE OR REPLACE TRIGGER update_profiles_username_trigger
    BEFORE INSERT OR UPDATE OF x_handle, first_name, last_name ON profiles
    FOR EACH ROW
    EXECUTE FUNCTION update_profiles_username();

-- Add helpful comment
COMMENT ON FUNCTION update_profiles_username IS 'Automatically updates username column based on x_handle (if not null) or generated from first_name and last_name. For UPDATE operations, only updates when relevant fields change';
