-- Update get_user_activity_feed function to include missing activity types:
-- - podcast_favorite
-- - podcast_nomination_vote  
-- - speaker_favorite

DROP FUNCTION IF EXISTS get_user_activity_feed(uuid, integer, integer);
CREATE FUNCTION get_user_activity_feed(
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
  why_nominated TEXT,
  comment TEXT,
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
    NULL::TEXT as why_nominated,
    NULL::TEXT as comment,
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
    NULL::TEXT as why_nominated,
    NULL::TEXT as comment,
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
    pn.why_nominated,
    NULL::TEXT as comment,
    pn.id as activity_id
  FROM podcast_nomination pn
  JOIN podcasts pod ON pn.podcast_id = pod.id
  LEFT JOIN profiles prof ON prof.x_handle = pn.x_handle
  LEFT JOIN reserved_profiles rp ON rp.x_handle = pn.x_handle AND prof.id IS NULL
  WHERE pn.nominator_id = user_id

  UNION ALL

  -- Podcast favorite activities
  SELECT 
    'podcast_favorite' as activity_type,
    pf.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    NULL::TEXT as petition_title,
    NULL::TEXT as petition_description,
    NULL::TEXT as petition_slug,
    pod.name as podcast_title,
    pod.slug as podcast_slug,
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
    NULL::TEXT as petition_image_url,
    pod.image_url as podcast_image_url,
    NULL::TEXT as why_nominated,
    NULL::TEXT as comment,
    pf.id as activity_id
  FROM podcast_favorites pf
  JOIN podcasts pod ON pf.podcast_id = pod.id
  WHERE pf.profile_id = user_id

  UNION ALL

  -- Podcast nomination vote activities (excluding votes where user is the nominator)
  SELECT 
    'podcast_nomination_vote' as activity_type,
    pnv.created_at as activity_timestamp,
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
    NULL::TEXT as why_nominated,
    pnv.comment,
    pnv.id as activity_id
  FROM podcast_nomination_votes pnv
  JOIN podcast_nomination pn ON pnv.nomination_id = pn.id
  JOIN podcasts pod ON pn.podcast_id = pod.id
  LEFT JOIN profiles prof ON prof.x_handle = pn.x_handle
  LEFT JOIN reserved_profiles rp ON rp.x_handle = pn.x_handle AND prof.id IS NULL
  WHERE pnv.voter_id = user_id
    AND pn.nominator_id != user_id  -- Exclude votes where user is the nominator

  UNION ALL

  -- Speaker favorite activities
  SELECT 
    'speaker_favorite' as activity_type,
    sf.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    NULL::TEXT as petition_title,
    NULL::TEXT as petition_description,
    NULL::TEXT as petition_slug,
    NULL::TEXT as podcast_title,
    NULL::TEXT as podcast_slug,
    COALESCE(prof.first_name, rp.first_name) as nominee_first_name,
    COALESCE(prof.last_name, rp.last_name) as nominee_last_name,
    COALESCE(prof.username, rp.x_handle) as nominee_username,
    sf.x_handle as nominee_x_handle,
    COALESCE(prof.image_url, rp.image_url) as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    NULL::TEXT as petition_image_url,
    NULL::TEXT as podcast_image_url,
    NULL::TEXT as why_nominated,
    NULL::TEXT as comment,
    sf.id as activity_id
  FROM speaker_favorites sf
  LEFT JOIN profiles prof ON prof.x_handle = sf.x_handle
  LEFT JOIN reserved_profiles rp ON rp.x_handle = sf.x_handle AND prof.id IS NULL
  WHERE sf.profile_id = user_id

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
    NULL::TEXT as why_nominated,
    NULL::TEXT as comment,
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
  pa.why_nominated,
  pa.comment,
  ta.total_count
FROM paginated_activities pa
CROSS JOIN total_activities ta
ORDER BY pa.activity_timestamp DESC;

$$;
