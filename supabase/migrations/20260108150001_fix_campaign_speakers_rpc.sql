-- Drop and recreate speaker function with correct types
DROP FUNCTION IF EXISTS get_campaign_speakers(UUID);

CREATE OR REPLACE FUNCTION get_campaign_speakers(p_campaign_id UUID)
RETURNS TABLE (
    id UUID,
    campaign_id UUID,
    profile_id UUID,
    x_handle TEXT,
    display_name TEXT,
    title TEXT,
    bio TEXT,
    image_url TEXT,
    is_featured BOOLEAN,
    vote_count BIGINT,
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        s.id,
        s.campaign_id,
        s.profile_id,
        COALESCE(s.x_handle, rp.x_handle)::TEXT as x_handle,
        COALESCE(s.display_name, CONCAT(rp.first_name, ' ', rp.last_name))::TEXT as display_name,
        s.title,
        COALESCE(s.bio, rp.bio)::TEXT as bio,
        COALESCE(s.image_url, rp.image_url)::TEXT as image_url,
        s.is_featured,
        (SELECT COUNT(*) FROM campaign_speaker_votes v WHERE v.campaign_speaker_id = s.id)::BIGINT as vote_count,
        s.created_at
    FROM campaign_speakers s
    LEFT JOIN reserved_profiles rp ON s.x_handle = rp.x_handle
    WHERE s.campaign_id = p_campaign_id
    ORDER BY s.is_featured DESC, vote_count DESC, s.created_at ASC;
END;
$$ LANGUAGE plpgsql;
