-- Migration: Activity RPCs read profiles (Phase 3 of reserved_profiles consolidation)
--
-- Functions recreated here:
--   1. get_user_activity_feed  (was: 20260107211523_add_new_activity_types_to_feed.sql)
--      Changes:
--        - All COALESCE(prof.first_name, rp.first_name) → prof.first_name (profiles only)
--        - All COALESCE(prof.last_name, rp.last_name)   → prof.last_name
--        - All COALESCE(prof.username, rp.x_handle)     → prof.username
--        - All COALESCE(prof.image_url, rp.image_url)   → prof.image_url
--        - All LEFT JOIN reserved_profiles rp ... removed
--        - All "AND prof.id IS NULL" guard conditions removed
--        - All remaining JOIN conditions use defensive normalisation:
--          LOWER(REPLACE(prof.x_handle,'@','')) = LOWER(REPLACE(<col>,'@',''))
--
--   2. get_kol_activity_feed  (was: 20251124174622_update_functions_for_merged_nomination_table.sql)
--      Changes:
--        - FROM podcast_nomination_votes pnv → FROM nomination_signatures pnv
--        - WHERE pnv.x_handle = p_x_handle →
--          WHERE pnv.nominee_profile_id = (
--            SELECT id FROM profiles
--            WHERE LOWER(REPLACE(x_handle,'@','')) = LOWER(REPLACE(p_x_handle,'@',''))
--            LIMIT 1)
--        - voter JOIN kept on pnv.signer_id (nomination_signatures uses signer_id)
--        - All reserved_profiles references removed
--        - speaker_favorites WHERE still uses defensive normalisation on x_handle
--
-- Return shape: byte-identical to current live definitions.

-- ============================================================================
-- 1. get_user_activity_feed
-- ============================================================================

DROP FUNCTION IF EXISTS get_user_activity_feed(UUID, INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION get_user_activity_feed(
  user_id UUID,
  current_page INTEGER DEFAULT 1,
  items_per_page INTEGER DEFAULT 10
)
RETURNS TABLE (
  activity_type TEXT,
  activity_timestamp TIMESTAMPTZ,
  amount NUMERIC,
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
  topic_id UUID,
  topic_title TEXT,
  topic_type TEXT,
  platform TEXT,
  total_count BIGINT
)
LANGUAGE sql
STABLE
AS $$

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
    pb.id as activity_id,
    NULL::UUID as topic_id,
    NULL::TEXT as topic_title,
    NULL::TEXT as topic_type,
    NULL::TEXT as platform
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
    ps.id as activity_id,
    NULL::UUID as topic_id,
    NULL::TEXT as topic_title,
    NULL::TEXT as topic_type,
    NULL::TEXT as platform
  FROM petition_signatures ps
  JOIN petitions p ON ps.petition_id = p.id
  WHERE ps.signer_id = user_id
    AND p.deleted_at IS NULL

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
    pf.id as activity_id,
    NULL::UUID as topic_id,
    NULL::TEXT as topic_title,
    NULL::TEXT as topic_type,
    NULL::TEXT as platform
  FROM podcast_favorites pf
  JOIN podcasts pod ON pf.podcast_id = pod.id
  WHERE pf.profile_id = user_id

  UNION ALL

  -- Podcast nomination vote activities
  SELECT
    'podcast_nomination_vote' as activity_type,
    pnv.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    NULL::TEXT as petition_title,
    NULL::TEXT as petition_description,
    NULL::TEXT as petition_slug,
    pod.name as podcast_title,
    pod.slug as podcast_slug,
    prof.first_name as nominee_first_name,
    prof.last_name as nominee_last_name,
    prof.username as nominee_username,
    pnv.x_handle as nominee_x_handle,
    prof.image_url as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    NULL::TEXT as petition_image_url,
    pod.image_url as podcast_image_url,
    NULL::TEXT as why_nominated,
    pnv.comment,
    pnv.id as activity_id,
    NULL::UUID as topic_id,
    NULL::TEXT as topic_title,
    NULL::TEXT as topic_type,
    NULL::TEXT as platform
  FROM podcast_nomination_votes pnv
  JOIN podcasts pod ON pnv.podcast_id = pod.id
  LEFT JOIN profiles prof
    ON LOWER(REPLACE(prof.x_handle, '@', '')) = LOWER(REPLACE(pnv.x_handle, '@', ''))
  WHERE pnv.voter_id = user_id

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
    prof.first_name as nominee_first_name,
    prof.last_name as nominee_last_name,
    prof.username as nominee_username,
    sf.x_handle as nominee_x_handle,
    prof.image_url as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    NULL::TEXT as petition_image_url,
    NULL::TEXT as podcast_image_url,
    NULL::TEXT as why_nominated,
    NULL::TEXT as comment,
    sf.id as activity_id,
    NULL::UUID as topic_id,
    NULL::TEXT as topic_title,
    NULL::TEXT as topic_type,
    NULL::TEXT as platform
  FROM speaker_favorites sf
  LEFT JOIN profiles prof
    ON LOWER(REPLACE(prof.x_handle, '@', '')) = LOWER(REPLACE(sf.x_handle, '@', ''))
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
    pr.id as activity_id,
    NULL::UUID as topic_id,
    NULL::TEXT as topic_title,
    NULL::TEXT as topic_type,
    NULL::TEXT as platform
  FROM petition_referrals pr
  JOIN petition_signatures ps_ref ON pr.referred_signature_id = ps_ref.id
  JOIN petition_signatures ps_referrer ON pr.referrer_signature_id = ps_referrer.id
  JOIN petitions p ON ps_ref.petition_id = p.id
  JOIN profiles ref_prof ON ps_ref.signer_id = ref_prof.id
  WHERE ps_referrer.signer_id = user_id
    AND p.deleted_at IS NULL

  UNION ALL

  -- Nomination share activities
  SELECT
    'nomination_share' as activity_type,
    ns.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    NULL::TEXT as petition_title,
    NULL::TEXT as petition_description,
    NULL::TEXT as petition_slug,
    pod.name as podcast_title,
    pod.slug as podcast_slug,
    prof.first_name as nominee_first_name,
    prof.last_name as nominee_last_name,
    prof.username as nominee_username,
    ns.x_handle as nominee_x_handle,
    prof.image_url as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    NULL::TEXT as petition_image_url,
    pod.image_url as podcast_image_url,
    NULL::TEXT as why_nominated,
    NULL::TEXT as comment,
    ns.id as activity_id,
    NULL::UUID as topic_id,
    NULL::TEXT as topic_title,
    NULL::TEXT as topic_type,
    ns.platform as platform
  FROM nomination_shares ns
  JOIN podcasts pod ON ns.podcast_id = pod.id
  LEFT JOIN profiles prof
    ON LOWER(REPLACE(prof.x_handle, '@', '')) = LOWER(REPLACE(ns.x_handle, '@', ''))
  WHERE ns.sharer_id = user_id

  UNION ALL

  -- Topic creation activities
  SELECT
    'topic_creation' as activity_type,
    t.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    NULL::TEXT as petition_title,
    NULL::TEXT as petition_description,
    NULL::TEXT as petition_slug,
    pod.name as podcast_title,
    pod.slug as podcast_slug,
    prof.first_name as nominee_first_name,
    prof.last_name as nominee_last_name,
    prof.username as nominee_username,
    t.speaker_x_handle as nominee_x_handle,
    prof.image_url as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    NULL::TEXT as petition_image_url,
    pod.image_url as podcast_image_url,
    NULL::TEXT as why_nominated,
    NULL::TEXT as comment,
    t.id as activity_id,
    t.id as topic_id,
    t.title as topic_title,
    t.type as topic_type,
    NULL::TEXT as platform
  FROM topics t
  LEFT JOIN podcasts pod ON t.podcast_id = pod.id
  LEFT JOIN profiles prof
    ON LOWER(REPLACE(prof.x_handle, '@', '')) = LOWER(REPLACE(t.speaker_x_handle, '@', ''))
  WHERE t.creator_id = user_id

  UNION ALL

  -- Topic upvote activities
  SELECT
    'topic_upvote' as activity_type,
    tv.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    NULL::TEXT as petition_title,
    NULL::TEXT as petition_description,
    NULL::TEXT as petition_slug,
    pod.name as podcast_title,
    pod.slug as podcast_slug,
    prof.first_name as nominee_first_name,
    prof.last_name as nominee_last_name,
    prof.username as nominee_username,
    t.speaker_x_handle as nominee_x_handle,
    prof.image_url as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    NULL::TEXT as petition_image_url,
    pod.image_url as podcast_image_url,
    NULL::TEXT as why_nominated,
    NULL::TEXT as comment,
    tv.id as activity_id,
    t.id as topic_id,
    t.title as topic_title,
    t.type as topic_type,
    NULL::TEXT as platform
  FROM topic_votes tv
  JOIN topics t ON tv.topic_id = t.id
  LEFT JOIN podcasts pod ON t.podcast_id = pod.id
  LEFT JOIN profiles prof
    ON LOWER(REPLACE(prof.x_handle, '@', '')) = LOWER(REPLACE(t.speaker_x_handle, '@', ''))
  WHERE tv.voter_id = user_id
    AND tv.voter_id != t.creator_id  -- Exclude auto-upvote when creating topic

  UNION ALL

  -- Topic share activities
  SELECT
    'topic_share' as activity_type,
    ts.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    NULL::TEXT as petition_title,
    NULL::TEXT as petition_description,
    NULL::TEXT as petition_slug,
    pod.name as podcast_title,
    pod.slug as podcast_slug,
    prof.first_name as nominee_first_name,
    prof.last_name as nominee_last_name,
    prof.username as nominee_username,
    t.speaker_x_handle as nominee_x_handle,
    prof.image_url as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    NULL::TEXT as petition_image_url,
    pod.image_url as podcast_image_url,
    NULL::TEXT as why_nominated,
    NULL::TEXT as comment,
    ts.id as activity_id,
    t.id as topic_id,
    t.title as topic_title,
    t.type as topic_type,
    ts.platform as platform
  FROM topic_shares ts
  JOIN topics t ON ts.topic_id = t.id
  LEFT JOIN podcasts pod ON t.podcast_id = pod.id
  LEFT JOIN profiles prof
    ON LOWER(REPLACE(prof.x_handle, '@', '')) = LOWER(REPLACE(t.speaker_x_handle, '@', ''))
  WHERE ts.sharer_id = user_id

  UNION ALL

  -- Topic comment activities
  SELECT
    'topic_comment' as activity_type,
    tc.created_at as activity_timestamp,
    NULL::DECIMAL as amount,
    NULL::TEXT as petition_title,
    NULL::TEXT as petition_description,
    NULL::TEXT as petition_slug,
    pod.name as podcast_title,
    pod.slug as podcast_slug,
    prof.first_name as nominee_first_name,
    prof.last_name as nominee_last_name,
    prof.username as nominee_username,
    t.speaker_x_handle as nominee_x_handle,
    prof.image_url as nominee_image_url,
    NULL::TEXT as referred_signer_first_name,
    NULL::TEXT as referred_signer_last_name,
    NULL::TEXT as referred_signer_username,
    NULL::TEXT as referred_signer_x_handle,
    NULL::TEXT as referred_signer_image_url,
    NULL::TEXT as petition_image_url,
    pod.image_url as podcast_image_url,
    NULL::TEXT as why_nominated,
    tc.content as comment,
    tc.id as activity_id,
    t.id as topic_id,
    t.title as topic_title,
    t.type as topic_type,
    NULL::TEXT as platform
  FROM topic_comments tc
  JOIN topics t ON tc.topic_id = t.id
  LEFT JOIN podcasts pod ON t.podcast_id = pod.id
  LEFT JOIN profiles prof
    ON LOWER(REPLACE(prof.x_handle, '@', '')) = LOWER(REPLACE(t.speaker_x_handle, '@', ''))
  WHERE tc.author_id = user_id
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
  pa.topic_id,
  pa.topic_title,
  pa.topic_type,
  pa.platform,
  ta.total_count
FROM paginated_activities pa
CROSS JOIN total_activities ta
ORDER BY pa.activity_timestamp DESC;

$$;

GRANT EXECUTE ON FUNCTION get_user_activity_feed(UUID, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_activity_feed(UUID, INTEGER, INTEGER) TO anon;
GRANT EXECUTE ON FUNCTION get_user_activity_feed(UUID, INTEGER, INTEGER) TO service_role;

-- ============================================================================
-- 2. get_kol_activity_feed
--    Changes:
--      - FROM podcast_nomination_votes pnv → FROM nomination_signatures pnv
--      - WHERE pnv.x_handle = p_x_handle → WHERE pnv.nominee_profile_id = (
--          subquery resolving p_x_handle to a profiles.id)
--      - voter JOIN uses pnv.signer_id (nomination_signatures column)
--      - reserved_profiles references removed
--      - speaker_favorites WHERE uses defensive normalisation
-- ============================================================================

DROP FUNCTION IF EXISTS get_kol_activity_feed(TEXT, INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION get_kol_activity_feed(
  p_x_handle TEXT,
  current_page INTEGER DEFAULT 1,
  items_per_page INTEGER DEFAULT 10
)
RETURNS TABLE (
  activity_type TEXT,
  activity_timestamp TIMESTAMPTZ,
  activity_id UUID,
  comment TEXT,
  podcast_title TEXT,
  podcast_slug TEXT,
  podcast_image_url TEXT,
  voter_first_name TEXT,
  voter_last_name TEXT,
  voter_username TEXT,
  voter_x_handle TEXT,
  voter_image_url TEXT,
  fan_first_name TEXT,
  fan_last_name TEXT,
  fan_username TEXT,
  fan_x_handle TEXT,
  fan_image_url TEXT,
  total_count BIGINT
)
LANGUAGE sql
STABLE
AS $$

WITH activity_union AS (
  -- Podcast nomination votes received (where KOL is the nominee)
  SELECT
    'podcast_nomination_vote' as activity_type,
    pnv.created_at as activity_timestamp,
    pnv.id as activity_id,
    pnv.comment,
    pod.name as podcast_title,
    pod.slug as podcast_slug,
    pod.image_url as podcast_image_url,
    voter.first_name as voter_first_name,
    voter.last_name as voter_last_name,
    voter.username as voter_username,
    voter.x_handle as voter_x_handle,
    voter.image_url as voter_image_url,
    NULL::TEXT as fan_first_name,
    NULL::TEXT as fan_last_name,
    NULL::TEXT as fan_username,
    NULL::TEXT as fan_x_handle,
    NULL::TEXT as fan_image_url
  FROM nomination_signatures pnv
  JOIN podcasts pod ON pnv.podcast_id = pod.id
  LEFT JOIN profiles voter ON voter.id = pnv.signer_id
  WHERE pnv.nominee_profile_id = (
    SELECT id FROM profiles
    WHERE LOWER(REPLACE(x_handle, '@', '')) = LOWER(REPLACE(p_x_handle, '@', ''))
    LIMIT 1
  )

  UNION ALL

  -- Speaker favorites received (when fans favorite this KOL as a speaker)
  SELECT
    'speaker_favorite' as activity_type,
    sf.created_at as activity_timestamp,
    sf.id as activity_id,
    sf.comment,
    NULL::TEXT as podcast_title,
    NULL::TEXT as podcast_slug,
    NULL::TEXT as podcast_image_url,
    NULL::TEXT as voter_first_name,
    NULL::TEXT as voter_last_name,
    NULL::TEXT as voter_username,
    NULL::TEXT as voter_x_handle,
    NULL::TEXT as voter_image_url,
    fan.first_name as fan_first_name,
    fan.last_name as fan_last_name,
    fan.username as fan_username,
    fan.x_handle as fan_x_handle,
    fan.image_url as fan_image_url
  FROM speaker_favorites sf
  LEFT JOIN profiles fan ON fan.id = sf.profile_id
  WHERE LOWER(REPLACE(sf.x_handle, '@', '')) = LOWER(REPLACE(p_x_handle, '@', ''))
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
  pa.activity_id,
  pa.comment,
  pa.podcast_title,
  pa.podcast_slug,
  pa.podcast_image_url,
  pa.voter_first_name,
  pa.voter_last_name,
  pa.voter_username,
  pa.voter_x_handle,
  pa.voter_image_url,
  pa.fan_first_name,
  pa.fan_last_name,
  pa.fan_username,
  pa.fan_x_handle,
  pa.fan_image_url,
  ta.total_count
FROM paginated_activities pa
CROSS JOIN total_activities ta
ORDER BY pa.activity_timestamp DESC;

$$;

GRANT EXECUTE ON FUNCTION get_kol_activity_feed(TEXT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION get_kol_activity_feed(TEXT, INTEGER, INTEGER) TO anon;
GRANT EXECUTE ON FUNCTION get_kol_activity_feed(TEXT, INTEGER, INTEGER) TO service_role;

COMMENT ON FUNCTION get_user_activity_feed IS
  'Unified activity feed for a user (votes, favorites, shares, topics). Speaker enrichment reads profiles (consolidated identity table) as of 20260610100007.';
